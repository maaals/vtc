import { describe, expect, it } from 'vitest';
import { calcularInversion, cuotasPagadas, gastoCoche } from './inversion';
import type { Coche, Empresa, Ingreso, Licencia } from './types';

const hoy = new Date(2026, 11, 11); // 11/12/2026

const licencia = (
  id: string,
  ciudad: string,
  coste: number | null,
  empresa_id: string | null = null,
  extra: Partial<Licencia> = {},
): Licencia => ({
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
  precio_venta: null,
  fecha_venta: null,
  ...extra,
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
  const inv = calcularInversion(licencias, coches, empresas, [], hoy);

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

  it('sin ventas ni ingresos: no se ha ingresado nada y el balance es lo gastado en negativo', () => {
    expect(inv.ingresado).toBe(0);
    expect(inv.ventasLicencias).toBe(0);
    expect(inv.ingresosCoches).toBe(0);
    expect(inv.balance).toBe(-133000.5);
    expect(inv.beneficioVentas).toBe(0);
    expect(inv.ventas).toEqual([]);
    expect(inv.ventasSinCoste).toBe(0);
    expect(inv.ingresosPorMes).toHaveLength(12);
    expect(inv.ingresosPorMes.every((m) => m.total === 0)).toBe(true);
    expect(inv.ingresosOtrosMeses).toBe(0);
    for (const l of [...inv.porCiudad, ...inv.porEmpresa]) {
      expect([l.ventas, l.ingresosCoches, l.ingresado, l.numVendidas]).toEqual([0, 0, 0, 0]);
      expect(l.balance).toBe(l.total === 0 ? 0 : -l.total);
    }
  });

  it('el parámetro de ingresos es opcional (por defecto, ninguno)', () => {
    const sinIngresos = calcularInversion(licencias, coches, empresas);
    expect(sinIngresos.ingresosCoches).toBe(0);
    expect(sinIngresos.licencias).toBe(inv.licencias);
  });
});

