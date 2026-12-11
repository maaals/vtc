// Backend real: Supabase (Postgres + Auth). Único archivo que importa supabase-js.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ErrorApp, type Backend, type FiltroHistorial } from './api';
import { normalizarMatricula } from './formato';
import { INGRESO_NEGATIVO, normalizarMes } from './ingresos';
import { IMPORTE_MAL_ESCRITO } from './reglas';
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
  Ingreso,
  Licencia,
  LicenciaCambios,
  LicenciaInput,
  Perfil,
  Sesion,
} from './types';

interface ErrorSupabase {
  message?: string;
  code?: string;
  details?: string | null;
  status?: number;
}

const DUPLICADOS: Record<string, string> = {
  coches_matricula_key: 'Ya existe un coche con esa matrícula.',
  coches_licencia_id_key: 'Esa licencia ya está asignada a otro coche.',
  coches_conductor_id_key: 'Ese conductor ya está en otro coche.',
  licencias_referencia_key: 'Ya existe una licencia con esa referencia.',
  empresas_nombre_key: 'Ya existe una empresa con ese nombre.',
  ingresos_coche_mes_key: 'Ese coche ya tiene ingresos apuntados en ese mes.',
};

/** Restricciones CHECK con un mensaje propio. */
const NO_PERMITIDOS: Record<string, string> = {
  licencias_venta_check: 'Una licencia vendida necesita su precio de venta; las demás no pueden tenerlo.',
  ingresos_importe_check: INGRESO_NEGATIVO,
  ingresos_mes_check: 'El mes de los ingresos no es válido.',
};

/** La aplicación es más nueva que la base de datos: falta volver a ejecutar schema.sql. */
const BD_SIN_ACTUALIZAR =
  'La base de datos todavía no está actualizada: hay que volver a ejecutar supabase/schema.sql en Supabase.';

/** ¿El error es "esa tabla o esa columna no existe"? (base de datos sin actualizar) */
function faltaEnBaseDeDatos(e: ErrorSupabase | null | undefined): boolean {
  const code = e?.code ?? '';
  return code === 'PGRST205' || code === 'PGRST204' || code === '42P01' || code === '42703';
}

/** Traduce los errores de Supabase/Postgres a un mensaje en español. */
function traducir(e: ErrorSupabase | null | undefined): ErrorApp {
  const msg = e?.message ?? '';
  const code = e?.code ?? '';
  if (code === '23505') {
    for (const [restriccion, texto] of Object.entries(DUPLICADOS)) {
      if (msg.includes(restriccion) || (e?.details ?? '').includes(restriccion)) return new ErrorApp(texto);
    }
    return new ErrorApp('Ya existe un registro con esos datos.');
  }
  if (faltaEnBaseDeDatos(e)) return new ErrorApp(BD_SIN_ACTUALIZAR);
  if (code === '23514') {
    // la restricción antigua de estados no conoce 'vendida'
    if (msg.includes('licencias_estado_check')) return new ErrorApp(BD_SIN_ACTUALIZAR);
    for (const [restriccion, texto] of Object.entries(NO_PERMITIDOS)) {
      if (msg.includes(restriccion)) return new ErrorApp(texto);
    }
    return new ErrorApp('Hay un valor que no está permitido.');
  }
  if (code === '23503') return new ErrorApp('El registro relacionado ya no existe. Actualiza e inténtalo de nuevo.');
  if (code === '42501' || /row-level security|permission denied/i.test(msg)) {
    return new ErrorApp('No tienes permiso para hacer eso. Vuelve a iniciar sesión.');
  }
  if (code === 'PGRST116') return new ErrorApp('El registro ya no existe (puede que otro socio lo haya borrado).');
  if (code === 'PGRST301' || /jwt expired/i.test(msg)) return new ErrorApp('La sesión ha caducado. Vuelve a entrar.');
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(msg)) {
    return new ErrorApp('No hay conexión. Comprueba internet e inténtalo de nuevo.');
  }
  // P0001 = raise exception de nuestros triggers: ya vienen en español
  if (code === 'P0001' && msg) return new ErrorApp(msg);
  return new ErrorApp(msg || 'Ha ocurrido un error inesperado.');
}

