// Campos de formulario: Field (envoltorio), TextField, TextAreaField, EuroField,
// DateField, SelectField y Segmentos.
import { useEffect, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { eurosParaInput, parseEuros } from '../../lib/formato';
import { IMPORTE_MAL_ESCRITO } from '../../lib/reglas';

export interface FieldProps {
  label: string;
  /** id del control al que apunta la etiqueta */
  htmlFor?: string;
  error?: string | null;
  ayuda?: string;
  /** Añade "(opcional)" a la etiqueta */
  opcional?: boolean;
  children: ReactNode;
}

/** Envoltorio: etiqueta + control + error/ayuda. */
export function Field({ label, htmlFor, error, ayuda, opcional, children }: FieldProps) {
  return (
    <div className={`campo${error ? ' campo--error' : ''}`}>
      <label className="campo-etiqueta" htmlFor={htmlFor}>
        {label}
        {opcional ? <span className="campo-opcional"> (opcional)</span> : null}
      </label>
      {children}
      {error ? (
        <span className="campo-error" role="alert">
          {error}
        </span>
      ) : ayuda ? (
        <span className="campo-ayuda">{ayuda}</span>
      ) : null}
    </div>
  );
}

interface Comun {
  label: string;
  error?: string | null;
  ayuda?: string;
  opcional?: boolean;
  disabled?: boolean;
  id?: string;
}

export interface TextFieldProps
  extends Comun,
    Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'id' | 'disabled'> {
  value: string;
  onChange: (valor: string) => void;
}

export function TextField({ label, error, ayuda, opcional, id, value, onChange, className, ...resto }: TextFieldProps) {
  const auto = useId();
  const idFinal = id ?? auto;
  return (
    <Field label={label} htmlFor={idFinal} error={error} ayuda={ayuda} opcional={opcional}>
      <input
        type="text"
        autoComplete="off"
        {...resto}
        id={idFinal}
        className={className ? `campo-control ${className}` : 'campo-control'}
        value={value}
        aria-invalid={error ? true : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

export interface TextAreaFieldProps extends Comun {
  value: string;
  onChange: (valor: string) => void;
  placeholder?: string;
  rows?: number;
}

export function TextAreaField({ label, error, ayuda, opcional, id, value, onChange, ...resto }: TextAreaFieldProps) {
  const auto = useId();
  const idFinal = id ?? auto;
  return (
    <Field label={label} htmlFor={idFinal} error={error} ayuda={ayuda} opcional={opcional}>
      <textarea
        rows={3}
        {...resto}
        id={idFinal}
        className="campo-control"
        value={value}
        aria-invalid={error ? true : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

export interface EuroFieldProps extends Comun {
  /** Importe en euros o null si está vacío. NaN = lo escrito no es un importe (ver onChange). */
  value: number | null;
  /**
   * Recibe el importe, null si el campo está vacío, o NaN si lo escrito no es un
   * importe: así el formulario lo sabe y validarCoche / validarLicencia impiden guardar.
   */
  onChange: (valor: number | null) => void;
  placeholder?: string;
}

/** Importe en euros. Acepta "1234,5", "1.234,50"... y avisa (y avisa al formulario) si no es un número. */
export function EuroField({ label, error, ayuda, opcional, id, value, onChange, placeholder, disabled }: EuroFieldProps) {
  const auto = useId();
  const idFinal = id ?? auto;
  const [texto, setTexto] = useState(() => eurosParaInput(value));
  const [malEscrito, setMalEscrito] = useState(false);

  // si el valor cambia desde fuera (otro registro), se refleja
  useEffect(() => {
    if (value !== null && Number.isNaN(value)) return; // mal escrito: se deja lo que hay en pantalla
    setTexto((actual) => (parseEuros(actual) === value ? actual : eurosParaInput(value)));
    setMalEscrito(false);
  }, [value]);

  return (
    <Field
      label={label}
      htmlFor={idFinal}
      error={malEscrito ? IMPORTE_MAL_ESCRITO : error}
      ayuda={ayuda}
      opcional={opcional}
    >
      <div className="campo-con-sufijo">
        <input
          id={idFinal}
          className="campo-control"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder={placeholder ?? '0,00'}
          disabled={disabled}
          value={texto}
          aria-invalid={error || malEscrito ? true : undefined}
          onChange={(e) => {
            const t = e.target.value;
            setTexto(t);
            const n = parseEuros(t);
            const vacio = t.trim() === '';
            setMalEscrito(!vacio && n === null);
            onChange(vacio || n !== null ? n : NaN);
          }}
          onBlur={() => {
            const n = parseEuros(texto);
            if (n !== null) setTexto(eurosParaInput(n));
          }}
        />
        <span className="campo-sufijo" aria-hidden="true">
          €
        </span>
      </div>
    </Field>
  );
}

export interface DateFieldProps extends Comun {
  /** Fecha ISO (aaaa-mm-dd) o null */
  value: string | null;
  onChange: (valor: string | null) => void;
  min?: string;
  max?: string;
}

/** Fecha con el selector nativo del móvil. Guarda ISO; el sistema la enseña dd/mm/aaaa. */
export function DateField({ label, error, ayuda, opcional, id, value, onChange, ...resto }: DateFieldProps) {
  const auto = useId();
  const idFinal = id ?? auto;
  return (
    <Field label={label} htmlFor={idFinal} error={error} ayuda={ayuda} opcional={opcional}>
      <input
        {...resto}
        id={idFinal}
        className="campo-control"
        type="date"
        lang="es-ES"
        value={value ?? ''}
        aria-invalid={error ? true : undefined}
        onChange={(e) => onChange(e.target.value || null)}
      />
    </Field>
  );
}

export interface Opcion<T extends string = string> {
  valor: T;
  etiqueta: string;
  disabled?: boolean;
}

export interface SelectFieldProps<T extends string = string> extends Comun {
  /** '' = ninguna opción elegida */
  value: T | '';
  onChange: (valor: T | '') => void;
  opciones: Opcion<T>[];
  /** Texto de la opción vacía (p. ej. "Sin empresa"). Si no se pasa no hay opción vacía. */
  vacio?: string;
}

export function SelectField<T extends string = string>({
  label,
  error,
  ayuda,
  opcional,
  id,
  value,
  onChange,
  opciones,
  vacio,
  disabled,
}: SelectFieldProps<T>) {
  const auto = useId();
  const idFinal = id ?? auto;
  return (
    <Field label={label} htmlFor={idFinal} error={error} ayuda={ayuda} opcional={opcional}>
      <select
        id={idFinal}
        className="campo-control"
        value={value}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        onChange={(e) => onChange(e.target.value as T | '')}
      >
        {vacio !== undefined ? <option value="">{vacio}</option> : null}
        {opciones.map((o) => (
          <option key={o.valor} value={o.valor} disabled={o.disabled}>
            {o.etiqueta}
          </option>
        ))}
      </select>
    </Field>
  );
}

export interface SegmentosProps<T extends string = string> {
  /** Etiqueta accesible del grupo */
  label: string;
  /** Si es true la etiqueta se ve encima; si no, solo la leen los lectores de pantalla */
  mostrarLabel?: boolean;
  value: T | null;
  onChange: (valor: T) => void;
  opciones: Opcion<T>[];
}

/** Selector segmentado para 2-3 opciones (p. ej. Compra / Renting). */
export function Segmentos<T extends string = string>({ label, mostrarLabel, value, onChange, opciones }: SegmentosProps<T>) {
  return (
    <div className="campo">
      {mostrarLabel ? <span className="campo-etiqueta">{label}</span> : null}
      <div className="segmentos" role="radiogroup" aria-label={label}>
        {opciones.map((o) => (
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={value === o.valor}
            disabled={o.disabled}
            className={`segmento${value === o.valor ? ' activo' : ''}`}
            onClick={() => onChange(o.valor)}
          >
            {o.etiqueta}
          </button>
        ))}
      </div>
    </div>
  );
}
