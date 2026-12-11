// Mapa de España (Leaflet) con un marcador por ciudad y su número de coches.
// No usa teselas: dibuja solo la silueta de España (comunidades) y de los países
// vecinos, sin carreteras ni relieve. La silueta se genera con scripts/gen-mapa.mjs.
import type { GeoJsonObject } from 'geojson';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import { LIMITES_ESPANA } from '../../lib/lugares';
import './mapa.css';

export interface PuntoMapa {
  ciudad: string;
  lat: number;
  lng: number;
  coches: number;
  trabajando: number;
  parados: number;
}

export interface MapaCiudadesProps {
  puntos: PuntoMapa[];
  onCiudad: (ciudad: string) => void;
}

/** Hueco que ocupa un marcador con su nombre (Bilbao y Vitoria se pisarían). */
/** Colores del mapa (los mismos tonos que la cabecera de la aplicación). */
const COLOR_MAR = '#12284c';
const COLOR_VECINOS = '#1d3963';
const COLOR_ESPANA = '#3d74c4';

const ANCHO = 50;
const ALTO = 50;

function tonoDe(p: PuntoMapa): string {
  if (p.coches === 0) return 'vacio';
  if (p.parados > 0) return 'ambar';
  return 'verde';
}

function descripcion(p: PuntoMapa): string {
  if (p.coches === 0) return `${p.ciudad}: sin coches`;
  const coches = p.coches === 1 ? '1 coche' : `${p.coches} coches`;
  return `${p.ciudad}: ${coches}, ${p.trabajando} trabajando`;
}

function icono(p: PuntoMapa): L.DivIcon {
  // se construye con nodos (no con HTML) porque el nombre de la ciudad lo escribe el usuario
  const caja = document.createElement('div');
  caja.className = `marcador marcador--${tonoDe(p)}`;
  const numero = document.createElement('span');
  numero.className = 'marcador-numero';
  numero.textContent = String(p.coches);
  const nombre = document.createElement('span');
  nombre.className = 'marcador-nombre';
  nombre.textContent = p.ciudad;
  caja.append(numero, nombre);
  return L.divIcon({ html: caja, className: 'marcador-caja', iconSize: [38, 38], iconAnchor: [19, 19] });
}