function traducirAuth(e: ErrorSupabase): ErrorApp {
  const msg = e.message ?? '';
  if (/invalid login credentials/i.test(msg)) return new ErrorApp('Correo o contraseña incorrectos.');
  if (/email not confirmed/i.test(msg)) return new ErrorApp('Ese correo todavía no está confirmado.');
  if (/rate limit|too many/i.test(msg) || e.status === 429) {
    return new ErrorApp('Demasiados intentos. Espera un momento y vuelve a probar.');
  }
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    return new ErrorApp('No hay conexión. Comprueba internet e inténtalo de nuevo.');
  }
  return new ErrorApp(msg || 'No se ha podido iniciar sesión.');
}

function txt(v: string | null | undefined): string | null {
  const t = (v ?? '').trim();
  return t === '' ? null : t;
}

/** Quita las claves undefined y normaliza textos vacíos a null. */
function limpiarCoche(c: CocheCambios): Record<string, unknown> {
  const r: Record<string, unknown> = {};
  if (c.matricula !== undefined) r.matricula = normalizarMatricula(c.matricula);
  if (c.marca_modelo !== undefined) r.marca_modelo = txt(c.marca_modelo);
  if (c.empresa_id !== undefined) r.empresa_id = c.empresa_id || null;
  if (c.propietario !== undefined) r.propietario = txt(c.propietario);
  if (c.tipo_coste !== undefined) r.tipo_coste = c.tipo_coste || null;
  if (c.coste !== undefined) r.coste = c.coste ?? null;
  if (c.fecha_inicio !== undefined) r.fecha_inicio = c.fecha_inicio || null;
  if (c.vencimiento_itv !== undefined) r.vencimiento_itv = c.vencimiento_itv || null;
  if (c.vencimiento_seguro !== undefined) r.vencimiento_seguro = c.vencimiento_seguro || null;
  if (c.licencia_id !== undefined) r.licencia_id = c.licencia_id || null;
  if (c.conductor_id !== undefined) r.conductor_id = c.conductor_id || null;
  if (c.trabajando !== undefined) r.trabajando = !!c.trabajando;
  if (c.notas !== undefined) r.notas = txt(c.notas);
  return r;
}

function limpiarLicencia(c: LicenciaCambios): Record<string, unknown> {
  const r: Record<string, unknown> = {};
  if (c.referencia !== undefined) r.referencia = c.referencia.trim().toUpperCase();
  if (c.ciudad !== undefined) r.ciudad = c.ciudad.trim();
  if (c.empresa_id !== undefined) r.empresa_id = c.empresa_id || null;
  if (c.estado !== undefined) r.estado = c.estado;
  if (c.coste !== undefined) r.coste = c.coste ?? null;
  if (c.fecha_solicitud !== undefined) r.fecha_solicitud = c.fecha_solicitud || null;
  if (c.fecha_concesion !== undefined) r.fecha_concesion = c.fecha_concesion || null;
  if (c.vencimiento_visado !== undefined) r.vencimiento_visado = c.vencimiento_visado || null;
  if (c.notas !== undefined) r.notas = txt(c.notas);
  if (c.precio_venta !== undefined) {
    // NaN (importe mal escrito) no es "sin precio": se rechaza
    if (c.precio_venta !== null && !Number.isFinite(c.precio_venta)) throw new ErrorApp(IMPORTE_MAL_ESCRITO);
    r.precio_venta = c.precio_venta ?? null;
  }
  if (c.fecha_venta !== undefined) r.fecha_venta = c.fecha_venta || null;
  return r;
}

/**
 * Fila para dar de alta una licencia. Las columnas de venta solo se envían si
 * la licencia entra ya vendida (así las altas normales no dependen de ellas).
 */
function licenciaNueva(i: LicenciaInput): Record<string, unknown> {
  const r = limpiarLicencia(i);
  if (r.estado !== 'vendida') {
    delete r.precio_venta;
    delete r.fecha_venta;
  }
  return r;
}

