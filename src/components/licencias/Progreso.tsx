// Progresión visual de una licencia: Pedida → Concedida → Con coche → Trabajando.
import { IconCheck } from '../ui';
import { ESTADOS_LICENCIA, type EstadoLicenciaVisible } from '../../lib/reglas';
import { tonoDeEstado } from './TarjetaLicencia';
import './licencias.css';

export function Progreso({ estado }: { estado: EstadoLicenciaVisible }) {
  const actual = ESTADOS_LICENCIA.indexOf(estado);
  return (
    <ol className="lic-pasos" aria-label={`Progreso: ${estado}`} style={{ ['--lic-tono' as string]: tonoDeEstado(estado) }}>
      {ESTADOS_LICENCIA.map((paso, i) => {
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
