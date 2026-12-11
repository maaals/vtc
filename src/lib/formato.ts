// Formato de dinero, fechas y matrículas (es-ES).

/** Lo que se muestra cuando un valor está vacío. */
export const VACIO = '—';

/** Agrupa siempre los miles con punto (Intl es-ES no lo hace con 4 cifras). */
const NBSP = String.fromCharCode(160);

function agrupar(valor: number, minDecimales: number, maxDecimales: number): string {
  const signo = valor < 0 ? '-' : '';
  let [entero, decimales = ''] = Math.abs(valor).toFixed(maxDecimales).split('.');
  while (decimales.length > minDecimales && decimales.endsWith('0')) decimales = decimales.slice(0, -1);
  entero = entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return signo + entero + (decimales ? ',' + decimales : '');
}

/** 1234.5 -> "1.234,50 €" (con espacio de no separación). null -> "—". */
export function formatEuros(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return VACIO;
  return `${agrupar(valor, 2, 2)}${NBSP}€`;
}

/**
 * Importe con signo, para beneficios y balances: 20000 -> "+20.000,00 €",
 * -500 -> "-500,00 €", 0 -> "0,00 €". null -> "—".
 */
export function formatEurosConSigno(valor: number | null | undefined): string {
  const texto = formatEuros(valor);
  return valor !== null && valor !== undefined && valor > 0 ? `+${texto}` : texto;
}

/** 1234.5 -> "1.234,5". null -> "—". */
export function formatNumero(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return VACIO;
  return agrupar(valor, 0, 2);
}

/**
 * Interpreta lo que escribe una persona: "1.234,50", "1234,5", "1234.5", "1 234 €".
 * Devuelve null si está vacío o no es un importe válido (>= 0).
 */
export function parseEuros(texto: string | null | undefined): number | null {
  if (texto === null || texto === undefined) return null;
  let t = texto.replace(/[\s  €]/g, '');
  if (t === '') return null;
  if (t.includes(',')) {
    t = t.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(t)) {
    t = t.replace(/\./g, '');
  }
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

/** Importe para un campo de formulario: 1234.5 -> "1234,50"; null -> "". */
export function eurosParaInput(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '';
  return valor.toFixed(2).replace('.', ',');
}

/** "2026-07-03" (o timestamp ISO) -> "03/07/2026". Vacío o inválido -> "—". */
export function formatFecha(iso: string | null | undefined): string {
  if (!iso) return VACIO;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return VACIO;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/** Timestamp ISO -> "03/07/2026 14:05" en hora local. */
export function formatFechaHora(iso: string | null | undefined): string {
  if (!iso) return VACIO;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return VACIO;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** "03/07/2026" o "3-7-26" -> "2026-07-03". Inválido -> null. */
export function parseFecha(texto: string | null | undefined): string | null {
  if (!texto) return null;
  const t = texto.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return fechaValida(t) ? t : null;
  const m = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2}|\d{4})$/.exec(t);
  if (!m) return null;
  const anio = m[3].length === 2 ? `20${m[3]}` : m[3];
  const iso = `${anio}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return fechaValida(iso) ? iso : null;
}

function fechaValida(iso: string): boolean {
  const [a, m, d] = iso.split('-').map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

/** Fecha de hoy (hora local) en ISO: "2026-12-10". */
export function hoyISO(ahora: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${ahora.getFullYear()}-${p(ahora.getMonth() + 1)}-${p(ahora.getDate())}`;
}

/** Días que faltan hasta una fecha ISO (negativo = ya pasó). null si no hay fecha. */
export function diasHasta(iso: string | null | undefined, ahora: Date = new Date()): number | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  const destino = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const hoy = Date.UTC(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  return Math.round((destino - hoy) / 86_400_000);
}

/** "1234abc", " 1234-abc " -> "1234 ABC". Otros formatos: mayúsculas y espacios simples. */
export function normalizarMatricula(texto: string | null | undefined): string {
  const v = (texto ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
  const c = v.replace(/[\s-]/g, '');
  if (/^\d{4}[A-Z]{3}$/.test(c)) return `${c.slice(0, 4)} ${c.slice(4)}`;
  return v;
}

/** ¿Es una matrícula española actual (4 números + 3 letras)? */
export function matriculaValida(texto: string | null | undefined): boolean {
  return /^\d{4} [A-Z]{3}$/.test(normalizarMatricula(texto));
}

/** Texto o "—" si está vacío. */
export function textoOVacio(valor: string | number | null | undefined): string {
  if (valor === null || valor === undefined) return VACIO;
  const t = String(valor).trim();
  return t === '' ? VACIO : t;
}

/** Texto de formulario -> valor para guardar: recorta y convierte "" en null. */
export function textoONull(valor: string | null | undefined): string | null {
  const t = (valor ?? '').trim();
  return t === '' ? null : t;
}

/** Comparación de textos en español, sin distinguir mayúsculas ni tildes, con números naturales. */
export function compararTexto(a: string, b: string): number {
  return a.localeCompare(b, 'es', { sensitivity: 'base', numeric: true });
}

/** Para buscadores: minúsculas, sin tildes y sin espacios. "Álava 01" -> "alava01". */
export function normalizarBusqueda(texto: string | null | undefined): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[\s-]/g, '');
}
