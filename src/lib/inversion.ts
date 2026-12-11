// Inversión: lo gastado en licencias y en coches, por ciudad y por empresa.
// - Licencia: su coste.
// - Coche comprado: su precio.
// - Coche en renting: cuota mensual x cuotas pagadas desde la fecha de inicio.
import { compararTexto } from './formato';
import { SIN_ASIGNAR, ciudadDeCoche } from './reglas';
import type { Coche, Empresa, Licencia } from './types';

export const SIN_EMPRESA_NOMBRE = 'Sin empresa';

/**
 * Cuotas de renting pagadas hasta hoy: una el día de inicio y otra cada mes en ese
 * mismo día. Inicio 03/07 y hoy 11/12 -> 6 cuotas (jul, ago, sep, oct, nov, dic).
 */
export function cuotasPagadas(fechaInicio: string | null | undefined, ahora: Date = new Date()): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fechaInicio ?? '');
  if (!m) return 0;
  const [a, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const meses = (ahora.getFullYear() - a) * 12 + (ahora.getMonth() + 1 - mes);
  // en los meses cortos la cuota del día 31 se paga el último día del mes
  const ultimoDia = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 0).getDate();
  const cuotas = meses + (ahora.getDate() >= Math.min(dia, ultimoDia) ? 1 : 0);
  return Math.max(0, cuotas);
}

export interface GastoCoche {
  importe: number;
  /** true si no se puede calcular: falta el coste, el tipo o la fecha de inicio del renting. */
  incompleto: boolean;
}

export function gastoCoche(coche: Coche, ahora: Date = new Date()): GastoCoche {
  if (coche.coste == null || !coche.tipo_coste) return { importe: 0, incompleto: true };
  if (coche.tipo_coste === 'compra') return { importe: coche.coste, incompleto: false };
  if (!coche.fecha_inicio) return { importe: 0, incompleto: true };
  return { importe: coche.coste * cuotasPagadas(coche.fecha_inicio, ahora), incompleto: false };
}

export interface LineaInversion {
  nombre: string;
  licencias: number;
  coches: number;
  total: number;
  numLicencias: number;
  numCoches: number;
}

export interface Inversion {
  total: number;
  licencias: number;
  coches: number;
  /** Suma de las cuotas mensuales de los coches en renting. */
  rentingMensual: number;
  porCiudad: LineaInversion[];
  porEmpresa: LineaInversion[];
  /** Licencias sin coste: no suman. */
  licenciasSinCoste: number;
  /** Coches sin coste, sin tipo o en renting sin fecha de inicio: no suman. */
  cochesIncompletos: number;
}

function redondear(n: number): number {
  return Math.round(n * 100) / 100;
}

export function calcularInversion(
  licencias: Licencia[],
  coches: Coche[],
  empresas: Empresa[],
  ahora: Date = new Date(),
): Inversion {
  const ciudades = new Map<string, LineaInversion>();
  const porEmp = new Map<string, LineaInversion>();
  const nombreEmpresa = (id: string | null) => empresas.find((e) => e.id === id)?.nombre ?? SIN_EMPRESA_NOMBRE;
  const linea = (mapa: Map<string, LineaInversion>, nombre: string) => {
    let l = mapa.get(nombre);
    if (!l) {
      l = { nombre, licencias: 0, coches: 0, total: 0, numLicencias: 0, numCoches: 0 };
      mapa.set(nombre, l);
    }
    return l;
  };

  let licenciasSinCoste = 0;
  for (const l of licencias) {
    if (l.coste == null) licenciasSinCoste += 1;
    for (const x of [linea(ciudades, l.ciudad), linea(porEmp, nombreEmpresa(l.empresa_id))]) {
      x.licencias += l.coste ?? 0;
      x.numLicencias += 1;
    }
  }

  let cochesIncompletos = 0;
  let rentingMensual = 0;
  for (const c of coches) {
    const g = gastoCoche(c, ahora);
    if (g.incompleto) cochesIncompletos += 1;
    if (c.tipo_coste === 'renting' && c.coste != null) rentingMensual += c.coste;
    for (const x of [linea(ciudades, ciudadDeCoche(c, licencias)), linea(porEmp, nombreEmpresa(c.empresa_id))]) {
      x.coches += g.importe;
      x.numCoches += 1;
    }
  }

  const cerrar = (mapa: Map<string, LineaInversion>, alFinal: string) =>
    [...mapa.values()]
      .map((l) => ({ ...l, licencias: redondear(l.licencias), coches: redondear(l.coches), total: redondear(l.licencias + l.coches) }))
      .sort(
        (a, b) =>
          Number(a.nombre === alFinal) - Number(b.nombre === alFinal) || b.total - a.total || compararTexto(a.nombre, b.nombre),
      );

  const porCiudad = cerrar(ciudades, SIN_ASIGNAR);
  const totalLicencias = redondear(porCiudad.reduce((s, l) => s + l.licencias, 0));
  const totalCoches = redondear(porCiudad.reduce((s, l) => s + l.coches, 0));
  return {
    total: redondear(totalLicencias + totalCoches),
    licencias: totalLicencias,
    coches: totalCoches,
    rentingMensual: redondear(rentingMensual),
    porCiudad,
    porEmpresa: cerrar(porEmp, SIN_EMPRESA_NOMBRE),
    licenciasSinCoste,
    cochesIncompletos,
  };
}
