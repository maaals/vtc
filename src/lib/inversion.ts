// Inversión y beneficio: lo gastado en licencias y en coches, lo ingresado
// (ventas de licencias + ingresos de los coches) y el balance, por ciudad y por empresa.
// Gastado:
// - Licencia: su coste de adquisición (también el de las ya vendidas).
// - Coche comprado: su precio.
// - Coche en renting: cuota mensual x cuotas pagadas desde la fecha de inicio.
// Ingresado:
// - Licencia vendida: su precio de venta.
// - Coche: la suma de sus ingresos mensuales.
import { compararTexto } from './formato';
import { ingresosPorMes, mesActual, type IngresoMensual } from './ingresos';
import { SIN_ASIGNAR, beneficioVenta, ciudadDeCoche } from './reglas';
import type { Coche, Empresa, Ingreso, Licencia } from './types';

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
  /** Gastado en licencias (coste de adquisición, vendidas incluidas). */
  licencias: number;
  /** Gastado en coches. */
  coches: number;
  /** Gastado en total = licencias + coches. */
  total: number;
  /** Ingresado por venta de licencias. */
  ventas: number;
  /** Ingresado por los coches (ingresos mensuales). */
  ingresosCoches: number;
  /** Ingresado en total = ventas + ingresosCoches. */
  ingresado: number;
  /** ingresado − total (gastado). */
  balance: number;
  /** Licencias de la línea, vendidas incluidas. */
  numLicencias: number;
  numVendidas: number;
  numCoches: number;
}

export interface VentaLicencia {
  id: string;
  referencia: string;
  ciudad: string;
  /** Coste de adquisición (null = no se sabe). */
  coste: number | null;
  precioVenta: number;
  fechaVenta: string | null;
  /** precioVenta − coste; null si no se conoce el coste. */
  beneficio: number | null;
}

