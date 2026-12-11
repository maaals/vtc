// Contenido de la hoja "Añadir" (botón "+"): elegir coche o licencia, el
// formulario de alta rápida y la pantalla final con "Añadir otro".
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Boton, IconAviso, IconCheck, IconChevronDerecha, IconCoche, IconLicencia } from '../ui';
import { AltaCoche } from './AltaCoche';
import { AltaLicencia } from './AltaLicencia';
import type { AltaHecha } from './Seccion';
import './alta.css';

export interface AltaRapidaProps {
  /** Cierra la hoja (llamar al terminar o cancelar). */
  onClose: () => void;
  /** Avisa de si hay un formulario a medias (para no cerrarlo al tocar fuera) y del título del paso. */
  onEstado?: (estado: EstadoAlta) => void;
}

export interface EstadoAlta {
  titulo: string;
  /** true mientras se rellena un formulario: la hoja no debe cerrarse al tocar fuera */
  protegido: boolean;
}

type Paso = 'menu' | 'coche' | 'licencia';

export function AltaRapida({ onClose, onEstado }: AltaRapidaProps) {
  const navigate = useNavigate();
  const [paso, setPaso] = useState<Paso>('menu');
  const [hecho, setHecho] = useState<AltaHecha | null>(null);

  const enFormulario = !hecho && paso !== 'menu';
  useEffect(() => {
    onEstado?.({
      titulo: !enFormulario ? 'Añadir' : paso === 'coche' ? 'Añadir coche' : 'Añadir licencia',
      protegido: enFormulario,
    });
  }, [enFormulario, paso, onEstado]);

  if (hecho) {
    const esCoche = hecho.tipo === 'coche';
    return (
      <div className="alta-hecho">
        <span className="alta-hecho-icono" aria-hidden="true">
          <IconCheck size={30} />
        </span>
        <p className="alta-hecho-titulo" role="status">
          {esCoche ? 'Coche añadido' : 'Licencia añadida'}
        </p>
        <p className="alta-hecho-detalle">
          <span className="matricula">{hecho.nombre}</span>
          {hecho.detalle ? ` · ${hecho.detalle}` : ''}
        </p>
        {hecho.aviso ? (
          <div className="alta-hecho-aviso" role="alert">
            <IconAviso size={20} />
            <span>{hecho.aviso}</span>
          </div>
        ) : null}
        <div className="alta-hecho-acciones">
          <Boton
            variante="primario"
            bloque
            autoFocus
            onClick={() => {
              setHecho(null);
              setPaso(hecho.tipo);
            }}
          >
            {esCoche ? 'Añadir otro coche' : 'Añadir otra licencia'}
          </Boton>
          <Boton variante="secundario" bloque onClick={onClose}>
            Cerrar
          </Boton>
          <Boton
            variante="texto"
            bloque
            onClick={() => {
              onClose();
              navigate(esCoche ? `/coches/${hecho.id}` : `/licencias/${hecho.id}`);
            }}
          >
            {esCoche ? 'Ver la ficha del coche' : 'Ver la ficha de la licencia'}
          </Boton>
        </div>
      </div>
    );
  }

  if (paso === 'coche') return <AltaCoche onVolver={() => setPaso('menu')} onHecho={setHecho} />;
  if (paso === 'licencia') return <AltaLicencia onVolver={() => setPaso('menu')} onHecho={setHecho} />;

  return (
    <div className="alta-opciones">
      <button type="button" className="alta-opcion" onClick={() => setPaso('coche')}>
        <span className="alta-opcion-icono">
          <IconCoche size={24} />
        </span>
        <span className="alta-opcion-texto">
          <span className="alta-opcion-titulo">Añadir coche</span>
          <span className="texto-s texto-2">Solo hace falta la matrícula</span>
        </span>
        <span className="alta-opcion-fin">
          <IconChevronDerecha size={20} />
        </span>
      </button>
      <button type="button" className="alta-opcion" onClick={() => setPaso('licencia')}>
        <span className="alta-opcion-icono">
          <IconLicencia size={24} />
        </span>
        <span className="alta-opcion-texto">
          <span className="alta-opcion-titulo">Añadir licencia</span>
          <span className="texto-s texto-2">Ciudad y referencia</span>
        </span>
        <span className="alta-opcion-fin">
          <IconChevronDerecha size={20} />
        </span>
      </button>
    </div>
  );
}

export default AltaRapida;
