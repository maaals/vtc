// Estado global de la aplicación: sesión + TODAS las tablas en memoria.
// Las pantallas usan useStore() (y los hooks de abajo); nunca el backend directamente.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { mensajeDeError, type Backend } from './api';
import { obtenerBackend } from './backend';
import { VACIO } from './formato';
import {
  ciudadDeCoche as ciudadDeCocheRegla,
  cocheDeLicencia as cocheDeLicenciaRegla,
  contadores as calcularContadores,
  historialDe as historialDeRegla,
  type Contadores,
} from './reglas';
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
import { useToast } from '../components/ui/Toast';

const DATOS_VACIOS: Datos = {
  empresas: [],
  conductores: [],
  licencias: [],
  coches: [],
  ingresos: [],
  perfiles: [],
  historial: [],
};

/** Un cambio de la pantalla "Ingresos del mes": importe null = borrar el apunte. */
export interface CambioIngreso {
  cocheId: string;
  mes: string;
  importe: number | null;
}

export interface ResultadoIngresos {
  guardados: number;
  /** Coches cuyo cambio no se ha podido guardar, con el motivo. */
  fallidos: { cocheId: string; motivo: string }[];
}

export interface Store {
  // ---- modo y sesión
  modo: 'demo' | 'supabase';
  esDemo: boolean;
  sesion: Sesion | null;
  /** true mientras se comprueba si había una sesión guardada (arranque). */
  cargandoSesion: boolean;
  /** Usuarios elegibles en la pantalla de acceso (solo modo demo). */
  usuariosDemo: Perfil[];
  /** Devuelve true si entra. Si falla enseña un aviso y devuelve false. */
  iniciarSesion(email: string, password: string): Promise<boolean>;
  cerrarSesion(): Promise<void>;

  // ---- datos
  /** true mientras se hace la PRIMERA carga tras entrar. */
  cargando: boolean;
  /** true cuando los datos ya se han cargado al menos una vez. */
  listo: boolean;
  /** Mensaje si la última carga falló. */
  errorCarga: string | null;
  empresas: Empresa[];
  conductores: Conductor[];
  licencias: Licencia[];
  coches: Coche[];
  /** Ingresos mensuales de los coches, del mes más reciente al más antiguo. */
  ingresos: Ingreso[];
  perfiles: Perfil[];
  /** Últimas 300 entradas, de más reciente a más antigua. */
  historial: HistorialEntrada[];
  refrescar(): Promise<void>;

  // ---- derivados
  contadores: Contadores;
  empresaPorId(id: string | null | undefined): Empresa | undefined;
  conductorPorId(id: string | null | undefined): Conductor | undefined;
  licenciaPorId(id: string | null | undefined): Licencia | undefined;
  cochePorId(id: string | null | undefined): Coche | undefined;
  /** Nombre de la empresa o "—". */
  nombreEmpresa(id: string | null | undefined): string;
  /** Nombre del conductor o "—". */
  nombreConductor(id: string | null | undefined): string;
  cocheDeLicencia(licenciaId: string): Coche | undefined;
  licenciaDeCoche(coche: Coche): Licencia | undefined;
  /** Ciudad de la licencia del coche o "Sin asignar". */
  ciudadDeCoche(coche: Coche): string;
  historialDe(tabla: 'coches' | 'licencias' | 'empresas' | 'conductores', id: string): HistorialEntrada[];

  // ---- cambios. Todas: llaman al backend, refrescan y, si fallan, enseñan un
  // aviso en español y devuelven null / false (nunca lanzan).
  crearEmpresa(input: EmpresaInput): Promise<Empresa | null>;
  actualizarEmpresa(id: string, cambios: EmpresaCambios): Promise<Empresa | null>;
  borrarEmpresa(id: string): Promise<boolean>;

  crearConductor(input: ConductorInput): Promise<Conductor | null>;
  actualizarConductor(id: string, cambios: ConductorCambios): Promise<Conductor | null>;
  borrarConductor(id: string): Promise<boolean>;

