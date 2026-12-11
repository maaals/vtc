// Interruptor "Trabajando". A diferencia del Switch genérico, cuando el coche no
// puede trabajar NO se desactiva del todo: se ve apagado pero al tocarlo explica por qué.
import { useId } from 'react';
import { useToast } from '../ui';
import './coches.css';

export interface InterruptorTrabajandoProps {
  checked: boolean;
  onChange: (valor: boolean) => void;
  /** Motivo largo (para el aviso) por el que no se puede encender. undefined = se puede. */
  motivo?: string;
  /** Explicación corta visible junto al interruptor cuando está bloqueado. */
  motivoCorto?: string;
  /** Nombre accesible, p. ej. "Trabajando, 1234 ABC" */
  ariaLabel?: string;
  ocupado?: boolean;
}

export function InterruptorTrabajando({ checked, onChange, motivo, motivoCorto, ariaLabel, ocupado }: InterruptorTrabajandoProps) {
  const toast = useToast();
  const idMotivo = useId();
  // si ya está trabajando siempre se puede parar
  const bloqueado = !checked && !!motivo;

  return (
    <span className="coche-interruptor">
      <button
        type="button"
        className="interruptor"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel}
        aria-disabled={bloqueado || ocupado ? true : undefined}
        aria-describedby={bloqueado && motivoCorto ? idMotivo : undefined}
        onClick={() => {
          if (ocupado) return;
          if (bloqueado) {
            toast.info(motivo ?? 'Este coche no puede trabajar todavía.');
            return;
          }
          onChange(!checked);
        }}
      >
        <span className="interruptor-pista" aria-hidden="true" />
        <span className="coche-interruptor-textos">
          <span className="interruptor-texto">Trabajando</span>
          {bloqueado && motivoCorto ? (
            <span className="coche-interruptor-motivo" id={idMotivo}>
              {motivoCorto}
            </span>
          ) : null}
        </span>
      </button>
    </span>
  );
}
