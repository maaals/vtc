// Contexto de la estructura: título de la barra superior y apertura de la hoja "Añadir".
import { createContext, useContext, useEffect } from 'react';

export interface LayoutApi {
  /** Cambia el título de la barra superior (null = el de la ruta). */
  setTitulo(titulo: string | null): void;
  /** Abre la hoja del botón "+" (Añadir coche / Añadir licencia). */
  abrirAlta(): void;
}

export const LayoutContexto = createContext<LayoutApi>({
  setTitulo: () => undefined,
  abrirAlta: () => undefined,
});

/**
 * Pone un título propio en la barra superior mientras la pantalla está montada.
 * Ej.: useTitulo(coche?.matricula) en la ficha. Con null/undefined se usa el de la ruta.
 */
export function useTitulo(titulo: string | null | undefined): void {
  const { setTitulo } = useContext(LayoutContexto);
  useEffect(() => {
    setTitulo(titulo ?? null);
    return () => setTitulo(null);
  }, [titulo, setTitulo]);
}

/** Devuelve la función que abre la hoja "Añadir" (la misma del botón flotante). */
export function useAbrirAlta(): () => void {
  return useContext(LayoutContexto).abrirAlta;
}