  crearLicencia(input: LicenciaInput): Promise<Licencia | null>;
  crearLicencias(inputs: LicenciaInput[]): Promise<Licencia[] | null>;
  actualizarLicencia(id: string, cambios: LicenciaCambios): Promise<Licencia | null>;
  borrarLicencia(id: string): Promise<boolean>;

  crearCoche(input: CocheInput): Promise<Coche | null>;
  actualizarCoche(id: string, cambios: CocheCambios): Promise<Coche | null>;
  borrarCoche(id: string): Promise<boolean>;

  /** Apunta (o sustituye) los ingresos de un coche en un mes. importe null = borrar el apunte. */
  guardarIngreso(cocheId: string, mes: string, importe: number | null, notas?: string | null): Promise<boolean>;
  borrarIngreso(id: string): Promise<boolean>;
  /**
   * Guarda varios cambios de golpe (pantalla "Ingresos del mes"). No enseña avisos:
   * devuelve cuántos se han guardado y cuáles han fallado, para que la pantalla lo cuente.
   */
  guardarIngresos(cambios: CambioIngreso[]): Promise<ResultadoIngresos>;

  /** Asigna la licencia al coche (se la quita a otro si la tenía). null = quitarla. */
  asignarLicencia(cocheId: string, licenciaId: string | null): Promise<boolean>;
  setTrabajando(cocheId: string, trabajando: boolean): Promise<boolean>;

  actualizarPerfil(nombre: string): Promise<boolean>;
  /** Anota que el socio ya ha visto los cambios hechos hasta ahora por los demás. */
  marcarVisto(): Promise<void>;
  /** Solo modo demo: restaura los datos de ejemplo. */
  reiniciarDemo(): Promise<void>;
}

const Contexto = createContext<Store | null>(null);

