// Contrato ÚNICO de acceso a datos. Las pantallas nunca hablan con Supabase
// directamente: usan el store (src/lib/store.tsx), que usa un Backend.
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

export interface FiltroHistorial {
  /** Máximo de filas (por defecto 300). */
  limite?: number;
  tabla?: string;
  registroId?: string;
}

/** Error con mensaje en español listo para enseñar al usuario. */
export class ErrorApp extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorApp';
  }
}

export interface Backend {
  readonly modo: 'demo' | 'supabase';

  // ---- sesión
  /** En modo demo: email = id del usuario demo y la contraseña se ignora. */
  signIn(email: string, password: string): Promise<Sesion>;
  signOut(): Promise<void>;
  getSession(): Promise<Sesion | null>;
  /** Devuelve la función para dejar de escuchar. */
  onAuthChange(cb: (sesion: Sesion | null) => void): () => void;
  /** Usuarios entre los que elegir en la pantalla de acceso (solo modo demo). */
  usuariosDemo(): Perfil[];

  // ---- lectura
  loadAll(): Promise<Datos>;
  listarHistorial(filtro?: FiltroHistorial): Promise<HistorialEntrada[]>;

  // ---- perfil
  getPerfil(): Promise<Perfil | null>;
  actualizarPerfil(cambios: { nombre?: string }): Promise<Perfil>;
  /** Anota "último visto = ahora" en el perfil propio. No lanza errores. */
  marcarVisto(): Promise<void>;

  // ---- empresas
  crearEmpresa(input: EmpresaInput): Promise<Empresa>;
  actualizarEmpresa(id: string, cambios: EmpresaCambios): Promise<Empresa>;
  borrarEmpresa(id: string): Promise<void>;

  // ---- conductores
  crearConductor(input: ConductorInput): Promise<Conductor>;
  actualizarConductor(id: string, cambios: ConductorCambios): Promise<Conductor>;
  borrarConductor(id: string): Promise<void>;

  // ---- licencias
  crearLicencia(input: LicenciaInput): Promise<Licencia>;
  /** Alta de varias a la vez (todas o ninguna). */
  crearLicencias(inputs: LicenciaInput[]): Promise<Licencia[]>;
  actualizarLicencia(id: string, cambios: LicenciaCambios): Promise<Licencia>;
  borrarLicencia(id: string): Promise<void>;

  // ---- coches
  crearCoche(input: CocheInput): Promise<Coche>;
  actualizarCoche(id: string, cambios: CocheCambios): Promise<Coche>;
  borrarCoche(id: string): Promise<void>;

  // ---- ingresos
  /**
   * Apunta lo que ha ingresado un coche en un mes (`mes` = "aaaa-mm" o "aaaa-mm-01").
   * Si ya había un apunte de ese coche y mes, lo sustituye. Con `importe` null lo borra.
   * `notas` sin indicar (undefined) conserva las que hubiera.
   * Devuelve el apunte guardado, o null si se ha borrado (o no había nada que borrar).
   */
  guardarIngreso(cocheId: string, mes: string, importe: number | null, notas?: string | null): Promise<Ingreso | null>;
  borrarIngreso(id: string): Promise<void>;

  // ---- operaciones
  /** Asigna la licencia al coche (quitándosela a otro si la tenía). null = quitarla. */
  asignarLicencia(cocheId: string, licenciaId: string | null): Promise<void>;
  setTrabajando(cocheId: string, trabajando: boolean): Promise<void>;

  /** Solo modo demo: vuelve a los datos iniciales. */
  reiniciarDemo?(): Promise<void>;
}

/** Convierte cualquier error en un mensaje en español. */
export function mensajeDeError(e: unknown): string {
  if (e instanceof ErrorApp) return e.message;
  if (e instanceof Error) {
    if (/failed to fetch|networkerror|load failed|network request failed/i.test(e.message)) {
      return 'No hay conexión. Comprueba internet e inténtalo de nuevo.';
    }
    return e.message || 'Ha ocurrido un error inesperado.';
  }
  return 'Ha ocurrido un error inesperado.';
}
