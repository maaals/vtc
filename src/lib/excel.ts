// Importar y exportar con Excel: TODA la lógica pura (sin React y sin la librería
// de Excel). Aquí se decide qué columnas hay, cómo se lee cada celda, qué filas
// valen, qué se va a añadir (el "plan") y qué filas lleva cada hoja exportada.
// Leer y escribir el archivo .xlsx de verdad lo hace src/components/datos/libroExcel.ts.
import { compararTexto, formatFecha, hoyISO, normalizarBusqueda, normalizarMatricula, parseEuros, parseFecha } from './formato';
import {
  ciudadDeCoche,
  cocheDeLicencia,
  estadoCoche,
  estadoLicencia,
  normalizarReferencia,
  ordenCoches,
  ordenLicencias,
  validarCoche,
  validarLicencia,
} from './reglas';
import type {
  Coche,
  CocheInput,
  Conductor,
  ConductorInput,
  Empresa,
  EmpresaInput,
  EstadoLicencia,
  HistorialEntrada,
  Ingreso,
  Licencia,
  LicenciaInput,
  TipoCoste,
} from './types';

// =====================================================================
// 1. Modelo de hojas
// =====================================================================

/** Valor de una celda tal como la entrega el lector de Excel. */
export type Celda = string | number | boolean | Date | null | undefined;

/** Hoja leída de un archivo: nombre y filas (la primera fila es la 1 de Excel). */
export interface HojaCruda {
  nombre: string;
  filas: Celda[][];
}

/** 'mes' = una fecha que se enseña solo como mes y año (hoja Ingresos). */
export type TipoColumna = 'texto' | 'importe' | 'fecha' | 'fechaHora' | 'mes';

/** Valor de una celda que se va a escribir. Las fechas son Date en UTC. */
export type ValorExcel = string | number | Date | null;

export interface ColumnaExcel {
  titulo: string;
  /** Ancho en caracteres */
  ancho: number;
  tipo: TipoColumna;
}

/** Hoja lista para escribir: títulos + filas (+ líneas de texto antes de los títulos). */
export interface HojaExcel {
  nombre: string;
  columnas: ColumnaExcel[];
  filas: ValorExcel[][];
  /** Líneas de explicación que van ANTES de la fila de títulos (hoja Instrucciones). */
  notas?: string[];
}

export type ClaveCoche =
  | 'matricula'
  | 'marca_modelo'
  | 'empresa'
  | 'propietario'
  | 'tipo_coste'
  | 'coste'
  | 'fecha_inicio'
  | 'vencimiento_itv'
  | 'vencimiento_seguro'
  | 'licencia'
  | 'conductor'
  | 'trabajando'
  | 'notas';

export type ClaveLicencia =
  | 'referencia'
  | 'ciudad'
  | 'empresa'
  | 'estado'
  | 'coste'
  | 'fecha_solicitud'
  | 'fecha_concesion'
  | 'vencimiento_visado'
  | 'precio_venta'
  | 'fecha_venta'
  | 'notas';

export interface ColumnaDef<K extends string> {
  clave: K;
  /** Título exacto en la plantilla y en la exportación */
  titulo: string;
  /** Nombre corto para los mensajes ("Tipo de coste") */
  nombre: string;
  tipo: TipoColumna;
  ancho: number;
  obligatoria?: boolean;
  /** Otros títulos que también se aceptan (ya normalizados: minúsculas y sin tildes) */
  alias: string[];
  /** Explicación para la hoja Instrucciones */
  ayuda: string;
}

const AYUDA_FECHA = 'Fecha como dd/mm/aaaa (por ejemplo 03/07/2026). Puede quedar vacía.';
const AYUDA_EMPRESA = 'Nombre de la empresa. Si todavía no existe en la aplicación, se crea al importar. Puede quedar vacía.';

export const COLUMNAS_COCHES: ColumnaDef<ClaveCoche>[] = [
  {
    clave: 'matricula',
    titulo: 'Matrícula*',
    nombre: 'Matrícula',
    tipo: 'texto',
    ancho: 14,
    obligatoria: true,
    alias: ['matricula coche', 'matricula del coche', 'placa'],
    ayuda: 'Matrícula del coche: 4 números y 3 letras (1234 ABC). No puede repetirse.',
  },
  {
    clave: 'marca_modelo',
    titulo: 'Marca y modelo',
    nombre: 'Marca y modelo',
    tipo: 'texto',
    ancho: 24,
    alias: ['marca modelo', 'modelo', 'marca', 'vehiculo'],
    ayuda: 'Por ejemplo "Toyota Corolla". Puede quedar vacío.',
  },
  {
    clave: 'empresa',
    titulo: 'Empresa',
    nombre: 'Empresa',
    tipo: 'texto',
    ancho: 24,
    alias: ['sociedad'],
    ayuda: AYUDA_EMPRESA,
  },
  {
    clave: 'propietario',
    titulo: 'Propietario',
    nombre: 'Propietario',
    tipo: 'texto',
    ancho: 22,
    alias: ['titular', 'dueno'],
    ayuda: 'Nombre del propietario del coche. Puede quedar vacío.',
  },
  {
    clave: 'tipo_coste',
    titulo: 'Tipo de coste (compra/renting)',
    nombre: 'Tipo de coste',
    tipo: 'texto',
    ancho: 28,
    alias: ['tipo coste', 'tipo', 'compra o renting', 'compra renting'],
    ayuda: 'Escribe "compra" o "renting". Puede quedar vacío.',
  },
  {
    clave: 'coste',
    titulo: 'Coste',
    nombre: 'Coste',
    tipo: 'importe',
    ancho: 12,
    alias: ['importe', 'precio', 'cuota', 'coste euros'],
    ayuda: 'Importe en euros, solo el número (18500 o 450,50): precio de compra o cuota mensual del renting. Puede quedar vacío.',
  },
  {
    clave: 'fecha_inicio',
    titulo: 'Fecha de inicio',
    nombre: 'Fecha de inicio',
    tipo: 'fecha',
    ancho: 15,
    alias: ['fecha inicio', 'inicio', 'fecha de compra', 'fecha compra', 'inicio del renting', 'inicio renting'],
    ayuda: `Fecha de compra o de inicio del renting. ${AYUDA_FECHA}`,
  },
  {
    clave: 'vencimiento_itv',
    titulo: 'Vencimiento ITV',
    nombre: 'Vencimiento ITV',
    tipo: 'fecha',
    ancho: 16,
    alias: ['itv', 'vencimiento de la itv', 'proxima itv', 'fecha itv'],
    ayuda: AYUDA_FECHA,
  },
  {
    clave: 'vencimiento_seguro',
    titulo: 'Vencimiento seguro',
    nombre: 'Vencimiento seguro',
    tipo: 'fecha',
    ancho: 18,
    alias: ['seguro', 'vencimiento del seguro', 'fecha seguro'],
    ayuda: AYUDA_FECHA,
  },
  {
    clave: 'licencia',
    titulo: 'Licencia (referencia)',
    nombre: 'Licencia',
    tipo: 'texto',
    ancho: 20,
    alias: ['referencia licencia', 'referencia de la licencia', 'licencia vtc', 'licencia asignada'],
    ayuda:
      'Referencia de la licencia asignada al coche (por ejemplo BIO-03). Tiene que existir en la aplicación o estar en la hoja Licencias de este archivo, y no puede estar en otro coche. Puede quedar vacía.',
  },
  {
    clave: 'conductor',
    titulo: 'Conductor',
    nombre: 'Conductor',
    tipo: 'texto',
    ancho: 22,
    alias: ['chofer'],
    ayuda: 'Nombre del conductor. Si todavía no existe en la aplicación, se crea al importar. Un conductor solo puede estar en un coche. Puede quedar vacío.',
  },
  {
    clave: 'trabajando',
    titulo: 'Trabajando (sí/no)',
    nombre: 'Trabajando',
    tipo: 'texto',
    ancho: 18,
    alias: ['trabaja', 'en activo', 'activo'],
    ayuda: 'Escribe "sí" o "no" (vacío = no). Solo puede ser "sí" si el coche tiene una licencia concedida.',
  },
  {
    clave: 'notas',
    titulo: 'Notas',
    nombre: 'Notas',
    tipo: 'texto',
    ancho: 40,
    alias: ['nota', 'observaciones', 'comentarios'],
    ayuda: 'Texto libre. Puede quedar vacío.',
  },
];