export function MapaCiudades({ puntos, onCiudad }: MapaCiudadesProps) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapaRef = useRef<L.Map | null>(null);
  const capaRef = useRef<L.LayerGroup | null>(null);
  const recolocarRef = useRef<() => void>(() => {});
  const encuadrarRef = useRef<() => void>(() => {});
  const onCiudadRef = useRef(onCiudad);
  onCiudadRef.current = onCiudad;

  // el mapa se crea una sola vez
  useEffect(() => {
    const nodo = contenedor.current;
    if (!nodo) return;
    // en pantallas táctiles un dedo desplaza la página y dos mueven el mapa
    const tactil = window.matchMedia('(pointer: coarse)').matches;
    const mapa = L.map(nodo, {
      dragging: !tactil,
      scrollWheelZoom: false,
      touchZoom: true,
      zoomSnap: 0.1,
      zoomControl: false,
      minZoom: 3,
      maxZoom: 12,
      maxBounds: [
        [24, -22],
        [47, 9],
      ],
    });
    mapa.attributionControl.setPrefix(false);
    mapa.attributionControl.addAttribution('Contornos: IGN y Natural Earth');
    L.control.zoom({ position: 'bottomleft', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(mapa);
    // la silueta se carga aparte para no engordar el arranque de la aplicación
    let vivo = true;
    void import('./geo.json').then((geo) => {
      if (!vivo) return;
      const datos = geo.default as unknown as { espana: GeoJsonObject; vecinos: GeoJsonObject };
      L.geoJSON(datos.vecinos, {
        interactive: false,
        style: { stroke: true, color: COLOR_MAR, weight: 1, fillColor: COLOR_VECINOS, fillOpacity: 1 },
      }).addTo(mapa);
      L.geoJSON(datos.espana, {
        interactive: false,
        style: { stroke: true, color: COLOR_MAR, weight: 1, fillColor: COLOR_ESPANA, fillOpacity: 1 },
      }).addTo(mapa);
    });
    mapa.fitBounds(LIMITES_ESPANA);
    capaRef.current = L.layerGroup().addTo(mapa);
    mapaRef.current = mapa;
    mapa.on('zoomend', () => recolocarRef.current());

    // si cambia el ancho (giro del móvil, ventana) se vuelve a encuadrar España
    let ancho = nodo.clientWidth;
    const observador = new ResizeObserver(() => {
      mapa.invalidateSize();
      if (nodo.clientWidth !== ancho) {
        ancho = nodo.clientWidth;
        encuadrarRef.current();
      }
    });
    observador.observe(nodo);
    return () => {
      vivo = false;
      observador.disconnect();
      mapa.remove();
      mapaRef.current = null;
      capaRef.current = null;
    };
  }, []);

  // marcadores: se rehacen cuando cambian los datos
  const clave = JSON.stringify(puntos);
  useEffect(() => {
    const mapa = mapaRef.current;
    const capa = capaRef.current;
    if (!mapa || !capa) return;
    capa.clearLayers();

    const marcadores = puntos.map((p) => {
      const m = L.marker([p.lat, p.lng], { icon: icono(p), keyboard: true, title: descripcion(p), alt: descripcion(p) });
      m.on('click', () => onCiudadRef.current(p.ciudad));
      m.on('keypress', (e) => {
        if ((e as L.LeafletKeyboardEvent).originalEvent.key === 'Enter') onCiudadRef.current(p.ciudad);
      });
      return m.addTo(capa);
    });

    // separa los marcadores que se pisan al nivel de zoom actual
    recolocarRef.current = () => {
      const z = mapa.getZoom();
      const pos = puntos.map((p) => mapa.project([p.lat, p.lng], z));
      for (let vuelta = 0; vuelta < 40; vuelta++) {
        let movido = false;
        for (let i = 0; i < pos.length; i++) {
          for (let j = i + 1; j < pos.length; j++) {
            // cada marcador ocupa su círculo más el nombre de debajo: si dos se pisan,
            // se separan en horizontal para que ningún nombre quede tapado
            const dx = pos[j].x - pos[i].x;
            const dy = pos[j].y - pos[i].y;
            if (Math.abs(dx) >= ANCHO || Math.abs(dy) >= ALTO) continue;
            const sentido = dx >= 0 ? 1 : -1;
            const empuje = (ANCHO - Math.abs(dx)) / 2 + 0.5;
            pos[i] = L.point(pos[i].x - sentido * empuje, pos[i].y);
            pos[j] = L.point(pos[j].x + sentido * empuje, pos[j].y);
            movido = true;
          }
        }
        if (!movido) break;
      }
      marcadores.forEach((m, i) => m.setLatLng(mapa.unproject(pos[i], z)));
    };

    // la vista siempre enseña España entera; se amplía si hay ciudades fuera (Canarias)
    encuadrarRef.current = () => {
      const limites = L.latLngBounds(LIMITES_ESPANA);
      for (const p of puntos) limites.extend([p.lat, p.lng]);
      mapa.fitBounds(limites, { paddingTopLeft: [14, 22], paddingBottomRight: [14, 26], animate: false });
      recolocarRef.current();
    };
    encuadrarRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);

  return (
    <div className="mapa">
      <div ref={contenedor} className="mapa-lienzo" role="region" aria-label="Mapa de España con las ciudades" />
      {puntos.length === 0 ? (
        <p className="mapa-vacio">Aún no hay ciudades. Añade una licencia con el botón + y aparecerá aquí.</p>
      ) : null}
    </div>
  );
}
