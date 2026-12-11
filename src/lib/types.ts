// Tipos de datos compartidos por toda la aplicación (reflejan supabase/schema.sql).

export type EstadoLicencia = 'pedida' | 'concedida' | 'vendida';
export type TipoCoste = 'compra' | 'renting';

export interface Empresa {
  id: string;
  nombre: string;
}

export interface Conductor {
  id: string;
  nombre: string;
  telefono: string | null;
}

export interface Licencia {
  id: string;
  referencia: string;
  ciudad: string;
  empresa_id: string | null;
  estado: EstadoLicencia;
  coste: number | null;
  /** Fechas en ISO (aaaa-mm-dd) */
  fecha_solicitud: string | null;
  fecha_concesion: string | null;
  vencimiento_visado: string | null;
  notas: string | null;
  creado_en: string | null;
  /** Solo en licencias vendidas: por cuánto y cuándo (ISO). En las demás, null. */
  precio_venta: number | null;
  fecha_venta: string | null;
}

export interface Coche {
  id: string;
  /** Siempre en mayúsculas, formato "1234 ABC" */
  matricula: string;
  marca_modelo: string | null;
  empresa_id: string | null;
  propietario: string | null;
  tipo_coste: TipoCoste | null;
  coste: number | null;
  /** Fecha de compra o de inicio del renting (ISO) */
  fecha_inicio: string | null;
  vencimiento_itv: string | null;
  vencimiento_seguro: string | null;
  licencia_id: string | null;
  conductor_id: string | null;
  trabajando: boolean;
  notas: string | null;
  creado_en: string | null;
}

/** Lo que ha ingresado un coche en un mes. */
export interface Ingreso {
  id: string;
  /** null si el coche se borró después: el apunte se conserva. */
  coche_id: string | null;
  /** Matrícula del coche (copia, para seguir sabiendo de quién era si se borra). */
  matricula: string;
  /** Primer día del mes, en ISO (aaaa-mm-01). */
  mes: string;
  importe: number;
  notas: string | null;
  creado_en: string | null;
}

export interface Perfil {
  id: string;
  nombre: string;
  ultimo_visto: string | null;
}

export type AccionHistorial =
  | 'crear'
  | 'editar'
  | 'borrar'
  | 'asignar'
  | 'desasignar'
  | 'trabajando'
  | 'parado'
  | 'concedida'
  | 'pedida'
  | 'vendida'
  | 'venta_anulada';

export type TablaHistorial = 'empresas' | 'licencias' | 'coches' | 'conductores' | 'ingresos';

export interface CambioCampo {
  antes: unknown;
  despues: unknown;
}

export interface HistorialEntrada {
  id: number;
  creado_en: string;
  usuario_id: string | null;
  usuario_nombre: string | null;
  tabla: TablaHistorial | string;
  registro_id: string | null;
  accion: AccionHistorial | string;
  /** Frase en español SIN el nombre del usuario (la interfaz lo antepone). */
  descripcion: string;
  /** En ediciones: { campo: { antes, despues } }. En borrados: la fila borrada. */
  cambios: Record<string, unknown> | null;
}

/** Todo lo que se carga de golpe tras iniciar sesión. */
export interface Datos {
  empresas: Empresa[];
  conductores: Conductor[];
  licencias: Licencia[];
  coches: Coche[];
  /** Ingresos mensuales de los coches. */
  ingresos: Ingreso[];
  perfiles: Perfil[];
  /** Últimas entradas, de más reciente a más antigua. */
  historial: HistorialEntrada[];
}

export interface Sesion {
  usuarioId: string;
  email: string | null;
  nombre: string;
}

// ---- Datos de entrada para crear / editar ----

export interface EmpresaInput {
  nombre: string;
}

export interface ConductorInput {
  nombre: string;
  telefono?: string | null;
}

export interface LicenciaInput {
  referencia: string;
  ciudad: string;
  empresa_id?: string | null;
  estado?: EstadoLicencia;
  coste?: number | null;
  fecha_solicitud?: string | null;
  fecha_concesion?: string | null;
  vencimiento_visado?: string | null;
  notas?: string | null;
  /** Obligatorio (>= 0) cuando el estado es o pasa a ser 'vendida'. */
  precio_venta?: number | null;
  /** Si se vende sin fecha, se pone la de hoy. */
  fecha_venta?: string | null;
}

export interface CocheInput {
  matricula: string;
  marca_modelo?: string | null;
  empresa_id?: string | null;
  propietario?: string | null;
  tipo_coste?: TipoCoste | null;
  coste?: number | null;
  fecha_inicio?: string | null;
  vencimiento_itv?: string | null;
  vencimiento_seguro?: string | null;
  licencia_id?: string | null;
  conductor_id?: string | null;
  trabajando?: boolean;
  notas?: string | null;
}

export type EmpresaCambios = Partial<EmpresaInput>;
export type ConductorCambios = Partial<ConductorInput>;
export type LicenciaCambios = Partial<LicenciaInput>;
export type CocheCambios = Partial<CocheInput>;
