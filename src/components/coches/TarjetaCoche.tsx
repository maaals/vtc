// Tarjeta de un coche en la lista, con las acciones rápidas (trabajando / licencia).
import { memo } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Boton, IconCoche, IconConductor, IconEmpresa, IconMapa } from '../ui';
import { estadoCoche, SIN_ASIGNAR } from '../../lib/reglas';
import { textoOVacio } from '../../lib/formato';
import type { Coche, Licencia } from '../../lib/types';
import { InterruptorTrabajando } from './InterruptorTrabajando';
import { Matricula } from './Matricula';
import { motivoCortoNoTrabaja } from './acciones';
import './coches.css';

export interface TarjetaCocheProps {
  coche: Coche;
  licencia: Licencia | undefined;
  empresa: string;
  conductor: string;
  /** Motivo largo por el que no puede trabajar (undefined si puede) */
  motivo: string | undefined;
  onTrabajando: (coche: Coche, valor: boolean) => void;
  onLicencia: (coche: Coche) => void;
}

export const TarjetaCoche = memo(function TarjetaCoche({
  coche,
  licencia,
  empresa,
  conductor,
  motivo,
  onTrabajando,
  onLicencia,
}: TarjetaCocheProps) {
  const estado = estadoCoche(coche);
  return (
    <li className="coche-tarjeta">
      <Link to={`/coches/${coche.id}`} className="coche-resumen" aria-label={`Ver la ficha del coche ${coche.matricula}`}>
        <span className="coche-resumen-cabecera">
          <Matricula texto={coche.matricula} />
          <Badge>{estado}</Badge>
        </span>
        <span className="coche-detalles">
          <span className="coche-detalle">
            <IconCoche size={16} aria-hidden="true" />
            <span className="solo-lectores">Marca y modelo: </span>
            <span className="truncar">{textoOVacio(coche.marca_modelo)}</span>
          </span>
          <span className="coche-detalle">
            <IconEmpresa size={16} aria-hidden="true" />
            <span className="solo-lectores">Empresa: </span>
            <span className="truncar">{empresa}</span>
          </span>
          <span className="coche-detalle">
            <IconMapa size={16} aria-hidden="true" />
            <span className="solo-lectores">Ciudad: </span>
            <span className="truncar">{licencia ? `${licencia.ciudad} · ${licencia.referencia}` : SIN_ASIGNAR}</span>
          </span>
          <span className="coche-detalle">
            <IconConductor size={16} aria-hidden="true" />
            <span className="solo-lectores">Conductor: </span>
            <span className="truncar">{conductor}</span>
          </span>
        </span>
      </Link>
      <div className="coche-acciones">
        <InterruptorTrabajando
          checked={coche.trabajando}
          onChange={(v) => onTrabajando(coche, v)}
          motivo={motivo}
          motivoCorto={motivoCortoNoTrabaja(licencia)}
          ariaLabel={`Trabajando, ${coche.matricula}`}
        />
        <Boton
          variante="secundario"
          pequeno
          onClick={() => onLicencia(coche)}
          aria-label={licencia ? `Cambiar la licencia del ${coche.matricula}` : `Asignar licencia al ${coche.matricula}`}
        >
          {licencia ? 'Cambiar' : 'Asignar licencia'}
        </Boton>
      </div>
    </li>
  );
});
