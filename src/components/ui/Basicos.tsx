// Componentes pequeños: Badge, Chip, FilterChips, SearchInput, Switch, EmptyState,
// ConfirmDialog, Fab y Boton.
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconBuscar, IconCerrar, IconPlus } from './icons';

// ------------------------------------------------------------------ Badge

export type Tono = 'verde' | 'ambar' | 'gris' | 'azul' | 'turquesa' | 'rojo' | 'malva';

/** Color de cada estado de coche o licencia. */
export const TONO_ESTADO: Record<string, Tono> = {
  Trabajando: 'verde',
  Parado: 'ambar',
  'Con coche': 'ambar',
  'Sin asignar': 'gris',
  Pedida: 'azul',
  Concedida: 'turquesa',
  Vendida: 'malva',
};

/** Variable CSS del color principal de un tono: var(--color-verde)... */
export function colorDeTono(tono: Tono): string {
  return `var(--color-${tono})`;
}

export interface BadgeProps {
  /** Texto. Si es un estado conocido ('Trabajando', 'Parado', 'Sin asignar', 'Pedida', 'Concedida', 'Con coche', 'Vendida') el color sale solo. */
  children: ReactNode;
  /** Fuerza el color */
  tono?: Tono;
  /** Versión pequeña (etiquetas secundarias como "con coche") */
  pequeno?: boolean;
  /** Solo borde, sin fondo */
  contorno?: boolean;
  /** Sin el punto de color */
  sinPunto?: boolean;
}

export function Badge({ children, tono, pequeno, contorno, sinPunto }: BadgeProps) {
  const t = tono ?? (typeof children === 'string' ? TONO_ESTADO[children] : undefined) ?? 'gris';
  const clases = ['badge', `badge--${t}`];
  if (pequeno) clases.push('badge--s');
  if (contorno) clases.push('badge--contorno');
  if (sinPunto) clases.push('badge--sin-punto');
  return <span className={clases.join(' ')}>{children}</span>;
}

// ------------------------------------------------------------------ Chips

export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  activo?: boolean;
  /** Número a la derecha del texto */
  cuenta?: number;
}

export function Chip({ activo, cuenta, children, className, ...resto }: ChipProps) {
  return (
    <button
      type="button"
      {...resto}
      className={`chip${activo ? ' activo' : ''}${className ? ` ${className}` : ''}`}
      aria-pressed={activo ? true : false}
    >
      {children}
      {cuenta !== undefined ? <span className="chip-cuenta">{cuenta}</span> : null}
    </button>
  );
}

export interface OpcionFiltro<T extends string = string> {
  valor: T;
  etiqueta: string;
  cuenta?: number;
}

export interface FilterChipsProps<T extends string = string> {
  opciones: OpcionFiltro<T>[];
  valor: T;
  onChange: (valor: T) => void;
  /** Nombre del grupo para lectores de pantalla (p. ej. "Filtrar por estado") */
  ariaLabel: string;
  /** Si es true las fichas saltan de línea en vez de deslizarse en horizontal */
  envolver?: boolean;
}

/** Fila de filtros de selección única, deslizable en horizontal. */
export function FilterChips<T extends string = string>({ opciones, valor, onChange, ariaLabel, envolver }: FilterChipsProps<T>) {
  return (
    <div className={`chips${envolver ? ' chips--envolver' : ''}`} role="group" aria-label={ariaLabel}>
      {opciones.map((o) => (
        <Chip key={o.valor} activo={o.valor === valor} cuenta={o.cuenta} onClick={() => onChange(o.valor)}>
          {o.etiqueta}
        </Chip>
      ))}
    </div>
  );
}

// ------------------------------------------------------------ SearchInput

export interface SearchInputProps {
  value: string;
  onChange: (valor: string) => void;
  placeholder?: string;
  /** Etiqueta accesible (por defecto el placeholder o "Buscar") */
  ariaLabel?: string;
  autoFocus?: boolean;
}

export function SearchInput({ value, onChange, placeholder = 'Buscar', ariaLabel, autoFocus }: SearchInputProps) {
  return (
    <div className="buscador">
      <IconBuscar size={20} />
      <input
        type="search"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        autoFocus={autoFocus}
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      {value ? (
        <button type="button" className="btn btn-icono buscador-limpiar" aria-label="Borrar búsqueda" onClick={() => onChange('')}>
          <IconCerrar size={18} />
        </button>
      ) : null}
    </div>
  );
}

// ----------------------------------------------------------------- Switch

export interface SwitchProps {
  checked: boolean;
  onChange: (valor: boolean) => void;
  /** Texto visible junto al interruptor (y nombre accesible) */
  label?: string;
  /** Nombre accesible. Si se pasa, manda sobre el label visible (p. ej. "1234 ABC trabajando"). */
  ariaLabel?: string;
  disabled?: boolean;
}