export interface Inversion {
  /** Gastado en total = licencias + coches. */
  total: number;
  licencias: number;
  coches: number;
  /** Suma de las cuotas mensuales de los coches en renting. */
  rentingMensual: number;
  /** Ingresado en total = ventasLicencias + ingresosCoches. */
  ingresado: number;
  /** Suma de los precios de venta de las licencias vendidas. */
  ventasLicencias: number;
  /** Suma de todos los ingresos mensuales de los coches (también de coches ya borrados). */
  ingresosCoches: number;
  /** ingresado − total (gastado). */
  balance: number;
  /**
   * Beneficio por venta de licencias: suma de (precio de venta − coste) de las
   * vendidas CON coste conocido. Las vendidas sin coste no entran (ver ventasSinCoste).
   */
  beneficioVentas: number;
  /** Cada licencia vendida, de la venta más reciente a la más antigua. */
  ventas: VentaLicencia[];
  /** Licencias vendidas sin coste de adquisición: su beneficio no se puede saber y no suma. */
  ventasSinCoste: number;
  /** Ingresos de los coches en cada uno de los últimos 12 meses (del más antiguo al actual). */
  ingresosPorMes: IngresoMensual[];
  /** Ingresos de los coches fuera de esos 12 meses (más antiguos): ingresosCoches = Σ ingresosPorMes + esto. */
  ingresosOtrosMeses: number;
  porCiudad: LineaInversion[];
  porEmpresa: LineaInversion[];
  /** Licencias sin coste: no suman en lo gastado. */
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
  ingresos: Ingreso[] = [],
  ahora: Date = new Date(),
): Inversion {
  const ciudades = new Map<string, LineaInversion>();
  const porEmp = new Map<string, LineaInversion>();
  const nombreEmpresa = (id: string | null) => empresas.find((e) => e.id === id)?.nombre ?? SIN_EMPRESA_NOMBRE;
  const linea = (mapa: Map<string, LineaInversion>, nombre: string) => {
    let l = mapa.get(nombre);
    if (!l) {
      l = {
        nombre,
        licencias: 0,
        coches: 0,
        total: 0,
        ventas: 0,
        ingresosCoches: 0,
        ingresado: 0,
        balance: 0,
        numLicencias: 0,
        numVendidas: 0,
        numCoches: 0,
      };
      mapa.set(nombre, l);
    }
    return l;
  };

  let licenciasSinCoste = 0;
  let ventasSinCoste = 0;
  let beneficioVentas = 0;
  const ventas: VentaLicencia[] = [];
  for (const l of licencias) {
    if (l.coste == null) licenciasSinCoste += 1;
    const vendida = l.estado === 'vendida';
    const precio = vendida ? l.precio_venta ?? 0 : 0;
    if (vendida) {
      const beneficio = beneficioVenta(l.precio_venta ?? 0, l.coste);
      if (beneficio === null) ventasSinCoste += 1;
      else beneficioVentas += beneficio;
      ventas.push({
        id: l.id,
        referencia: l.referencia,
        ciudad: l.ciudad,
        coste: l.coste,
        precioVenta: precio,
        fechaVenta: l.fecha_venta,
        beneficio,
      });
    }
    for (const x of [linea(ciudades, l.ciudad), linea(porEmp, nombreEmpresa(l.empresa_id))]) {
      x.licencias += l.coste ?? 0;
      x.numLicencias += 1;
      if (vendida) {
        x.ventas += precio;
        x.numVendidas += 1;
      }
    }
  }

  let cochesIncompletos = 0;
  let rentingMensual = 0;
  const cochePorId = new Map<string, Coche>();
  for (const c of coches) {
    cochePorId.set(c.id, c);
    const g = gastoCoche(c, ahora);
    if (g.incompleto) cochesIncompletos += 1;
    if (c.tipo_coste === 'renting' && c.coste != null) rentingMensual += c.coste;
    for (const x of [linea(ciudades, ciudadDeCoche(c, licencias)), linea(porEmp, nombreEmpresa(c.empresa_id))]) {
      x.coches += g.importe;
      x.numCoches += 1;
    }
  }

  // Los ingresos cuentan en la ciudad y la empresa ACTUALES del coche.
  // Si el coche ya no existe: "Sin asignar" / "Sin empresa".
  for (const i of ingresos) {
    const c = i.coche_id ? cochePorId.get(i.coche_id) : undefined;
    linea(ciudades, c ? ciudadDeCoche(c, licencias) : SIN_ASIGNAR).ingresosCoches += i.importe;
    linea(porEmp, c ? nombreEmpresa(c.empresa_id) : SIN_EMPRESA_NOMBRE).ingresosCoches += i.importe;
  }

  const cerrar = (mapa: Map<string, LineaInversion>, alFinal: string) =>
    [...mapa.values()]
      .map((l) => {
        const total = redondear(l.licencias + l.coches);
        const ingresado = redondear(l.ventas + l.ingresosCoches);
        return {
          ...l,
          licencias: redondear(l.licencias),
          coches: redondear(l.coches),
          total,
          ventas: redondear(l.ventas),
          ingresosCoches: redondear(l.ingresosCoches),
          ingresado,
          balance: redondear(ingresado - total),
        };
      })
      .sort(
        (a, b) =>
          Number(a.nombre === alFinal) - Number(b.nombre === alFinal) ||
          b.total - a.total ||
          b.ingresado - a.ingresado ||
          compararTexto(a.nombre, b.nombre),
      );

  const porCiudad = cerrar(ciudades, SIN_ASIGNAR);
  const suma = (campo: 'licencias' | 'coches' | 'ventas' | 'ingresosCoches') =>
    redondear(porCiudad.reduce((s, l) => s + l[campo], 0));
  const totalLicencias = suma('licencias');
  const totalCoches = suma('coches');
  const ventasLicencias = suma('ventas');
  const ingresosCoches = suma('ingresosCoches');
  const total = redondear(totalLicencias + totalCoches);
  const ingresado = redondear(ventasLicencias + ingresosCoches);
  const porMes = ingresosPorMes(ingresos, mesActual(ahora), 12);
  return {
    total,
    licencias: totalLicencias,
    coches: totalCoches,
    rentingMensual: redondear(rentingMensual),
    ingresado,
    ventasLicencias,
    ingresosCoches,
    balance: redondear(ingresado - total),
    beneficioVentas: redondear(beneficioVentas),
    ventas: ventas.sort(
      (a, b) => (b.fechaVenta ?? '').localeCompare(a.fechaVenta ?? '') || compararTexto(a.referencia, b.referencia),
    ),
    ventasSinCoste,
    ingresosPorMes: porMes,
    ingresosOtrosMeses: redondear(ingresosCoches - porMes.reduce((s, m) => s + m.total, 0)),
    porCiudad,
    porEmpresa: cerrar(porEmp, SIN_EMPRESA_NOMBRE),
    licenciasSinCoste,
    cochesIncompletos,
  };
}
