// Alertas de vencimientos: ITV y seguro de los coches, visado de las licencias.
import { diasHasta } from './formato';
import type { Coche, Licencia } from './types';

/** Se avisa de lo que vence en estos días o ya ha vencido. */
export const DIAS_AVISO = 60;

export type TipoAlerta = 'ITV' | 'Seguro' | 'Visado';

export interface Alerta {
  clave: string;
  tipo: TipoAlerta;
  /** Matrícula del coche o referencia de la licencia. */
  titulo: string;
  /** Ciudad de la licencia (solo visados). */
  detalle: string | null;
  /** Fecha de vencimiento (ISO). */
  fecha: string;
  /** Días que faltan; negativo = ya vencida. */
  dias: number;
  vencida: boolean;
  /** Ruta de la ficha donde se corrige. */
  ruta: string;
}

export function calcularAlertas(coches: Coche[], licencias: Licencia[], ahora: Date = new Date()): Alerta[] {
  const alertas: Alerta[] = [];
  const anadir = (tipo: TipoAlerta, id: string, titulo: string, detalle: string | null, fecha: string | null, ruta: string) => {
    const dias = diasHasta(fecha, ahora);
    if (fecha == null || dias == null || dias > DIAS_AVISO) return;
    alertas.push({ clave: `${tipo}-${id}`, tipo, titulo, detalle, fecha, dias, vencida: dias < 0, ruta });
  };
  for (const c of coches) {
    anadir('ITV', c.id, c.matricula, null, c.vencimiento_itv, `/coches/${c.id}`);
    anadir('Seguro', c.id, c.matricula, null, c.vencimiento_seguro, `/coches/${c.id}`);
  }
  for (const l of licencias) {
    // el visado de una licencia vendida ya no es cosa nuestra
    if (l.estado === 'vendida') continue;
    anadir('Visado', l.id, l.referencia, l.ciudad, l.vencimiento_visado, `/licencias/${l.id}`);
  }
  return alertas.sort((a, b) => a.dias - b.dias || a.titulo.localeCompare(b.titulo, 'es'));
}

/** "Venció hace 3 días", "Vence hoy", "Faltan 12 días"... */
export function textoPlazo(dias: number): string {
  if (dias < -1) return `Venció hace ${-dias} días`;
  if (dias === -1) return 'Venció ayer';
  if (dias === 0) return 'Vence hoy';
  if (dias === 1) return 'Vence mañana';
  return `Faltan ${dias} días`;
}

export interface ResumenAlertas {
  total: number;
  vencidas: number;
  proximas: number;
}

export function resumenAlertas(alertas: Alerta[]): ResumenAlertas {
  const vencidas = alertas.filter((a) => a.vencida).length;
  return { total: alertas.length, vencidas, proximas: alertas.length - vencidas };
}
