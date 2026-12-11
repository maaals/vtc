// Tarjeta de una licencia en la lista, con sus acciones rápidas.
import { memo } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Boton, Switch, TONO_ESTADO, colorDeTono } from '../ui';
import { formatFecha } from '../../lib/formato';
import type { EstadoLicenciaVisible } from '../../lib/reglas';
import type { Coche, Licencia } from '../../lib/types';
import type { AccionesLicencia } from './acciones';
import './licencias.css';

export interface TarjetaLicenciaProps {
  licencia: Licencia;
  estado: EstadoLicenciaVisible;
  coche: Coche | undefined;
  /** Nombre de la empresa o null si no tiene. */
  empresa: string | null;
  acciones: AccionesLicencia;
}

export function tonoDeEstado(estado: EstadoLicenciaVisible): string {
  return colorDeTono(TONO_ESTADO[estado] ?? 'gris');
}

export const TarjetaLicencia = memo(function TarjetaLicencia({ licencia, estado, coche, empresa, acciones }: TarjetaLicenciaProps) {
  const pedida = licencia.estado === 'pedida';
  return (
    <li className="lic-tarjeta" style={{ ['--lic-tono' as string]: tonoDeEstado(estado) }}>
      <Link to={`/licencias/${encodeURIComponent(licencia.id)}`} className="lic-tarjeta-enlace">
        <div className="linea-entre">
          <span className="lic-ref">{licencia.referencia}</span>
          <span className="lic-estados">
            {pedida && coche ? (
              <Badge tono="gris" pequeno contorno sinPunto>
                con coche
              </Badge>
            ) : null}
            <Badge>{estado}</Badge>
          </span>
        </div>
        <div className="texto-s truncar" style={{ marginTop: 2 }}>
          {licencia.ciudad}
          <span className="texto-2"> · {empresa ?? 'Sin empresa'}</span>
        </div>
        <div className="lic-meta">
          <span>Coche: {coche ? <span className="matricula">{coche.matricula}</span> : '—'}</span>
          <span>Solicitud: {formatFecha(licencia.fecha_solicitud)}</span>
          {!pedida ? <span>Concesión: {formatFecha(licencia.fecha_concesion)}</span> : null}
        </div>
      </Link>
      <div className="lic-acciones">
        {pedida ? (
          <Boton variante="secundario" pequeno onClick={() => acciones.conceder(licencia)}>
            Marcar concedida
          </Boton>
        ) : null}
        {coche ? (
          <Boton variante="texto" pequeno onClick={() => acciones.quitar(licencia)}>
            Quitar coche
          </Boton>
        ) : (
          <Boton variante={pedida ? 'texto' : 'secundario'} pequeno onClick={() => acciones.asignar(licencia)}>
            Asignar coche
          </Boton>
        )}
        {!pedida && coche ? (
          <Switch
            checked={coche.trabajando}
            onChange={(v) => acciones.trabajando(licencia, v)}
            label="Trabajando"
            ariaLabel={`${coche.matricula} trabajando`}
          />
        ) : null}
      </div>
    </li>
  );
});
