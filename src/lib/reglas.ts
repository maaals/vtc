// Reglas de negocio y estados derivados. Las mismas reglas están en la base de
// datos (supabase/schema.sql); aquí se usan para pintar la interfaz y avisar antes.
import type { Coche, CocheInput, Datos, HistorialEntrada, Ingreso, Licencia, LicenciaInput } from './types';
import { compararTexto, matriculaValida, normalizarMatricula } from './formato';

export type EstadoLicenciaVisible = 'Pedida' | 'Concedida' | 'Con coche' | 'Trabajando' | 'Vendida';
export type EstadoCoche = 'Trabajando' | 'Parado' | 'Sin asignar';

/** "Ciudad" de un coche sin licencia. */
export const SIN_ASIGNAR = 'Sin asignar';

export const ESTADOS_LICENCIA: EstadoLicenciaVisible[] = ['Pedida', 'Concedida', 'Con coche', 'Trabajando', 'Vendida'];
/** El camino normal de una licencia nuestra (sin 'Vendida', que es otra historia). */
export const PASOS_LICENCIA: EstadoLicenciaVisible[] = ['Pedida', 'Concedida', 'Con coche', 'Trabajando'];
export const ESTADOS_COCHE: EstadoCoche[] = ['Trabajando', 'Parado', 'Sin asignar'];

// ---------------------------------------------------------------- relaciones

/** Coche que tiene asignada la licencia (o undefined). */
export function cocheDeLicencia(licenciaId: string, coches: Coche[]): Coche | undefined {
  return coches.find((c) => c.licencia_id === licenciaId);
}

/** Licencia asignada al coche (o undefined). */
export function licenciaDeCoche(coche: Coche, licencias: Licencia[]): Licencia | undefined {
  if (!coche.licencia_id) return undefined;
  return licencias.find((l) => l.id === coche.licencia_id);
}

/** Ciudad del coche = ciudad de su licencia. Sin licencia: "Sin asignar". */
export function ciudadDeCoche(coche: Coche, licencias: Licencia[]): string {
  return licenciaDeCoche(coche, licencias)?.ciudad ?? SIN_ASIGNAR;
}

// ------------------------------------------------------------------- estados

/**
 * Estado visible de una licencia:
 * - 'Pedida'     todavía no concedida (aunque tenga coche: ver licenciaTieneCoche)
 * - 'Concedida'  concedida y sin coche
 * - 'Con coche'  concedida, con coche que no está trabajando
 * - 'Trabajando' concedida, con coche trabajando
 * - 'Vendida'    ya no es nuestra (nunca tiene coche)
 */
export function estadoLicencia(licencia: Licencia, coches: Coche[]): EstadoLicenciaVisible {
  if (licencia.estado === 'vendida') return 'Vendida';
  if (licencia.estado === 'pedida') return 'Pedida';
  const coche = cocheDeLicencia(licencia.id, coches);
  if (!coche) return 'Concedida';
  return coche.trabajando ? 'Trabajando' : 'Con coche';
}

/** Para la etiqueta pequeña "con coche" de las licencias pedidas. */
export function licenciaTieneCoche(licencia: Licencia, coches: Coche[]): boolean {
  return cocheDeLicencia(licencia.id, coches) !== undefined;
}

/** Estado de un coche: 'Trabajando' | 'Parado' (con licencia, sin trabajar) | 'Sin asignar'. */
export function estadoCoche(coche: Coche): EstadoCoche {
  if (!coche.licencia_id) return 'Sin asignar';
  return coche.trabajando ? 'Trabajando' : 'Parado';
}

// -------------------------------------------------------------------- reglas

export interface Comprobacion {
  ok: boolean;
  /** Motivo en español cuando ok = false. */
  motivo?: string;
}

/** Regla 2: un coche solo puede trabajar si tiene una licencia concedida. */
export function puedeTrabajar(coche: Coche, licencias: Licencia[]): Comprobacion {
  if (!coche.licencia_id) {
    return { ok: false, motivo: `El coche ${coche.matricula} no tiene licencia: no puede estar trabajando.` };
  }
  const licencia = licenciaDeCoche(coche, licencias);
  if (!licencia || licencia.estado !== 'concedida') {
    return {
      ok: false,
      motivo: `La licencia del coche ${coche.matricula} todavía no está concedida: no puede estar trabajando.`,
    };
  }
  return { ok: true };
}