export const COLUMNAS_LICENCIAS: ColumnaDef<ClaveLicencia>[] = [
  {
    clave: 'referencia',
    titulo: 'Referencia*',
    nombre: 'Referencia',
    tipo: 'texto',
    ancho: 16,
    obligatoria: true,
    alias: ['ref', 'licencia', 'referencia licencia', 'referencia de la licencia', 'numero de licencia', 'n licencia'],
    ayuda: 'Referencia de la licencia (por ejemplo BIO-03). No puede repetirse.',
  },
  {
    clave: 'ciudad',
    titulo: 'Ciudad*',
    nombre: 'Ciudad',
    tipo: 'texto',
    ancho: 18,
    obligatoria: true,
    alias: ['provincia', 'localidad', 'municipio'],
    ayuda: 'Ciudad de la licencia (por ejemplo Bilbao). Es también la ciudad del coche que la tenga asignada.',
  },
  {
    clave: 'empresa',
    titulo: 'Empresa',
    nombre: 'Empresa',
    tipo: 'texto',
    ancho: 24,
    alias: ['sociedad'],
    ayuda: AYUDA_EMPRESA,
  },
  {
    clave: 'estado',
    titulo: 'Estado (pedida/concedida/vendida)',
    nombre: 'Estado',
    tipo: 'texto',
    ancho: 30,
    alias: ['situacion'],
    ayuda:
      'Escribe "pedida", "concedida" o "vendida". Si se deja vacío: "vendida" cuando hay precio o fecha de venta; si no, "concedida" cuando hay fecha de concesión y "pedida" cuando no.',
  },
  {
    clave: 'coste',
    titulo: 'Coste',
    nombre: 'Coste',
    tipo: 'importe',
    ancho: 12,
    alias: ['importe', 'precio', 'coste euros', 'coste de adquisicion', 'coste adquisicion', 'precio de compra'],
    ayuda: 'Coste de adquisición de la licencia, en euros, solo el número (1500 o 1250,50). Puede quedar vacío.',
  },
  {
    clave: 'fecha_solicitud',
    titulo: 'Fecha de solicitud',
    nombre: 'Fecha de solicitud',
    tipo: 'fecha',
    ancho: 17,
    alias: ['fecha solicitud', 'solicitud'],
    ayuda: AYUDA_FECHA,
  },
  {
    clave: 'fecha_concesion',
    titulo: 'Fecha de concesión',
    nombre: 'Fecha de concesión',
    tipo: 'fecha',
    ancho: 18,
    alias: ['fecha concesion', 'concesion'],
    ayuda: `No puede ser anterior a la fecha de solicitud. ${AYUDA_FECHA}`,
  },
  {
    clave: 'vencimiento_visado',
    titulo: 'Vencimiento del visado',
    nombre: 'Vencimiento del visado',
    tipo: 'fecha',
    ancho: 21,
    alias: ['vencimiento visado', 'visado', 'fecha visado'],
    ayuda: AYUDA_FECHA,
  },
  {
    clave: 'precio_venta',
    titulo: 'Precio de venta',
    nombre: 'Precio de venta',
    tipo: 'importe',
    ancho: 16,
    alias: ['precio venta', 'venta', 'importe de venta', 'importe venta'],
    ayuda:
      'Solo para licencias vendidas (es obligatorio en ellas): por cuánto se vendió, en euros, solo el número. En las demás se deja vacío.',
  },
  {
    clave: 'fecha_venta',
    titulo: 'Fecha de venta',
    nombre: 'Fecha de venta',
    tipo: 'fecha',
    ancho: 15,
    alias: ['fecha venta'],
    ayuda: `Solo para licencias vendidas. Si se deja vacía se pone la fecha del día en que se importa. ${AYUDA_FECHA}`,
  },
  {
    clave: 'notas',
    titulo: 'Notas',
    nombre: 'Notas',
    tipo: 'texto',
    ancho: 40,
    alias: ['nota', 'observaciones', 'comentarios'],
    ayuda: 'Texto libre. Puede quedar vacío.',
  },
];

/** Columnas calculadas que añade la exportación al final (al importar se ignoran). */
export const CALCULADAS_COCHES: ColumnaExcel[] = [
  { titulo: 'Ciudad', ancho: 18, tipo: 'texto' },
  { titulo: 'Estado', ancho: 14, tipo: 'texto' },
];

export const CALCULADAS_LICENCIAS: ColumnaExcel[] = [
  { titulo: 'Estado visible', ancho: 16, tipo: 'texto' },
  { titulo: 'Coche asignado', ancho: 16, tipo: 'texto' },
];

export const HOJA_COCHES = 'Coches';
export const HOJA_LICENCIAS = 'Licencias';
export type NombreHoja = typeof HOJA_COCHES | typeof HOJA_LICENCIAS;

// =====================================================================
// 2. Textos y cabeceras
// =====================================================================

const DIACRITICOS = /[̀-ͯ]/g;

function sinTildes(texto: string): string {
  return texto.normalize('NFD').replace(DIACRITICOS, '').toLowerCase();
}

/** Espacios raros fuera y espacios dobles a uno: "  Auro   S.L. " -> "Auro S.L." */
function limpiarEspacios(texto: string): string {
  return texto.replace(/\s+/g, ' ').trim();
}

/**
 * Título de columna (o nombre de hoja) para comparar: sin mayúsculas, tildes,
 * asteriscos, paréntesis ni espacios de más.
 * "  Tipo de  COSTE (compra/renting) " -> "tipo de coste"; "Matrícula*" -> "matricula".
 */