export function StoreProvider({ children, backend }: { children: ReactNode; backend?: Backend }) {
  const be = useMemo(() => backend ?? obtenerBackend(), [backend]);
  const toast = useToast();

  const [sesion, setSesion] = useState<Sesion | null>(null);
  const [cargandoSesion, setCargandoSesion] = useState(true);
  const [datos, setDatos] = useState<Datos>(DATOS_VACIOS);
  const [listo, setListo] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  const turno = useRef(0);
  const ultimaCarga = useRef(0);
  const sesionRef = useRef<Sesion | null>(null);
  sesionRef.current = sesion;

  // ---- sesión
  useEffect(() => {
    let vivo = true;
    be.getSession()
      .then((s) => {
        if (vivo) setSesion(s);
      })
      .catch(() => undefined)
      .finally(() => {
        if (vivo) setCargandoSesion(false);
      });
    const dejar = be.onAuthChange((s) => {
      if (!vivo) return;
      setSesion((actual) => {
        if (actual?.usuarioId === s?.usuarioId && actual?.nombre === s?.nombre) return actual;
        return s;
      });
    });
    return () => {
      vivo = false;
      dejar();
    };
  }, [be]);

  // ---- carga de datos
  const refrescar = useCallback(async () => {
    if (!sesionRef.current) return;
    const miTurno = ++turno.current;
    try {
      const d = await be.loadAll();
      if (miTurno !== turno.current) return;
      ultimaCarga.current = Date.now();
      setDatos(d);
      setListo(true);
      setErrorCarga(null);
    } catch (e) {
      if (miTurno !== turno.current) return;
      setErrorCarga(mensajeDeError(e));
    }
  }, [be]);

  const usuarioId = sesion?.usuarioId ?? null;
  useEffect(() => {
    if (!usuarioId) {
      turno.current++;
      setDatos(DATOS_VACIOS);
      setListo(false);
      setErrorCarga(null);
      return;
    }
    setCargando(true);
    void refrescar().finally(() => setCargando(false));
    // "último visto" NO se anota aquí: se anota al cerrar el aviso de novedades (marcarVisto)
  }, [usuarioId, be, refrescar]);

  // refrescar al volver a la app (otro socio puede haber cambiado algo)
  useEffect(() => {
    if (!usuarioId) return;
    const alVolver = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - ultimaCarga.current < 3000) return;
      void refrescar();
    };
    window.addEventListener('focus', alVolver);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      window.removeEventListener('focus', alVolver);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [usuarioId, refrescar]);

  // ---- envoltorio de cambios
  const ejecutar = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<{ ok: true; valor: T } | { ok: false }> => {
      try {
        const valor = await fn();
        await refrescar();
        return { ok: true, valor };
      } catch (e) {
        toast.error(mensajeDeError(e));
        void refrescar();
        return { ok: false };
      }
    },
    [refrescar, toast],
  );

  const store = useMemo<Store>(() => {
    const { empresas, conductores, licencias, coches, ingresos, perfiles, historial } = datos;
    const mapaEmpresas = new Map(empresas.map((e) => [e.id, e]));
    const mapaConductores = new Map(conductores.map((c) => [c.id, c]));
    const mapaLicencias = new Map(licencias.map((l) => [l.id, l]));
    const mapaCoches = new Map(coches.map((c) => [c.id, c]));
    const cochePorLicencia = new Map(coches.filter((c) => c.licencia_id).map((c) => [c.licencia_id as string, c]));

    const valor = async <T,>(fn: () => Promise<T>): Promise<T | null> => {
      const r = await ejecutar(fn);
      return r.ok ? r.valor : null;
    };
    const hecho = async (fn: () => Promise<unknown>): Promise<boolean> => (await ejecutar(fn)).ok;

    return {
      modo: be.modo,
      esDemo: be.modo === 'demo',
      sesion,
      cargandoSesion,
      usuariosDemo: be.usuariosDemo(),

      async iniciarSesion(email, password) {
        try {
          const s = await be.signIn(email, password);
          setSesion(s);
          return true;
        } catch (e) {
          toast.error(mensajeDeError(e));
          return false;
        }
      },
      async cerrarSesion() {
        try {
          await be.signOut();
        } catch (e) {
          toast.error(mensajeDeError(e));
        }
        setSesion(null);
      },

      cargando: cargando && !listo,
      listo,
      errorCarga,
      empresas,
      conductores,
      licencias,
      coches,
      ingresos,
      perfiles,
      historial,
      refrescar,

      contadores: calcularContadores(datos),
      empresaPorId: (id) => (id ? mapaEmpresas.get(id) : undefined),
      conductorPorId: (id) => (id ? mapaConductores.get(id) : undefined),
      licenciaPorId: (id) => (id ? mapaLicencias.get(id) : undefined),
      cochePorId: (id) => (id ? mapaCoches.get(id) : undefined),
      nombreEmpresa: (id) => (id ? mapaEmpresas.get(id)?.nombre ?? VACIO : VACIO),
      nombreConductor: (id) => (id ? mapaConductores.get(id)?.nombre ?? VACIO : VACIO),
      cocheDeLicencia: (licenciaId) => cochePorLicencia.get(licenciaId) ?? cocheDeLicenciaRegla(licenciaId, coches),
      licenciaDeCoche: (coche) => (coche.licencia_id ? mapaLicencias.get(coche.licencia_id) : undefined),
      ciudadDeCoche: (coche) => ciudadDeCocheRegla(coche, licencias),
      historialDe: (tabla, id) => historialDeRegla(historial, tabla, id, ingresos),

      crearEmpresa: (input) => valor(() => be.crearEmpresa(input)),
      actualizarEmpresa: (id, cambios) => valor(() => be.actualizarEmpresa(id, cambios)),
      borrarEmpresa: (id) => hecho(() => be.borrarEmpresa(id)),

      crearConductor: (input) => valor(() => be.crearConductor(input)),
      actualizarConductor: (id, cambios) => valor(() => be.actualizarConductor(id, cambios)),
      borrarConductor: (id) => hecho(() => be.borrarConductor(id)),

      crearLicencia: (input) => valor(() => be.crearLicencia(input)),
      crearLicencias: (inputs) => valor(() => be.crearLicencias(inputs)),
      actualizarLicencia: (id, cambios) => valor(() => be.actualizarLicencia(id, cambios)),
      borrarLicencia: (id) => hecho(() => be.borrarLicencia(id)),

      crearCoche: (input) => valor(() => be.crearCoche(input)),
      actualizarCoche: (id, cambios) => valor(() => be.actualizarCoche(id, cambios)),
      borrarCoche: (id) => hecho(() => be.borrarCoche(id)),

      guardarIngreso: (cocheId, mes, importe, notas) => hecho(() => be.guardarIngreso(cocheId, mes, importe, notas)),
      borrarIngreso: (id) => hecho(() => be.borrarIngreso(id)),
      async guardarIngresos(cambios) {
        const resultado: ResultadoIngresos = { guardados: 0, fallidos: [] };
        // cada coche por separado (si uno falla, los demás se guardan igual), de 6 en 6
        // para que guardar el mes entero no tarde en el móvil
        const cola = [...cambios];
        const trabajar = async () => {
          for (let c = cola.shift(); c; c = cola.shift()) {
            try {
              await be.guardarIngreso(c.cocheId, c.mes, c.importe);
              resultado.guardados += 1;
            } catch (e) {
              resultado.fallidos.push({ cocheId: c.cocheId, motivo: mensajeDeError(e) });
            }
          }
        };
        await Promise.all(Array.from({ length: Math.min(6, cola.length) }, trabajar));
        await refrescar();
        return resultado;
      },

      asignarLicencia: (cocheId, licenciaId) => hecho(() => be.asignarLicencia(cocheId, licenciaId)),

      setTrabajando(cocheId, trabajando) {
        // respuesta inmediata en pantalla; si el servidor lo rechaza, el refresco lo deshace
        const coche = mapaCoches.get(cocheId);
        const licencia = coche?.licencia_id ? mapaLicencias.get(coche.licencia_id) : undefined;
        if (coche && (!trabajando || licencia?.estado === 'concedida')) {
          setDatos((d) => ({
            ...d,
            coches: d.coches.map((c) => (c.id === cocheId ? { ...c, trabajando } : c)),
          }));
        }
        return hecho(() => be.setTrabajando(cocheId, trabajando));
      },

      async actualizarPerfil(nombre) {
        const r = await ejecutar(() => be.actualizarPerfil({ nombre }));
        if (r.ok) setSesion((s) => (s ? { ...s, nombre: r.valor.nombre } : s));
        return r.ok;
      },

      async marcarVisto() {
        await be.marcarVisto();
        await refrescar();
      },

      async reiniciarDemo() {
        if (!be.reiniciarDemo) return;
        await be.reiniciarDemo();
        await refrescar();
      },
    };
  }, [be, datos, sesion, cargandoSesion, cargando, listo, errorCarga, refrescar, ejecutar, toast]);

  return <Contexto.Provider value={store}>{children}</Contexto.Provider>;
}

/** Acceso a todo: datos, derivados y cambios. */
export function useStore(): Store {
  const s = useContext(Contexto);
  if (!s) throw new Error('useStore debe usarse dentro de <StoreProvider>');
  return s;
}

/** Sesión actual (null si no se ha entrado). */
export function useSesion(): Sesion | null {
  return useStore().sesion;
}

/** Coche por id (undefined si no existe o aún no se ha cargado). */
export function useCoche(id: string | null | undefined): Coche | undefined {
  return useStore().cochePorId(id);
}

/** Licencia por id (undefined si no existe o aún no se ha cargado). */
export function useLicencia(id: string | null | undefined): Licencia | undefined {
  return useStore().licenciaPorId(id);
}
