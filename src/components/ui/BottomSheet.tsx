// Hoja inferior para formularios y selectores. En escritorio se centra como un diálogo.
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconCerrar } from './icons';

export interface BottomSheetProps {
  abierto: boolean;
  onCerrar: () => void;
  titulo?: string;
  children: ReactNode;
  /** Zona fija abajo (botones Guardar / Cancelar). */
  pie?: ReactNode;
  /** Si es false no se cierra al tocar fuera ni con Escape (formularios a medias). Por defecto true. */
  cerrarAlTocarFuera?: boolean;
}

let hojasAbiertas = 0;
/** Pila de hojas abiertas: solo la de arriba responde a Escape. */
const pila: symbol[] = [];

export function BottomSheet({ abierto, onCerrar, titulo, children, pie, cerrarAlTocarFuera = true }: BottomSheetProps) {
  const idTitulo = useId();
  const ref = useRef<HTMLDivElement>(null);
  const fondoRef = useRef<HTMLDivElement>(null);
  const onCerrarRef = useRef(onCerrar);
  onCerrarRef.current = onCerrar;
  const cerrarFueraRef = useRef(cerrarAlTocarFuera);
  cerrarFueraRef.current = cerrarAlTocarFuera;

  useEffect(() => {
    if (!abierto) return;
    const anterior = document.activeElement as HTMLElement | null;
    hojasAbiertas += 1;
    const yo = Symbol('hoja');
    pila.push(yo);
    document.body.style.overflow = 'hidden';
    // los avisos (toasts) se colocan arriba mientras haya una hoja: ver .avisos en ui.css
    document.body.classList.add('hoja-abierta');
    // el foco va a la hoja, salvo que un campo de dentro ya lo tenga (autoFocus)
    if (ref.current && !ref.current.contains(document.activeElement)) {
      ref.current.focus({ preventScroll: true });
    }

    // Teclado en pantalla: en iOS no encoge la página, solo el "visual viewport".
    // Se ajusta el fondo a la zona visible para que la hoja y su pie (Guardar /
    // Cancelar) queden por encima del teclado.
    const vv = window.visualViewport;
    const fondo = fondoRef.current;
    const ajustar = () => {
      if (!vv || !fondo) return;
      const tapado = window.innerHeight - vv.height - vv.offsetTop;
      // (con zoom de pellizco la zona visible también encoge: eso no es el teclado)
      if (tapado > 80 && vv.scale < 1.05) {
        fondo.style.top = `${vv.offsetTop}px`;
        fondo.style.bottom = 'auto';
        fondo.style.height = `${vv.height}px`;
        fondo.classList.add('hoja-fondo--teclado');
      } else {
        fondo.style.top = '';
        fondo.style.bottom = '';
        fondo.style.height = '';
        fondo.classList.remove('hoja-fondo--teclado');
      }
    };
    vv?.addEventListener('resize', ajustar);
    vv?.addEventListener('scroll', ajustar);
    ajustar();

    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || pila[pila.length - 1] !== yo) return;
      if (cerrarFueraRef.current) {
        e.stopPropagation();
        onCerrarRef.current();
      }
    };
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('keydown', tecla);
      vv?.removeEventListener('resize', ajustar);
      vv?.removeEventListener('scroll', ajustar);
      const i = pila.indexOf(yo);
      if (i >= 0) pila.splice(i, 1);
      hojasAbiertas -= 1;
      if (hojasAbiertas <= 0) {
        hojasAbiertas = 0;
        document.body.style.overflow = '';
        document.body.classList.remove('hoja-abierta');
      }
      anterior?.focus?.({ preventScroll: true });
    };
  }, [abierto]);

  if (!abierto) return null;

  return createPortal(
    <div
      className="hoja-fondo"
      ref={fondoRef}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && cerrarAlTocarFuera) onCerrar();
      }}
    >
      <div
        className="hoja"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titulo ? idTitulo : undefined}
        tabIndex={-1}
        ref={ref}
      >
        <div className="hoja-asa" aria-hidden="true" />
        <div className="hoja-cabecera">
          <h2 className="hoja-titulo" id={idTitulo}>
            {titulo}
          </h2>
          <button type="button" className="btn btn-icono" onClick={onCerrar} aria-label="Cerrar">
            <IconCerrar />
          </button>
        </div>
        <div className="hoja-cuerpo">{children}</div>
        {pie ? <div className="hoja-pie">{pie}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
