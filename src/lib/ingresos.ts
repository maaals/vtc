// Ingresos mensuales de los coches: meses, sumas y validación.
// Un mes se guarda siempre como el día 1 en ISO: "2026-11-01".
import { compararTexto } from './formato';
import type { Coche, Ingreso } from './types';

export const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** "2026-11", "2026-11-15" o "2026-11-01T..." -> "2026-11-01". Inválido -> null. */
export function normalizarMes(texto: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})(?:-\d{2})?(?:$|T)/.exec((texto ?? '').trim());
  if (!m) return null;
  const mes = Number(m[2]);
  if (mes < 1 || mes > 12 || Number(m[1]) < 1900) return null;
  return `${m[1]}-${m[2]}-01`;
}

/** Mes de hoy (hora local): "2026-12-01". */
export function mesActual(ahora: Date = new Date()): string {
  return `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-01`;
}

/** Mes desplazado: ("2026-12-01", 1) -> "2027-01-01"; ("2026-01-01", -1) -> "2025-12-01". */
export function sumarMeses(mes: string, cuantos: number): string {
  const [a, m] = mes.split('-').map(Number);
  const total = a * 12 + (m - 1) + cuantos;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
}

/** "2026-11-01" -> "noviembre de 2026" (como en el historial). */
export function nombreMes(mes: string | null | undefined): string {
  const n = normalizarMes(mes);
  if (!n) return '—';
  return `${MESES[Number(n.slice(5, 7)) - 1]} de ${n.slice(0, 4)}`;
}

/** "2026-11-01" -> "nov 26" (para gráficos estrechos). */
export function nombreMesCorto(mes: string): string {
  const n = normalizarMes(mes);
  if (!n) return '—';
  return `${MESES[Number(n.slice(5, 7)) - 1].slice(0, 3)} ${n.slice(2, 4)}`;
}

/** "2026-11-01" -> "2026-11" (valor de <input type="month">). */
export function mesParaInput(mes: string | null | undefined): string {
  return normalizarMes(mes)?.slice(0, 7) ?? '';
}

/** Suma en céntimos para no arrastrar decimales. */
export function sumarImportes(importes: (number | null | undefined)[]): number {
  let centimos = 0;
  for (const i of importes) {
    if (i !== null && i !== undefined && Number.isFinite(i)) centimos += Math.round(i * 100);
  }
  return centimos / 100;
}

export function totalIngresos(ingresos: Ingreso[]): number {
  return sumarImportes(ingresos.map((i) => i.importe));
}

/** Apuntes de un coche, del mes más reciente al más antiguo. */
export function ingresosDeCoche(ingresos: Ingreso[], cocheId: string): Ingreso[] {
  return ingresos.filter((i) => i.coche_id === cocheId).sort((a, b) => b.mes.localeCompare(a.mes));
}

/** Apuntes de un mes ("aaaa-mm-01"). */
export function ingresosDelMes(ingresos: Ingreso[], mes: string): Ingreso[] {
  return ingresos.filter((i) => i.mes === mes);
}

/** El apunte de un coche en un mes (o undefined). */
export function ingresoDe(ingresos: Ingreso[], cocheId: string, mes: string): Ingreso | undefined {
  return ingresos.find((i) => i.coche_id === cocheId && i.mes === mes);
}

export interface FilaIngresoMes {
  coche: Coche;
  ingreso: Ingreso | undefined;
}

export interface IngresosMes {
  /** Coches trabajando o con licencia (trabajando primero) y los que ya tienen apunte ese mes. */
  principales: FilaIngresoMes[];
  /** El resto: sin licencia y sin apunte ese mes. */
  otros: FilaIngresoMes[];
  /** Apuntes del mes de coches que ya no existen. */
  huerfanos: Ingreso[];
  total: number;
}

/**
 * Filas de la pantalla "Ingresos del mes": un coche por fila. Primero los que
 * trabajan, luego los que tienen licencia; los demás van aparte salvo que ya
 * tengan algo apuntado ese mes (para que nada apuntado quede escondido).
 */
export function filasIngresosMes(coches: Coche[], ingresos: Ingreso[], mes: string): IngresosMes {
  const delMes = ingresosDelMes(ingresos, mes);
  const porCoche = new Map(delMes.filter((i) => i.coche_id).map((i) => [i.coche_id as string, i]));
  const grupo = (c: Coche) => (c.trabajando ? 0 : c.licencia_id ? 1 : 2);
  const ordenados = [...coches].sort((a, b) => grupo(a) - grupo(b) || compararTexto(a.matricula, b.matricula));
  const principales: FilaIngresoMes[] = [];
  const otros: FilaIngresoMes[] = [];
  for (const coche of ordenados) {
    const fila = { coche, ingreso: porCoche.get(coche.id) };
    if (grupo(coche) < 2 || fila.ingreso) principales.push(fila);
    else otros.push(fila);
  }
  const existentes = new Set(coches.map((c) => c.id));
  return {
    principales,
    otros,
    huerfanos: delMes.filter((i) => !i.coche_id || !existentes.has(i.coche_id)),
    total: totalIngresos(delMes),
  };
}

export interface IngresoMensual {
  mes: string;
  total: number;
}

/** Total de cada uno de los últimos `cuantos` meses, acabando en `hasta` (del más antiguo al más reciente). */
export function ingresosPorMes(ingresos: Ingreso[], hasta: string, cuantos = 12): IngresoMensual[] {
  const meses: IngresoMensual[] = [];
  for (let i = cuantos - 1; i >= 0; i--) {
    const mes = sumarMeses(hasta, -i);
    meses.push({ mes, total: totalIngresos(ingresosDelMes(ingresos, mes)) });
  }
  return meses;
}

export const INGRESO_NEGATIVO = 'Los ingresos no pueden ser negativos.';
export const MES_OBLIGATORIO = 'Indica el mes.';
export const MES_FUTURO = 'Ese mes todavía no ha llegado.';

/** Error del mes de un apunte (o undefined si vale). No se apuntan meses futuros. */
export function validarMes(mes: string | null | undefined, ahora: Date = new Date()): string | undefined {
  const n = normalizarMes(mes);
  if (!n) return MES_OBLIGATORIO;
  if (n > mesActual(ahora)) return MES_FUTURO;
  return undefined;
}
