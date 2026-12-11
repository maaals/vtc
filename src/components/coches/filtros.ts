// Filtros de la lista de coches. Se guardan en memoria (y en sessionStorage) para
// que no se pierdan al entrar en una ficha y volver, ni al recargar la pestaña.
import { useCallback, useState } from 'react';
import type { EstadoCoche } from '../../lib/reglas';

export type FiltroEstado = 'todos' | EstadoCoche;

/** Valor del filtro de empresa para "coches sin empresa". */
export const SIN_EMPRESA = '__sin_empresa__';

export interface FiltrosCoches {
  busqueda: string;
  /** '' = todas las ciudades; también puede ser "Sin asignar" */
  ciudad: string;
  /** '' = todas; id de empresa o SIN_EMPRESA */
  empresa: string;
  estado: FiltroEstado;
}

export const FILTROS_VACIOS: FiltrosCoches = { busqueda: '', ciudad: '', empresa: '', estado: 'todos' };

const CLAVE = 'vtc-filtros-coches-v1';
const ESTADOS: FiltroEstado[] = ['todos', 'Trabajando', 'Parado', 'Sin asignar'];

function leer(): FiltrosCoches {
  try {
    const crudo = sessionStorage.getItem(CLAVE);
    if (!crudo) return FILTROS_VACIOS;
    const v = JSON.parse(crudo) as Partial<Record<keyof FiltrosCoches, unknown>>;
    return {
      busqueda: typeof v.busqueda === 'string' ? v.busqueda : '',
      ciudad: typeof v.ciudad === 'string' ? v.ciudad : '',
      empresa: typeof v.empresa === 'string' ? v.empresa : '',
      estado: ESTADOS.includes(v.estado as FiltroEstado) ? (v.estado as FiltroEstado) : 'todos',
    };
  } catch {
    return FILTROS_VACIOS;
  }
}

let actual: FiltrosCoches = leer();
/** Posición de scroll de la lista al salir de ella (para volver al mismo sitio). */
let scrollGuardado = 0;

export function guardarScrollCoches(y: number): void {
  scrollGuardado = y;
}

export function scrollCochesGuardado(): number {
  return scrollGuardado;
}

/**
 * Fija los filtros desde fuera de la lista (p. ej. al tocar un contador de Inicio):
 * la lista se abrirá con ellos y desde arriba.
 */
export function fijarFiltrosCoches(filtros: Partial<FiltrosCoches>): void {
  actual = { ...FILTROS_VACIOS, ...filtros };
  scrollGuardado = 0;
  try {
    sessionStorage.setItem(CLAVE, JSON.stringify(actual));
  } catch {
    // sin almacenamiento (modo privado): se queda solo en memoria
  }
}

export function hayFiltros(f: FiltrosCoches): boolean {
  return f.busqueda.trim() !== '' || f.ciudad !== '' || f.empresa !== '' || f.estado !== 'todos';
}

export function useFiltrosCoches(): [FiltrosCoches, (cambios: Partial<FiltrosCoches>) => void] {
  const [filtros, setFiltros] = useState<FiltrosCoches>(actual);
  const cambiar = useCallback((cambios: Partial<FiltrosCoches>) => {
    actual = { ...actual, ...cambios };
    try {
      sessionStorage.setItem(CLAVE, JSON.stringify(actual));
    } catch {
      // sin almacenamiento (modo privado): se queda solo en memoria
    }
    setFiltros(actual);
  }, []);
  return [filtros, cambiar];
}
