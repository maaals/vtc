import { describe, expect, it } from 'vitest';
import {
  MES_FUTURO,
  MES_OBLIGATORIO,
  filasIngresosMes,
  ingresoDe,
  ingresosDeCoche,
  ingresosDelMes,
  ingresosPorMes,
  mesActual,
  mesParaInput,
  nombreMes,
  nombreMesCorto,
  normalizarMes,
  sumarImportes,
  sumarMeses,
  totalIngresos,
  validarMes,
} from './ingresos';
import type { Coche, Ingreso } from './types';

const hoy = new Date(2026, 11, 11); // 11/12/2026

const coche = (id: string, matricula: string, extra: Partial<Coche> = {}): Coche => ({
  id,
  matricula,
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

const ingreso = (id: string, coche_id: string | null, mes: string, importe: number, matricula = 'X'): Ingreso => ({
  id,
  coche_id,
  matricula,
  mes,
  importe,
  notas: null,
  creado_en: null,
});

describe('meses', () => {
  it('normaliza cualquier fecha del mes al día 1', () => {
    expect(normalizarMes('2026-11')).toBe('2026-11-01');
    expect(normalizarMes('2026-11-01')).toBe('2026-11-01');
    expect(normalizarMes(' 2026-11-30 ')).toBe('2026-11-01');
    expect(normalizarMes('2026-11-01T00:00:00+00:00')).toBe('2026-11-01');
  });

  it('rechaza lo que no es un mes', () => {
    for (const malo of ['', null, undefined, '2026', '2026-13', '2026-00', '11/2026', 'noviembre', '2026-1', '0026-11']) {
      expect(normalizarMes(malo), String(malo)).toBeNull();
    }
  });

  it('mes actual, anterior y siguiente (cambiando de año)', () => {
    expect(mesActual(hoy)).toBe('2026-12-01');
    expect(mesActual(new Date(2027, 0, 31))).toBe('2027-01-01');
    expect(sumarMeses('2026-12-01', 1)).toBe('2027-01-01');
    expect(sumarMeses('2026-01-01', -1)).toBe('2025-12-01');
    expect(sumarMeses('2026-12-01', -11)).toBe('2026-01-01');
    expect(sumarMeses('2026-12-01', -12)).toBe('2025-12-01');
    expect(sumarMeses('2026-06-01', 0)).toBe('2026-06-01');
    expect(sumarMeses('2026-06-01', 30)).toBe('2028-12-01');
  });

  it('nombres como en el historial de la base de datos', () => {
    expect(nombreMes('2026-11-01')).toBe('noviembre de 2026');
    expect(nombreMes('2027-01')).toBe('enero de 2027');
    expect(nombreMes('2026-09-15')).toBe('septiembre de 2026');
    expect(nombreMes(null)).toBe('—');
    expect(nombreMesCorto('2026-11-01')).toBe('nov 26');
    expect(nombreMesCorto('2027-01-01')).toBe('ene 27');
    expect(mesParaInput('2026-11-01')).toBe('2026-11');
    expect(mesParaInput(null)).toBe('');
  });

  it('no se apuntan meses futuros ni vacíos', () => {
    expect(validarMes('2026-12', hoy)).toBeUndefined();
    expect(validarMes('2026-11-01', hoy)).toBeUndefined();
    expect(validarMes('2020-01', hoy)).toBeUndefined();
    expect(validarMes('2027-01', hoy)).toBe(MES_FUTURO);
    expect(validarMes('', hoy)).toBe(MES_OBLIGATORIO);
    expect(validarMes(null, hoy)).toBe(MES_OBLIGATORIO);
    expect(validarMes('2026-13', hoy)).toBe(MES_OBLIGATORIO);
  });
});

describe('sumas', () => {
  it('suma en céntimos, sin arrastrar decimales', () => {
    expect(sumarImportes([0.1, 0.2])).toBe(0.3);
    expect(sumarImportes([1000.1, 2000.2, 3000.3])).toBe(6000.6);
    expect(sumarImportes([3200, null, undefined, NaN, 2800.75])).toBe(6000.75);
    expect(sumarImportes([])).toBe(0);
  });

  const ingresos = [
    ingreso('i1', 'a', '2026-11-01', 3200),
    ingreso('i2', 'b', '2026-11-01', 2800.75),
    ingreso('i3', 'a', '2026-10-01', 3000),
    ingreso('i4', 'a', '2026-12-01', 100),
    ingreso('i5', null, '2026-11-01', 50, '9999 ZZZ'),
  ];

  it('por coche (del mes más reciente al más antiguo), por mes y uno concreto', () => {
    expect(ingresosDeCoche(ingresos, 'a').map((i) => i.id)).toEqual(['i4', 'i1', 'i3']);
    expect(ingresosDeCoche(ingresos, 'z')).toEqual([]);
    expect(ingresosDelMes(ingresos, '2026-11-01').map((i) => i.id)).toEqual(['i1', 'i2', 'i5']);
    expect(ingresoDe(ingresos, 'a', '2026-10-01')?.id).toBe('i3');
    expect(ingresoDe(ingresos, 'b', '2026-10-01')).toBeUndefined();
    expect(totalIngresos(ingresos)).toBe(9150.75);
    expect(totalIngresos(ingresosDeCoche(ingresos, 'a'))).toBe(6300);
  });

  it('los últimos 12 meses, del más antiguo al actual, con los meses vacíos a 0', () => {
    const viejo = ingreso('i6', 'a', '2025-12-01', 999);
    const porMes = ingresosPorMes([...ingresos, viejo], '2026-12-01', 12);
    expect(porMes).toHaveLength(12);
    expect(porMes[0]).toEqual({ mes: '2026-01-01', total: 0 });
    expect(porMes.slice(-3)).toEqual([
      { mes: '2026-10-01', total: 3000 },
      { mes: '2026-11-01', total: 6050.75 },
      { mes: '2026-12-01', total: 100 },
    ]);
    // el de hace 13 meses queda fuera
    expect(sumarImportes(porMes.map((m) => m.total))).toBe(9150.75);
    expect(ingresosPorMes([], '2026-12-01', 3)).toEqual([
      { mes: '2026-10-01', total: 0 },
      { mes: '2026-11-01', total: 0 },
      { mes: '2026-12-01', total: 0 },
    ]);
  });
});

describe('filas de "Ingresos del mes"', () => {
  const coches = [
    coche('sin2', '9000 ZZZ'),
    coche('par', '2000 BBB', { licencia_id: 'l2' }),
    coche('tra2', '1500 BBB', { licencia_id: 'l3', trabajando: true }),
    coche('sin1', '8000 YYY'),
    coche('tra1', '1000 BBB', { licencia_id: 'l1', trabajando: true }),
  ];
  const ingresos = [
    ingreso('i1', 'tra1', '2026-11-01', 3200),
    ingreso('i2', 'sin1', '2026-11-01', 150), // coche sin licencia pero con apunte ese mes
    ingreso('i3', 'par', '2026-10-01', 999), // otro mes
    ingreso('i4', null, '2026-11-01', 50, '7777 XXX'), // coche borrado
    ingreso('i5', 'ya-no-existe', '2026-11-01', 25, '6666 WWW'),
  ];
  const r = filasIngresosMes(coches, ingresos, '2026-11-01');

  it('primero los que trabajan, luego los que tienen licencia; cada uno con su apunte del mes', () => {
    expect(r.principales.map((f) => [f.coche.matricula, f.ingreso?.importe ?? null])).toEqual([
      ['1000 BBB', 3200],
      ['1500 BBB', null],
      ['2000 BBB', null],
      ['8000 YYY', 150], // sin licencia, pero con algo apuntado: no se esconde
    ]);
  });

  it('el resto va aparte, y los apuntes de coches borrados no se pierden', () => {
    expect(r.otros.map((f) => f.coche.matricula)).toEqual(['9000 ZZZ']);
    expect(r.huerfanos.map((i) => i.matricula)).toEqual(['7777 XXX', '6666 WWW']);
  });

  it('el total del mes cuenta TODOS los apuntes de ese mes', () => {
    expect(r.total).toBe(3425);
    const suma =
      sumarImportes(r.principales.map((f) => f.ingreso?.importe)) + sumarImportes(r.huerfanos.map((i) => i.importe));
    expect(suma).toBe(r.total);
    expect(r.principales.length + r.otros.length).toBe(coches.length);
  });

  it('un mes sin apuntes: todos los coches, total 0', () => {
    const vacio = filasIngresosMes(coches, ingresos, '2026-01-01');
    expect(vacio.total).toBe(0);
    expect(vacio.principales.map((f) => f.coche.id)).toEqual(['tra1', 'tra2', 'par']);
    expect(vacio.otros.map((f) => f.coche.id)).toEqual(['sin1', 'sin2']);
    expect(vacio.huerfanos).toEqual([]);
  });
});
