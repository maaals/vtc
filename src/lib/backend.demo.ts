// Backend del MODO DEMO: todo en memoria + localStorage, con las mismas reglas
// y las mismas frases de historial que los triggers de supabase/schema.sql.
import { ErrorApp, type Backend, type FiltroHistorial } from './api';
import { hoyISO, normalizarMatricula } from './formato';
import { datosSemilla, USUARIOS_DEMO } from './semilla';
import type {
  Coche,
  CocheCambios,
  CocheInput,
  Conductor,
  ConductorCambios,
  ConductorInput,
  Datos,
  Empresa,
  EmpresaCambios,
  EmpresaInput,
  HistorialEntrada,
  Licencia,
  LicenciaCambios,
  LicenciaInput,
  Perfil,
  Sesion,
} from './types';

const CLAVE_DATOS = 'vtc-demo-datos-v1';
const CLAVE_SESION = 'vtc-demo-sesion-v1';

/** Almacén mínimo (localStorage o uno en memoria para los tests). */
export interface Almacen {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem(clave: string): void;
}

export function almacenEnMemoria(): Almacen {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
}

function almacenPorDefecto(): Almacen {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.getItem(CLAVE_DATOS);
      return localStorage;
    }
  } catch {
    /* navegación privada, etc. */
  }
  return almacenEnMemoria();
}

const ETIQUETAS: Record<string, string> = {
  matricula: 'matrícula',
  marca_modelo: 'marca y modelo',
  empresa_id: 'empresa',
  propietario: 'propietario',
  tipo_coste: 'tipo de coste',
  coste: 'coste',
  fecha_inicio: 'fecha de inicio',
  vencimiento_itv: 'ITV',
  vencimiento_seguro: 'seguro',
  conductor_id: 'conductor',
  notas: 'notas',
  referencia: 'referencia',
  ciudad: 'ciudad',
  fecha_solicitud: 'fecha de solicitud',
  fecha_concesion: 'fecha de concesión',
  vencimiento_visado: 'visado',
  nombre: 'nombre',
  telefono: 'teléfono',
};

type Cambios = Record<string, { antes: unknown; despues: unknown }>;

function diff(antes: object, despues: object): Cambios {
  const a = antes as Record<string, unknown>;
  const d = despues as Record<string, unknown>;
  const cambios: Cambios = {};
  for (const k of Object.keys(d)) {
    if ((a[k] ?? null) !== (d[k] ?? null)) cambios[k] = { antes: a[k] ?? null, despues: d[k] ?? null };
  }
  return cambios;
}

function sin(cambios: Cambios, ...claves: string[]): Cambios {
  const r: Cambios = { ...cambios };
  for (const k of claves) delete r[k];
  return r;
}

function etiquetas(cambios: Cambios): string {
  return Object.keys(cambios)
    .sort()
    .map((k) => ETIQUETAS[k] ?? k)
    .join(', ');
}

function vacio(o: object): boolean {
  return Object.keys(o).length === 0;
}

function nuevoId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function txt(v: string | null | undefined): string | null {
  const t = (v ?? '').trim();
  return t === '' ? null : t;
}

function num(v: number | null | undefined): number | null {
  return v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 100) / 100;
}

interface Estado extends Datos {
  siguienteHistorial: number;
}