/** Licencias que se pueden asignar a un coche: sin coche y sin vender (opcionalmente solo las concedidas). */
export function licenciasLibres(licencias: Licencia[], coches: Coche[], soloConcedidas = false): Licencia[] {
  const ocupadas = new Set(coches.map((c) => c.licencia_id).filter(Boolean));
  return licencias
    .filter((l) => !ocupadas.has(l.id) && !estaVendida(l) && (!soloConcedidas || l.estado === 'concedida'))
    .sort(ordenLicencias);
}

// --------------------------------------------------------------------- venta

export function estaVendida(licencia: Pick<Licencia, 'estado'>): boolean {
  return licencia.estado === 'vendida';
}

/** Las licencias que siguen siendo nuestras (todas menos las vendidas). */
export function licenciasEnCartera(licencias: Licencia[]): Licencia[] {
  return licencias.filter((l) => !estaVendida(l));
}

/** Regla: solo se puede vender una licencia concedida. */
export function puedeVenderse(licencia: Pick<Licencia, 'estado' | 'referencia'>): Comprobacion {
  if (licencia.estado === 'concedida') return { ok: true };
  if (licencia.estado === 'vendida') return { ok: false, motivo: `La licencia ${licencia.referencia} ya está vendida.` };
  return { ok: false, motivo: 'Solo se puede vender una licencia concedida.' };
}

/**
 * Beneficio de una venta: precio de venta − coste de adquisición.
 * null si falta alguno de los dos (no se puede saber).
 */
export function beneficioVenta(precioVenta: number | null | undefined, coste: number | null | undefined): number | null {
  if (precioVenta === null || precioVenta === undefined || !Number.isFinite(precioVenta)) return null;
  if (coste === null || coste === undefined || !Number.isFinite(coste)) return null;
  return Math.round((precioVenta - coste) * 100) / 100;
}

export const PRECIO_VENTA_OBLIGATORIO = 'Indica el precio de venta.';

/** Error del precio de venta (obligatorio, >= 0) o undefined si vale. */
export function validarPrecioVenta(valor: number | null | undefined): string | undefined {
  if (valor === null || valor === undefined) return PRECIO_VENTA_OBLIGATORIO;
  return validarImporte(valor, 'El precio de venta no puede ser negativo.');
}

/** Coches sin licencia asignada. */
export function cochesSinLicencia(coches: Coche[]): Coche[] {
  return coches.filter((c) => !c.licencia_id).sort(ordenCoches);
}

/** Conductores que no están en ningún coche (se puede excluir un coche, el que se edita). */
export function conductoresLibres<T extends { id: string }>(conductores: T[], coches: Coche[], cocheIdActual?: string): T[] {
  const ocupados = new Set(
    coches.filter((c) => c.id !== cocheIdActual && c.conductor_id).map((c) => c.conductor_id),
  );
  return conductores.filter((c) => !ocupados.has(c.id));
}

/** Ciudades distintas que aparecen en las licencias, ordenadas. */
export function ciudades(licencias: Licencia[]): string[] {
  return [...new Set(licencias.map((l) => l.ciudad))].sort(compararTexto);
}

export function ordenLicencias(a: Licencia, b: Licencia): number {
  return compararTexto(a.ciudad, b.ciudad) || compararTexto(a.referencia, b.referencia);
}

export function ordenCoches(a: Coche, b: Coche): number {
  return compararTexto(a.matricula, b.matricula);
}

// ---------------------------------------------------------------- contadores

export interface Contadores {
  /** Coches con trabajando = true */
  trabajando: number;
  /** Licencias con estado 'concedida' */
  licenciasObtenidas: number;
  /** Licencias con estado 'pedida' */
  licenciasPedidas: number;
  /** Coches 'Parado': con licencia pero sin trabajar (igual que estadoCoche) */
  cochesParados: number;
  /** Coches 'Sin asignar': sin licencia */
  cochesSinAsignar: number;
  totalCoches: number;
  /** Licencias que siguen siendo nuestras (pedidas + concedidas; sin las vendidas) */
  totalLicencias: number;
  /** Licencias concedidas sin coche */
  licenciasLibres: number;
  /** Licencias con estado 'vendida' (no cuentan en ningún otro contador) */
  licenciasVendidas: number;
}

