// Novedades: cambios hechos por los OTROS socios desde la última visita.
import type { HistorialEntrada, Perfil } from './types';

/**
 * Entradas del historial posteriores a la última visita del socio y que no hizo él.
 * Si nunca se ha anotado una visita (primera vez) no hay novedades.
 */
export function novedadesPara(
  historial: HistorialEntrada[],
  perfiles: Perfil[],
  usuarioId: string | null | undefined,
): HistorialEntrada[] {
  if (!usuarioId) return [];
  const visto = perfiles.find((p) => p.id === usuarioId)?.ultimo_visto;
  if (!visto) return [];
  const desde = new Date(visto).getTime();
  if (Number.isNaN(desde)) return [];
  return historial.filter((h) => h.usuario_id !== usuarioId && new Date(h.creado_en).getTime() > desde);
}

/** true si el socio todavía no tiene anotada ninguna visita. */
export function esPrimeraVisita(perfiles: Perfil[], usuarioId: string | null | undefined): boolean {
  const p = perfiles.find((x) => x.id === usuarioId);
  return !!p && !p.ultimo_visto;
}

/** "hoy", "ayer" o "jueves, 10 de diciembre de 2026". */
export function etiquetaDia(iso: string, ahora: Date = new Date()): string {
  const d = new Date(iso);
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diferencia = Math.round((dia(ahora) - dia(d)) / 86_400_000);
  if (diferencia === 0) return 'hoy';
  if (diferencia === 1) return 'ayer';
  return d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

/** "14:05" */
export function horaDe(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Agrupa por día conservando el orden (de más reciente a más antiguo). */
export function agruparPorDia(historial: HistorialEntrada[], ahora: Date = new Date()): { dia: string; entradas: HistorialEntrada[] }[] {
  const grupos: { dia: string; entradas: HistorialEntrada[] }[] = [];
  for (const h of historial) {
    const dia = etiquetaDia(h.creado_en, ahora);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.dia === dia) ultimo.entradas.push(h);
    else grupos.push({ dia, entradas: [h] });
  }
  return grupos;
}
