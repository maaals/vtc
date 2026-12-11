import { describe, expect, it } from 'vitest';
import { calcularInversion, cuotasPagadas, gastoCoche } from './inversion';
import type { Coche, Empresa, Licencia } from './types';

const hoy = new Date(2026, 11, 11); // 11/12/2026

const licencia = (id: string, ciudad: string, coste: number | null, empresa_id: string | null = null): Licencia => ({
  id,
  referencia: id.toUpperCase(),
  ciudad,
  empresa_id,
  estado: 'concedida',
  coste,
  fecha_solicitud: null,
  fecha_concesion: null,
  vencimiento_visado: null,
  notas: null,
  creado_en: null,
});

const coche = (id: string, extra: Partial<Coche> = {}): Coche => ({
  id,
  matricula: id,
  marca_modelo: null,
  empresa_id: null,
  propietario: null,
  tipo_coste: null,
  coste: null,
  fecha_inicio: null,
  vencimiento_itv: null,
  vencimiento_seguro: null,
  licencia_id: null,
  conductor_id: null,
  trabajando: false,
  notas: null,
  creado_en: null,
  ...extra,
});

describe('cuotasPagadas', () => {
  it('cuenta la cuota del día de inicio y una por cada mes cumplido', () => {
    expect(cuotasPagadas('2026-07-03', hoy)).toBe(6);
    expect(cuotasPagadas('2026-12-11', hoy)).toBe(1);
    expect(cuotasPagadas('2026-11-12', hoy)).toBe(1);
    expect(cuotasPagadas('2026-11-11', hoy)).toBe(2);
    expect(cuotasPagadas('2025-12-11', hoy)).toBe(13);
  });

  it('es 0 si aún no ha empezado o no hay fecha', () => {
    expect(cuotasPagadas('2026-12-12', hoy)).toBe(0);
    expect(cuotasPagadas('2027-03-01', hoy)).toBe(0);
    expect(cuotasPagadas(null, hoy)).toBe(0);
    expect(cuotasPagadas('', hoy)).toBe(0);
  });

  it('en meses cortos la cuota del día 31 cuenta el último día del mes', () => {
    expect(cuotasPagadas('2026-01-31', new Date(2026, 1, 28))).toBe(2);
    expect(cuotasPagadas('2026-01-31', new Date(2026, 1, 27))).toBe(1);
  });
});

describe('gastoCoche', () => {
  it('compra: el precio entero', () => {
    expect(gastoCoche(coche('a', { tipo_coste: 'compra', coste: 30000 }), hoy)).toEqual({ importe: 30000, incompleto: false });
  });

  it('renting: cuota por cuotas pagadas', () => {
    expect(gastoCoche(coche('a', { tipo_coste: 'renting', coste: 500, fecha_inicio: '2026-07-03' }), hoy)).toEqual({
      importe: 3000,
      incompleto: false,
    });
  });

  it('incompleto si falta coste, tipo o la fecha de inicio del renting', () => {
    expect(gastoCoche(coche('a'), hoy).incompleto).toBe(true);
    expect(gastoCoche(coche('a', { coste: 100 }), hoy).incompleto).toBe(true);
    expect(gastoCoche(coche('a', { tipo_coste: 'renting', coste: 500 }), hoy)).toEqual({ importe: 0, incompleto: true });
  });
});

describe('calcularInversion', () => {
  const empresas: Empresa[] = [
    { id: 'e1', nombre: 'Uno' },
    { id: 'e2', nombre: 'Dos' },
  ];
  const licencias = [
    licencia('bio-1', 'Bilbao', 60000, 'e1'),
    licencia('bio-2', 'Bilbao', 40000.5, 'e2'),
    licencia('mad-1', 'Madrid', null),
  ];
  const coches = [
    coche('c1', { licencia_id: 'bio-1', empresa_id: 'e1', tipo_coste: 'compra', coste: 30000 }),
    coche('c2', { licencia_id: 'mad-1', empresa_id: 'e2', tipo_coste: 'renting', coste: 500, fecha_inicio: '2026-07-03' }),
    coche('c3', { empresa_id: 'e2', tipo_coste: 'renting', coste: 400 }),
    coche('c4'),
  ];
  const inv = calcularInversion(licencias, coches, empresas, hoy);

  it('totales', () => {
    expect(inv.licencias).toBe(100000.5);
    expect(inv.coches).toBe(33000);
    expect(inv.total).toBe(133000.5);
    expect(inv.rentingMensual).toBe(900);
  });

  it('por ciudad: el coche cuenta en la ciudad de su licencia y "Sin asignar" va al final', () => {
    expect(inv.porCiudad.map((l) => [l.nombre, l.licencias, l.coches, l.total, l.numLicencias, l.numCoches])).toEqual([
      ['Bilbao', 100000.5, 30000, 130000.5, 2, 1],
      ['Madrid', 0, 3000, 3000, 1, 1],
      ['Sin asignar', 0, 0, 0, 0, 2],
    ]);
  });

  it('por empresa, con "Sin empresa" al final', () => {
    expect(inv.porEmpresa.map((l) => [l.nombre, l.total])).toEqual([
      ['Uno', 90000],
      ['Dos', 43000.5],
      ['Sin empresa', 0],
    ]);
  });

  it('los dos desgloses suman lo mismo que el total', () => {
    const suma = (ls: { total: number }[]) => Math.round(ls.reduce((s, l) => s + l.total, 0) * 100) / 100;
    expect(suma(inv.porCiudad)).toBe(inv.total);
    expect(suma(inv.porEmpresa)).toBe(inv.total);
  });

  it('cuenta lo que no suma por falta de datos', () => {
    expect(inv.licenciasSinCoste).toBe(1);
    expect(inv.cochesIncompletos).toBe(2);
  });
});