export function contadores(datos: Pick<Datos, 'coches' | 'licencias'>): Contadores {
  const { coches, licencias } = datos;
  const trabajando = coches.filter((c) => c.trabajando).length;
  const obtenidas = licencias.filter((l) => l.estado === 'concedida');
  const ocupadas = new Set(coches.map((c) => c.licencia_id).filter(Boolean));
  return {
    trabajando,
    licenciasObtenidas: obtenidas.length,
    licenciasPedidas: licencias.filter((l) => l.estado === 'pedida').length,
    cochesParados: coches.filter((c) => estadoCoche(c) === 'Parado').length,
    cochesSinAsignar: coches.filter((c) => estadoCoche(c) === 'Sin asignar').length,
    totalCoches: coches.length,
    totalLicencias: licencias.filter((l) => l.estado !== 'vendida').length,
    licenciasLibres: obtenidas.filter((l) => !ocupadas.has(l.id)).length,
    licenciasVendidas: licencias.filter((l) => l.estado === 'vendida').length,
  };
}

export interface ResumenCiudad {
  ciudad: string;
  total: number;
  pedidas: number;
  concedidas: number;
  conCoche: number;
  trabajando: number;
}

/** Resumen por ciudad (para el mapa y las listas agrupadas). Las licencias vendidas no cuentan. */
export function resumenPorCiudad(licencias: Licencia[], coches: Coche[]): ResumenCiudad[] {
  const porCiudad = new Map<string, ResumenCiudad>();
  for (const l of licencias) {
    if (estaVendida(l)) continue;
    let r = porCiudad.get(l.ciudad);
    if (!r) {
      r = { ciudad: l.ciudad, total: 0, pedidas: 0, concedidas: 0, conCoche: 0, trabajando: 0 };
      porCiudad.set(l.ciudad, r);
    }
    r.total += 1;
    if (l.estado === 'pedida') r.pedidas += 1;
    else r.concedidas += 1;
    const coche = cocheDeLicencia(l.id, coches);
    if (coche) {
      r.conCoche += 1;
      if (coche.trabajando) r.trabajando += 1;
    }
  }
  return [...porCiudad.values()].sort((a, b) => compararTexto(a.ciudad, b.ciudad));
}

// ---------------------------------------------------------------- validación

/** Errores por campo, en español. Objeto vacío = todo correcto. */
export type Errores<T> = Partial<Record<keyof T, string>>;

export const IMPORTE_MAL_ESCRITO = 'Escribe solo el importe, por ejemplo 1250,50';

/**
 * Error de un importe opcional (o undefined si vale). NaN = el campo tiene un
 * texto que no es un número (así lo marca EuroField): no se puede guardar.
 */
export function validarImporte(
  valor: number | null | undefined,
  negativo = 'El coste no puede ser negativo.',
): string | undefined {
  if (valor === null || valor === undefined) return undefined;
  if (!Number.isFinite(valor)) return IMPORTE_MAL_ESCRITO;
  if (valor < 0) return negativo;
  return undefined;
}

export function validarCoche(input: Partial<CocheInput>, coches: Coche[], idActual?: string): Errores<CocheInput> {
  const errores: Errores<CocheInput> = {};
  const matricula = normalizarMatricula(input.matricula);
  if (!matricula) {
    errores.matricula = 'Escribe la matrícula.';
  } else if (!matriculaValida(matricula)) {
    errores.matricula = 'La matrícula debe tener 4 números y 3 letras (1234 ABC).';
  } else if (coches.some((c) => c.id !== idActual && c.matricula === matricula)) {
    errores.matricula = `Ya existe un coche con la matrícula ${matricula}.`;
  }
  const errorCoste = validarImporte(input.coste);
  if (errorCoste) errores.coste = errorCoste;
  if (input.licencia_id && coches.some((c) => c.id !== idActual && c.licencia_id === input.licencia_id)) {
    errores.licencia_id = 'Esa licencia ya está asignada a otro coche.';
  }
  if (input.conductor_id && coches.some((c) => c.id !== idActual && c.conductor_id === input.conductor_id)) {
    errores.conductor_id = 'Ese conductor ya está en otro coche.';
  }
  return errores;
}