/** Postgres devuelve numeric como texto o número según el caso: siempre número. */
function aNumero(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function aCoche(f: Record<string, unknown>): Coche {
  return { ...(f as unknown as Coche), coste: aNumero(f.coste), trabajando: !!f.trabajando };
}

function aLicencia(f: Record<string, unknown>): Licencia {
  return {
    ...(f as unknown as Licencia),
    coste: aNumero(f.coste),
    precio_venta: aNumero(f.precio_venta),
    fecha_venta: (f.fecha_venta as string | null | undefined) ?? null,
  };
}

function aIngreso(f: Record<string, unknown>): Ingreso {
  return {
    ...(f as unknown as Ingreso),
    coche_id: (f.coche_id as string | null | undefined) ?? null,
    mes: String(f.mes ?? '').slice(0, 10),
    importe: aNumero(f.importe) ?? 0,
    notas: (f.notas as string | null | undefined) ?? null,
  };
}

type Fila = Record<string, unknown>;

const SIN_AUTORIZAR =
  'Tu usuario todavía no está autorizado para usar la aplicación. Pide a quien la administra que te dé acceso.';

export function crearBackendSupabase(url: string, anonKey: string): Backend {
  const sb: SupabaseClient = createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'vtc-sesion' },
  });

  /**
   * Sesión a partir del usuario de Supabase. Devuelve 'sin-autorizar' si su perfil
   * existe pero no está autorizado (la base de datos no le dejaría ver nada).
   * Si el perfil no se puede leer (sin conexión) se sigue adelante con el correo:
   * quien protege los datos es la base de datos, no esta comprobación.
   */
  async function aSesion(
    user: { id: string; email?: string | null } | null | undefined,
  ): Promise<Sesion | null | 'sin-autorizar'> {
    if (!user) return null;
    const email = user.email ?? null;
    let nombre = '';
    try {
      const { data } = await sb.from('perfiles').select('nombre, autorizado').eq('id', user.id).maybeSingle();
      const perfil = data as { nombre?: string; autorizado?: boolean } | null;
      if (perfil && perfil.autorizado === false) return 'sin-autorizar';
      nombre = perfil?.nombre ?? '';
    } catch {
      /* se usa el correo */
    }
    return { usuarioId: user.id, email, nombre: nombre || (email ?? '').split('@')[0] || 'Usuario' };
  }

  /** Cierra la sesión local de un usuario que no está autorizado. */
  async function expulsar(): Promise<void> {
    try {
      await sb.auth.signOut({ scope: 'local' });
    } catch {
      /* da igual: sin autorizar no puede leer nada */
    }
  }

  async function filas(tabla: string, orden: string): Promise<Fila[]> {
    const { data, error } = await sb.from(tabla).select('*').order(orden, { ascending: true });
    if (error) throw traducir(error);
    return (data ?? []) as Fila[];
  }

  /**
   * Todos los ingresos, del mes más reciente al más antiguo. Se piden por páginas
   * (la API devuelve como mucho 1.000 filas por petición y esta tabla crece cada mes).
   * Si la tabla todavía no existe (base de datos sin actualizar) no hay ingresos:
   * el resto de la aplicación sigue funcionando.
   */
  async function todosLosIngresos(): Promise<Ingreso[]> {
    const PAGINA = 1000;
    const todos: Ingreso[] = [];
    for (let desde = 0; ; desde += PAGINA) {
      const { data, error } = await sb
        .from('ingresos')
        .select('*')
        .order('mes', { ascending: false })
        .order('matricula', { ascending: true })
        .order('id', { ascending: true })
        .range(desde, desde + PAGINA - 1);
      if (error) {
        if (faltaEnBaseDeDatos(error)) return [];
        throw traducir(error);
      }
      const pagina = (data ?? []) as Fila[];
      todos.push(...pagina.map(aIngreso));
      if (pagina.length < PAGINA) return todos;
    }
  }

  async function insertar(tabla: string, valores: Fila | Fila[]): Promise<Fila[]> {
    const { data, error } = await sb.from(tabla).insert(valores).select('*');
    if (error) throw traducir(error);
    return (data ?? []) as Fila[];
  }

  async function actualizar(tabla: string, id: string, cambios: Fila): Promise<Fila> {
    if (Object.keys(cambios).length === 0) {
      const { data, error } = await sb.from(tabla).select('*').eq('id', id).single();
      if (error) throw traducir(error);
      return data as Fila;
    }
    const { data, error } = await sb.from(tabla).update(cambios).eq('id', id).select('*').single();
    if (error) throw traducir(error);
    return data as Fila;
  }

  async function borrar(tabla: string, id: string): Promise<void> {
    const { error } = await sb.from(tabla).delete().eq('id', id);
    if (error) throw traducir(error);
  }

  async function usuarioActual(): Promise<string> {
    const { data } = await sb.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new ErrorApp('La sesión ha caducado. Vuelve a entrar.');
    return id;
  }

  return {
    modo: 'supabase',

    async signIn(email: string, password: string): Promise<Sesion> {
      const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw traducirAuth(error);
      const sesion = await aSesion(data.user);
      if (sesion === 'sin-autorizar') {
        await expulsar();
        throw new ErrorApp(SIN_AUTORIZAR);
      }
      if (!sesion) throw new ErrorApp('No se ha podido iniciar sesión.');
      return sesion;
    },

    async signOut(): Promise<void> {
      const { error } = await sb.auth.signOut({ scope: 'local' });
      if (error) throw traducirAuth(error);
    },

    async getSession(): Promise<Sesion | null> {
      const { data, error } = await sb.auth.getSession();
      if (error) return null;
      const sesion = await aSesion(data.session?.user);
      if (sesion === 'sin-autorizar') {
        await expulsar();
        return null;
      }
      return sesion;
    },

    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((evento, session) => {
        // No se puede llamar a supabase dentro de este callback: se pospone.
        if (evento === 'SIGNED_OUT') {
          setTimeout(() => cb(null), 0);
        } else if (evento === 'SIGNED_IN' || evento === 'USER_UPDATED') {
          setTimeout(() => {
            // un usuario sin autorizar no llega a entrar: signIn / getSession lo expulsan
            void aSesion(session?.user).then((s) => {
              if (s !== 'sin-autorizar') cb(s);
            });
          }, 0);
        }
      });
      return () => data.subscription.unsubscribe();
    },

    usuariosDemo(): Perfil[] {
      return [];
    },

    async loadAll(): Promise<Datos> {
      const [empresas, conductores, licencias, coches, ingresos, perfiles, historial] = await Promise.all([
        filas('empresas', 'nombre'),
        filas('conductores', 'nombre'),
        filas('licencias', 'referencia'),
        filas('coches', 'matricula'),
        todosLosIngresos(),
        filas('perfiles', 'nombre'),
        this.listarHistorial({ limite: 300 }),
      ]);
      return {
        empresas: empresas as unknown as Empresa[],
        conductores: conductores as unknown as Conductor[],
        licencias: licencias.map(aLicencia),
        coches: coches.map(aCoche),
        ingresos,
        perfiles: perfiles as unknown as Perfil[],
        historial,
      };
    },

    async listarHistorial(filtro: FiltroHistorial = {}): Promise<HistorialEntrada[]> {
      let q = sb.from('historial').select('*');
      if (filtro.tabla) q = q.eq('tabla', filtro.tabla);
      if (filtro.registroId) q = q.eq('registro_id', filtro.registroId);
      const { data, error } = await q.order('id', { ascending: false }).limit(filtro.limite ?? 300);
      if (error) throw traducir(error);
      return (data ?? []) as unknown as HistorialEntrada[];
    },

    async getPerfil(): Promise<Perfil | null> {
      const { data: s } = await sb.auth.getSession();
      const id = s.session?.user.id;
      if (!id) return null;
      const { data, error } = await sb.from('perfiles').select('*').eq('id', id).maybeSingle();
      if (error) throw traducir(error);
      return (data as Perfil | null) ?? null;
    },

    async actualizarPerfil(cambios): Promise<Perfil> {
      const id = await usuarioActual();
      const nombre = (cambios.nombre ?? '').trim();
      if (!nombre) throw new ErrorApp('El nombre no puede estar vacío.');
      return (await actualizar('perfiles', id, { nombre })) as unknown as Perfil;
    },

    async marcarVisto(): Promise<void> {
      try {
        const id = await usuarioActual();
        await sb.from('perfiles').update({ ultimo_visto: new Date().toISOString() }).eq('id', id);
      } catch {
        /* no es importante */
      }
    },

    // ---- empresas
    async crearEmpresa(input: EmpresaInput): Promise<Empresa> {
      const nombre = (input.nombre ?? '').trim();
      if (!nombre) throw new ErrorApp('Escribe el nombre de la empresa.');
      return (await insertar('empresas', { nombre }))[0] as unknown as Empresa;
    },
    async actualizarEmpresa(id: string, cambios: EmpresaCambios): Promise<Empresa> {
      const c: Fila = {};
      if (cambios.nombre !== undefined) {
        c.nombre = cambios.nombre.trim();
        if (!c.nombre) throw new ErrorApp('Escribe el nombre de la empresa.');
      }
      return (await actualizar('empresas', id, c)) as unknown as Empresa;
    },
    borrarEmpresa: (id: string) => borrar('empresas', id),

    // ---- conductores
    async crearConductor(input: ConductorInput): Promise<Conductor> {
      const nombre = (input.nombre ?? '').trim();
      if (!nombre) throw new ErrorApp('Escribe el nombre del conductor.');
      return (await insertar('conductores', { nombre, telefono: txt(input.telefono) }))[0] as unknown as Conductor;
    },
    async actualizarConductor(id: string, cambios: ConductorCambios): Promise<Conductor> {
      const c: Fila = {};
      if (cambios.nombre !== undefined) {
        c.nombre = cambios.nombre.trim();
        if (!c.nombre) throw new ErrorApp('Escribe el nombre del conductor.');
      }
      if (cambios.telefono !== undefined) c.telefono = txt(cambios.telefono);
      return (await actualizar('conductores', id, c)) as unknown as Conductor;
    },
    borrarConductor: (id: string) => borrar('conductores', id),

    // ---- licencias
    async crearLicencia(input: LicenciaInput): Promise<Licencia> {
      return aLicencia((await insertar('licencias', licenciaNueva(input)))[0]);
    },
    async crearLicencias(inputs: LicenciaInput[]): Promise<Licencia[]> {
      if (inputs.length === 0) return [];
      // Todas las filas con las mismas claves (lo exige la inserción múltiple).
      // Las columnas de venta solo van si alguna licencia entra ya vendida.
      const hayVendidas = inputs.some((i) => i.estado === 'vendida');
      const filasNuevas = inputs.map((i) => ({
        empresa_id: null,
        estado: 'pedida',
        coste: null,
        fecha_solicitud: null,
        fecha_concesion: null,
        vencimiento_visado: null,
        notas: null,
        ...(hayVendidas ? { precio_venta: null, fecha_venta: null } : {}),
        ...licenciaNueva(i),
      }));
      return (await insertar('licencias', filasNuevas)).map(aLicencia);
    },
    async actualizarLicencia(id: string, cambios: LicenciaCambios): Promise<Licencia> {
      return aLicencia(await actualizar('licencias', id, limpiarLicencia(cambios)));
    },
    borrarLicencia: (id: string) => borrar('licencias', id),

    // ---- coches
    async crearCoche(input: CocheInput): Promise<Coche> {
      return aCoche((await insertar('coches', limpiarCoche(input)))[0]);
    },
    async actualizarCoche(id: string, cambios: CocheCambios): Promise<Coche> {
      return aCoche(await actualizar('coches', id, limpiarCoche(cambios)));
    },
    borrarCoche: (id: string) => borrar('coches', id),

    // ---- ingresos
    async guardarIngreso(cocheId: string, mes: string, importe: number | null, notas?: string | null): Promise<Ingreso | null> {
      const m = normalizarMes(mes);
      if (!m) throw new ErrorApp('Indica el mes de los ingresos.');
      if (importe === null || importe === undefined) {
        const { error } = await sb.from('ingresos').delete().eq('coche_id', cocheId).eq('mes', m);
        if (error) throw traducir(error);
        return null;
      }
      if (!Number.isFinite(importe)) throw new ErrorApp(IMPORTE_MAL_ESCRITO);
      if (importe < 0) throw new ErrorApp(INGRESO_NEGATIVO);
      // La matrícula la pone la base de datos (la del coche). Sin `notas` se conservan las que hubiera.
      const fila: Fila = { coche_id: cocheId, mes: m, importe: Math.round(importe * 100) / 100 };
      if (notas !== undefined) fila.notas = txt(notas);
      const { data, error } = await sb.from('ingresos').upsert(fila, { onConflict: 'coche_id,mes' }).select('*').single();
      if (error) throw traducir(error);
      return aIngreso(data as Fila);
    },
    borrarIngreso: (id: string) => borrar('ingresos', id),

    // ---- operaciones
    async asignarLicencia(cocheId: string, licenciaId: string | null): Promise<void> {
      const { error } = await sb.rpc('asignar_licencia', { p_coche: cocheId, p_licencia: licenciaId });
      if (error) throw traducir(error);
    },

    async setTrabajando(cocheId: string, trabajando: boolean): Promise<void> {
      await actualizar('coches', cocheId, { trabajando });
    },
  };
}
