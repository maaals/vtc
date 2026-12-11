// Datos del mapa de Inicio: qué hay en cada ciudad.
import { compararTexto } from './formato';
import { coordenadasDe, type Coordenadas } from './lugares';
import { ordenCoches, ordenLicencias } from './reglas';
import type { Coche, Licencia } from './types';

export interface CiudadMapa {
  ciudad: string;
  /** null si la ciudad no se reconoce: no sale en el mapa, pero sí en la lista. */
  coords: Coordenadas | null;
  trabajando: Coche[];
  parados: Coche[];
  /** Licencias sin coche: primero las concedidas. */
  licenciasSinCoche: Licencia[];
  totalLicencias: number;
  concedidas: number;
  pedidas: number;
}

/** Número de coches de la ciudad (trabajando + parados). */
export function cochesDeCiudad(c: CiudadMapa): number {
  return c.trabajando.length + c.parados.length;
}

/** Una entrada por ciudad con licencias nuestras (las vendidas no cuentan), ordenadas por nombre. */
export function ciudadesMapa(licencias: Licencia[], coches: Coche[]): CiudadMapa[] {
  const cochePorLicencia = new Map<string, Coche>();
  for (const c of coches) if (c.licencia_id) cochePorLicencia.set(c.licencia_id, c);

  const porCiudad = new Map<string, CiudadMapa>();
  for (const l of licencias) {
    if (l.estado === 'vendida') continue;
    let c = porCiudad.get(l.ciudad);
    if (!c) {
      c = {
        ciudad: l.ciudad,
        coords: coordenadasDe(l.ciudad),
        trabajando: [],
        parados: [],
        licenciasSinCoche: [],
        totalLicencias: 0,
        concedidas: 0,
        pedidas: 0,
      };
      porCiudad.set(l.ciudad, c);
    }
    c.totalLicencias += 1;
    if (l.estado === 'concedida') c.concedidas += 1;
    else c.pedidas += 1;
    const coche = cochePorLicencia.get(l.id);
    if (!coche) c.licenciasSinCoche.push(l);
    else if (coche.trabajando) c.trabajando.push(coche);
    else c.parados.push(coche);
  }

  const lista = [...porCiudad.values()].sort((a, b) => compararTexto(a.ciudad, b.ciudad));
  for (const c of lista) {
    c.trabajando.sort(ordenCoches);
    c.parados.sort(ordenCoches);
    c.licenciasSinCoche.sort(
      (a, b) => Number(b.estado === 'concedida') - Number(a.estado === 'concedida') || ordenLicencias(a, b),
    );
  }
  return lista;
}