export function validarLicencia(
  input: Partial<LicenciaInput>,
  licencias: Licencia[],
  idActual?: string,
): Errores<LicenciaInput> {
  const errores: Errores<LicenciaInput> = {};
  const referencia = normalizarReferencia(input.referencia);
  if (!referencia) {
    errores.referencia = 'Escribe la referencia de la licencia.';
  } else if (licencias.some((l) => l.id !== idActual && l.referencia === referencia)) {
    errores.referencia = `Ya existe la licencia ${referencia}.`;
  }
  if (!(input.ciudad ?? '').trim()) {
    errores.ciudad = 'Indica la ciudad.';
  }
  const errorCoste = validarImporte(input.coste);
  if (errorCoste) errores.coste = errorCoste;
  if (input.fecha_solicitud && input.fecha_concesion && input.fecha_concesion < input.fecha_solicitud) {
    errores.fecha_concesion = 'La concesión no puede ser anterior a la solicitud.';
  }
  if (input.estado === 'vendida') {
    const errorVenta = validarPrecioVenta(input.precio_venta);
    if (errorVenta) errores.precio_venta = errorVenta;
  }
  return errores;
}

export function hayErrores(errores: object): boolean {
  return Object.keys(errores).length > 0;
}

// --------------------------------------------------------------- referencias

/** " bio-3 " -> "BIO-3" */
export function normalizarReferencia(texto: string | null | undefined): string {
  return (texto ?? '').trim().toUpperCase();
}

/**
 * Prefijo de las referencias de una ciudad. Si ya hay licencias de esa ciudad
 * usa el suyo ("BIO"); si no, las tres primeras letras sin tildes ("Álava" -> "ALA").
 */
export function prefijoCiudad(ciudad: string, licencias: Licencia[] = []): string {
  const existente = licencias.find((l) => l.ciudad === ciudad && /^[A-Z]+-\d+$/.test(l.referencia));
  if (existente) return existente.referencia.split('-')[0];
  return ciudad
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z]/g, '')
    .slice(0, 3)
    .toUpperCase();
}

/** Siguientes referencias libres de una ciudad: ("Bilbao", 2) -> ["BIO-28", "BIO-29"]. */
export function siguientesReferencias(ciudad: string, cantidad: number, licencias: Licencia[]): string[] {
  const prefijo = prefijoCiudad(ciudad, licencias) || 'LIC';
  const usadas = new Set(licencias.map((l) => l.referencia));
  let n = 0;
  for (const l of licencias) {
    const m = new RegExp(`^${prefijo}-(\\d+)$`).exec(l.referencia);
    if (m) n = Math.max(n, Number(m[1]));
  }
  const resultado: string[] = [];
  while (resultado.length < cantidad) {
    n += 1;
    const ref = `${prefijo}-${String(n).padStart(2, '0')}`;
    if (!usadas.has(ref)) resultado.push(ref);
  }
  return resultado;
}

// ------------------------------------------------------------------ historial

/**
 * Entradas del historial que afectan a un registro. Para una licencia incluye
 * también las asignaciones a coches (están guardadas en la fila del coche).
 * Para un coche, si se pasan los ingresos, incluye también sus apuntes de ingresos.
 */
export function historialDe(
  historial: HistorialEntrada[],
  tabla: 'coches' | 'licencias' | 'empresas' | 'conductores',
  id: string,
  ingresos: Ingreso[] = [],
): HistorialEntrada[] {
  const apuntes = tabla === 'coches' ? new Set(ingresos.filter((i) => i.coche_id === id).map((i) => i.id)) : null;
  return historial.filter((h) => {
    if (h.tabla === tabla && h.registro_id === id) return true;
    if (apuntes && h.tabla === 'ingresos') {
      if (h.registro_id && apuntes.has(h.registro_id)) return true;
      // apunte ya borrado: la fila borrada guarda de qué coche era
      return h.accion === 'borrar' && h.cambios?.['coche_id'] === id;
    }
    if (tabla === 'licencias' && h.tabla === 'coches' && h.cambios) {
      const c = h.cambios['licencia_id'] as { antes?: unknown; despues?: unknown } | undefined;
      return !!c && typeof c === 'object' && (c.antes === id || c.despues === id);
    }
    return false;
  });
}

/** "Jorge asignó el 1234 ABC a Bilbao (licencia BIO-03)" */
export function fraseHistorial(h: HistorialEntrada): string {
  return `${h.usuario_nombre?.trim() || 'Alguien'} ${h.descripcion}`;
}
