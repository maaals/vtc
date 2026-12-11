// Hoja con lo que hay en una ciudad: coches trabajando, coches parados y licencias sin coche.
import { Link, useNavigate } from 'react-router-dom';
import { cochesDeCiudad, type CiudadMapa } from '../../lib/mapa';
import { useStore } from '../../lib/store';
import type { Coche } from '../../lib/types';
import { fijarFiltrosCoches } from '../coches/filtros';
import { Matricula } from '../coches/Matricula';
import { guardarScrollLicencias } from '../licencias/scroll';
import { Badge, Boton, BottomSheet } from '../ui';
import './mapa.css';

/** Licencias sin coche que se enseñan antes de remitir a la lista completa. */
const MAX_LICENCIAS = 12;

export interface DetalleCiudadProps {
  ciudad: CiudadMapa | null;
  onCerrar: () => void;
}

export function DetalleCiudad({ ciudad, onCerrar }: DetalleCiudadProps) {
  const navigate = useNavigate();
  const { nombreConductor } = useStore();

  const verCoches = () => {
    if (!ciudad) return;
    fijarFiltrosCoches({ ciudad: ciudad.ciudad });
    navigate('/coches');
  };
  const verLicencias = () => {
    if (!ciudad) return;
    guardarScrollLicencias(0);
    navigate(`/licencias?ciudad=${encodeURIComponent(ciudad.ciudad)}`);
  };

  const filaCoche = (c: Coche) => {
    const extra = [c.marca_modelo, c.conductor_id ? nombreConductor(c.conductor_id) : null].filter(Boolean).join(' · ');
    return (
      <Link key={c.id} to={`/coches/${c.id}`} className="ciudad-coche">
        <Matricula texto={c.matricula} />
        <span className="ciudad-coche-texto">{extra}</span>
      </Link>
    );
  };

  const libres = ciudad?.licenciasSinCoche ?? [];
  const libresConcedidas = libres.filter((l) => l.estado === 'concedida').length;
  const libresPedidas = libres.length - libresConcedidas;

  return (
    <BottomSheet
      abierto={ciudad != null}
      onCerrar={onCerrar}
      titulo={ciudad?.ciudad}
      pie={
        <div className="ciudad-pie">
          <Boton variante="secundario" onClick={verCoches} disabled={!ciudad || cochesDeCiudad(ciudad) === 0}>
            Ver coches
          </Boton>
          <Boton variante="secundario" onClick={verLicencias}>
            Ver licencias
          </Boton>
        </div>
      }
    >
      {ciudad ? (
        <div className="pila">
          <div className="ciudad-resumen">
            <Badge tono="gris" sinPunto>
              {cochesDeCiudad(ciudad) === 1 ? '1 coche' : `${cochesDeCiudad(ciudad)} coches`}
            </Badge>
            <Badge tono="turquesa" sinPunto>
              {ciudad.concedidas} {ciudad.concedidas === 1 ? 'licencia concedida' : 'licencias concedidas'}
            </Badge>
            {ciudad.pedidas > 0 ? (
              <Badge tono="azul" sinPunto>
                {ciudad.pedidas} {ciudad.pedidas === 1 ? 'pedida' : 'pedidas'}
              </Badge>
            ) : null}
          </div>

          <section className="ciudad-grupo">
            <h3>
              <Badge tono="verde">Trabajando</Badge> {ciudad.trabajando.length}
            </h3>
            {ciudad.trabajando.length > 0 ? (
              <div className="ciudad-coches">{ciudad.trabajando.map(filaCoche)}</div>
            ) : (
              <p className="ciudad-nada">Ningún coche trabajando.</p>
            )}
          </section>

          <section className="ciudad-grupo">
            <h3>
              <Badge tono="ambar">Parados</Badge> {ciudad.parados.length}
            </h3>
            {ciudad.parados.length > 0 ? (
              <div className="ciudad-coches">{ciudad.parados.map(filaCoche)}</div>
            ) : (
              <p className="ciudad-nada">Ningún coche parado.</p>
            )}
          </section>

          <section className="ciudad-grupo">
            <h3>
              <Badge tono="gris">Licencias sin coche</Badge> {libres.length}
            </h3>
            {libres.length > 0 ? (
              <>
                <p className="ciudad-nada">
                  {libresConcedidas} {libresConcedidas === 1 ? 'concedida' : 'concedidas'}
                  {libresPedidas > 0 ? ` · ${libresPedidas} ${libresPedidas === 1 ? 'pedida' : 'pedidas'}` : ''}
                </p>
                <div className="ciudad-licencias">
                  {libres.slice(0, MAX_LICENCIAS).map((l) => (
                    <Link
                      key={l.id}
                      to={`/licencias/${l.id}`}
                      className={`ciudad-licencia${l.estado === 'pedida' ? ' ciudad-licencia--pedida' : ''}`}
                      title={l.estado === 'pedida' ? 'Pedida' : 'Concedida'}
                    >
                      {l.referencia}
                    </Link>
                  ))}
                  {libres.length > MAX_LICENCIAS ? (
                    <button type="button" className="ciudad-licencia" onClick={verLicencias}>
                      y {libres.length - MAX_LICENCIAS} más
                    </button>
                  ) : null}
                </div>
              </>
            ) : (
              <p className="ciudad-nada">Todas las licencias tienen coche.</p>
            )}
          </section>
        </div>
      ) : null}
    </BottomSheet>
  );
}
