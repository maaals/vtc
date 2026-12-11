// Sección plegable de los formularios de alta ("Más datos", "Asignar licencia"...).
import { useId, type ReactNode } from 'react';
import { IconChevronAbajo } from '../ui';

export interface SeccionProps {
  titulo: string;
  /** Texto corto a la derecha cuando está cerrada (lo elegido dentro) */
  resumen?: string;
  abierta: boolean;
  onCambiar: (abierta: boolean) => void;
  children: ReactNode;
}

export function Seccion({ titulo, resumen, abierta, onCambiar, children }: SeccionProps) {
  const id = useId();
  return (
    <div className={`alta-seccion${abierta ? ' abierta' : ''}`}>
      <button
        type="button"
        className="alta-seccion-cabecera"
        aria-expanded={abierta}
        aria-controls={id}
        onClick={() => onCambiar(!abierta)}
      >
        <span className="alta-seccion-titulo">{titulo}</span>
        {!abierta && resumen ? <span className="alta-seccion-resumen">{resumen}</span> : null}
        <span className="alta-seccion-flecha" aria-hidden="true">
          <IconChevronAbajo size={20} />
        </span>
      </button>
      {abierta ? (
        <div className="alta-seccion-cuerpo" id={id}>
          {children}
        </div>
      ) : null}
    </div>
  );
}

/** Resultado de un alta, para la pantalla final. */
export interface AltaHecha {
  tipo: 'coche' | 'licencia';
  id: string;
  /** Matrícula o referencia */
  nombre: string;
  /** Línea descriptiva: "Bilbao (BIO-03) · Trabajando" */
  detalle?: string;
  /** Algo que no salió del todo bien (p. ej. no se pudo asignar) */
  aviso?: string;
}
