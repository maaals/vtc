// Progresión visual de una licencia: Pedida → Concedida → Con coche → Trabajando.
import { IconCheck } from '../ui';
import { PASOS_LICENCIA, type EstadoLicenciaVisible } from '../../lib/reglas';
import { tonoDeEstado } from './TarjetaLicencia';
import './licencias.css';

/** Solo para licencias nuestras: una vendida no tiene progreso (no se pinta nada). */
export function Progreso({ estado }: { estado: EstadoLicenciaVisible }) {
  const actual = PASOS_LICENCIA.indexOf(estado);
  if (actual < 0) return null;
  return (
    <ol className="lic-pasos" aria-label={`Progreso: ${estado}`} style={{ ['--lic-tono' as string]: tonoDeEstado(estado) }}>
      {PASOS_LICENCIA.map((paso, i) => {
        const clase = i < actual ? 'lic-paso lic-paso--hecho' : i === actual ? 'lic-paso lic-paso--actual' : 'lic-paso';
        return (
          <li key={paso} className={clase} aria-current={i === actual ? 'step' : undefined}>
            <span className="lic-paso-punto" aria-hidden="true">
              {i < actual ? <IconCheck size={16} /> : i + 1}
            </span>
            <span className="lic-paso-texto">{paso}</span>
          </li>
        );
      })}
    </ol>
  );
}