describe('calcularInversion · ventas de licencias e ingresos de los coches', () => {
  const empresas: Empresa[] = [
    { id: 'e1', nombre: 'Uno' },
    { id: 'e2', nombre: 'Dos' },
  ];
  const vendida = (id: string, ciudad: string, coste: number | null, empresa: string | null, precio: number, fecha: string) =>
    licencia(id, ciudad, coste, empresa, { estado: 'vendida', precio_venta: precio, fecha_venta: fecha });
  const licencias = [
    licencia('bio-1', 'Bilbao', 60000, 'e1'),
    licencia('bio-2', 'Bilbao', 40000.5, 'e2'),
    licencia('mad-1', 'Madrid', null),
    vendida('bio-3', 'Bilbao', 60000, 'e1', 80000, '2026-11-15'), // +20.000
    vendida('mad-2', 'Madrid', 50000.25, 'e2', 45000, '2026-12-01'), // −5.000,25
    vendida('tol-1', 'Toledo', null, null, 30000, '2026-10-01'), // sin coste: beneficio desconocido
  ];
  const coches = [
    coche('c1', { licencia_id: 'bio-1', empresa_id: 'e1', tipo_coste: 'compra', coste: 30000 }),
    coche('c2', { licencia_id: 'mad-1', empresa_id: 'e2', tipo_coste: 'renting', coste: 500, fecha_inicio: '2026-07-03' }),
    coche('c3', { empresa_id: 'e2', tipo_coste: 'renting', coste: 400 }),
    coche('c4'),
  ];
  const ingreso = (id: string, coche_id: string | null, mes: string, importe: number): Ingreso => ({
    id,
    coche_id,
    matricula: coche_id ?? '9999 ZZZ',
    mes,
    importe,
    notas: null,
    creado_en: null,
  });
  const ingresos = [
    ingreso('i1', 'c1', '2026-11-01', 3200.1),
    ingreso('i2', 'c1', '2026-12-01', 3000.2),
    ingreso('i3', 'c2', '2026-11-01', 2800.3),
    ingreso('i4', 'c3', '2026-01-01', 100), // coche sin licencia -> "Sin asignar", empresa Dos
    ingreso('i5', 'c4', '2025-12-01', 50), // hace 13 meses: fuera de la ventana de 12
    ingreso('i6', null, '2026-06-01', 700), // coche borrado
    ingreso('i7', 'ya-no-existe', '2026-06-01', 300), // coche que ya no está cargado
  ];
  const inv = calcularInversion(licencias, coches, empresas, ingresos, hoy);
  const centimos = (n: number) => Math.round(n * 100) / 100;

  it('gastado: el coste de TODAS las licencias (vendidas incluidas) más los coches', () => {
    expect(inv.licencias).toBe(210000.75); // 60000 + 40000,50 + 60000 + 50000,25
    expect(inv.coches).toBe(33000);
    expect(inv.total).toBe(243000.75);
    expect(inv.rentingMensual).toBe(900);
  });

  it('ingresado: ventas de licencias más ingresos de los coches', () => {
    expect(inv.ventasLicencias).toBe(155000); // 80000 + 45000 + 30000
    expect(inv.ingresosCoches).toBe(10150.6); // 3200,10 + 3000,20 + 2800,30 + 100 + 50 + 700 + 300
    expect(inv.ingresado).toBe(165150.6);
  });

  it('balance = ingresado − gastado', () => {
    expect(inv.balance).toBe(-77850.15);
    expect(inv.balance).toBe(centimos(inv.ingresado - inv.total));
  });

  it('beneficio por venta de licencias: solo las que tienen coste; las demás se cuentan aparte', () => {
    expect(inv.beneficioVentas).toBe(14999.75); // 20000 − 5000,25
    expect(inv.ventasSinCoste).toBe(1);
    expect(inv.ventas).toEqual([
      { id: 'mad-2', referencia: 'MAD-2', ciudad: 'Madrid', coste: 50000.25, precioVenta: 45000, fechaVenta: '2026-12-01', beneficio: -5000.25 },
      { id: 'bio-3', referencia: 'BIO-3', ciudad: 'Bilbao', coste: 60000, precioVenta: 80000, fechaVenta: '2026-11-15', beneficio: 20000 },
      { id: 'tol-1', referencia: 'TOL-1', ciudad: 'Toledo', coste: null, precioVenta: 30000, fechaVenta: '2026-10-01', beneficio: null },
    ]);
    expect(centimos(inv.ventas.reduce((s, v) => s + v.precioVenta, 0))).toBe(inv.ventasLicencias);
    expect(centimos(inv.ventas.reduce((s, v) => s + (v.beneficio ?? 0), 0))).toBe(inv.beneficioVentas);
    // las licencias sin coste siguen avisándose (la vendida sin coste también es una de ellas)
    expect(inv.licenciasSinCoste).toBe(2);
    expect(inv.cochesIncompletos).toBe(2);
  });

  it('por ciudad: gastado, ingresado y balance de cada una', () => {
    expect(
      inv.porCiudad.map((l) => [l.nombre, l.licencias, l.coches, l.total, l.ventas, l.ingresosCoches, l.ingresado, l.balance]),
    ).toEqual([
      ['Bilbao', 160000.5, 30000, 190000.5, 80000, 6200.3, 86200.3, -103800.2],
      ['Madrid', 50000.25, 3000, 53000.25, 45000, 2800.3, 47800.3, -5199.95],
      ['Toledo', 0, 0, 0, 30000, 0, 30000, 30000],
      // coches sin licencia (c3, c4) y coches borrados
      ['Sin asignar', 0, 0, 0, 0, 1150, 1150, 1150],
    ]);
    expect(inv.porCiudad.map((l) => [l.nombre, l.numLicencias, l.numVendidas, l.numCoches])).toEqual([
      ['Bilbao', 3, 1, 1],
      ['Madrid', 2, 1, 1],
      ['Toledo', 1, 1, 0],
      ['Sin asignar', 0, 0, 2],
    ]);
  });

  it('por empresa: los ingresos van a la empresa actual del coche; coche borrado -> "Sin empresa"', () => {
    expect(inv.porEmpresa.map((l) => [l.nombre, l.total, l.ventas, l.ingresosCoches, l.ingresado, l.balance])).toEqual([
      ['Uno', 150000, 80000, 6200.3, 86200.3, -63799.7],
      ['Dos', 93000.75, 45000, 2900.3, 47900.3, -45100.45],
      ['Sin empresa', 0, 30000, 1050, 31050, 31050],
    ]);
  });

  it('los ingresos siguen al coche: si cambia de ciudad o de empresa, cambian con él', () => {
    const movidos = coches.map((c) => (c.id === 'c1' ? { ...c, licencia_id: null, empresa_id: 'e2' } : c));
    const otra = calcularInversion(licencias, movidos, empresas, ingresos, hoy);
    const ciudad = (n: string) => otra.porCiudad.find((l) => l.nombre === n)?.ingresosCoches;
    expect(ciudad('Bilbao')).toBe(0);
    expect(ciudad('Sin asignar')).toBe(7350.3);
    expect(otra.porEmpresa.find((l) => l.nombre === 'Uno')?.ingresosCoches).toBe(0);
    expect(otra.porEmpresa.find((l) => l.nombre === 'Dos')?.ingresosCoches).toBe(9100.6);
    expect(otra.ingresosCoches).toBe(inv.ingresosCoches);
  });

  it('los dos desgloses suman lo mismo que los totales, en cada columna', () => {
    for (const lineas of [inv.porCiudad, inv.porEmpresa]) {
      const suma = (campo: 'licencias' | 'coches' | 'total' | 'ventas' | 'ingresosCoches' | 'ingresado' | 'balance') =>
        centimos(lineas.reduce((s, l) => s + l[campo], 0));
      expect(suma('licencias')).toBe(inv.licencias);
      expect(suma('coches')).toBe(inv.coches);
      expect(suma('total')).toBe(inv.total);
      expect(suma('ventas')).toBe(inv.ventasLicencias);
      expect(suma('ingresosCoches')).toBe(inv.ingresosCoches);
      expect(suma('ingresado')).toBe(inv.ingresado);
      expect(suma('balance')).toBe(inv.balance);
      for (const l of lineas) {
        expect(l.total).toBe(centimos(l.licencias + l.coches));
        expect(l.ingresado).toBe(centimos(l.ventas + l.ingresosCoches));
        expect(l.balance).toBe(centimos(l.ingresado - l.total));
      }
      expect(lineas.reduce((n, l) => n + l.numLicencias, 0)).toBe(licencias.length);
      expect(lineas.reduce((n, l) => n + l.numVendidas, 0)).toBe(3);
      expect(lineas.reduce((n, l) => n + l.numCoches, 0)).toBe(coches.length);
    }
  });

  it('ingresos por mes: los últimos 12, del más antiguo al actual, y lo anterior aparte', () => {
    expect(inv.ingresosPorMes.map((m) => m.mes)).toEqual([
      '2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01', '2026-05-01', '2026-06-01',
      '2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01',
    ]);
    expect(inv.ingresosPorMes.filter((m) => m.total > 0)).toEqual([
      { mes: '2026-01-01', total: 100 },
      { mes: '2026-06-01', total: 1000 },
      { mes: '2026-11-01', total: 6000.4 },
      { mes: '2026-12-01', total: 3000.2 },
    ]);
    expect(inv.ingresosOtrosMeses).toBe(50);
    expect(centimos(inv.ingresosPorMes.reduce((s, m) => s + m.total, 0) + inv.ingresosOtrosMeses)).toBe(inv.ingresosCoches);
  });

  it('vender una licencia no cambia lo gastado: solo suma lo ingresado', () => {
    const sinVender = licencias.map((l) => ({ ...l, estado: 'concedida' as const, precio_venta: null, fecha_venta: null }));
    const antes = calcularInversion(sinVender, coches, empresas, ingresos, hoy);
    expect(antes.total).toBe(inv.total);
    expect(antes.licencias).toBe(inv.licencias);
    expect(antes.ventasLicencias).toBe(0);
    expect(centimos(inv.balance - antes.balance)).toBe(inv.ventasLicencias);
  });
});
