import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fijarFiltrosCoches } from '../components/coches/filtros';
import { guardarScrollLicencias } from '../components/licencias/scroll';
import { DetalleCiudad } from '../components/mapa/DetalleCiudad';
import { MapaCiudades, type PuntoMapa } from '../components/mapa/MapaCiudades';
import '../components/mapa/mapa.css';
import { IconAlerta, IconCheck, IconChevronDerecha } from '../components/ui';
import { DIAS_AVISO, calcularAlertas, resumenAlertas } from '../lib/alertas';
import { ciudadesMapa, cochesDeCiudad } from '../lib/mapa';
import { useStore } from '../lib/store';

export default function Inicio() {
  const { contadores, licencias, coches, sesion } = useStore();
  const ciudades = useMemo(() => ciudadesMapa(licencias, coches), [licencias, coches]);
  const [abierta, setAbierta] = useState<string | null>(null);
  const ciudadAbierta = ciudades.find((c) => c.ciudad === abierta) ?? null;

  const puntos = useMemo<PuntoMapa[]>(
    () =>
      ciudades.flatMap((c) =>
        c.coords
          ? [
              {
                ciudad: c.ciudad,
                lat: c.coords.lat,
                lng: c.coords.lng,
                coches: cochesDeCiudad(c),
                trabajando: c.trabajando.length,
                parados: c.parados.length,
              },
            ]
          : [],
      ),
    [ciudades],
  );
  const sinUbicar = ciudades.filter((c) => !c.coords).length;
  const alertas = useMemo(() => resumenAlertas(calcularAlertas(coches, licencias)), [coches, licencias]);
  const tactil = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

  return (
    <div className="pagina">
      <p className="texto-2">Hola, {sesion?.nombre ?? ''}</p>

      <section className="contadores" aria-label="Resumen">
        <Link
          to="/coches"
          className="contador"
          style={{ ['--tono' as string]: 'var(--color-verde)' }}
          onClick={() => fijarFiltrosCoches({ estado: 'Trabajando' })}
        >
          <span className="contador-numero">{contadores.trabajando}</span>
          <span className="contador-etiqueta">Trabajando</span>
          <span className="contador-nota">de {contadores.totalCoches} coches</span>
        </Link>
        {/* "obtenidas" = todas las concedidas (con coche o sin él): no hay un único filtro que lo muestre */}
        <Link
          to="/licencias"
          className="contador"
          style={{ ['--tono' as string]: 'var(--color-turquesa)' }}
          onClick={() => guardarScrollLicencias(0)}
        >
          <span className="contador-numero">{contadores.licenciasObtenidas}</span>
          <span className="contador-etiqueta">Licencias obtenidas</span>
          <span className="contador-nota">{contadores.licenciasLibres} sin coche</span>
        </Link>
        <Link
          to="/licencias?estado=Pedida"
          className="contador"
          style={{ ['--tono' as string]: 'var(--color-azul)' }}
          onClick={() => guardarScrollLicencias(0)}
        >
          <span className="contador-numero">{contadores.licenciasPedidas}</span>
          <span className="contador-etiqueta">Licencias pedidas</span>
          <span className="contador-nota">de {contadores.totalLicencias} en total</span>
        </Link>
        <Link
          to="/coches"
          className="contador"
          style={{ ['--tono' as string]: 'var(--color-ambar)' }}
          onClick={() => fijarFiltrosCoches({ estado: 'Parado' })}
        >
          <span className="contador-numero">{contadores.cochesParados}</span>
          <span className="contador-etiqueta">Coches parados</span>
          <span className="contador-nota">y {contadores.cochesSinAsignar} sin asignar</span>
        </Link>
      </section>

      {alertas.total > 0 ? (
        <Link to="/alertas" className={`aviso-alertas aviso-alertas--${alertas.vencidas > 0 ? 'rojo' : 'ambar'}`}>
          <IconAlerta size={24} />
          <span className="aviso-alertas-texto">
            <strong>{alertas.total === 1 ? '1 alerta' : `${alertas.total} alertas`}</strong>
            {[
              alertas.vencidas > 0 ? (alertas.vencidas === 1 ? '1 vencida' : `${alertas.vencidas} vencidas`) : null,
              alertas.proximas > 0 ? `${alertas.proximas} en los próximos ${DIAS_AVISO} días` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          <IconChevronDerecha size={20} />
        </Link>
      ) : (
        <Link to="/alertas" className="aviso-alertas">
          <IconCheck size={22} />
          <span className="aviso-alertas-texto">Sin vencimientos en los próximos {DIAS_AVISO} días</span>
          <IconChevronDerecha size={20} />
        </Link>
      )}

      <section className="pila-s" aria-labelledby="titulo-mapa">
        <h2 className="seccion-titulo" id="titulo-mapa">
          Mapa
        </h2>
        <MapaCiudades puntos={puntos} onCiudad={setAbierta} />
        <div className="mapa-leyenda" aria-hidden="true">
          <span>
            <i className="ley-verde" /> Todos trabajando
          </span>
          <span>
            <i className="ley-ambar" /> Hay coches parados
          </span>
          <span>
            <i className="ley-vacio" /> Sin coches
          </span>
        </div>
        <p className="mapa-nota">
          El número es la cantidad de coches. Toca una ciudad para ver el detalle
          {tactil ? '; usa dos dedos para mover el mapa' : ''}.
          {sinUbicar > 0
            ? ` ${sinUbicar === 1 ? 'Hay 1 ciudad que no reconozco' : `Hay ${sinUbicar} ciudades que no reconozco`} y no ${sinUbicar === 1 ? 'sale' : 'salen'} en el mapa: ${sinUbicar === 1 ? 'está' : 'están'} en la lista de abajo.`
            : ''}
        </p>
      </section>

      {ciudades.length > 0 || contadores.cochesSinAsignar > 0 ? (
        <section className="pila-s" aria-labelledby="titulo-ciudades">
          <h2 className="seccion-titulo" id="titulo-ciudades">
            Por ciudad
          </h2>
          <ul className="lista">
            {ciudades.map((c) => (
              <li key={c.ciudad}>
                <button type="button" className="fila" onClick={() => setAbierta(c.ciudad)}>
                  <div className="fila-cuerpo">
                    <div className="fila-titulo">{c.ciudad}</div>
                    <div className="fila-sub">
                      {c.concedidas} concedidas · {c.pedidas} pedidas
                      {c.coords ? '' : ' · no está en el mapa'}
                    </div>
                  </div>
                  <div className="fila-fin texto-s" style={{ color: 'var(--color-texto-2)' }}>
                    <span>
                      <strong style={{ color: 'var(--color-verde)' }}>{c.trabajando.length}</strong> trabajando
                      {c.parados.length > 0 ? (
                        <>
                          {' · '}
                          <strong style={{ color: 'var(--color-ambar)' }}>{c.parados.length}</strong>{' '}
                          {c.parados.length === 1 ? 'parado' : 'parados'}
                        </>
                      ) : null}
                    </span>
                    <IconChevronDerecha size={18} />
                  </div>
                </button>
              </li>
            ))}
            {contadores.cochesSinAsignar > 0 ? (
              <li>
                <Link to="/coches" className="fila" onClick={() => fijarFiltrosCoches({ estado: 'Sin asignar' })}>
                  <div className="fila-cuerpo">
                    <div className="fila-titulo">Sin asignar</div>
                    <div className="fila-sub">Coches que aún no tienen licencia</div>
                  </div>
                  <div className="fila-fin texto-s" style={{ color: 'var(--color-texto-2)' }}>
                    <span>
                      <strong>{contadores.cochesSinAsignar}</strong>{' '}
                      {contadores.cochesSinAsignar === 1 ? 'coche' : 'coches'}
                    </span>
                    <IconChevronDerecha size={18} />
                  </div>
                </Link>
              </li>
            ) : null}
          </ul>
        </section>
      ) : null}

      <DetalleCiudad ciudad={ciudadAbierta} onCerrar={() => setAbierta(null)} />
    </div>
  );
}