export function normalizarCabecera(valor: Celda): string {
  if (valor === null || valor === undefined || valor instanceof Date) return '';
  return sinTildes(String(valor))
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function mapaDeTitulos<K extends string>(defs: ColumnaDef<K>[]): Map<string, K> {
  const mapa = new Map<string, K>();
  for (const d of defs) {
    for (const t of [d.titulo, d.nombre, ...d.alias]) {
      const n = normalizarCabecera(t);
      if (n && !mapa.has(n)) mapa.set(n, d.clave);
    }
  }
  return mapa;
}

export interface CabeceraLocalizada<K extends string> {
  /** Índice (desde 0) de la fila de títulos */
  indice: number;
  /** Columna (desde 0) de cada campo reconocido */
  columnas: Map<K, number>;
  /** Títulos que no se reconocen (se ignoran) */
  desconocidas: string[];
}

/**
 * Busca la fila de títulos: la primera (entre las 15 primeras) que contiene la
 * columna obligatoria. Así no molesta que haya un rótulo encima de la tabla.
 */
export function localizarCabecera<K extends string>(
  filas: Celda[][],
  defs: ColumnaDef<K>[],
  claveObligatoria: K,
  ignoradas: string[] = [],
): CabeceraLocalizada<K> | null {
  const titulos = mapaDeTitulos(defs);
  const seIgnoran = new Set(ignoradas.map((t) => normalizarCabecera(t)));
  const limite = Math.min(filas.length, 15);
  for (let i = 0; i < limite; i++) {
    const fila = filas[i] ?? [];
    const columnas = new Map<K, number>();
    const desconocidas: string[] = [];
    fila.forEach((celda, j) => {
      const n = normalizarCabecera(celda);
      if (!n) return;
      const clave = titulos.get(n);
      if (clave === undefined) {
        if (!seIgnoran.has(n)) desconocidas.push(limpiarEspacios(String(celda)));
      } else if (!columnas.has(clave)) {
        columnas.set(clave, j);
      }
    });
    if (columnas.has(claveObligatoria)) return { indice: i, columnas, desconocidas };
  }
  return null;
}

// =====================================================================
// 3. Lectura de celdas
// =====================================================================

export type Lectura<T> = { ok: true; valor: T } | { ok: false; motivo: string };

const bien = <T,>(valor: T): Lectura<T> => ({ ok: true, valor });
const mal = <T,>(motivo: string): Lectura<T> => ({ ok: false, motivo });

export function celdaVacia(celda: Celda): boolean {
  return celda === null || celda === undefined || (typeof celda === 'string' && celda.trim() === '');
}

/** "2026-07-03" -> Date en UTC (lo que espera Excel). Vacío o inválido -> null. */
export function fechaADate(iso: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

/** Date leída de Excel (UTC) -> "2026-07-03". Inválida -> null. */
export function dateAISO(fecha: Date): string | null {
  if (Number.isNaN(fecha.getTime())) return null;
  const a = fecha.getUTCFullYear();
  if (a < 1900 || a > 2200) return null;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${a}-${p(fecha.getUTCMonth() + 1)}-${p(fecha.getUTCDate())}`;
}

/**
 * Timestamp ISO -> Date cuyos campos UTC son la hora LOCAL del dispositivo, para
 * que Excel enseñe la misma hora que la aplicación. Inválido -> null.
 */
export function fechaHoraADate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()));
}

/** Texto de una celda (recortado) o null si está vacía. Los números y fechas se pasan a texto. */
export function leerTexto(celda: Celda): string | null {
  if (celda === null || celda === undefined) return null;
  if (celda instanceof Date) {
    const iso = dateAISO(celda);
    return iso ? formatFecha(iso) : null;
  }
  if (typeof celda === 'boolean') return celda ? 'sí' : 'no';
  if (typeof celda === 'number') return Number.isFinite(celda) ? String(celda) : null;
  const t = celda.replace(/ /g, ' ').trim();
  return t === '' ? null : t;
}

/** Como leerTexto pero dejando un solo espacio entre palabras (nombres, ciudades...). */
function leerNombre(celda: Celda): string | null {
  const t = leerTexto(celda);
  return t === null ? null : limpiarEspacios(t);
}

/** Texto corto de una celda para citarlo en un mensaje de error. */
function cita(celda: Celda): string {
  const t = leerTexto(celda) ?? '';
  return `«${t.length > 30 ? `${t.slice(0, 30)}…` : t}»`;
}

const DIA_MS = 86_400_000;
/** Día 0 de Excel (30/12/1899) en milisegundos UTC. */
const EPOCA_EXCEL = Date.UTC(1899, 11, 30);

/**
 * Fecha de una celda -> ISO "aaaa-mm-dd". Acepta fechas de Excel, textos
 * dd/mm/aaaa, d/m/aa, d-m-aaaa, aaaa-mm-dd (con o sin hora) y el número de
 * serie de Excel (cuando la celda perdió el formato de fecha).
 */
export function leerFecha(celda: Celda): Lectura<string | null> {
  if (celdaVacia(celda)) return bien(null);
  const error = mal<string | null>(`no se entiende la fecha ${cita(celda)} (usa dd/mm/aaaa)`);
  if (celda instanceof Date) {
    const iso = dateAISO(celda);
    return iso ? bien(iso) : mal('la fecha no es válida (usa dd/mm/aaaa)');
  }
  if (typeof celda === 'number') {
    // 10000 = año 1927; 80000 = año 2119
    if (!Number.isFinite(celda) || celda < 10000 || celda > 80000) return error;
    const iso = dateAISO(new Date(EPOCA_EXCEL + Math.floor(celda) * DIA_MS));
    return iso ? bien(iso) : error;
  }
  if (typeof celda !== 'string') return error;
  let t = celda.trim();
  // "03/07/2026 0:00:00" o "2026-07-03T00:00:00Z": fuera la hora
  const conHora = /^(\S+)[T\s]+\d{1,2}:\d{2}/.exec(t);
  if (conHora) t = conHora[1];
  const alReves = /^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/.exec(t);
  if (alReves) t = `${alReves[1]}-${alReves[2].padStart(2, '0')}-${alReves[3].padStart(2, '0')}`;
  const iso = parseFecha(t);
  return iso ? bien(iso) : error;
}

/**
 * Importe de una celda -> número con dos decimales. Acepta números y textos como
 * "1.234,50", "1234,5", "1234.5 €", "1,234.50" o "1 234 euros".
 */
export function leerImporte(celda: Celda): Lectura<number | null> {
  if (celdaVacia(celda)) return bien(null);
  const error = mal<number | null>(`no se entiende el importe ${cita(celda)} (escribe solo el número, por ejemplo 1250,50)`);
  const negativo = mal<number | null>('el importe no puede ser negativo');
  if (typeof celda === 'number') {
    if (!Number.isFinite(celda)) return error;
    if (celda < 0) return negativo;
    return bien(Math.round(celda * 100) / 100);
  }
  if (typeof celda !== 'string') return error;
  let t = celda
    .replace(/[\s  ]/g, '')
    .replace(/€|euros?|eur/gi, '');
  if (t === '') return bien(null);
  if (/^-\d/.test(t)) return negativo;
  // formato inglés "1,234.50": las comas son los miles
  if (t.includes(',') && t.lastIndexOf('.') > t.lastIndexOf(',')) t = t.replace(/,/g, '');
  const n = parseEuros(t);
  return n === null ? error : bien(n);
}

const VALORES_SI = new Set(['si', 's', 'x', '1', 'true', 'verdadero', 'yes', 'y', 'trabajando']);
const VALORES_NO = new Set(['no', 'n', '0', 'false', 'falso', '-', 'parado']);

/** sí / si / s / x / 1 / true -> true; no / n / 0 / false / vacío -> false. */
export function leerSiNo(celda: Celda): Lectura<boolean> {
  if (celdaVacia(celda)) return bien(false);
  if (typeof celda === 'boolean') return bien(celda);
  if (typeof celda === 'number') {
    if (celda === 1) return bien(true);
    if (celda === 0) return bien(false);
  }
  if (typeof celda === 'string') {
    const t = sinTildes(celda).trim().replace(/\.$/, '');
    if (VALORES_SI.has(t)) return bien(true);
    if (VALORES_NO.has(t)) return bien(false);
  }
  return mal(`no se entiende ${cita(celda)} (usa sí o no)`);
}

const ESTADOS: Record<string, EstadoLicencia> = {
  pedida: 'pedida',
  pedido: 'pedida',
  solicitada: 'pedida',
  pendiente: 'pedida',
  concedida: 'concedida',
  concedido: 'concedida',
  obtenida: 'concedida',
  vendida: 'vendida',
  vendido: 'vendida',
};

/** "Pedida" / "CONCEDIDA" / "vendida" -> estado. Vacío -> null (se decide después). */
export function leerEstado(celda: Celda): Lectura<EstadoLicencia | null> {
  if (celdaVacia(celda)) return bien(null);
  const estado = typeof celda === 'string' ? ESTADOS[sinTildes(celda).trim()] : undefined;
  return estado ? bien(estado) : mal(`estado desconocido ${cita(celda)} (usa pedida, concedida o vendida)`);
}

const TIPOS_COSTE: Record<string, TipoCoste> = {
  compra: 'compra',
  comprado: 'compra',
  propiedad: 'compra',
  renting: 'renting',
  alquiler: 'renting',
};

/** "Compra" / "RENTING" -> tipo de coste. Vacío -> null. */
export function leerTipoCoste(celda: Celda): Lectura<TipoCoste | null> {
  if (celdaVacia(celda)) return bien(null);
  const tipo = typeof celda === 'string' ? TIPOS_COSTE[sinTildes(celda).trim()] : undefined;
  return tipo ? bien(tipo) : mal(`valor desconocido ${cita(celda)} (usa compra o renting)`);
}

// =====================================================================
// 4. Plantilla
// =====================================================================

export const NOMBRE_PLANTILLA = 'plantilla-vtc.xlsx';
export const HOJA_INSTRUCCIONES = 'Instrucciones';

const NOTA_EJEMPLO = 'Fila de ejemplo: bórrala o escribe encima';

/** Fila de ejemplo de la hoja Coches. La matrícula 1234 ABC no puede existir (las reales no llevan vocales). */
export const EJEMPLO_COCHE: Record<ClaveCoche, ValorExcel> = {
  matricula: '1234 ABC',
  marca_modelo: 'Toyota Corolla',
  empresa: 'Mi Empresa S.L.',
  propietario: 'Nombre del propietario',
  tipo_coste: 'renting',
  coste: 450.5,
  fecha_inicio: fechaADate('2026-01-15'),
  vencimiento_itv: fechaADate('2027-01-15'),
  vencimiento_seguro: fechaADate('2026-12-31'),
  licencia: 'EJEMPLO-01',
  conductor: 'Nombre del conductor',
  trabajando: 'no',
  notas: NOTA_EJEMPLO,
};

export const EJEMPLO_LICENCIA: Record<ClaveLicencia, ValorExcel> = {
  referencia: 'EJEMPLO-01',
  ciudad: 'Bilbao',
  empresa: 'Mi Empresa S.L.',
  estado: 'concedida',
  coste: 1500,
  fecha_solicitud: fechaADate('2025-03-10'),
  fecha_concesion: fechaADate('2025-09-22'),
  vencimiento_visado: fechaADate('2027-09-22'),
  precio_venta: null,
  fecha_venta: null,
  notas: NOTA_EJEMPLO,
};

function columnasDe<K extends string>(defs: ColumnaDef<K>[]): ColumnaExcel[] {
  return defs.map((d) => ({ titulo: d.titulo, ancho: d.ancho, tipo: d.tipo }));
}

const NOTAS_INSTRUCCIONES = [
  'CÓMO RELLENAR ESTA PLANTILLA',
  '1. Rellena la hoja "Coches", la hoja "Licencias" o las dos: una fila por cada coche o licencia.',
  '2. No cambies los títulos de la primera fila. Las columnas con asterisco (*) son obligatorias; las demás pueden quedar vacías.',
  '3. Fechas: dd/mm/aaaa (por ejemplo 03/07/2026).',
  '4. Importes: en euros, solo el número (por ejemplo 1250,50).',
  '5. La fila de ejemplo de cada hoja se ignora si la dejas tal cual. Puedes borrarla o escribir encima.',
  '6. Al importar solo se AÑADEN coches y licencias nuevos. Nunca se cambia ni se borra lo que ya hay en la aplicación: las matrículas y referencias que ya existan se omiten.',
  '7. Antes de añadir nada, la aplicación enseña un resumen con lo que se va a importar y las filas con errores.',
  '8. Licencias vendidas: estado "vendida" y su precio de venta. Una licencia vendida no puede tener coche: si un coche de la hoja "Coches" la lleva, el coche se importa sin licencia.',
  '9. Los ingresos mensuales de los coches no se importan desde Excel: se apuntan en la aplicación (Más > Ingresos del mes).',
];

/** Las tres hojas de la plantilla: Coches, Licencias (con una fila de ejemplo) e Instrucciones. */
export function hojasPlantilla(): HojaExcel[] {
  const instrucciones: ValorExcel[][] = [
    ...COLUMNAS_COCHES.map((d) => [HOJA_COCHES, d.titulo, d.obligatoria ? 'Sí' : 'No', d.ayuda]),
    ...COLUMNAS_LICENCIAS.map((d) => [HOJA_LICENCIAS, d.titulo, d.obligatoria ? 'Sí' : 'No', d.ayuda]),
  ];
  return [
    {
      nombre: HOJA_COCHES,
      columnas: columnasDe(COLUMNAS_COCHES),
      filas: [COLUMNAS_COCHES.map((d) => EJEMPLO_COCHE[d.clave])],
    },
    {
      nombre: HOJA_LICENCIAS,
      columnas: columnasDe(COLUMNAS_LICENCIAS),
      filas: [COLUMNAS_LICENCIAS.map((d) => EJEMPLO_LICENCIA[d.clave])],
    },
    {
      nombre: HOJA_INSTRUCCIONES,
      notas: NOTAS_INSTRUCCIONES,
      columnas: [
        { titulo: 'Hoja', ancho: 12, tipo: 'texto' },
        { titulo: 'Columna', ancho: 30, tipo: 'texto' },
        { titulo: '¿Obligatoria?', ancho: 14, tipo: 'texto' },
        { titulo: 'Qué poner', ancho: 110, tipo: 'texto' },
      ],
      filas: instrucciones,
    },
  ];
}

/** Las filas tal como quedan escritas en el archivo: notas, línea en blanco, títulos y datos. */
export function hojaExcelACruda(hoja: HojaExcel): HojaCruda {
  const filas: Celda[][] = [];
  if (hoja.notas?.length) {
    for (const nota of hoja.notas) filas.push([nota]);
    filas.push([]);
  }
  filas.push(hoja.columnas.map((c) => c.titulo));
  for (const f of hoja.filas) filas.push([...f]);
  return { nombre: hoja.nombre, filas };
}

// =====================================================================
// 5. Lectura del libro
// =====================================================================

export interface FilaLeida<K extends string> {
  /** Número de fila en Excel (la primera es la 1) */
  fila: number;
  celdas: Partial<Record<K, Celda>>;
}

export interface HojaLeida<K extends string> {
  /** false si el archivo no tiene esa hoja */
  encontrada: boolean;
  /** Nombre real de la hoja en el archivo */
  nombre: string | null;
  filas: FilaLeida<K>[];
  /** Motivo por el que no se ha podido leer la hoja (faltan títulos...) */
  problema: string | null;
  /** Títulos de columna que no se reconocen y se ignoran */
  columnasIgnoradas: string[];
  /** Filas de ejemplo de la plantilla que se han saltado */
  filasEjemplo: number;
}

export interface LibroLeido {
  coches: HojaLeida<ClaveCoche>;
  licencias: HojaLeida<ClaveLicencia>;
}

const NOMBRES_HOJA_COCHES = ['coches', 'coche', 'vehiculos'];
const NOMBRES_HOJA_LICENCIAS = ['licencias', 'licencia'];
const NOMBRES_OTRAS_HOJAS = ['instrucciones', 'conductores', 'empresas', 'historial', 'ingresos'];

function hojaNoEncontrada<K extends string>(): HojaLeida<K> {
  return { encontrada: false, nombre: null, filas: [], problema: null, columnasIgnoradas: [], filasEjemplo: 0 };
}

/** Valor de una celda reducido a algo comparable según el tipo de la columna. */
function canonico(celda: Celda, tipo: TipoColumna): string {
  if (celdaVacia(celda)) return '';
  if (tipo === 'fecha' || tipo === 'fechaHora' || tipo === 'mes') {
    const f = leerFecha(celda);
    return f.ok ? f.valor ?? '' : `?${leerTexto(celda) ?? ''}`;
  }
  if (tipo === 'importe') {
    const n = leerImporte(celda);
    return n.ok ? String(n.valor ?? '') : `?${leerTexto(celda) ?? ''}`;
  }
  return limpiarEspacios(sinTildes(leerTexto(celda) ?? ''));
}

function esFilaDeEjemplo<K extends string>(
  celdas: Partial<Record<K, Celda>>,
  defs: ColumnaDef<K>[],
  ejemplo: Record<K, ValorExcel>,
  columnas: Map<K, number>,
): boolean {
  return defs.every((d) => !columnas.has(d.clave) || canonico(celdas[d.clave], d.tipo) === canonico(ejemplo[d.clave], d.tipo));
}

function leerHoja<K extends string>(
  hoja: HojaCruda,
  defs: ColumnaDef<K>[],
  ejemplo: Record<K, ValorExcel>,
  calculadas: ColumnaExcel[],
): HojaLeida<K> {
  const resultado: HojaLeida<K> = {
    encontrada: true,
    nombre: hoja.nombre,
    filas: [],
    problema: null,
    columnasIgnoradas: [],
    filasEjemplo: 0,
  };
  const obligatorias = defs.filter((d) => d.obligatoria);
  const cabecera = localizarCabecera(
    hoja.filas,
    defs,
    obligatorias[0].clave,
    calculadas.map((c) => c.titulo),
  );
  if (!cabecera) {
    const vacia = hoja.filas.every((f) => (f ?? []).every(celdaVacia));
    if (!vacia) {
      resultado.problema = `En la hoja «${hoja.nombre}» no se encuentra la columna «${obligatorias[0].nombre}». Deja en la primera fila los títulos de la plantilla.`;
    }
    return resultado;
  }
  const falta = obligatorias.find((d) => !cabecera.columnas.has(d.clave));
  if (falta) {
    resultado.problema = `En la hoja «${hoja.nombre}» falta la columna «${falta.nombre}», que es obligatoria.`;
    return resultado;
  }
  resultado.columnasIgnoradas = cabecera.desconocidas;

  for (let i = cabecera.indice + 1; i < hoja.filas.length; i++) {
    const cruda = hoja.filas[i] ?? [];
    const celdas: Partial<Record<K, Celda>> = {};
    let hayAlgo = false;
    for (const [clave, columna] of cabecera.columnas) {
      const celda = cruda[columna];
      if (celdaVacia(celda)) continue;
      celdas[clave] = celda;
      hayAlgo = true;
    }
    if (!hayAlgo) continue; // fila vacía
    if (esFilaDeEjemplo(celdas, defs, ejemplo, cabecera.columnas)) {
      resultado.filasEjemplo += 1;
      continue;
    }
    resultado.filas.push({ fila: i + 1, celdas });
  }
  return resultado;
}

/**
 * Localiza las hojas Coches y Licencias (por nombre; si no, por sus títulos) y
 * separa las filas con datos. Cualquiera de las dos puede faltar.
 */
export function leerLibro(hojas: HojaCruda[]): LibroLeido {
  const porNombre = (nombres: string[]) => hojas.find((h) => nombres.includes(normalizarCabecera(h.nombre)));
  let hojaCoches = porNombre(NOMBRES_HOJA_COCHES);
  let hojaLicencias = porNombre(NOMBRES_HOJA_LICENCIAS);

  // Si no se llaman así (p. ej. "Hoja1"), se reconocen por los títulos de sus columnas.
  const candidatas = () =>
    hojas.filter(
      (h) => h !== hojaCoches && h !== hojaLicencias && !NOMBRES_OTRAS_HOJAS.includes(normalizarCabecera(h.nombre)),
    );
  if (!hojaCoches) {
    hojaCoches = candidatas().find((h) => localizarCabecera(h.filas, COLUMNAS_COCHES, 'matricula') !== null);
  }
  if (!hojaLicencias) {
    hojaLicencias = candidatas().find((h) => {
      const c = localizarCabecera(h.filas, COLUMNAS_LICENCIAS, 'referencia');
      return c !== null && c.columnas.has('ciudad');
    });
  }

  return {
    coches: hojaCoches ? leerHoja(hojaCoches, COLUMNAS_COCHES, EJEMPLO_COCHE, CALCULADAS_COCHES) : hojaNoEncontrada(),
    licencias: hojaLicencias
      ? leerHoja(hojaLicencias, COLUMNAS_LICENCIAS, EJEMPLO_LICENCIA, CALCULADAS_LICENCIAS)
      : hojaNoEncontrada(),
  };
}

// =====================================================================
// 6. Plan de importación
// =====================================================================

/** Lo que hay ahora mismo en la aplicación. */
export interface DatosActuales {
  empresas: Empresa[];
  conductores: Conductor[];
  licencias: Licencia[];
  coches: Coche[];
}

/** Empresa o conductor por nombre. id = null: todavía no existe y se creará. */
export interface RefNombre {
  nombre: string;
  /** Nombre sin mayúsculas, tildes ni espacios: así se reconoce que es el mismo. */
  clave: string;
  id: string | null;
}

/** Licencia que se asignará a un coche. id = null: se crea en esta misma importación. */
export interface RefLicencia {
  referencia: string;
  id: string | null;
}

export type DatosLicencia = Required<Omit<LicenciaInput, 'empresa_id'>>;
export type DatosCoche = Required<Omit<CocheInput, 'empresa_id' | 'licencia_id' | 'conductor_id' | 'trabajando'>>;

export interface LicenciaAImportar {
  fila: number;
  datos: DatosLicencia;
  empresa: RefNombre | null;
}

export interface CocheAImportar {
  fila: number;
  datos: DatosCoche;
  empresa: RefNombre | null;
  conductor: RefNombre | null;
  licencia: RefLicencia | null;
  /** Solo true si se le asigna una licencia concedida. */
  trabajando: boolean;
}

export interface Incidencia {
  hoja: NombreHoja;
  /** Número de fila en Excel */
  fila: number;
  /** Matrícula o referencia de la fila ('' si no tiene) */
  id: string;
  mensaje: string;
}

export interface PlanImportacion {
  /** ¿El archivo tiene cada hoja? */
  hojaCoches: boolean;
  hojaLicencias: boolean;
  /** Lo que se va a añadir */
  licencias: LicenciaAImportar[];
  coches: CocheAImportar[];
  empresasNuevas: string[];
  conductoresNuevos: string[];
  /** Filas que no se importan porque ya existen o están repetidas en el archivo */
  omitidas: Incidencia[];
  /** Filas que no se importan porque tienen errores */
  errores: Incidencia[];
  /** Filas que sí se importan, pero con algún cambio (sin licencia, sin trabajar...) */
  avisos: Incidencia[];
  /** Avisos sobre el archivo en general (falta una hoja, columnas que se ignoran...) */
  generales: string[];
  /** Filas de ejemplo de la plantilla que se han ignorado */
  filasEjemplo: number;
}

function valor<T>(lectura: Lectura<T | null>, columna: string, errores: string[]): T | null {
  if (lectura.ok) return lectura.valor;
  errores.push(`${columna}: ${lectura.motivo}.`);
  return null;
}

/** Decide qué se añade, qué se omite y qué está mal, SIN tocar nada. */
export function planificarImportacion(libro: LibroLeido, datos: DatosActuales): PlanImportacion {
  const plan: PlanImportacion = {
    hojaCoches: libro.coches.encontrada,
    hojaLicencias: libro.licencias.encontrada,
    licencias: [],
    coches: [],
    empresasNuevas: [],
    conductoresNuevos: [],
    omitidas: [],
    errores: [],
    avisos: [],
    generales: [],
    filasEjemplo: libro.coches.filasEjemplo + libro.licencias.filasEjemplo,
  };

  // ---- avisos generales
  if (!libro.coches.encontrada && !libro.licencias.encontrada) {
    plan.generales.push(
      'El archivo no tiene ninguna hoja llamada «Coches» o «Licencias». Descarga la plantilla y copia en ella tus datos.',
    );
  } else {
    if (!libro.coches.encontrada) plan.generales.push('El archivo no tiene hoja «Coches»: solo se importan licencias.');
    if (!libro.licencias.encontrada) plan.generales.push('El archivo no tiene hoja «Licencias»: solo se importan coches.');
  }
  for (const hoja of [libro.coches, libro.licencias]) {
    if (hoja.problema) plan.generales.push(hoja.problema);
    if (hoja.columnasIgnoradas.length > 0) {
      plan.generales.push(
        `En la hoja «${hoja.nombre}» hay columnas que no se reconocen y se ignoran: ${hoja.columnasIgnoradas.join(', ')}.`,
      );
    }
  }

  // ---- empresas (por nombre, sin distinguir mayúsculas ni tildes)
  const empresas = new Map<string, RefNombre>();
  for (const e of datos.empresas) {
    const clave = normalizarBusqueda(e.nombre);
    if (clave && !empresas.has(clave)) empresas.set(clave, { nombre: e.nombre, clave, id: e.id });
  }
  const empresaDe = (nombre: string | null): RefNombre | null => {
    if (!nombre) return null;
    const clave = normalizarBusqueda(nombre);
    if (!clave) return null;
    return empresas.get(clave) ?? { nombre, clave, id: null };
  };
  /** Se llama solo con las filas que SÍ se importan: apunta la empresa como nueva. */
  const usarEmpresa = (ref: RefNombre | null): RefNombre | null => {
    if (!ref) return null;
    const conocida = empresas.get(ref.clave);
    if (conocida) return conocida;
    empresas.set(ref.clave, ref);
    plan.empresasNuevas.push(ref.nombre);
    return ref;
  };

  // ---- ciudades: se respeta cómo está escrita la que ya existe ("bilbao" -> "Bilbao")
  const ciudades = new Map<string, string>();
  for (const l of datos.licencias) {
    const clave = normalizarBusqueda(l.ciudad);
    if (clave && !ciudades.has(clave)) ciudades.set(clave, l.ciudad);
  }

  // ---- licencias
  const licenciasExistentes = new Map(datos.licencias.map((l) => [l.referencia, l]));
  /** referencia -> fila en la que aparece por primera vez en el archivo */
  const referenciasVistas = new Map<string, number>();
  /** referencia -> licencia nueva aceptada */
  const licenciasNuevas = new Map<string, LicenciaAImportar>();
  /** referencias de la hoja Licencias que tienen errores y no se importan */
  const referenciasConError = new Set<string>();

  for (const { fila, celdas } of libro.licencias.filas) {
    const referencia = normalizarReferencia(leerTexto(celdas.referencia));
    const incidencia = (mensaje: string): Incidencia => ({ hoja: HOJA_LICENCIAS, fila, id: referencia, mensaje });

    if (referencia && licenciasExistentes.has(referencia)) {
      plan.omitidas.push(incidencia(`La licencia ${referencia} ya existe en la aplicación.`));
      continue;
    }
    const filaAnterior = referencia ? referenciasVistas.get(referencia) : undefined;
    if (filaAnterior !== undefined) {
      plan.omitidas.push(incidencia(`La referencia ${referencia} está repetida en el archivo (ya aparece en la fila ${filaAnterior}).`));
      continue;
    }

    const errores: string[] = [];
    const ciudadEscrita = leerNombre(celdas.ciudad);
    const estadoLeido = valor(leerEstado(celdas.estado), 'Estado', errores);
    const fechaConcesion = valor(leerFecha(celdas.fecha_concesion), 'Fecha de concesión', errores);
    // venta: solo cuenta en las licencias vendidas
    const hayDatosDeVenta = !celdaVacia(celdas.precio_venta) || !celdaVacia(celdas.fecha_venta);
    const estado: EstadoLicencia = estadoLeido ?? (hayDatosDeVenta ? 'vendida' : fechaConcesion ? 'concedida' : 'pedida');
    const vendida = estado === 'vendida';
    const avisosFila: string[] = [];
    let precioVenta: number | null = null;
    let fechaVenta: string | null = null;
    if (vendida) {
      precioVenta = valor(leerImporte(celdas.precio_venta), 'Precio de venta', errores);
      fechaVenta = valor(leerFecha(celdas.fecha_venta), 'Fecha de venta', errores);
      if (celdaVacia(celdas.precio_venta)) {
        errores.push('Precio de venta: una licencia vendida necesita su precio de venta.');
      }
      if (celdaVacia(celdas.fecha_venta)) {
        avisosFila.push(`La licencia ${referencia} está vendida pero no tiene fecha de venta: se pone la de hoy.`);
      }
    } else if (hayDatosDeVenta) {
      avisosFila.push(
        `La licencia ${referencia} tiene precio o fecha de venta pero su estado es «${estado}»: esos datos de venta se ignoran.`,
      );
    }
    const datosLicencia: DatosLicencia = {
      referencia,
      ciudad: ciudadEscrita ?? '',
      estado,
      coste: valor(leerImporte(celdas.coste), 'Coste', errores),
      fecha_solicitud: valor(leerFecha(celdas.fecha_solicitud), 'Fecha de solicitud', errores),
      fecha_concesion: fechaConcesion,
      vencimiento_visado: valor(leerFecha(celdas.vencimiento_visado), 'Vencimiento del visado', errores),
      notas: leerTexto(celdas.notas),
      precio_venta: precioVenta,
      fecha_venta: fechaVenta,
    };
    const reglas = validarLicencia(datosLicencia, []);
    if (reglas.referencia) errores.unshift('Falta la referencia.');
    if (reglas.ciudad) errores.push('Falta la ciudad.');
    if (reglas.fecha_concesion) errores.push(reglas.fecha_concesion);

    if (errores.length > 0) {
      for (const e of errores) plan.errores.push(incidencia(e));
      if (referencia) referenciasConError.add(referencia);
      continue;
    }

    const claveCiudad = normalizarBusqueda(datosLicencia.ciudad);
    const ciudadConocida = ciudades.get(claveCiudad);
    if (ciudadConocida) datosLicencia.ciudad = ciudadConocida;
    else ciudades.set(claveCiudad, datosLicencia.ciudad);

    const nueva: LicenciaAImportar = { fila, datos: datosLicencia, empresa: usarEmpresa(empresaDe(leerNombre(celdas.empresa))) };
    for (const a of avisosFila) plan.avisos.push(incidencia(a));
    plan.licencias.push(nueva);
    referenciasVistas.set(referencia, fila);
    licenciasNuevas.set(referencia, nueva);
  }

  // ---- conductores (por nombre). Un conductor solo puede estar en un coche.
  const conductoresPorClave = new Map<string, Conductor[]>();
  for (const c of datos.conductores) {
    const clave = normalizarBusqueda(c.nombre);
    if (!clave) continue;
    const lista = conductoresPorClave.get(clave);
    if (lista) lista.push(c);
    else conductoresPorClave.set(clave, [c]);
  }
  /** id de conductor -> matrícula del coche que lo lleva */
  const cocheDeConductor = new Map<string, string>();
  /** id de licencia -> matrícula del coche que la tiene */
  const cocheDeLicenciaId = new Map<string, string>();
  for (const c of datos.coches) {
    if (c.conductor_id) cocheDeConductor.set(c.conductor_id, c.matricula);
    if (c.licencia_id) cocheDeLicenciaId.set(c.licencia_id, c.matricula);
  }
  /** clave de conductor NUEVO -> coche del archivo que se lo queda */
  const conductorNuevoEnUso = new Map<string, { matricula: string; fila: number }>();
  /** referencia -> coche del archivo que se queda la licencia */
  const licenciaEnUso = new Map<string, { matricula: string; fila: number }>();

  // ---- coches
  const matriculasExistentes = new Set(datos.coches.map((c) => c.matricula));
  const matriculasVistas = new Map<string, number>();

  for (const { fila, celdas } of libro.coches.filas) {
    const matricula = normalizarMatricula(leerTexto(celdas.matricula));
    const incidencia = (mensaje: string): Incidencia => ({ hoja: HOJA_COCHES, fila, id: matricula, mensaje });

    if (matricula && matriculasExistentes.has(matricula)) {
      plan.omitidas.push(incidencia(`El coche ${matricula} ya existe en la aplicación.`));
      continue;
    }
    const filaAnterior = matricula ? matriculasVistas.get(matricula) : undefined;
    if (filaAnterior !== undefined) {
      plan.omitidas.push(incidencia(`La matrícula ${matricula} está repetida en el archivo (ya aparece en la fila ${filaAnterior}).`));
      continue;
    }

    const errores: string[] = [];
    if (validarCoche({ matricula }, []).matricula) {
      errores.push(
        matricula
          ? `Matrícula ${cita(celdas.matricula)} no válida: debe tener 4 números y 3 letras (1234 ABC).`
          : 'Falta la matrícula.',
      );
    }
    const datosCoche: DatosCoche = {
      matricula,
      marca_modelo: leerNombre(celdas.marca_modelo),
      propietario: leerNombre(celdas.propietario),
      tipo_coste: valor(leerTipoCoste(celdas.tipo_coste), 'Tipo de coste', errores),
      coste: valor(leerImporte(celdas.coste), 'Coste', errores),
      fecha_inicio: valor(leerFecha(celdas.fecha_inicio), 'Fecha de inicio', errores),
      vencimiento_itv: valor(leerFecha(celdas.vencimiento_itv), 'Vencimiento ITV', errores),
      vencimiento_seguro: valor(leerFecha(celdas.vencimiento_seguro), 'Vencimiento seguro', errores),
      notas: leerTexto(celdas.notas),
    };
    if (errores.length > 0) {
      for (const e of errores) plan.errores.push(incidencia(e));
      continue;
    }
    matriculasVistas.set(matricula, fila);

    // licencia: tiene que existir (o venir en el archivo) y estar libre
    let licencia: RefLicencia | null = null;
    let estadoLicenciaAsignada: EstadoLicencia | null = null;
    const referencia = normalizarReferencia(leerTexto(celdas.licencia));
    if (referencia) {
      const existente = licenciasExistentes.get(referencia);
      const nueva = licenciasNuevas.get(referencia);
      const ocupadaPor = existente ? cocheDeLicenciaId.get(existente.id) : undefined;
      const enArchivo = licenciaEnUso.get(referencia);
      const sinLicencia = 'el coche se importa sin licencia.';
      if (!existente && !nueva) {
        plan.avisos.push(
          incidencia(
            referenciasConError.has(referencia)
              ? `La licencia ${referencia} tiene errores en la hoja Licencias y no se importa: ${sinLicencia}`
              : `No se encuentra la licencia ${referencia}: ${sinLicencia}`,
          ),
        );
      } else if ((existente ?? nueva?.datos)?.estado === 'vendida') {
        // una licencia vendida no puede tener coche
        plan.avisos.push(incidencia(`La licencia ${referencia} está vendida: ${sinLicencia}`));
      } else if (ocupadaPor) {
        plan.avisos.push(incidencia(`La licencia ${referencia} ya está asignada al coche ${ocupadaPor}: ${sinLicencia}`));
      } else if (enArchivo) {
        plan.avisos.push(
          incidencia(
            `La licencia ${referencia} ya se asigna al coche ${enArchivo.matricula} (fila ${enArchivo.fila}): ${sinLicencia}`,
          ),
        );
      } else {
        licencia = { referencia, id: existente ? existente.id : null };
        estadoLicenciaAsignada = existente ? existente.estado : nueva ? nueva.datos.estado : null;
        licenciaEnUso.set(referencia, { matricula, fila });
      }
    }

    // conductor: el que ya existe con ese nombre (si está libre) o uno nuevo
    let conductor: RefNombre | null = null;
    const nombreConductor = leerNombre(celdas.conductor);
    const claveConductor = normalizarBusqueda(nombreConductor);
    if (nombreConductor && claveConductor) {
      const sinConductor = 'el coche se importa sin conductor.';
      const existentes = conductoresPorClave.get(claveConductor);
      if (existentes) {
        const libre = existentes.find((c) => !cocheDeConductor.has(c.id));
        if (libre) {
          conductor = { nombre: libre.nombre, clave: claveConductor, id: libre.id };
          cocheDeConductor.set(libre.id, matricula);
        } else {
          const otro = cocheDeConductor.get(existentes[0].id);
          plan.avisos.push(incidencia(`El conductor ${existentes[0].nombre} ya está en el coche ${otro}: ${sinConductor}`));
        }
      } else {
        const enArchivo = conductorNuevoEnUso.get(claveConductor);
        if (enArchivo) {
          plan.avisos.push(
            incidencia(
              `El conductor ${nombreConductor} ya se asigna al coche ${enArchivo.matricula} (fila ${enArchivo.fila}): ${sinConductor}`,
            ),
          );
        } else {
          conductor = { nombre: nombreConductor, clave: claveConductor, id: null };
          conductorNuevoEnUso.set(claveConductor, { matricula, fila });
          plan.conductoresNuevos.push(nombreConductor);
        }
      }
    }

    // trabajando: solo con una licencia concedida
    let trabajando = false;
    const quiereTrabajar = leerSiNo(celdas.trabajando);
    if (!quiereTrabajar.ok) {
      plan.avisos.push(incidencia(`Trabajando: ${quiereTrabajar.motivo}. El coche se importa como no trabajando.`));
    } else if (quiereTrabajar.valor) {
      const noTrabaja = 'el coche se importa como no trabajando.';
      if (!licencia) {
        plan.avisos.push(incidencia(`Trabajando = sí, pero el coche se queda sin licencia: ${noTrabaja}`));
      } else if (estadoLicenciaAsignada !== 'concedida') {
        plan.avisos.push(incidencia(`Trabajando = sí, pero la licencia ${licencia.referencia} no está concedida: ${noTrabaja}`));
      } else {
        trabajando = true;
      }
    }

    plan.coches.push({
      fila,
      datos: datosCoche,
      empresa: usarEmpresa(empresaDe(leerNombre(celdas.empresa))),
      conductor,
      licencia,
      trabajando,
    });
  }

  return plan;
}

/** Atajo: hojas leídas del archivo + datos actuales -> plan. */
export function prepararImportacion(hojas: HojaCruda[], datos: DatosActuales): PlanImportacion {
  return planificarImportacion(leerLibro(hojas), datos);
}

/** ¿Hay algo que añadir? */
export function planVacio(plan: PlanImportacion): boolean {
  return plan.coches.length === 0 && plan.licencias.length === 0;
}

/** "3 coches", "1 licencia" */
export function contar(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

/** "12 coches y 30 licencias", "3 licencias", "" si no hay nada. */
export function resumenCantidades(coches: number, licencias: number): string {
  const partes: string[] = [];
  if (coches > 0) partes.push(contar(coches, 'coche', 'coches'));
  if (licencias > 0) partes.push(contar(licencias, 'licencia', 'licencias'));
  return partes.join(' y ');
}

// =====================================================================
// 7. Ejecución del plan
// =====================================================================

/**
 * Las operaciones del store que usa la importación. Ninguna lanza errores:
 * si fallan devuelven null / false (el store ya enseña el aviso).
 * Todas AÑADEN; la única que cambia algo es setTrabajando, y solo se usa con
 * coches recién creados por la propia importación.
 */
export interface AccionesImportacion {
  crearEmpresa(input: EmpresaInput): Promise<Empresa | null>;
  crearConductor(input: ConductorInput): Promise<Conductor | null>;
  crearLicencia(input: LicenciaInput): Promise<Licencia | null>;
  crearLicencias(inputs: LicenciaInput[]): Promise<Licencia[] | null>;
  crearCoche(input: CocheInput): Promise<Coche | null>;
  setTrabajando(cocheId: string, trabajando: boolean): Promise<boolean>;
}

export type FaseImportacion = 'Empresas' | 'Conductores' | 'Licencias' | 'Coches';

export interface ProgresoImportacion {
  fase: FaseImportacion;
  /** Registros ya procesados (añadidos o fallidos) */
  hecho: number;
  total: number;
}

export interface NotaImportacion {
  tipo: 'empresa' | 'conductor' | 'licencia' | 'coche';
  /** Nombre, referencia o matrícula */
  id: string;
  /** Fila de Excel (null en empresas y conductores) */
  fila: number | null;
  mensaje: string;
}

export interface ResultadoImportacion {
  /** Cuántos se han añadido de cada tipo */
  empresas: number;
  conductores: number;
  licencias: number;
  coches: number;
  /** Lo que NO se ha podido añadir */
  fallos: NotaImportacion[];
  /** Lo que se ha añadido, pero incompleto (sin licencia, sin trabajar...) */
  avisos: NotaImportacion[];
  /** true si se paró antes de terminar por varios fallos seguidos */
  interrumpida: boolean;
  /** Registros que no se llegaron a intentar */
  pendientes: number;
}

/** Tras tantos fallos seguidos se da por hecho que no hay conexión y se para. */
export const MAX_FALLOS_SEGUIDOS = 5;

const NO_SE_PUDO = 'No se ha podido añadir (el motivo ha salido en un aviso en pantalla).';

/**
 * Ejecuta el plan en orden: empresas -> conductores -> licencias -> coches.
 * Si algo falla sigue con lo demás y lo apunta. Solo añade registros nuevos.
 */
export async function ejecutarImportacion(
  plan: PlanImportacion,
  acciones: AccionesImportacion,
  alAvanzar?: (progreso: ProgresoImportacion) => void,
): Promise<ResultadoImportacion> {
  const resultado: ResultadoImportacion = {
    empresas: 0,
    conductores: 0,
    licencias: 0,
    coches: 0,
    fallos: [],
    avisos: [],
    interrumpida: false,
    pendientes: 0,
  };

  // empresas y conductores nuevos que realmente hacen falta (en orden de aparición)
  const empresasNuevas = new Map<string, RefNombre>();
  const conductoresNuevos = new Map<string, RefNombre>();
  for (const item of [...plan.licencias, ...plan.coches]) {
    if (item.empresa && item.empresa.id === null && !empresasNuevas.has(item.empresa.clave)) {
      empresasNuevas.set(item.empresa.clave, item.empresa);
    }
  }
  for (const c of plan.coches) {
    if (c.conductor && c.conductor.id === null && !conductoresNuevos.has(c.conductor.clave)) {
      conductoresNuevos.set(c.conductor.clave, c.conductor);
    }
  }

  const total = empresasNuevas.size + conductoresNuevos.size + plan.licencias.length + plan.coches.length;
  let hecho = 0;
  let fallosSeguidos = 0;
  const avanzar = (fase: FaseImportacion, cuantos = 1) => {
    hecho += cuantos;
    alAvanzar?.({ fase, hecho, total });
  };
  const acierto = () => {
    fallosSeguidos = 0;
  };
  const fallo = (nota: NotaImportacion) => {
    fallosSeguidos += 1;
    resultado.fallos.push(nota);
  };
  const hayQueParar = () => fallosSeguidos >= MAX_FALLOS_SEGUIDOS;
  /** Las acciones no deberían lanzar errores; si alguna lo hace, cuenta como fallo. */
  const seguro = async <T,>(fn: () => Promise<T | null>): Promise<T | null> => {
    try {
      return await fn();
    } catch {
      return null;
    }
  };
  const terminar = (): ResultadoImportacion => {
    if (hayQueParar() && hecho < total) {
      resultado.interrumpida = true;
      resultado.pendientes = total - hecho;
    }
    return resultado;
  };

  // ---- 1. empresas
  const idEmpresa = new Map<string, string>();
  alAvanzar?.({ fase: 'Empresas', hecho, total });
  for (const ref of empresasNuevas.values()) {
    if (hayQueParar()) return terminar();
    const creada = await seguro(() => acciones.crearEmpresa({ nombre: ref.nombre }));
    if (creada) {
      idEmpresa.set(ref.clave, creada.id);
      resultado.empresas += 1;
      acierto();
    } else {
      fallo({ tipo: 'empresa', id: ref.nombre, fila: null, mensaje: NO_SE_PUDO });
    }
    avanzar('Empresas');
  }

  // ---- 2. conductores
  const idConductor = new Map<string, string>();
  for (const ref of conductoresNuevos.values()) {
    if (hayQueParar()) return terminar();
    const creado = await seguro(() => acciones.crearConductor({ nombre: ref.nombre }));
    if (creado) {
      idConductor.set(ref.clave, creado.id);
      resultado.conductores += 1;
      acierto();
    } else {
      fallo({ tipo: 'conductor', id: ref.nombre, fila: null, mensaje: NO_SE_PUDO });
    }
    avanzar('Conductores');
  }

  /** id de la empresa de una fila; si no se pudo crear, se apunta y queda sin empresa. */
  const resolverEmpresa = (ref: RefNombre | null, nota: Omit<NotaImportacion, 'mensaje'>): string | null => {
    if (!ref) return null;
    const id = ref.id ?? idEmpresa.get(ref.clave) ?? null;
    if (!id) {
      resultado.avisos.push({ ...nota, mensaje: `Añadido sin empresa: no se pudo crear la empresa ${ref.nombre}.` });
    }
    return id;
  };

  // ---- 3. licencias: primero todas juntas; si falla, de una en una
  const idLicencia = new Map<string, string>();
  const entradasLicencia = plan.licencias.map((l) => {
    const nota = { tipo: 'licencia' as const, id: l.datos.referencia, fila: l.fila };
    return { nota, input: { ...l.datos, empresa_id: resolverEmpresa(l.empresa, nota) } satisfies LicenciaInput };
  });
  if (entradasLicencia.length > 0) {
    if (hayQueParar()) return terminar();
    alAvanzar?.({ fase: 'Licencias', hecho, total });
    const creadas = entradasLicencia.length > 1 ? await seguro(() => acciones.crearLicencias(entradasLicencia.map((e) => e.input))) : null;
    if (creadas) {
      for (const l of creadas) idLicencia.set(l.referencia, l.id);
      for (const e of entradasLicencia) {
        if (idLicencia.has(e.input.referencia)) resultado.licencias += 1;
        else resultado.fallos.push({ ...e.nota, mensaje: NO_SE_PUDO });
      }
      acierto();
      avanzar('Licencias', entradasLicencia.length);
    } else {
      if (entradasLicencia.length > 1) fallosSeguidos += 1;
      for (const e of entradasLicencia) {
        if (hayQueParar()) return terminar();
        const creada = await seguro(() => acciones.crearLicencia(e.input));
        if (creada) {
          idLicencia.set(creada.referencia, creada.id);
          resultado.licencias += 1;
          acierto();
        } else {
          fallo({ ...e.nota, mensaje: NO_SE_PUDO });
        }
        avanzar('Licencias');
      }
    }
  }

  // ---- 4. coches (con su licencia y su conductor) y, después, trabajando
  for (const c of plan.coches) {
    if (hayQueParar()) return terminar();
    const nota = { tipo: 'coche' as const, id: c.datos.matricula, fila: c.fila };
    const empresa_id = resolverEmpresa(c.empresa, nota);

    let licencia_id: string | null = null;
    if (c.licencia) {
      licencia_id = c.licencia.id ?? idLicencia.get(c.licencia.referencia) ?? null;
      if (!licencia_id) {
        resultado.avisos.push({
          ...nota,
          mensaje: `Añadido sin licencia: no se pudo crear la licencia ${c.licencia.referencia}.`,
        });
      }
    }
    let conductor_id: string | null = null;
    if (c.conductor) {
      conductor_id = c.conductor.id ?? idConductor.get(c.conductor.clave) ?? null;
      if (!conductor_id) {
        resultado.avisos.push({
          ...nota,
          mensaje: `Añadido sin conductor: no se pudo crear el conductor ${c.conductor.nombre}.`,
        });
      }
    }

    const base: CocheInput = { ...c.datos, empresa_id, licencia_id: null, conductor_id: null, trabajando: false };
    // La licencia y el conductor van en el propio alta (no con "asignar licencia",
    // que se la quitaría a otro coche). Si otro socio acaba de ocuparlos, el alta
    // falla y se reintenta sin el conductor, sin la licencia o sin ninguno:
    // nunca se le quita nada a un coche que ya existía.
    const intentos: Array<{ licencia_id: string | null; conductor_id: string | null }> = [{ licencia_id, conductor_id }];
    if (licencia_id && conductor_id) intentos.push({ licencia_id, conductor_id: null }, { licencia_id: null, conductor_id });
    if (licencia_id || conductor_id) intentos.push({ licencia_id: null, conductor_id: null });
    let creado: Coche | null = null;
    for (const intento of intentos) {
      creado = await seguro(() => acciones.crearCoche({ ...base, ...intento }));
      if (!creado) continue;
      if (licencia_id && !intento.licencia_id) {
        resultado.avisos.push({
          ...nota,
          mensaje: `Añadido sin licencia: no se pudo asignar la ${c.licencia?.referencia}. Asígnala a mano desde la ficha del coche.`,
        });
      }
      if (conductor_id && !intento.conductor_id) {
        resultado.avisos.push({
          ...nota,
          mensaje: `Añadido sin conductor: no se pudo asignar a ${c.conductor?.nombre}. Asígnalo a mano desde la ficha del coche.`,
        });
      }
      licencia_id = intento.licencia_id;
      break;
    }
    if (!creado) {
      // se quitan los avisos "Añadido sin..." de este coche: al final no se añadió
      resultado.avisos = resultado.avisos.filter((a) => !(a.tipo === 'coche' && a.fila === c.fila));
      fallo({ ...nota, mensaje: NO_SE_PUDO });
      avanzar('Coches');
      continue;
    }
    resultado.coches += 1;
    acierto();

    if (c.trabajando && licencia_id) {
      const idCoche = creado.id;
      const ok = (await seguro(() => acciones.setTrabajando(idCoche, true))) === true;
      if (!ok) {
        resultado.avisos.push({
          ...nota,
          mensaje: 'Añadido, pero no se pudo marcar como trabajando. Márcalo a mano desde la ficha del coche.',
        });
      }
    }
    avanzar('Coches');
  }

  return terminar();
}

// =====================================================================
// 8. Exportación
// =====================================================================

/** "vtc-2026-12-11.xlsx" */
export function nombreArchivoExportacion(hoy: string = hoyISO()): string {
  return `vtc-${hoy}.xlsx`;
}

export interface DatosExportacion extends DatosActuales {
  ingresos: Ingreso[];
  historial: HistorialEntrada[];
}

export const HOJA_INGRESOS = 'Ingresos';

/**
 * Las seis hojas de la exportación. Coches y Licencias llevan exactamente las
 * columnas de la plantilla (para poder volver a importar el archivo) y, al
 * final, unas columnas calculadas. La hoja Ingresos es solo de consulta: al
 * importar se ignora.
 */
export function hojasExportacion(datos: DatosExportacion): HojaExcel[] {
  const { empresas, conductores, licencias, coches, ingresos, historial } = datos;
  const nombreEmpresa = new Map(empresas.map((e) => [e.id, e.nombre]));
  const nombreConductor = new Map(conductores.map((c) => [c.id, c.nombre]));
  const licenciaPorId = new Map(licencias.map((l) => [l.id, l]));

  const filasCoches = [...coches].sort(ordenCoches).map((c): ValorExcel[] => {
    const campos: Record<ClaveCoche, ValorExcel> = {
      matricula: c.matricula,
      marca_modelo: c.marca_modelo,
      empresa: (c.empresa_id && nombreEmpresa.get(c.empresa_id)) || null,
      propietario: c.propietario,
      tipo_coste: c.tipo_coste,
      coste: c.coste,
      fecha_inicio: fechaADate(c.fecha_inicio),
      vencimiento_itv: fechaADate(c.vencimiento_itv),
      vencimiento_seguro: fechaADate(c.vencimiento_seguro),
      licencia: (c.licencia_id && licenciaPorId.get(c.licencia_id)?.referencia) || null,
      conductor: (c.conductor_id && nombreConductor.get(c.conductor_id)) || null,
      trabajando: c.trabajando ? 'sí' : 'no',
      notas: c.notas,
    };
    return [...COLUMNAS_COCHES.map((d) => campos[d.clave]), ciudadDeCoche(c, licencias), estadoCoche(c)];
  });

  const filasLicencias = [...licencias].sort(ordenLicencias).map((l): ValorExcel[] => {
    const campos: Record<ClaveLicencia, ValorExcel> = {
      referencia: l.referencia,
      ciudad: l.ciudad,
      empresa: (l.empresa_id && nombreEmpresa.get(l.empresa_id)) || null,
      estado: l.estado,
      coste: l.coste,
      fecha_solicitud: fechaADate(l.fecha_solicitud),
      fecha_concesion: fechaADate(l.fecha_concesion),
      vencimiento_visado: fechaADate(l.vencimiento_visado),
      precio_venta: l.estado === 'vendida' ? l.precio_venta : null,
      fecha_venta: l.estado === 'vendida' ? fechaADate(l.fecha_venta) : null,
      notas: l.notas,
    };
    return [
      ...COLUMNAS_LICENCIAS.map((d) => campos[d.clave]),
      estadoLicencia(l, coches),
      cocheDeLicencia(l.id, coches)?.matricula ?? null,
    ];
  });

  // un apunte por fila: del mes más reciente al más antiguo y, dentro del mes, por matrícula
  const filasIngresos = [...ingresos]
    .sort((a, b) => b.mes.localeCompare(a.mes) || compararTexto(a.matricula, b.matricula))
    .map((i): ValorExcel[] => [i.matricula, fechaADate(i.mes), i.importe, i.notas]);

  const cochePorConductor = new Map(coches.filter((c) => c.conductor_id).map((c) => [c.conductor_id as string, c.matricula]));
  const filasConductores = [...conductores]
    .sort((a, b) => compararTexto(a.nombre, b.nombre))
    .map((c): ValorExcel[] => [c.nombre, c.telefono, cochePorConductor.get(c.id) ?? null]);

  const filasEmpresas = [...empresas]
    .sort((a, b) => compararTexto(a.nombre, b.nombre))
    .map((e): ValorExcel[] => [
      e.nombre,
      coches.filter((c) => c.empresa_id === e.id).length,
      licencias.filter((l) => l.empresa_id === e.id).length,
    ]);

  const filasHistorial = historial.map((h): ValorExcel[] => [
    fechaHoraADate(h.creado_en),
    h.usuario_nombre?.trim() || 'Alguien',
    h.descripcion,
  ]);

  return [
    { nombre: HOJA_COCHES, columnas: [...columnasDe(COLUMNAS_COCHES), ...CALCULADAS_COCHES], filas: filasCoches },
    { nombre: HOJA_LICENCIAS, columnas: [...columnasDe(COLUMNAS_LICENCIAS), ...CALCULADAS_LICENCIAS], filas: filasLicencias },
    {
      nombre: HOJA_INGRESOS,
      columnas: [
        { titulo: 'Matrícula', ancho: 14, tipo: 'texto' },
        { titulo: 'Mes', ancho: 10, tipo: 'mes' },
        { titulo: 'Importe', ancho: 14, tipo: 'importe' },
        { titulo: 'Notas', ancho: 40, tipo: 'texto' },
      ],
      filas: filasIngresos,
    },
    {
      nombre: 'Conductores',
      columnas: [
        { titulo: 'Nombre', ancho: 28, tipo: 'texto' },
        { titulo: 'Teléfono', ancho: 16, tipo: 'texto' },
        { titulo: 'Coche', ancho: 14, tipo: 'texto' },
      ],
      filas: filasConductores,
    },
    {
      nombre: 'Empresas',
      columnas: [
        { titulo: 'Nombre', ancho: 32, tipo: 'texto' },
        { titulo: 'Coches', ancho: 10, tipo: 'texto' },
        { titulo: 'Licencias', ancho: 10, tipo: 'texto' },
      ],
      filas: filasEmpresas,
    },
    {
      nombre: 'Historial',
      columnas: [
        { titulo: 'Fecha y hora', ancho: 18, tipo: 'fechaHora' },
        { titulo: 'Usuario', ancho: 18, tipo: 'texto' },
        { titulo: 'Descripción', ancho: 70, tipo: 'texto' },
      ],
      filas: filasHistorial,
    },
  ];
}