export function crearBackendDemo(almacen: Almacen = almacenPorDefecto()): Backend {
  let estado: Estado = cargar();
  let sesion: Sesion | null = cargarSesion();
  const oyentes = new Set<(s: Sesion | null) => void>();

  function cargar(): Estado {
    try {
      const crudo = almacen.getItem(CLAVE_DATOS);
      if (crudo) {
        const e = JSON.parse(crudo) as Estado;
        if (Array.isArray(e.coches) && Array.isArray(e.licencias) && Array.isArray(e.empresas)) {
          return {
            ...e,
            conductores: e.conductores ?? [],
            perfiles: e.perfiles ?? USUARIOS_DEMO.map((u) => ({ ...u })),
            historial: e.historial ?? [],
            siguienteHistorial: e.siguienteHistorial ?? 1,
          };
        }
      }
    } catch {
      /* datos corruptos: se vuelve a la semilla */
    }
    return { ...datosSemilla(), siguienteHistorial: 1 };
  }

  function cargarSesion(): Sesion | null {
    try {
      const id = almacen.getItem(CLAVE_SESION);
      const perfil = estado.perfiles.find((p) => p.id === id);
      return perfil ? { usuarioId: perfil.id, email: null, nombre: perfil.nombre } : null;
    } catch {
      return null;
    }
  }

  function guardar(): void {
    try {
      almacen.setItem(CLAVE_DATOS, JSON.stringify(estado));
    } catch {
      /* sin espacio: se sigue en memoria */
    }
  }

  function copia<T>(v: T): T {
    return v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T);
  }

  /** Ejecuta una operación como una transacción: si falla, no cambia nada. */
  function transaccion<T>(fn: () => T): Promise<T> {
    const respaldo = copia(estado);
    try {
      const r = fn();
      guardar();
      return Promise.resolve(copia(r));
    } catch (e) {
      estado = respaldo;
      return Promise.reject(e);
    }
  }

  function historial(
    tabla: string,
    registroId: string,
    accion: string,
    descripcion: string,
    cambios: Record<string, unknown> | null,
  ): void {
    const entrada: HistorialEntrada = {
      id: estado.siguienteHistorial++,
      creado_en: new Date().toISOString(),
      usuario_id: sesion?.usuarioId ?? null,
      usuario_nombre: sesion?.nombre ?? 'Sistema',
      tabla,
      registro_id: registroId,
      accion,
      descripcion,
      cambios,
    };
    estado.historial.unshift(entrada);
    if (estado.historial.length > 2000) estado.historial.length = 2000;
  }

  // ------------------------------------------------------------- coches

  /** Equivale a los triggers vtc_coches_reglas + vtc_coches_historial. */
  function guardarCoche(nuevo: Coche, viejo: Coche | null): Coche {
    nuevo.matricula = normalizarMatricula(nuevo.matricula);
    if (!nuevo.matricula) throw new ErrorApp('La matrícula es obligatoria.');
    const otros = estado.coches.filter((c) => c.id !== nuevo.id);
    if (otros.some((c) => c.matricula === nuevo.matricula)) {
      throw new ErrorApp(`Ya existe un coche con la matrícula ${nuevo.matricula}.`);
    }
    if (nuevo.licencia_id && otros.some((c) => c.licencia_id === nuevo.licencia_id)) {
      throw new ErrorApp('Esa licencia ya está asignada a otro coche.');
    }
    if (nuevo.conductor_id && otros.some((c) => c.conductor_id === nuevo.conductor_id)) {
      throw new ErrorApp('Ese conductor ya está en otro coche.');
    }
    if (nuevo.tipo_coste !== null && nuevo.tipo_coste !== 'compra' && nuevo.tipo_coste !== 'renting') {
      throw new ErrorApp('El tipo de coste debe ser compra o renting.');
    }

    let licenciaNueva: Licencia | undefined;
    if (!nuevo.licencia_id) {
      nuevo.licencia_id = null;
      if (viejo && viejo.licencia_id) {
        nuevo.trabajando = false;
      } else if (nuevo.trabajando) {
        throw new ErrorApp(`El coche ${nuevo.matricula} no tiene licencia: no puede estar trabajando.`);
      }
    } else {
      licenciaNueva = estado.licencias.find((l) => l.id === nuevo.licencia_id);
      if (!licenciaNueva) throw new ErrorApp('La licencia no existe (puede que otro socio la haya borrado).');
      if (nuevo.trabajando && licenciaNueva.estado !== 'concedida') {
        if (viejo && viejo.trabajando && viejo.licencia_id !== nuevo.licencia_id) {
          nuevo.trabajando = false;
        } else {
          throw new ErrorApp(
            `La licencia del coche ${nuevo.matricula} todavía no está concedida: no puede estar trabajando.`,
          );
        }
      }
    }

    let cambios: Cambios;
    if (!viejo) {
      estado.coches.push(nuevo);
      historial('coches', nuevo.id, 'crear', `añadió el coche ${nuevo.matricula}`, null);
      cambios = {};
      if (nuevo.licencia_id) cambios.licencia_id = { antes: null, despues: nuevo.licencia_id };
      if (nuevo.trabajando) cambios.trabajando = { antes: false, despues: true };
    } else {
      cambios = diff(viejo, nuevo);
      const i = estado.coches.findIndex((c) => c.id === nuevo.id);
      estado.coches[i] = nuevo;
    }
    if (vacio(cambios)) return nuevo;

    if (cambios.licencia_id) {
      if (nuevo.licencia_id) {
        historial(
          'coches',
          nuevo.id,
          'asignar',
          `asignó el ${nuevo.matricula} a ${licenciaNueva?.ciudad ?? '?'} (licencia ${licenciaNueva?.referencia ?? '?'})`,
          { licencia_id: cambios.licencia_id },
        );
      } else {
        historial('coches', nuevo.id, 'desasignar', `quitó la licencia al ${nuevo.matricula}`, {
          licencia_id: cambios.licencia_id,
        });
      }
    }
    if (cambios.trabajando) {
      if (nuevo.trabajando) {
        historial('coches', nuevo.id, 'trabajando', `puso a trabajar el ${nuevo.matricula}`, {
          trabajando: cambios.trabajando,
        });
      } else {
        historial('coches', nuevo.id, 'parado', `paró el ${nuevo.matricula}`, { trabajando: cambios.trabajando });
      }
    }
    if (viejo) {
      const resto = sin(cambios, 'licencia_id', 'trabajando', 'creado_en');
      if (!vacio(resto)) {
        historial('coches', nuevo.id, 'editar', `editó el coche ${nuevo.matricula} (${etiquetas(resto)})`, resto);
      }
    }
    return nuevo;
  }

  function coche(id: string): Coche {
    const c = estado.coches.find((x) => x.id === id);
    if (!c) throw new ErrorApp('El coche no existe (puede que otro socio lo haya borrado).');
    return c;
  }

  function cambiarCoche(id: string, cambios: Partial<Coche>): Coche {
    const viejo = coche(id);
    return guardarCoche({ ...viejo, ...cambios, id: viejo.id, creado_en: viejo.creado_en }, viejo);
  }

  function limpiarCoche(c: CocheCambios): Partial<Coche> {
    const r: Partial<Coche> = {};
    if (c.matricula !== undefined) r.matricula = c.matricula;
    if (c.marca_modelo !== undefined) r.marca_modelo = txt(c.marca_modelo);
    if (c.empresa_id !== undefined) r.empresa_id = c.empresa_id || null;
    if (c.propietario !== undefined) r.propietario = txt(c.propietario);
    if (c.tipo_coste !== undefined) r.tipo_coste = c.tipo_coste || null;
    if (c.coste !== undefined) r.coste = num(c.coste);
    if (c.fecha_inicio !== undefined) r.fecha_inicio = c.fecha_inicio || null;
    if (c.vencimiento_itv !== undefined) r.vencimiento_itv = c.vencimiento_itv || null;
    if (c.vencimiento_seguro !== undefined) r.vencimiento_seguro = c.vencimiento_seguro || null;
    if (c.licencia_id !== undefined) r.licencia_id = c.licencia_id || null;
    if (c.conductor_id !== undefined) r.conductor_id = c.conductor_id || null;
    if (c.trabajando !== undefined) r.trabajando = !!c.trabajando;
    if (c.notas !== undefined) r.notas = txt(c.notas);
    return r;
  }

  // ---------------------------------------------------------- licencias

  function licencia(id: string): Licencia {
    const l = estado.licencias.find((x) => x.id === id);
    if (!l) throw new ErrorApp('La licencia no existe (puede que otro socio la haya borrado).');
    return l;
  }

  function limpiarLicencia(c: LicenciaCambios): Partial<Licencia> {
    const r: Partial<Licencia> = {};
    if (c.referencia !== undefined) r.referencia = c.referencia;
    if (c.ciudad !== undefined) r.ciudad = c.ciudad;
    if (c.empresa_id !== undefined) r.empresa_id = c.empresa_id || null;
    if (c.estado !== undefined) r.estado = c.estado;
    if (c.coste !== undefined) r.coste = num(c.coste);
    if (c.fecha_solicitud !== undefined) r.fecha_solicitud = c.fecha_solicitud || null;
    if (c.fecha_concesion !== undefined) r.fecha_concesion = c.fecha_concesion || null;
    if (c.vencimiento_visado !== undefined) r.vencimiento_visado = c.vencimiento_visado || null;
    if (c.notas !== undefined) r.notas = txt(c.notas);
    return r;
  }

  /** Equivale a vtc_licencias_antes + vtc_licencias_reglas + vtc_licencias_historial. */
  function guardarLicencia(nueva: Licencia, vieja: Licencia | null): Licencia {
    nueva.referencia = (nueva.referencia ?? '').trim().toUpperCase();
    nueva.ciudad = (nueva.ciudad ?? '').trim();
    if (!nueva.referencia) throw new ErrorApp('La referencia de la licencia es obligatoria.');
    if (!nueva.ciudad) throw new ErrorApp('La ciudad de la licencia es obligatoria.');
    if (nueva.estado !== 'pedida' && nueva.estado !== 'concedida') {
      throw new ErrorApp('El estado de la licencia debe ser pedida o concedida.');
    }
    if (estado.licencias.some((l) => l.id !== nueva.id && l.referencia === nueva.referencia)) {
      throw new ErrorApp(`Ya existe la licencia ${nueva.referencia}.`);
    }

    if (!vieja) {
      estado.licencias.push(nueva);
      historial('licencias', nueva.id, 'crear', `añadió la licencia ${nueva.referencia} en ${nueva.ciudad}`, null);
      return nueva;
    }

    if (vieja.estado === 'pedida' && nueva.estado === 'concedida' && !nueva.fecha_concesion) {
      nueva.fecha_concesion = hoyISO();
    }

    const cambios = diff(vieja, nueva);
    const i = estado.licencias.findIndex((l) => l.id === nueva.id);
    estado.licencias[i] = nueva;
    if (vacio(cambios)) return nueva;

    if (cambios.estado) {
      if (nueva.estado === 'concedida') {
        historial('licencias', nueva.id, 'concedida', `marcó como concedida la licencia ${nueva.referencia}`, {
          estado: cambios.estado,
        });
      } else {
        historial('licencias', nueva.id, 'pedida', `volvió a marcar como pedida la licencia ${nueva.referencia}`, {
          estado: cambios.estado,
        });
      }
    }
    let resto = sin(cambios, 'estado', 'creado_en');
    if (cambios.estado && nueva.estado === 'concedida' && !vieja.fecha_concesion) {
      resto = sin(resto, 'fecha_concesion');
    }
    if (!vacio(resto)) {
      historial('licencias', nueva.id, 'editar', `editó la licencia ${nueva.referencia} (${etiquetas(resto)})`, resto);
    }

    // Regla 4: vuelve a 'pedida' => su coche deja de trabajar
    if (vieja.estado === 'concedida' && nueva.estado === 'pedida') {
      const c = estado.coches.find((x) => x.licencia_id === nueva.id && x.trabajando);
      if (c) cambiarCoche(c.id, { trabajando: false });
    }
    return nueva;
  }

  function nuevaLicencia(input: LicenciaInput): Licencia {
    const base: Licencia = {
      id: nuevoId(),
      referencia: '',
      ciudad: '',
      empresa_id: null,
      estado: 'pedida',
      coste: null,
      fecha_solicitud: null,
      fecha_concesion: null,
      vencimiento_visado: null,
      notas: null,
      creado_en: new Date().toISOString(),
    };
    return guardarLicencia({ ...base, ...limpiarLicencia(input) }, null);
  }

  // ------------------------------------------------------------ backend

  function exigirSesion(): Sesion {
    if (!sesion) throw new ErrorApp('La sesión ha caducado. Vuelve a entrar.');
    return sesion;
  }

  function emitir(): void {
    for (const cb of oyentes) cb(sesion ? { ...sesion } : null);
  }

  const backend: Backend = {
    modo: 'demo',

    async signIn(email: string): Promise<Sesion> {
      const perfil = estado.perfiles.find((p) => p.id === email);
      if (!perfil) throw new ErrorApp('Elige uno de los usuarios de demostración.');
      sesion = { usuarioId: perfil.id, email: null, nombre: perfil.nombre };
      try {
        almacen.setItem(CLAVE_SESION, perfil.id);
      } catch {
        /* nada */
      }
      emitir();
      return { ...sesion };
    },

    async signOut(): Promise<void> {
      sesion = null;
      try {
        almacen.removeItem(CLAVE_SESION);
      } catch {
        /* nada */
      }
      emitir();
    },

    async getSession(): Promise<Sesion | null> {
      return sesion ? { ...sesion } : null;
    },

    onAuthChange(cb) {
      oyentes.add(cb);
      return () => void oyentes.delete(cb);
    },

    usuariosDemo(): Perfil[] {
      return copia(estado.perfiles);
    },

    async loadAll(): Promise<Datos> {
      exigirSesion();
      return copia({
        empresas: estado.empresas,
        conductores: estado.conductores,
        licencias: estado.licencias,
        coches: estado.coches,
        perfiles: estado.perfiles,
        historial: estado.historial.slice(0, 300),
      });
    },

    async listarHistorial(filtro: FiltroHistorial = {}): Promise<HistorialEntrada[]> {
      exigirSesion();
      let filas = estado.historial;
      if (filtro.tabla) filas = filas.filter((h) => h.tabla === filtro.tabla);
      if (filtro.registroId) filas = filas.filter((h) => h.registro_id === filtro.registroId);
      return copia(filas.slice(0, filtro.limite ?? 300));
    },

    async getPerfil(): Promise<Perfil | null> {
      if (!sesion) return null;
      return copia(estado.perfiles.find((p) => p.id === sesion?.usuarioId) ?? null);
    },

    actualizarPerfil(cambios) {
      return transaccion(() => {
        const s = exigirSesion();
        const p = estado.perfiles.find((x) => x.id === s.usuarioId);
        if (!p) throw new ErrorApp('No se encuentra tu perfil.');
        const nombre = (cambios.nombre ?? p.nombre).trim();
        if (!nombre) throw new ErrorApp('El nombre no puede estar vacío.');
        p.nombre = nombre;
        sesion = { ...s, nombre };
        return p;
      });
    },

    async marcarVisto(): Promise<void> {
      const p = estado.perfiles.find((x) => x.id === sesion?.usuarioId);
      if (p) {
        p.ultimo_visto = new Date().toISOString();
        guardar();
      }
    },

    // ---- empresas
    crearEmpresa(input: EmpresaInput) {
      return transaccion(() => {
        exigirSesion();
        const nombre = (input.nombre ?? '').trim();
        if (!nombre) throw new ErrorApp('Escribe el nombre de la empresa.');
        if (estado.empresas.some((e) => e.nombre === nombre)) {
          throw new ErrorApp(`Ya existe la empresa ${nombre}.`);
        }
        const e: Empresa = { id: nuevoId(), nombre };
        estado.empresas.push(e);
        historial('empresas', e.id, 'crear', `añadió la empresa ${nombre}`, null);
        return e;
      });
    },

    actualizarEmpresa(id: string, cambios: EmpresaCambios) {
      return transaccion(() => {
        exigirSesion();
        const e = estado.empresas.find((x) => x.id === id);
        if (!e) throw new ErrorApp('La empresa no existe (puede que otro socio la haya borrado).');
        const nombre = (cambios.nombre ?? e.nombre).trim();
        if (!nombre) throw new ErrorApp('Escribe el nombre de la empresa.');
        if (estado.empresas.some((x) => x.id !== id && x.nombre === nombre)) {
          throw new ErrorApp(`Ya existe la empresa ${nombre}.`);
        }
        if (nombre !== e.nombre) {
          const antes = e.nombre;
          e.nombre = nombre;
          historial('empresas', id, 'editar', `renombró la empresa ${antes} a ${nombre}`, {
            nombre: { antes, despues: nombre },
          });
        }
        return e;
      });
    },

    borrarEmpresa(id: string) {
      return transaccion(() => {
        exigirSesion();
        const e = estado.empresas.find((x) => x.id === id);
        if (!e) return;
        estado.empresas = estado.empresas.filter((x) => x.id !== id);
        for (const l of estado.licencias.filter((x) => x.empresa_id === id)) {
          guardarLicencia({ ...l, empresa_id: null }, l);
        }
        for (const c of estado.coches.filter((x) => x.empresa_id === id)) {
          cambiarCoche(c.id, { empresa_id: null });
        }
        historial('empresas', id, 'borrar', `borró la empresa ${e.nombre}`, { ...e });
      });
    },

    // ---- conductores
    crearConductor(input: ConductorInput) {
      return transaccion(() => {
        exigirSesion();
        const nombre = (input.nombre ?? '').trim();
        if (!nombre) throw new ErrorApp('Escribe el nombre del conductor.');
        const c: Conductor = { id: nuevoId(), nombre, telefono: txt(input.telefono) };
        estado.conductores.push(c);
        historial('conductores', c.id, 'crear', `añadió al conductor ${nombre}`, null);
        return c;
      });
    },

    actualizarConductor(id: string, cambios: ConductorCambios) {
      return transaccion(() => {
        exigirSesion();
        const i = estado.conductores.findIndex((x) => x.id === id);
        if (i < 0) throw new ErrorApp('El conductor no existe (puede que otro socio lo haya borrado).');
        const viejo = estado.conductores[i];
        const nuevo: Conductor = { ...viejo };
        if (cambios.nombre !== undefined) nuevo.nombre = cambios.nombre.trim();
        if (cambios.telefono !== undefined) nuevo.telefono = txt(cambios.telefono);
        if (!nuevo.nombre) throw new ErrorApp('Escribe el nombre del conductor.');
        const d = diff(viejo, nuevo);
        estado.conductores[i] = nuevo;
        if (!vacio(d)) {
          historial('conductores', id, 'editar', `editó el conductor ${nuevo.nombre} (${etiquetas(d)})`, d);
        }
        return nuevo;
      });
    },

    borrarConductor(id: string) {
      return transaccion(() => {
        exigirSesion();
        const c = estado.conductores.find((x) => x.id === id);
        if (!c) return;
        estado.conductores = estado.conductores.filter((x) => x.id !== id);
        for (const co of estado.coches.filter((x) => x.conductor_id === id)) {
          cambiarCoche(co.id, { conductor_id: null });
        }
        historial('conductores', id, 'borrar', `borró al conductor ${c.nombre}`, { ...c });
      });
    },

    // ---- licencias
    crearLicencia(input: LicenciaInput) {
      return transaccion(() => {
        exigirSesion();
        return nuevaLicencia(input);
      });
    },

    crearLicencias(inputs: LicenciaInput[]) {
      return transaccion(() => {
        exigirSesion();
        return inputs.map((i) => nuevaLicencia(i));
      });
    },

    actualizarLicencia(id: string, cambios: LicenciaCambios) {
      return transaccion(() => {
        exigirSesion();
        const vieja = licencia(id);
        return guardarLicencia({ ...vieja, ...limpiarLicencia(cambios) }, vieja);
      });
    },

    borrarLicencia(id: string) {
      return transaccion(() => {
        exigirSesion();
        const l = estado.licencias.find((x) => x.id === id);
        if (!l) return;
        estado.licencias = estado.licencias.filter((x) => x.id !== id);
        const c = estado.coches.find((x) => x.licencia_id === id);
        if (c) {
          // equivale al ON DELETE SET NULL + regla 3
          const viejo = { ...c };
          const nuevo: Coche = { ...c, licencia_id: null, trabajando: false };
          estado.coches[estado.coches.findIndex((x) => x.id === c.id)] = nuevo;
          historial('coches', c.id, 'desasignar', `quitó la licencia al ${c.matricula}`, {
            licencia_id: { antes: viejo.licencia_id, despues: null },
          });
          if (viejo.trabajando) {
            historial('coches', c.id, 'parado', `paró el ${c.matricula}`, {
              trabajando: { antes: true, despues: false },
            });
          }
        }
        historial('licencias', id, 'borrar', `borró la licencia ${l.referencia} de ${l.ciudad}`, { ...l });
      });
    },

    // ---- coches
    crearCoche(input: CocheInput) {
      return transaccion(() => {
        exigirSesion();
        const base: Coche = {
          id: nuevoId(),
          matricula: '',
          marca_modelo: null,
          empresa_id: null,
          propietario: null,
          tipo_coste: null,
          coste: null,
          fecha_inicio: null,
          vencimiento_itv: null,
          vencimiento_seguro: null,
          licencia_id: null,
          conductor_id: null,
          trabajando: false,
          notas: null,
          creado_en: new Date().toISOString(),
        };
        return guardarCoche({ ...base, ...limpiarCoche(input) }, null);
      });
    },

    actualizarCoche(id: string, cambios: CocheCambios) {
      return transaccion(() => {
        exigirSesion();
        return cambiarCoche(id, limpiarCoche(cambios));
      });
    },

    borrarCoche(id: string) {
      return transaccion(() => {
        exigirSesion();
        const c = estado.coches.find((x) => x.id === id);
        if (!c) return;
        estado.coches = estado.coches.filter((x) => x.id !== id);
        historial('coches', id, 'borrar', `borró el coche ${c.matricula}`, { ...c });
      });
    },

    // ---- operaciones
    asignarLicencia(cocheId: string, licenciaId: string | null) {
      return transaccion(() => {
        exigirSesion();
        const c = coche(cocheId);
        if (licenciaId === null) {
          if (c.licencia_id) cambiarCoche(cocheId, { licencia_id: null });
          return;
        }
        licencia(licenciaId);
        const otro = estado.coches.find((x) => x.licencia_id === licenciaId && x.id !== cocheId);
        if (otro) cambiarCoche(otro.id, { licencia_id: null });
        if (c.licencia_id !== licenciaId) cambiarCoche(cocheId, { licencia_id: licenciaId });
      });
    },

    setTrabajando(cocheId: string, trabajando: boolean) {
      return transaccion(() => {
        exigirSesion();
        cambiarCoche(cocheId, { trabajando });
      });
    },

    async reiniciarDemo(): Promise<void> {
      estado = { ...datosSemilla(), siguienteHistorial: 1 };
      guardar();
    },
  };

  return backend;
}