export function Switch({ checked, onChange, label, ariaLabel, disabled }: SwitchProps) {
  return (
    <button
      type="button"
      className="interruptor"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className="interruptor-pista" aria-hidden="true" />
      {label ? <span className="interruptor-texto">{label}</span> : null}
    </button>
  );
}

// ------------------------------------------------------------- EmptyState

export interface EmptyStateProps {
  /** Icono (p. ej. <IconCoche size={28} />) */
  icono?: ReactNode;
  titulo: string;
  texto?: string;
  /** Botón u otra acción bajo el texto */
  accion?: ReactNode;
}

export function EmptyState({ icono, titulo, texto, accion }: EmptyStateProps) {
  return (
    <div className="vacio">
      {icono ? <div className="vacio-icono">{icono}</div> : null}
      <p className="vacio-titulo">{titulo}</p>
      {texto ? <p className="texto-s">{texto}</p> : null}
      {accion ? <div className="vacio-accion">{accion}</div> : null}
    </div>
  );
}

// ---------------------------------------------------------- ConfirmDialog

export interface ConfirmDialogProps {
  abierto: boolean;
  titulo: string;
  mensaje?: ReactNode;
  /** Texto del botón de confirmar (por defecto "Aceptar") */
  textoConfirmar?: string;
  /** Texto del botón de cancelar (por defecto "Cancelar") */
  textoCancelar?: string;
  /** Botón de confirmar en rojo (borrados) */
  peligro?: boolean;
  /** Desactiva los botones mientras se ejecuta la acción */
  ocupado?: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
}

export function ConfirmDialog({
  abierto,
  titulo,
  mensaje,
  textoConfirmar = 'Aceptar',
  textoCancelar = 'Cancelar',
  peligro,
  ocupado,
  onConfirmar,
  onCancelar,
}: ConfirmDialogProps) {
  const idTitulo = useId();
  const idMensaje = useId();
  const ref = useRef<HTMLDivElement>(null);
  const cancelarRef = useRef(onCancelar);
  cancelarRef.current = onCancelar;

  useEffect(() => {
    if (!abierto) return;
    ref.current?.focus({ preventScroll: true });
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        cancelarRef.current();
      }
    };
    document.addEventListener('keydown', tecla, true);
    return () => document.removeEventListener('keydown', tecla, true);
  }, [abierto]);

  if (!abierto) return null;

  return createPortal(
    <div
      className="dialogo-fondo"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !ocupado) onCancelar();
      }}
    >
      <div
        className="dialogo"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        aria-describedby={mensaje ? idMensaje : undefined}
        tabIndex={-1}
        ref={ref}
      >
        <h2 className="dialogo-titulo" id={idTitulo}>
          {titulo}
        </h2>
        {mensaje ? (
          <div className="dialogo-mensaje" id={idMensaje}>
            {mensaje}
          </div>
        ) : null}
        <div className="botonera">
          <button type="button" className="btn btn-secundario" onClick={onCancelar} disabled={ocupado}>
            {textoCancelar}
          </button>
          <button
            type="button"
            className={`btn ${peligro ? 'btn-peligro' : 'btn-primario'}`}
            onClick={onConfirmar}
            disabled={ocupado}
          >
            {textoConfirmar}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// -------------------------------------------------------------------- Fab

export interface FabProps {
  onClick: () => void;
  /** Nombre accesible (por defecto "Añadir") */
  ariaLabel?: string;
  icono?: ReactNode;
}

export function Fab({ onClick, ariaLabel = 'Añadir', icono }: FabProps) {
  return (
    <button type="button" className="fab" onClick={onClick} aria-label={ariaLabel}>
      {icono ?? <IconPlus size={28} />}
    </button>
  );
}

// ------------------------------------------------------------------ Boton

export interface BotonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: 'primario' | 'secundario' | 'peligro' | 'peligro-suave' | 'texto' | 'neutro';
  /** Ocupa todo el ancho */
  bloque?: boolean;
  pequeno?: boolean;
  /** Icono a la izquierda del texto */
  icono?: ReactNode;
}

export function Boton({ variante = 'neutro', bloque, pequeno, icono, className, children, type = 'button', ...resto }: BotonProps) {
  const clases = ['btn'];
  if (variante !== 'neutro') clases.push(`btn-${variante}`);
  if (bloque) clases.push('btn-bloque');
  if (pequeno) clases.push('btn-s');
  if (className) clases.push(className);
  return (
    <button type={type} {...resto} className={clases.join(' ')}>
      {icono}
      {children}
    </button>
  );
}
