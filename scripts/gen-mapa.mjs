// Genera src/components/mapa/geo.json: la silueta de España (comunidades autónomas)
// y de los países vecinos, a partir de es-atlas (IGN) y world-atlas (Natural Earth).
// Uso: node scripts/gen-mapa.mjs   (solo hace falta si se quiere regenerar el mapa)
import fs from 'node:fs';
import { feature } from 'topojson-client';

const leer = (ruta) => JSON.parse(fs.readFileSync(new URL(`../node_modules/${ruta}`, import.meta.url)));
const redondear = (n) => Math.round(n * 100) / 100;

/** Redondea a 2 decimales (~1 km) y quita puntos repetidos y anillos degenerados. */
function limpiarAnillo(anillo) {
  const salida = [];
  for (const [x, y] of anillo) {
    const p = [redondear(x), redondear(y)];
    const u = salida[salida.length - 1];
    if (!u || u[0] !== p[0] || u[1] !== p[1]) salida.push(p);
  }
  return salida.length >= 4 ? salida : null;
}

function poligonos(geometria) {
  return geometria.type === 'Polygon' ? [geometria.coordinates] : geometria.coordinates;
}

function limpiar(geometria, filtro = () => true) {
  const polis = [];
  for (const poli of poligonos(geometria)) {
    const exterior = limpiarAnillo(poli[0]);
    if (!exterior || !filtro(exterior)) continue;
    polis.push([exterior, ...poli.slice(1).map(limpiarAnillo).filter(Boolean)]);
  }
  return { type: 'MultiPolygon', coordinates: polis };
}

const es = leer('es-atlas/es/autonomous_regions.json');
const espana = feature(es, es.objects.autonomous_regions).features.map((f) => ({
  type: 'Feature',
  properties: { nombre: f.properties.name },
  geometry: limpiar(f.geometry),
}));

// vecinos: solo los trozos cercanos a la península (Francia incluye territorios de ultramar)
const cerca = (anillo) => anillo.some(([x, y]) => x > -20 && x < 14 && y > 24 && y < 52);
const mundo = leer('world-atlas/countries-50m.json');
const VECINOS = { '620': 'Portugal', '250': 'Francia', '020': 'Andorra', '504': 'Marruecos', '012': 'Argelia' };
const vecinos = feature(mundo, mundo.objects.countries)
  .features.filter((f) => VECINOS[f.id])
  .map((f) => ({ type: 'Feature', properties: { nombre: VECINOS[f.id] }, geometry: limpiar(f.geometry, cerca) }));

const salida = {
  espana: { type: 'FeatureCollection', features: espana },
  vecinos: { type: 'FeatureCollection', features: vecinos },
};
const destino = new URL('../src/components/mapa/geo.json', import.meta.url);
fs.writeFileSync(destino, JSON.stringify(salida));
console.log(`geo.json: ${espana.length} comunidades, ${vecinos.length} vecinos, ${(fs.statSync(destino).size / 1024).toFixed(0)} kB`);
