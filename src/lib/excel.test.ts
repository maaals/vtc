import { beforeEach, describe, expect, it } from 'vitest';
import type { Backend } from './api';
import { almacenEnMemoria, crearBackendDemo } from './backend.demo';
import {
  CALCULADAS_COCHES,
  CALCULADAS_LICENCIAS,
  COLUMNAS_COCHES,
  COLUMNAS_LICENCIAS,
  MAX_FALLOS_SEGUIDOS,
  dateAISO,
  ejecutarImportacion,
  fechaADate,
  fechaHoraADate,
  hojaExcelACruda,
  hojasExportacion,
  hojasPlantilla,
  leerEstado,
  leerFecha,
  leerImporte,
  leerLibro,
  leerSiNo,
  leerTexto,
  leerTipoCoste,
  localizarCabecera,
  nombreArchivoExportacion,
  normalizarCabecera,
  planVacio,
  planificarImportacion,
  prepararImportacion,
  resumenCantidades,
  type AccionesImportacion,
  type Celda,
  type DatosActuales,
  type HojaCruda,
  type Incidencia,
  type PlanImportacion,
  type ProgresoImportacion,
} from './excel';
import type { Coche, Datos, Licencia } from './types';
import { escribirLibro, leerArchivoExcel } from '../components/datos/libroExcel';

// ---------------------------------------------------------------- utilidades

const utc = (a: number, m: number, d: number) => new Date(Date.UTC(a, m - 1, d));

/** Hoja a partir de títulos y filas-objeto { título: valor }. La fila de títulos es la 1. */
function tabla(nombre: string, titulos: string[], filas: Record<string, Celda>[]): HojaCruda {
  return { nombre, filas: [titulos, ...filas.map((f) => titulos.map((t) => f[t] ?? null))] };
}

const T_COCHES = COLUMNAS_COCHES.map((c) => c.titulo);
const T_LICENCIAS = COLUMNAS_LICENCIAS.map((c) => c.titulo);

function licencia(id: string, referencia: string, ciudad: string, estado: Licencia['estado']): Licencia {
  return {
    id,
    referencia,
    ciudad,
    empresa_id: null,
    estado,
    coste: null,
    fecha_solicitud: null,
    fecha_concesion: null,
    vencimiento_visado: null,
    notas: null,
    creado_en: null,
    precio_venta: null,
    fecha_venta: null,
  };
}

function coche(id: string, matricula: string, extra: Partial<Coche> = {}): Coche {
  return {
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
  };
}

/** Datos pequeños y conocidos para probar el plan. */
function datosBase(): DatosActuales {
  return {
    empresas: [{ id: 'e1', nombre: 'Auro Móvil, S.L.' }],
    conductores: [
      { id: 'k1', nombre: 'José Pérez', telefono: null },
      { id: 'k2', nombre: 'Ana Ruiz', telefono: '600111222' },
    ],
    licencias: [
      licencia('L1', 'BIO-01', 'Bilbao', 'concedida'),
      licencia('L2', 'BIO-02', 'Bilbao', 'concedida'),
      licencia('L3', 'MAD-01', 'Madrid', 'pedida'),
    ],
    coches: [
      coche('C1', '1111 BBB', { licencia_id: 'L2', conductor_id: 'k1', trabajando: true }),
      coche('C2', '2222 CCC'),
    ],
  };
}

const de = (lista: Incidencia[], hoja: string, fila: number) =>
  lista.filter((i) => i.hoja === hoja && i.fila === fila).map((i) => i.mensaje);

async function semilla(): Promise<{ be: Backend; datos: Datos }> {
  const be = crearBackendDemo(almacenEnMemoria());
  await be.signIn('demo-socio-1', '');
  return { be, datos: await be.loadAll() };
}

/** Las mismas operaciones que ofrece el store: nunca lanzan, devuelven null / false. */
function accionesDe(be: Backend): AccionesImportacion {
  const sinLanzar = async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn();
    } catch {
      return null;
    }
  };
  return {
    crearEmpresa: (i) => sinLanzar(() => be.crearEmpresa(i)),
    crearConductor: (i) => sinLanzar(() => be.crearConductor(i)),
    crearLicencia: (i) => sinLanzar(() => be.crearLicencia(i)),
    crearLicencias: (i) => sinLanzar(() => be.crearLicencias(i)),
    crearCoche: (i) => sinLanzar(() => be.crearCoche(i)),
    setTrabajando: async (id, t) => (await sinLanzar(() => be.setTrabajando(id, t).then(() => true))) ?? false,
  };
}

// ------------------------------------------------------------------ cabeceras

describe('excel · cabeceras', () => {
  it('normaliza títulos sin mayúsculas, tildes, asteriscos, paréntesis ni espacios de más', () => {
    expect(normalizarCabecera('Matrícula*')).toBe('matricula');
    expect(normalizarCabecera('  MATRICULA  ')).toBe('matricula');
    expect(normalizarCabecera('Tipo de  coste (compra/renting)')).toBe('tipo de coste');
    expect(normalizarCabecera('Trabajando (sí/no)')).toBe('trabajando');
    expect(normalizarCabecera('Fecha de concesión')).toBe('fecha de concesion');
    expect(normalizarCabecera('Nº licencia')).toBe('n licencia');
    expect(normalizarCabecera(null)).toBe('');
    expect(normalizarCabecera(utc(2026, 1, 1))).toBe('');
  });

  it('localiza las columnas aunque cambien el orden, las mayúsculas y las tildes', () => {
    const c = localizarCabecera(
      [['  vencimiento itv ', 'MATRICULA', 'Marca Y Modelo', 'Inventada', 'trabajando', 'Licencia', null]],
      COLUMNAS_COCHES,
      'matricula',
    );
    expect(c).not.toBeNull();
    expect(c?.indice).toBe(0);
    expect(c?.columnas.get('vencimiento_itv')).toBe(0);
    expect(c?.columnas.get('matricula')).toBe(1);
    expect(c?.columnas.get('marca_modelo')).toBe(2);
    expect(c?.columnas.get('trabajando')).toBe(4);
    expect(c?.columnas.get('licencia')).toBe(5);
    expect(c?.desconocidas).toEqual(['Inventada']);
  });

  it('acepta los títulos exactos de la plantilla y algunos sinónimos', () => {
    const coches = localizarCabecera([T_COCHES], COLUMNAS_COCHES, 'matricula');
    expect(coches?.columnas.size).toBe(COLUMNAS_COCHES.length);
    expect(coches?.desconocidas).toEqual([]);
    const licencias = localizarCabecera([T_LICENCIAS], COLUMNAS_LICENCIAS, 'referencia');
    expect(licencias?.columnas.size).toBe(COLUMNAS_LICENCIAS.length);

    const sinonimos = localizarCabecera([['Ref.', 'Provincia', 'Visado', 'Observaciones']], COLUMNAS_LICENCIAS, 'referencia');
    expect([...(sinonimos?.columnas.keys() ?? [])]).toEqual(['referencia', 'ciudad', 'vencimiento_visado', 'notas']);
  });

  it('salta los rótulos que haya encima de la tabla y devuelve null si no hay títulos', () => {
    const c = localizarCabecera([['Flota 2026'], [], ['Matrícula', 'Coste']], COLUMNAS_COCHES, 'matricula');
    expect(c?.indice).toBe(2);
    expect(localizarCabecera([['a', 'b'], ['1', '2']], COLUMNAS_COCHES, 'matricula')).toBeNull();
    expect(localizarCabecera([], COLUMNAS_COCHES, 'matricula')).toBeNull();
  });

  it('no avisa de las columnas calculadas de la exportación', () => {
    const c = localizarCabecera([[...T_COCHES, 'Ciudad', 'Estado', 'Otra']], COLUMNAS_COCHES, 'matricula', ['Ciudad', 'Estado']);
    expect(c?.desconocidas).toEqual(['Otra']);
  });
});

// --------------------------------------------------------------------- celdas

describe('excel · lectura de celdas', () => {
  it('lee fechas de Excel y textos en varios formatos', () => {
    expect(leerFecha(utc(2026, 7, 3))).toEqual({ ok: true, valor: '2026-07-03' });
    expect(leerFecha(new Date(Date.UTC(2026, 6, 3, 14, 5)))).toEqual({ ok: true, valor: '2026-07-03' });
    expect(leerFecha('03/07/2026')).toEqual({ ok: true, valor: '2026-07-03' });
    expect(leerFecha(' 3/7/26 ')).toEqual({ ok: true, valor: '2026-07-03' });
    expect(leerFecha('3-7-2026')).toEqual({ ok: true, valor: '2026-07-03' });
    expect(leerFecha('3.7.2026')).toEqual({ ok: true, valor: '2026-07-03' });
    expect(leerFecha('2026-07-03')).toEqual({ ok: true, valor: '2026-07-03' });
    expect(leerFecha('2026/7/3')).toEqual({ ok: true, valor: '2026-07-03' });
    expect(leerFecha('2026-07-03T00:00:00.000Z')).toEqual({ ok: true, valor: '2026-07-03' });
    expect(leerFecha('03/07/2026 0:00:00')).toEqual({ ok: true, valor: '2026-07-03' });
    // número de serie de Excel (celda sin formato de fecha): 46206 = 03/07/2026
    expect(leerFecha(46206)).toEqual({ ok: true, valor: '2026-07-03' });
    expect(leerFecha(null)).toEqual({ ok: true, valor: null });
    expect(leerFecha('   ')).toEqual({ ok: true, valor: null });
  });

  it('rechaza las fechas que no se entienden', () => {
    for (const mala of ['32/13/2026', '30/02/2026', 'mañana', 'julio 2026', 12, true, new Date(NaN)]) {
      expect(leerFecha(mala as Celda).ok, String(mala)).toBe(false);
    }
    const r = leerFecha('32/13/2026');
    expect(!r.ok && r.motivo).toContain('«32/13/2026»');
    expect(!r.ok && r.motivo).toContain('dd/mm/aaaa');
  });

  it('convierte fechas ISO a Date en UTC y al revés', () => {
    expect(fechaADate('2026-07-03')?.toISOString()).toBe('2026-07-03T00:00:00.000Z');
    expect(fechaADate(null)).toBeNull();
    expect(fechaADate('ayer')).toBeNull();
    expect(dateAISO(utc(2026, 12, 31))).toBe('2026-12-31');
    expect(dateAISO(new Date(NaN))).toBeNull();
    expect(dateAISO(utc(1800, 1, 1))).toBeNull();
  });

  it('pasa la fecha y hora del historial a la hora local del dispositivo', () => {
    const iso = '2026-12-10T12:34:56.000Z';
    const local = new Date(iso);
    const d = fechaHoraADate(iso);
    expect(d?.getUTCHours()).toBe(local.getHours());
    expect(d?.getUTCMinutes()).toBe(34);
    expect(d?.getUTCDate()).toBe(local.getDate());
    expect(fechaHoraADate('no es una fecha')).toBeNull();
    expect(fechaHoraADate(null)).toBeNull();
  });

  it('lee importes como número o como texto', () => {
    expect(leerImporte(1234.5)).toEqual({ ok: true, valor: 1234.5 });
    expect(leerImporte(0)).toEqual({ ok: true, valor: 0 });
    expect(leerImporte(10.005)).toEqual({ ok: true, valor: 10.01 });
    expect(leerImporte('1.234,50')).toEqual({ ok: true, valor: 1234.5 });
    expect(leerImporte('1234.5 €')).toEqual({ ok: true, valor: 1234.5 });
    expect(leerImporte('1234,5')).toEqual({ ok: true, valor: 1234.5 });
    expect(leerImporte('1,234.50')).toEqual({ ok: true, valor: 1234.5 });
    expect(leerImporte('1.234')).toEqual({ ok: true, valor: 1234 });
    expect(leerImporte(' 18 500 euros ')).toEqual({ ok: true, valor: 18500 });
    expect(leerImporte('450€')).toEqual({ ok: true, valor: 450 });
    expect(leerImporte('')).toEqual({ ok: true, valor: null });
    expect(leerImporte(null)).toEqual({ ok: true, valor: null });
    expect(leerImporte('€')).toEqual({ ok: true, valor: null });
  });

  it('rechaza importes negativos o que no son números', () => {
    expect(leerImporte(-5).ok).toBe(false);
    expect(leerImporte('-5').ok).toBe(false);
    expect(leerImporte('abc').ok).toBe(false);
    expect(leerImporte('12 más IVA').ok).toBe(false);
    expect(leerImporte(true).ok).toBe(false);
    expect(leerImporte(utc(2026, 1, 1)).ok).toBe(false);
    const r = leerImporte('abc');
    expect(!r.ok && r.motivo).toContain('«abc»');
    const n = leerImporte(-5);
    expect(!n.ok && n.motivo).toContain('negativo');
  });

  it('lee sí / no', () => {
    for (const si of ['sí', 'si', 'Sí', 'SI', 's', 'S', 'x', 'X', '1', 'true', 'TRUE', 'verdadero', ' sí ', 1, true]) {
      expect(leerSiNo(si as Celda), String(si)).toEqual({ ok: true, valor: true });
    }
    for (const no of ['no', 'No', 'n', '0', 'false', 'falso', '', '  ', null, undefined, 0, false]) {
      expect(leerSiNo(no as Celda), String(no)).toEqual({ ok: true, valor: false });
    }
    expect(leerSiNo('quizá').ok).toBe(false);
    expect(leerSiNo(2).ok).toBe(false);
  });

  it('lee el estado de la licencia y el tipo de coste', () => {
    expect(leerEstado('Pedida')).toEqual({ ok: true, valor: 'pedida' });
    expect(leerEstado(' CONCEDIDA ')).toEqual({ ok: true, valor: 'concedida' });
    expect(leerEstado(null)).toEqual({ ok: true, valor: null });
    const malo = leerEstado('en trámite');
    expect(!malo.ok && malo.motivo).toContain('estado desconocido «en trámite»');
    expect(leerEstado(3).ok).toBe(false);

    expect(leerTipoCoste('Compra')).toEqual({ ok: true, valor: 'compra' });
    expect(leerTipoCoste('RENTING')).toEqual({ ok: true, valor: 'renting' });
    expect(leerTipoCoste('')).toEqual({ ok: true, valor: null });
    expect(leerTipoCoste('leasing').ok).toBe(false);
  });

  it('pasa cualquier celda a texto', () => {
    expect(leerTexto('  hola  ')).toBe('hola');
    expect(leerTexto('')).toBeNull();
    expect(leerTexto(null)).toBeNull();
    expect(leerTexto(123)).toBe('123');
    expect(leerTexto(utc(2026, 7, 3))).toBe('03/07/2026');
    expect(leerTexto(true)).toBe('sí');
  });
});

// ------------------------------------------------------------------ plantilla

describe('excel · plantilla', () => {
  it('tiene las hojas Coches, Licencias e Instrucciones con los títulos acordados', () => {
    const [coches, licencias, instrucciones] = hojasPlantilla();
    expect(hojasPlantilla().map((h) => h.nombre)).toEqual(['Coches', 'Licencias', 'Instrucciones']);
    expect(coches.columnas.map((c) => c.titulo)).toEqual([
      'Matrícula*',
      'Marca y modelo',
      'Empresa',
      'Propietario',
      'Tipo de coste (compra/renting)',
      'Coste',
      'Fecha de inicio',
      'Vencimiento ITV',
      'Vencimiento seguro',
      'Licencia (referencia)',
      'Conductor',
      'Trabajando (sí/no)',
      'Notas',
    ]);
    expect(licencias.columnas.map((c) => c.titulo)).toEqual([
      'Referencia*',
      'Ciudad*',
      'Empresa',
      'Estado (pedida/concedida/vendida)',
      'Coste',
      'Fecha de solicitud',
      'Fecha de concesión',
      'Vencimiento del visado',
      'Precio de venta',
      'Fecha de venta',
      'Notas',
    ]);
    // una fila de ejemplo en cada hoja, con fechas e importes de verdad
    expect(coches.filas).toHaveLength(1);
    expect(licencias.filas).toHaveLength(1);
    expect(coches.filas[0][0]).toBe('1234 ABC');
    expect(coches.filas[0][5]).toBe(450.5);
    expect(coches.filas[0][6]).toBeInstanceOf(Date);
    expect(licencias.filas[0][5]).toBeInstanceOf(Date);
    // las instrucciones explican todas las columnas, cuáles son obligatorias y el formato de fecha
    expect(instrucciones.filas).toHaveLength(COLUMNAS_COCHES.length + COLUMNAS_LICENCIAS.length);
    expect(instrucciones.filas.filter((f) => f[2] === 'Sí').map((f) => f[1])).toEqual(['Matrícula*', 'Referencia*', 'Ciudad*']);
    const texto = JSON.stringify([instrucciones.notas, instrucciones.filas]);
    expect(texto).toContain('dd/mm/aaaa');
    expect(texto).toContain('compra');
    expect(texto).toContain('renting');
    expect(texto).toContain('pedida');
    expect(texto).toContain('concedida');
    expect(texto).toContain('solo se AÑADEN');
    for (const f of instrucciones.filas) expect(String(f[3]).length).toBeGreaterThan(10);
  });

  it('la plantilla sin tocar no importa nada: la fila de ejemplo se ignora', () => {
    const plan = prepararImportacion(hojasPlantilla().map(hojaExcelACruda), datosBase());
    expect(planVacio(plan)).toBe(true);
    expect(plan.filasEjemplo).toBe(2);
    expect(plan.errores).toEqual([]);
    expect(plan.omitidas).toEqual([]);
    expect(plan.avisos).toEqual([]);
    expect(plan.generales).toEqual([]);
    expect(plan.empresasNuevas).toEqual([]);
  });

  it('si se escribe encima de la fila de ejemplo, ya es una fila normal', () => {
    const hojas = hojasPlantilla().map(hojaExcelACruda);
    hojas[0].filas[1][0] = '4321 BCD';
    const plan = prepararImportacion(hojas, datosBase());
    expect(plan.coches.map((c) => c.datos.matricula)).toEqual(['4321 BCD']);
    expect(plan.filasEjemplo).toBe(1);
    // su licencia de ejemplo no existe (la fila de ejemplo de Licencias se ignoró)
    expect(de(plan.avisos, 'Coches', 2)[0]).toContain('No se encuentra la licencia EJEMPLO-01');
  });
});

// ------------------------------------------------------------- leer el libro

describe('excel · leer el libro', () => {
  it('cualquiera de las dos hojas puede faltar', () => {
    const soloCoches = leerLibro([tabla('Coches', T_COCHES, [{ 'Matrícula*': '3333 DDD' }])]);
    expect(soloCoches.coches.encontrada).toBe(true);
    expect(soloCoches.licencias.encontrada).toBe(false);
    expect(soloCoches.coches.filas).toHaveLength(1);

    const plan = planificarImportacion(soloCoches, datosBase());
    expect(plan.coches).toHaveLength(1);
    expect(plan.generales).toEqual(['El archivo no tiene hoja «Licencias»: solo se importan coches.']);

    const nada = prepararImportacion([{ nombre: 'Hoja1', filas: [['a', 'b'], [1, 2]] }], datosBase());
    expect(planVacio(nada)).toBe(true);
    expect(nada.generales[0]).toContain('no tiene ninguna hoja llamada «Coches» o «Licencias»');
    expect(planVacio(prepararImportacion([], datosBase()))).toBe(true);
  });

  it('ignora las filas vacías y conserva el número de fila de Excel', () => {
    const hoja: HojaCruda = {
      nombre: 'coches',
      filas: [
        ['Matrícula', 'Notas', 'Algo más'],
        ['3333 DDD', null, null],
        [null, null, null],
        ['', '   ', null],
        [],
        [null, null, 'solo hay algo en una columna que no se reconoce'],
        ['4444 FFF', 'hola', null],
      ],
    };
    const libro = leerLibro([hoja]);
    expect(libro.coches.filas.map((f) => f.fila)).toEqual([2, 7]);
    expect(libro.coches.filas[1].celdas).toEqual({ matricula: '4444 FFF', notas: 'hola' });
    expect(libro.coches.columnasIgnoradas).toEqual(['Algo más']);
  });

  it('reconoce las hojas por sus títulos si no se llaman Coches / Licencias', () => {
    const libro = leerLibro([
      { nombre: 'Instrucciones', filas: [['Matrícula', 'esto no es la hoja de coches']] },
      tabla('Hoja1', ['Referencia', 'Ciudad'], [{ Referencia: 'NUE-01', Ciudad: 'Vigo' }]),
      tabla('Hoja2', ['MATRICULA', 'Licencia'], [{ MATRICULA: '3333 DDD', Licencia: 'NUE-01' }]),
    ]);
    expect(libro.coches.nombre).toBe('Hoja2');
    expect(libro.licencias.nombre).toBe('Hoja1');
    expect(libro.coches.filas).toHaveLength(1);
    expect(libro.licencias.filas).toHaveLength(1);
  });

  it('explica el problema si faltan los títulos obligatorios', () => {
    const sinTitulos = leerLibro([{ nombre: 'Coches', filas: [['3333 DDD', 'Toyota']] }]);
    expect(sinTitulos.coches.problema).toContain('no se encuentra la columna «Matrícula»');
    expect(sinTitulos.coches.filas).toEqual([]);

    const sinCiudad = leerLibro([tabla('Licencias', ['Referencia', 'Estado'], [{ Referencia: 'NUE-01' }])]);
    expect(sinCiudad.licencias.problema).toContain('falta la columna «Ciudad»');
    expect(planificarImportacion(sinCiudad, datosBase()).generales).toContain(sinCiudad.licencias.problema);

    const vacia = leerLibro([{ nombre: 'Coches', filas: [] }]);
    expect(vacia.coches.encontrada).toBe(true);
    expect(vacia.coches.problema).toBeNull();
  });

  it('avisa de las columnas que no reconoce', () => {
    const plan = prepararImportacion(
      [tabla('Coches', ['Matrícula', 'Color', 'Kilómetros'], [{ Matrícula: '3333 DDD', Color: 'rojo' }])],
      datosBase(),
    );
    expect(plan.coches).toHaveLength(1);
    expect(plan.generales.join(' ')).toContain('se ignoran: Color, Kilómetros');
  });
});

// ----------------------------------------------------------------------- plan

describe('excel · plan de importación', () => {
  const NOTAS = 'Notas';
  let plan: PlanImportacion;
  let datos: DatosActuales;

  beforeEach(() => {
    datos = datosBase();
    const coches = tabla('Coches', T_COCHES, [
      /* 2 */ {
        'Matrícula*': '3333ddd',
        'Marca y modelo': '  Toyota   Corolla ',
        Empresa: 'AURO MOVIL, S.L.',
        Propietario: 'Renting Uno',
        'Tipo de coste (compra/renting)': 'Renting',
        Coste: '450,50 €',
        'Fecha de inicio': utc(2026, 1, 15),
        'Vencimiento ITV': '15/01/2027',
        'Vencimiento seguro': '2026-12-31',
        'Licencia (referencia)': 'bio-01',
        Conductor: 'ana ruiz',
        'Trabajando (sí/no)': 'Sí',
        [NOTAS]: 'Primera línea\nSegunda línea',
      },
      /* 3 */ { 'Matrícula*': '1111bbb', Coste: 'esto no se mira porque el coche ya existe' },
      /* 4 */ { 'Matrícula*': '3333-DDD' },
      /* 5 */ { 'Matrícula*': '12 ABC' },
      /* 6 */ {
        'Matrícula*': '4444 FFF',
        'Fecha de inicio': '32/13/2026',
        Coste: 'abc',
        'Tipo de coste (compra/renting)': 'leasing',
      },
      /* 7 */ { 'Matrícula*': '5555 GGG', 'Licencia (referencia)': 'BIO-02', 'Trabajando (sí/no)': 'x' },
      /* 8 */ { 'Matrícula*': '6666 HHH', 'Licencia (referencia)': 'MAD-01', 'Trabajando (sí/no)': 1 },
      /* 9 */ { 'Matrícula*': '7777 JJJ', 'Licencia (referencia)': 'XXX-99' },
      /* 10 */ { 'Matrícula*': '8888 KKK', 'Licencia (referencia)': 'BIO-01', 'Trabajando (sí/no)': true },
      /* 11 */ { 'Matrícula*': '9999 LLL', Conductor: 'José Pérez', Empresa: 'Nueva Flota' },
      /* 12 */ {
        'Matrícula*': '1212 MMM',
        Conductor: 'Luis Nuevo',
        'Licencia (referencia)': 'NUE-01',
        'Trabajando (sí/no)': 'si',
        Empresa: 'nueva  flota',
      },
      /* 13 */ { 'Matrícula*': '1313 NNN', Conductor: 'LUIS NUEVO' },
      /* 14 */ { 'Marca y modelo': 'Sin matrícula' },
      /* 15 */ { 'Matrícula*': '1414 PPP', 'Licencia (referencia)': 'ERR-01', 'Trabajando (sí/no)': 'quizá' },
      /* 16 */ {},
      /* 17 */ { 'Matrícula*': '1515 RRR', 'Licencia (referencia)': 'NUE-02', 'Trabajando (sí/no)': 'no' },
    ]);
    const licencias = tabla('Licencias', T_LICENCIAS, [
      /* 2 */ {
        'Referencia*': 'nue-01',
        'Ciudad*': 'bilbao',
        Empresa: 'Nueva Flota',
        Coste: '1.234,50',
        'Fecha de solicitud': utc(2025, 3, 10),
        'Fecha de concesión': '22/9/25',
      },
      /* 3 */ { 'Referencia*': 'bio-01', 'Ciudad*': 'Otra ciudad', 'Estado (pedida/concedida/vendida)': 'no vale pero ya existe' },
      /* 4 */ { 'Referencia*': 'NUE-01', 'Ciudad*': 'Bilbao' },
      /* 5 */ { 'Referencia*': 'ERR-01', 'Ciudad*': 'Vigo', 'Estado (pedida/concedida/vendida)': 'en trámite', Empresa: 'Empresa Fantasma' },
      /* 6 */ { 'Referencia*': 'ERR-02' },
      /* 7 */ { 'Referencia*': 'ERR-03', 'Ciudad*': 'Vigo', 'Fecha de solicitud': '10/03/2026', 'Fecha de concesión': '01/01/2026' },
      /* 8 */ {
        'Referencia*': 'NUE-02',
        'Ciudad*': ' Vigo ',
        'Estado (pedida/concedida/vendida)': 'PEDIDA',
        Coste: 1500,
        'Vencimiento del visado': 46206,
        Notas: 'nota',
      },
      /* 9 */ { 'Ciudad*': 'Vigo' },
      /* 10 */ { 'Referencia*': 'NUE-03', 'Ciudad*': 'VIGO' },
    ]);
    plan = prepararImportacion([coches, licencias], datos);
  });

  it('cuenta lo que se va a añadir', () => {
    expect(plan.licencias.map((l) => l.datos.referencia)).toEqual(['NUE-01', 'NUE-02', 'NUE-03']);
    expect(plan.coches.map((c) => c.datos.matricula)).toEqual([
      '3333 DDD',
      '5555 GGG',
      '6666 HHH',
      '7777 JJJ',
      '8888 KKK',
      '9999 LLL',
      '1212 MMM',
      '1313 NNN',
      '1414 PPP',
      '1515 RRR',
    ]);
    expect(resumenCantidades(plan.coches.length, plan.licencias.length)).toBe('10 coches y 3 licencias');
    expect(plan.hojaCoches && plan.hojaLicencias).toBe(true);
    expect(plan.generales).toEqual([]);
    expect(plan.filasEjemplo).toBe(0);
  });

  it('interpreta bien todos los campos de un coche', () => {
    const c = plan.coches[0];
    expect(c.fila).toBe(2);
    expect(c.datos).toEqual({
      matricula: '3333 DDD',
      marca_modelo: 'Toyota Corolla',
      propietario: 'Renting Uno',
      tipo_coste: 'renting',
      coste: 450.5,
      fecha_inicio: '2026-01-15',
      vencimiento_itv: '2027-01-15',
      vencimiento_seguro: '2026-12-31',
      notas: 'Primera línea\nSegunda línea',
    });
    // empresa y conductor existentes, encontrados sin mirar mayúsculas ni tildes
    expect(c.empresa).toEqual({ nombre: 'Auro Móvil, S.L.', clave: 'auromovil,s.l.', id: 'e1' });
    expect(c.conductor).toMatchObject({ nombre: 'Ana Ruiz', id: 'k2' });
    expect(c.licencia).toEqual({ referencia: 'BIO-01', id: 'L1' });
    expect(c.trabajando).toBe(true);
    expect(de(plan.avisos, 'Coches', 2)).toEqual([]);
  });

  it('interpreta bien todos los campos de una licencia', () => {
    const [nue1, nue2, nue3] = plan.licencias;
    expect(nue1.fila).toBe(2);
    expect(nue1.datos).toEqual({
      referencia: 'NUE-01',
      ciudad: 'Bilbao', // como ya está escrita en la aplicación
      estado: 'concedida', // vacío + fecha de concesión
      coste: 1234.5,
      fecha_solicitud: '2025-03-10',
      fecha_concesion: '2025-09-22',
      vencimiento_visado: null,
      notas: null,
      precio_venta: null,
      fecha_venta: null,
    });
    expect(nue1.empresa).toMatchObject({ nombre: 'Nueva Flota', id: null });
    expect(nue2.datos).toMatchObject({
      ciudad: 'Vigo',
      estado: 'pedida',
      coste: 1500,
      vencimiento_visado: '2026-07-03',
      notas: 'nota',
    });
    expect(nue2.empresa).toBeNull();
    // estado vacío sin fecha de concesión = pedida; la ciudad se escribe como la primera vez
    expect(nue3.datos).toMatchObject({ ciudad: 'Vigo', estado: 'pedida' });
  });

  it('omite lo que ya existe en la aplicación y lo repetido dentro del archivo', () => {
    expect(plan.omitidas).toEqual([
      { hoja: 'Licencias', fila: 3, id: 'BIO-01', mensaje: 'La licencia BIO-01 ya existe en la aplicación.' },
      {
        hoja: 'Licencias',
        fila: 4,
        id: 'NUE-01',
        mensaje: 'La referencia NUE-01 está repetida en el archivo (ya aparece en la fila 2).',
      },
      { hoja: 'Coches', fila: 3, id: '1111 BBB', mensaje: 'El coche 1111 BBB ya existe en la aplicación.' },
      {
        hoja: 'Coches',
        fila: 4,
        id: '3333 DDD',
        mensaje: 'La matrícula 3333 DDD está repetida en el archivo (ya aparece en la fila 2).',
      },
    ]);
  });

  it('señala las filas con errores, con su número de fila y un mensaje claro', () => {
    expect(de(plan.errores, 'Coches', 5)).toEqual(['Matrícula «12 ABC» no válida: debe tener 4 números y 3 letras (1234 ABC).']);
    expect(de(plan.errores, 'Coches', 6)).toEqual([
      'Tipo de coste: valor desconocido «leasing» (usa compra o renting).',
      'Coste: no se entiende el importe «abc» (escribe solo el número, por ejemplo 1250,50).',
      'Fecha de inicio: no se entiende la fecha «32/13/2026» (usa dd/mm/aaaa).',
    ]);
    expect(de(plan.errores, 'Coches', 14)).toEqual(['Falta la matrícula.']);
    expect(de(plan.errores, 'Licencias', 5)).toEqual(['Estado: estado desconocido «en trámite» (usa pedida, concedida o vendida).']);
    expect(de(plan.errores, 'Licencias', 6)).toEqual(['Falta la ciudad.']);
    expect(de(plan.errores, 'Licencias', 7)).toEqual(['La concesión no puede ser anterior a la solicitud.']);
    expect(de(plan.errores, 'Licencias', 9)).toEqual(['Falta la referencia.']);
    expect(plan.errores).toHaveLength(9);
    // ninguna fila con errores se importa
    const filasConError = new Set(plan.errores.filter((e) => e.hoja === 'Coches').map((e) => e.fila));
    expect(plan.coches.some((c) => filasConError.has(c.fila))).toBe(false);
  });

  it('crea solo las empresas y conductores que faltan, una vez cada uno', () => {
    // "Empresa Fantasma" solo aparece en una fila con errores: no se crea
    expect(plan.empresasNuevas).toEqual(['Nueva Flota']);
    expect(plan.conductoresNuevos).toEqual(['Luis Nuevo']);
    const flota = plan.coches.filter((c) => c.empresa?.nombre === 'Nueva Flota').map((c) => c.datos.matricula);
    expect(flota).toEqual(['9999 LLL', '1212 MMM']);
    expect(plan.coches.find((c) => c.datos.matricula === '1212 MMM')?.conductor).toMatchObject({ nombre: 'Luis Nuevo', id: null });
  });

  it('avisa: licencia de otro coche -> sin licencia y sin trabajar', () => {
    const c = plan.coches.find((x) => x.fila === 7);
    expect(c?.licencia).toBeNull();
    expect(c?.trabajando).toBe(false);
    expect(de(plan.avisos, 'Coches', 7)).toEqual([
      'La licencia BIO-02 ya está asignada al coche 1111 BBB: el coche se importa sin licencia.',
      'Trabajando = sí, pero el coche se queda sin licencia: el coche se importa como no trabajando.',
    ]);
  });

  it('avisa: trabajando = sí con una licencia pedida -> con licencia pero sin trabajar', () => {
    const c = plan.coches.find((x) => x.fila === 8);
    expect(c?.licencia).toEqual({ referencia: 'MAD-01', id: 'L3' });
    expect(c?.trabajando).toBe(false);
    expect(de(plan.avisos, 'Coches', 8)).toEqual([
      'Trabajando = sí, pero la licencia MAD-01 no está concedida: el coche se importa como no trabajando.',
    ]);
  });

  it('avisa: licencia que no existe, repetida en el archivo o con errores', () => {
    expect(de(plan.avisos, 'Coches', 9)).toEqual(['No se encuentra la licencia XXX-99: el coche se importa sin licencia.']);
    expect(de(plan.avisos, 'Coches', 10)).toEqual([
      'La licencia BIO-01 ya se asigna al coche 3333 DDD (fila 2): el coche se importa sin licencia.',
      'Trabajando = sí, pero el coche se queda sin licencia: el coche se importa como no trabajando.',
    ]);
    expect(de(plan.avisos, 'Coches', 15)).toEqual([
      'La licencia ERR-01 tiene errores en la hoja Licencias y no se importa: el coche se importa sin licencia.',
      'Trabajando: no se entiende «quizá» (usa sí o no). El coche se importa como no trabajando.',
    ]);
    for (const fila of [9, 10, 15]) expect(plan.coches.find((x) => x.fila === fila)?.licencia).toBeNull();
  });

  it('avisa: un conductor solo puede estar en un coche', () => {
    expect(de(plan.avisos, 'Coches', 11)).toEqual(['El conductor José Pérez ya está en el coche 1111 BBB: el coche se importa sin conductor.']);
    expect(de(plan.avisos, 'Coches', 13)).toEqual([
      'El conductor LUIS NUEVO ya se asigna al coche 1212 MMM (fila 12): el coche se importa sin conductor.',
    ]);
    expect(plan.coches.find((x) => x.fila === 11)?.conductor).toBeNull();
    expect(plan.coches.find((x) => x.fila === 13)?.conductor).toBeNull();
  });

  it('asigna licencias nuevas del mismo archivo y deja trabajar solo con las concedidas', () => {
    const conConcedida = plan.coches.find((x) => x.fila === 12);
    expect(conConcedida?.licencia).toEqual({ referencia: 'NUE-01', id: null });
    expect(conConcedida?.trabajando).toBe(true);
    const conPedida = plan.coches.find((x) => x.fila === 17);
    expect(conPedida?.licencia).toEqual({ referencia: 'NUE-02', id: null });
    expect(conPedida?.trabajando).toBe(false);
    expect(de(plan.avisos, 'Coches', 12)).toEqual([]);
    expect(de(plan.avisos, 'Coches', 17)).toEqual([]);
  });

  it('respeta las reglas: una licencia por coche, un coche por licencia, un conductor por coche', () => {
    const referencias = plan.coches.map((c) => c.licencia?.referencia).filter(Boolean);
    expect(new Set(referencias).size).toBe(referencias.length);
    const conductores = plan.coches.map((c) => c.conductor?.clave).filter(Boolean);
    expect(new Set(conductores).size).toBe(conductores.length);
    const ocupadas = new Set(datos.coches.map((c) => c.licencia_id).filter(Boolean));
    for (const c of plan.coches) {
      if (c.licencia?.id) expect(ocupadas.has(c.licencia.id)).toBe(false);
      if (c.trabajando) expect(c.licencia).not.toBeNull();
    }
  });

  it('no cambia los datos que recibe', () => {
    expect(datos).toEqual(datosBase());
  });

  it('una fila con errores no bloquea otra posterior con la misma matrícula', () => {
    const p = prepararImportacion(
      [
        tabla('Coches', ['Matrícula', 'Coste'], [
          { Matrícula: '3333 DDD', Coste: 'mal' },
          { Matrícula: '3333 DDD', Coste: 10 },
        ]),
      ],
      datosBase(),
    );
    expect(p.errores.map((e) => e.fila)).toEqual([2]);
    expect(p.coches.map((c) => c.fila)).toEqual([3]);
    expect(p.omitidas).toEqual([]);
  });
});

// ----------------------------------------------------------------- exportación

describe('excel · exportación', () => {
  const datos = () => {
    const d = datosBase();
    d.licencias[0] = {
      ...d.licencias[0],
      empresa_id: 'e1',
      coste: 1500.5,
      fecha_solicitud: '2025-03-10',
      fecha_concesion: '2025-09-22',
      vencimiento_visado: '2027-09-22',
      notas: 'nota de licencia',
    };
    d.coches[0] = {
      ...d.coches[0],
      marca_modelo: 'Toyota Corolla',
      empresa_id: 'e1',
      propietario: 'Renting Uno',
      tipo_coste: 'renting',
      coste: 450.5,
      fecha_inicio: '2026-01-15',
      vencimiento_itv: '2027-01-15',
      vencimiento_seguro: '2026-12-31',
      notas: 'nota de coche',
    };
    // una licencia vendida (sin coche) y los ingresos de dos meses
    d.licencias.push({
      ...licencia('L4', 'BIO-03', 'Bilbao', 'vendida'),
      coste: 60000,
      precio_venta: 80000.5,
      fecha_venta: '2026-11-15',
    });
    return {
      ...d,
      ingresos: [
        { id: 'i1', coche_id: 'C1', matricula: '1111 BBB', mes: '2026-10-01', importe: 3000, notas: null, creado_en: null },
        { id: 'i2', coche_id: 'C2', matricula: '2222 CCC', mes: '2026-11-01', importe: 2800.75, notas: 'faltan días', creado_en: null },
        { id: 'i3', coche_id: 'C1', matricula: '1111 BBB', mes: '2026-11-01', importe: 3200, notas: null, creado_en: null },
        { id: 'i4', coche_id: null, matricula: '9999 ZZZ', mes: '2026-09-01', importe: 100, notas: 'coche borrado', creado_en: null },
      ],
      historial: [
        {
          id: 2,
          creado_en: '2026-12-10T12:34:56.000Z',
          usuario_id: 'u1',
          usuario_nombre: 'Jorge',
          tabla: 'coches',
          registro_id: 'C1',
          accion: 'crear',
          descripcion: 'añadió el coche 1111 BBB',
          cambios: null,
        },
        {
          id: 1,
          creado_en: '2026-12-09T08:00:00.000Z',
          usuario_id: null,
          usuario_nombre: null,
          tabla: 'empresas',
          registro_id: 'e1',
          accion: 'crear',
          descripcion: 'añadió la empresa Auro Móvil, S.L.',
          cambios: null,
        },
      ],
    };
  };

  it('el archivo se llama vtc-AAAA-MM-DD.xlsx', () => {
    expect(nombreArchivoExportacion('2026-12-11')).toBe('vtc-2026-12-11.xlsx');
    expect(nombreArchivoExportacion()).toMatch(/^vtc-\d{4}-\d{2}-\d{2}\.xlsx$/);
  });

  it('lleva las seis hojas, con las columnas de la plantilla y las calculadas al final', () => {
    const hojas = hojasExportacion(datos());
    expect(hojas.map((h) => h.nombre)).toEqual(['Coches', 'Licencias', 'Ingresos', 'Conductores', 'Empresas', 'Historial']);
    const [plantillaCoches, plantillaLicencias] = hojasPlantilla();
    expect(hojas[0].columnas.map((c) => c.titulo)).toEqual([...plantillaCoches.columnas.map((c) => c.titulo), 'Ciudad', 'Estado']);
    expect(hojas[1].columnas.map((c) => c.titulo)).toEqual([
      ...plantillaLicencias.columnas.map((c) => c.titulo),
      'Estado visible',
      'Coche asignado',
    ]);
    expect(CALCULADAS_COCHES.map((c) => c.titulo)).toEqual(['Ciudad', 'Estado']);
    expect(CALCULADAS_LICENCIAS.map((c) => c.titulo)).toEqual(['Estado visible', 'Coche asignado']);
    for (const h of hojas) {
      for (const c of h.columnas) expect(c.ancho).toBeGreaterThanOrEqual(10);
      for (const f of h.filas) expect(f).toHaveLength(h.columnas.length);
    }
  });

  it('exporta los coches con importes numéricos, fechas de verdad y su ciudad y estado', () => {
    const [coches] = hojasExportacion(datos());
    expect(coches.filas).toEqual([
      [
        '1111 BBB',
        'Toyota Corolla',
        'Auro Móvil, S.L.',
        'Renting Uno',
        'renting',
        450.5,
        utc(2026, 1, 15),
        utc(2027, 1, 15),
        utc(2026, 12, 31),
        'BIO-02',
        'José Pérez',
        'sí',
        'nota de coche',
        'Bilbao',
        'Trabajando',
      ],
      ['2222 CCC', null, null, null, null, null, null, null, null, null, null, 'no', null, 'Sin asignar', 'Sin asignar'],
    ]);
    expect(coches.columnas[5].tipo).toBe('importe');
    expect(coches.columnas[6].tipo).toBe('fecha');
  });

  it('exporta las licencias con su estado visible y su coche', () => {
    const licencias = hojasExportacion(datos())[1];
    expect(licencias.filas).toEqual([
      [
        'BIO-01',
        'Bilbao',
        'Auro Móvil, S.L.',
        'concedida',
        1500.5,
        utc(2025, 3, 10),
        utc(2025, 9, 22),
        utc(2027, 9, 22),
        null,
        null,
        'nota de licencia',
        'Concedida',
        null,
      ],
      ['BIO-02', 'Bilbao', null, 'concedida', null, null, null, null, null, null, null, 'Trabajando', '1111 BBB'],
      ['BIO-03', 'Bilbao', null, 'vendida', 60000, null, null, null, 80000.5, utc(2026, 11, 15), null, 'Vendida', null],
      ['MAD-01', 'Madrid', null, 'pedida', null, null, null, null, null, null, null, 'Pedida', null],
    ]);
    const titulos = licencias.columnas.map((c) => c.titulo);
    expect(licencias.columnas[titulos.indexOf('Precio de venta')].tipo).toBe('importe');
    expect(licencias.columnas[titulos.indexOf('Fecha de venta')].tipo).toBe('fecha');
  });

  it('exporta los ingresos: un apunte por fila, del mes más reciente al más antiguo', () => {
    const ingresos = hojasExportacion(datos())[2];
    expect(ingresos.nombre).toBe('Ingresos');
    expect(ingresos.columnas.map((c) => [c.titulo, c.tipo])).toEqual([
      ['Matrícula', 'texto'],
      ['Mes', 'mes'],
      ['Importe', 'importe'],
      ['Notas', 'texto'],
    ]);
    expect(ingresos.filas).toEqual([
      ['1111 BBB', utc(2026, 11, 1), 3200, null],
      ['2222 CCC', utc(2026, 11, 1), 2800.75, 'faltan días'],
      ['1111 BBB', utc(2026, 10, 1), 3000, null],
      ['9999 ZZZ', utc(2026, 9, 1), 100, 'coche borrado'],
    ]);
    // sin ingresos, la hoja sale igualmente (vacía)
    expect(hojasExportacion({ ...datos(), ingresos: [] })[2].filas).toEqual([]);
  });

  it('exporta conductores, empresas e historial', () => {
    const [, , , conductores, empresas, historial] = hojasExportacion(datos());
    expect(conductores.filas).toEqual([
      ['Ana Ruiz', '600111222', null],
      ['José Pérez', null, '1111 BBB'],
    ]);
    expect(empresas.filas).toEqual([['Auro Móvil, S.L.', 1, 1]]);
    expect(historial.nombre).toBe('Historial');
    expect(historial.columnas.map((c) => c.titulo)).toEqual(['Fecha y hora', 'Usuario', 'Descripción']);
    expect(historial.columnas[0].tipo).toBe('fechaHora');
    expect(historial.filas).toEqual([
      [fechaHoraADate('2026-12-10T12:34:56.000Z'), 'Jorge', 'añadió el coche 1111 BBB'],
      [fechaHoraADate('2026-12-09T08:00:00.000Z'), 'Alguien', 'añadió la empresa Auro Móvil, S.L.'],
    ]);
  });
});

// ------------------------------------------------------------- ida y vuelta

describe('excel · ida y vuelta', () => {
  it('exportar y volver a importar: todo existe ya, no se añade nada', async () => {
    const { datos } = await semilla();
    const hojas = hojasExportacion(datos).map(hojaExcelACruda);
    const plan = prepararImportacion(hojas, datos);
    expect(planVacio(plan)).toBe(true);
    expect(plan.omitidas).toHaveLength(datos.coches.length + datos.licencias.length);
    expect(plan.omitidas.every((o) => o.mensaje.endsWith('ya existe en la aplicación.'))).toBe(true);
    expect(plan.errores).toEqual([]);
    expect(plan.avisos).toEqual([]);
    expect(plan.generales).toEqual([]);
    expect(plan.empresasNuevas).toEqual([]);
    expect(plan.conductoresNuevos).toEqual([]);
  });

  it('exportar e importar en una aplicación vacía: se recrea todo igual', async () => {
    const { be, datos } = await semilla();
    // se le da un poco de vida a la semilla: licencias asignadas, coches trabajando, conductores
    const conductor = await be.crearConductor({ nombre: 'Ana Ruiz', telefono: '600111222' });
    await be.asignarLicencia('coche-1001BBB', 'lic-BIO-01');
    await be.setTrabajando('coche-1001BBB', true);
    await be.asignarLicencia('coche-1002BBB', 'lic-MAD-01');
    await be.actualizarCoche('coche-1001BBB', {
      conductor_id: conductor.id,
      tipo_coste: 'renting',
      coste: 450.5,
      fecha_inicio: '2026-01-15',
      vencimiento_itv: '2027-01-15',
    });
    const origen = await be.loadAll();
    expect(origen.coches.length).toBe(datos.coches.length);

    const hojas = hojasExportacion(origen).map(hojaExcelACruda);
    const vacio: DatosActuales = { empresas: [], conductores: [], licencias: [], coches: [] };
    const plan = prepararImportacion(hojas, vacio);
    expect(plan.errores).toEqual([]);
    expect(plan.avisos).toEqual([]);
    expect(plan.omitidas).toEqual([]);
    expect(plan.coches).toHaveLength(origen.coches.length);
    expect(plan.licencias).toHaveLength(origen.licencias.length);
    expect(plan.empresasNuevas.sort()).toEqual(origen.empresas.map((e) => e.nombre).sort());
    expect(plan.conductoresNuevos).toEqual(['Ana Ruiz']);

    const c1 = plan.coches.find((c) => c.datos.matricula === '1001 BBB');
    expect(c1?.licencia?.referencia).toBe('BIO-01');
    expect(c1?.trabajando).toBe(true);
    expect(c1?.datos).toMatchObject({ tipo_coste: 'renting', coste: 450.5, fecha_inicio: '2026-01-15', vencimiento_itv: '2027-01-15' });
    const c2 = plan.coches.find((c) => c.datos.matricula === '1002 BBB');
    expect(c2?.licencia?.referencia).toBe('MAD-01');
    expect(c2?.trabajando).toBe(false);
    const gal = plan.licencias.find((l) => l.datos.referencia === 'GAL-01');
    expect(gal?.datos).toMatchObject({ ciudad: 'Galicia', estado: 'pedida', fecha_solicitud: '2026-09-16' });
    expect(gal?.empresa?.nombre).toBe(origen.empresas[0].nombre);
  });
});

describe('excel · archivo .xlsx de verdad (librería)', () => {
  it('la plantilla escrita y leída conserva títulos, fechas e importes, y no importa nada', async () => {
    const archivo = await escribirLibro(hojasPlantilla());
    expect(archivo.byteLength).toBeGreaterThan(1000);
    const hojas = await leerArchivoExcel(archivo);
    expect(hojas.map((h) => h.nombre)).toEqual(['Coches', 'Licencias', 'Instrucciones']);
    expect(hojas[0].filas[0]).toEqual(T_COCHES);
    expect(hojas[1].filas[0]).toEqual(T_LICENCIAS);
    // fechas como Date (no texto) e importes como número
    expect(hojas[0].filas[1][5]).toBe(450.5);
    expect(hojas[0].filas[1][6]).toEqual(utc(2026, 1, 15));
    expect(hojas[1].filas[1][4]).toBe(1500);
    expect(hojas[1].filas[1][6]).toEqual(utc(2025, 9, 22));
    // instrucciones: notas, línea en blanco, títulos y una fila por columna
    expect(hojas[2].filas[0][0]).toBe('CÓMO RELLENAR ESTA PLANTILLA');
    expect(hojas[2].filas.some((f) => f[0] === 'Hoja' && f[3] === 'Qué poner')).toBe(true);

    const plan = prepararImportacion(hojas, datosBase());
    expect(planVacio(plan)).toBe(true);
    expect(plan.filasEjemplo).toBe(2);
    expect(plan.errores).toEqual([]);
    expect(plan.generales).toEqual([]);
  });

  it('exportación -> .xlsx -> lectura -> plan: todo existe ya', async () => {
    const { be } = await semilla();
    const conductor = await be.crearConductor({ nombre: 'Ana Ruiz', telefono: '600111222' });
    await be.asignarLicencia('coche-1001BBB', 'lic-BIO-01');
    await be.setTrabajando('coche-1001BBB', true);
    await be.actualizarCoche('coche-1001BBB', { conductor_id: conductor.id, coste: 1234.56, fecha_inicio: '2026-01-15' });
    await be.actualizarLicencia('lic-BIO-01', { coste: 1500, fecha_concesion: '2026-10-01', vencimiento_visado: '2028-10-01' });
    // una licencia vendida y unos ingresos: también van y vuelven
    await be.actualizarLicencia('lic-BIO-05', { coste: 60000 });
    await be.actualizarLicencia('lic-BIO-05', { estado: 'vendida', precio_venta: 80000.5, fecha_venta: '2026-11-15' });
    await be.guardarIngreso('coche-1001BBB', '2026-11', 3200.4, 'noviembre');
    await be.guardarIngreso('coche-1002BBB', '2026-10', 2800);
    const datos = await be.loadAll();
    expect(datos.historial.length).toBeGreaterThan(0);

    const exportadas = hojasExportacion(datos);
    const hojas = await leerArchivoExcel(await escribirLibro(exportadas));
    expect(hojas.map((h) => h.nombre)).toEqual(['Coches', 'Licencias', 'Ingresos', 'Conductores', 'Empresas', 'Historial']);
    // lo leído es lo mismo que se escribió (salvo los huecos finales, que la librería recorta)
    for (let i = 0; i < exportadas.length; i++) {
      const esperado = hojaExcelACruda(exportadas[i]).filas;
      expect(hojas[i].filas.length).toBe(esperado.length);
      hojas[i].filas.forEach((fila, j) => {
        const relleno = [...fila, ...Array(Math.max(0, esperado[j].length - fila.length)).fill(null)];
        expect(relleno, `${hojas[i].nombre} fila ${j + 1}`).toEqual(esperado[j]);
      });
    }
    const fila1001 = hojas[0].filas.find((f) => f[0] === '1001 BBB');
    expect(fila1001?.[5]).toBe(1234.56);
    expect(fila1001?.[6]).toEqual(utc(2026, 1, 15));
    expect(fila1001?.slice(9, 12)).toEqual(['BIO-01', 'Ana Ruiz', 'sí']);
    expect(hojas[5].filas[1][0]).toBeInstanceOf(Date);
    // la licencia vendida: estado, precio (número) y fecha de venta (fecha de verdad)
    const iPrecio = T_LICENCIAS.indexOf('Precio de venta');
    const bio05 = hojas[1].filas.find((f) => f[0] === 'BIO-05');
    expect(bio05?.[3]).toBe('vendida');
    expect(bio05?.[iPrecio]).toBe(80000.5);
    expect(bio05?.[iPrecio + 1]).toEqual(utc(2026, 11, 15));
    // ingresos: el mes vuelve como fecha (día 1) y el importe como número
    expect(hojas[2].filas).toEqual([
      ['Matrícula', 'Mes', 'Importe', 'Notas'],
      ['1001 BBB', utc(2026, 11, 1), 3200.4, 'noviembre'],
      ['1002 BBB', utc(2026, 10, 1), 2800, null],
    ]);

    const plan = prepararImportacion(hojas, datos);
    expect(planVacio(plan)).toBe(true);
    expect(plan.omitidas).toHaveLength(datos.coches.length + datos.licencias.length);
    expect(plan.errores).toEqual([]);
    expect(plan.avisos).toEqual([]);
    expect(plan.generales).toEqual([]);
    expect(plan.empresasNuevas).toEqual([]);
    expect(plan.conductoresNuevos).toEqual([]);
  });

  it('rechaza un archivo que no es un Excel', async () => {
    await expect(leerArchivoExcel(new TextEncoder().encode('matricula;coste\n1234 ABC;3').buffer as ArrayBuffer)).rejects.toThrow();
    await expect(leerArchivoExcel(new Blob(['hola']))).rejects.toThrow();
  });

  it('lee un archivo recibido como Blob (lo que entrega el selector de archivos)', async () => {
    const archivo = await escribirLibro(hojasPlantilla());
    const hojas = await leerArchivoExcel(new Blob([archivo]));
    expect(hojas).toHaveLength(3);
  });
});

// ------------------------------------------------------------------ ejecución

describe('excel · ejecutar la importación', () => {
  const archivo = (): HojaCruda[] => [
    tabla('Coches', T_COCHES, [
      /* 2 */ {
        'Matrícula*': '2001 FFF',
        'Marca y modelo': 'Toyota Corolla',
        Empresa: 'empresa norte, s.l.',
        'Licencia (referencia)': 'BIO-01',
        Conductor: 'Ana Ruiz',
        'Trabajando (sí/no)': 'sí',
        Coste: '450,50',
        'Tipo de coste (compra/renting)': 'renting',
        'Fecha de inicio': utc(2026, 1, 15),
      },
      /* 3 */ { 'Matrícula*': '2002 FFF', Empresa: 'Flota Nueva', 'Licencia (referencia)': 'VIG-01', 'Trabajando (sí/no)': 'sí' },
      /* 4 */ { 'Matrícula*': '2003 FFF', Empresa: 'Flota Nueva', 'Licencia (referencia)': 'VIG-02', 'Trabajando (sí/no)': 'sí' },
      /* 5 */ { 'Matrícula*': '1001 BBB', Notas: 'ya existe' },
      /* 6 */ { 'Matrícula*': '2004 FFF', 'Licencia (referencia)': 'MAD-01', Conductor: 'Luis Nuevo' },
    ]),
    tabla('Licencias', T_LICENCIAS, [
      /* 2 */ { 'Referencia*': 'VIG-01', 'Ciudad*': 'Vigo', 'Estado (pedida/concedida/vendida)': 'concedida', Empresa: 'Flota Nueva', Coste: 1500 },
      /* 3 */ { 'Referencia*': 'VIG-02', 'Ciudad*': 'Vigo', 'Estado (pedida/concedida/vendida)': 'pedida' },
      /* 4 */ { 'Referencia*': 'BIO-02', 'Ciudad*': 'Bilbao' },
    ]),
  ];

  it('añade empresas, conductores, licencias y coches, y no toca nada de lo que había', async () => {
    const { be, datos: antes } = await semilla();
    const plan = prepararImportacion(archivo(), antes);
    expect(resumenCantidades(plan.coches.length, plan.licencias.length)).toBe('4 coches y 2 licencias');
    expect(plan.omitidas.map((o) => o.id)).toEqual(['BIO-02', '1001 BBB']);
    expect(de(plan.avisos, 'Coches', 4)).toEqual([
      'Trabajando = sí, pero la licencia VIG-02 no está concedida: el coche se importa como no trabajando.',
    ]);

    const pasos: ProgresoImportacion[] = [];
    const r = await ejecutarImportacion(plan, accionesDe(be), (p) => pasos.push({ ...p }));
    expect(r).toEqual({
      empresas: 1,
      conductores: 2,
      licencias: 2,
      coches: 4,
      fallos: [],
      avisos: [],
      interrumpida: false,
      pendientes: 0,
    });
    // progreso: empresas -> conductores -> licencias -> coches, hasta el total
    expect([...new Set(pasos.map((p) => p.fase))]).toEqual(['Empresas', 'Conductores', 'Licencias', 'Coches']);
    expect(pasos[pasos.length - 1]).toEqual({ fase: 'Coches', hecho: 9, total: 9 });
    expect(pasos.every((p, i) => i === 0 || p.hecho >= pasos[i - 1].hecho)).toBe(true);

    const despues = await be.loadAll();
    // lo que ya había sigue EXACTAMENTE igual
    for (const c of antes.coches) expect(despues.coches.find((x) => x.id === c.id)).toEqual(c);
    for (const l of antes.licencias) expect(despues.licencias.find((x) => x.id === l.id)).toEqual(l);
    for (const e of antes.empresas) expect(despues.empresas.find((x) => x.id === e.id)).toEqual(e);
    expect(despues.coches).toHaveLength(antes.coches.length + 4);
    expect(despues.licencias).toHaveLength(antes.licencias.length + 2);
    expect(despues.empresas).toHaveLength(antes.empresas.length + 1);
    expect(despues.conductores.map((c) => c.nombre).sort()).toEqual(['Ana Ruiz', 'Luis Nuevo']);

    const porMatricula = (m: string) => despues.coches.find((c) => c.matricula === m);
    const porReferencia = (ref: string) => despues.licencias.find((l) => l.referencia === ref);
    const flota = despues.empresas.find((e) => e.nombre === 'Flota Nueva');

    const c1 = porMatricula('2001 FFF');
    expect(c1).toMatchObject({
      marca_modelo: 'Toyota Corolla',
      empresa_id: antes.empresas[0].id,
      licencia_id: 'lic-BIO-01',
      trabajando: true,
      tipo_coste: 'renting',
      coste: 450.5,
      fecha_inicio: '2026-01-15',
    });
    expect(despues.conductores.find((c) => c.id === c1?.conductor_id)?.nombre).toBe('Ana Ruiz');

    expect(porReferencia('VIG-01')).toMatchObject({ ciudad: 'Vigo', estado: 'concedida', coste: 1500, empresa_id: flota?.id });
    expect(porMatricula('2002 FFF')).toMatchObject({ empresa_id: flota?.id, licencia_id: porReferencia('VIG-01')?.id, trabajando: true });
    expect(porMatricula('2003 FFF')).toMatchObject({ licencia_id: porReferencia('VIG-02')?.id, trabajando: false });
    expect(porMatricula('2004 FFF')).toMatchObject({ licencia_id: 'lic-MAD-01', trabajando: false });

    // importar otra vez el mismo archivo no añade nada
    const otraVez = prepararImportacion(archivo(), despues);
    expect(planVacio(otraVez)).toBe(true);
    expect(otraVez.omitidas).toHaveLength(8);
  });

  it('si falla una parte sigue con el resto y lo cuenta', async () => {
    const { be, datos } = await semilla();
    const plan = prepararImportacion(archivo(), datos);
    const reales = accionesDe(be);
    const acciones: AccionesImportacion = {
      ...reales,
      crearEmpresa: async () => null, // "Flota Nueva" no se puede crear
      crearLicencias: async () => null, // falla el alta de golpe: se intenta de una en una
      crearLicencia: (i) => (i.referencia === 'VIG-02' ? Promise.resolve(null) : reales.crearLicencia(i)),
      crearCoche: (i) => (i.matricula === '2004 FFF' ? Promise.resolve(null) : reales.crearCoche(i)),
    };
    const r = await ejecutarImportacion(plan, acciones);
    expect(r.empresas).toBe(0);
    expect(r.conductores).toBe(2);
    expect(r.licencias).toBe(1);
    expect(r.coches).toBe(3);
    expect(r.interrumpida).toBe(false);
    expect(r.fallos.map((f) => `${f.tipo} ${f.id}`)).toEqual(['empresa Flota Nueva', 'licencia VIG-02', 'coche 2004 FFF']);
    expect(r.fallos.find((f) => f.tipo === 'coche')?.fila).toBe(6);
    expect(r.avisos.map((a) => `${a.id}: ${a.mensaje}`)).toEqual([
      'VIG-01: Añadido sin empresa: no se pudo crear la empresa Flota Nueva.',
      '2002 FFF: Añadido sin empresa: no se pudo crear la empresa Flota Nueva.',
      '2003 FFF: Añadido sin empresa: no se pudo crear la empresa Flota Nueva.',
      '2003 FFF: Añadido sin licencia: no se pudo crear la licencia VIG-02.',
    ]);

    const despues = await be.loadAll();
    const c2 = despues.coches.find((c) => c.matricula === '2002 FFF');
    expect(c2).toMatchObject({ empresa_id: null, trabajando: true });
    expect(despues.coches.find((c) => c.matricula === '2003 FFF')).toMatchObject({ licencia_id: null, trabajando: false });
    expect(despues.coches.some((c) => c.matricula === '2004 FFF')).toBe(false);
    expect(despues.licencias.some((l) => l.referencia === 'VIG-02')).toBe(false);
  });

  it('si otro socio ocupa la licencia mientras tanto, añade el coche sin ella y no se la quita a nadie', async () => {
    const { be, datos } = await semilla();
    const plan = prepararImportacion(archivo(), datos);
    // entre la vista previa y la importación, otro socio asigna BIO-01 a un coche que ya existía
    await be.asignarLicencia('coche-1005BBB', 'lic-BIO-01');
    const r = await ejecutarImportacion(plan, accionesDe(be));
    expect(r.coches).toBe(4);
    expect(r.fallos).toEqual([]);
    expect(r.avisos).toEqual([
      {
        tipo: 'coche',
        id: '2001 FFF',
        fila: 2,
        mensaje: 'Añadido sin licencia: no se pudo asignar la BIO-01. Asígnala a mano desde la ficha del coche.',
      },
    ]);
    const despues = await be.loadAll();
    expect(despues.coches.find((c) => c.id === 'coche-1005BBB')?.licencia_id).toBe('lic-BIO-01');
    const nuevo = despues.coches.find((c) => c.matricula === '2001 FFF');
    expect(nuevo).toMatchObject({ licencia_id: null, trabajando: false });
    // el conductor sí se le pudo poner
    expect(despues.conductores.find((c) => c.id === nuevo?.conductor_id)?.nombre).toBe('Ana Ruiz');
  });

  it('si el conductor ya no está libre, añade el coche con su licencia y sin conductor', async () => {
    const { be, datos } = await semilla();
    const ana = await be.crearConductor({ nombre: 'Ana Ruiz' });
    const plan = prepararImportacion(archivo(), { ...datos, conductores: [ana] });
    expect(plan.conductoresNuevos).toEqual(['Luis Nuevo']);
    // entre la vista previa y la importación, otro socio pone a Ana en otro coche
    await be.actualizarCoche('coche-1005BBB', { conductor_id: ana.id });
    const r = await ejecutarImportacion(plan, accionesDe(be));
    expect(r.coches).toBe(4);
    expect(r.avisos.map((a) => `${a.id}: ${a.mensaje}`)).toEqual([
      '2001 FFF: Añadido sin conductor: no se pudo asignar a Ana Ruiz. Asígnalo a mano desde la ficha del coche.',
    ]);
    const despues = await be.loadAll();
    expect(despues.coches.find((c) => c.id === 'coche-1005BBB')?.conductor_id).toBe(ana.id);
    expect(despues.coches.find((c) => c.matricula === '2001 FFF')).toMatchObject({
      licencia_id: 'lic-BIO-01',
      conductor_id: null,
      trabajando: true,
    });
  });

  it('avisa si no puede marcar el coche como trabajando', async () => {
    const { be, datos } = await semilla();
    const plan = prepararImportacion(archivo(), datos);
    const r = await ejecutarImportacion(plan, { ...accionesDe(be), setTrabajando: async () => false });
    expect(r.coches).toBe(4);
    expect(r.avisos.map((a) => a.id)).toEqual(['2001 FFF', '2002 FFF']);
    expect(r.avisos[0].mensaje).toContain('no se pudo marcar como trabajando');
    expect((await be.loadAll()).coches.filter((c) => c.trabajando)).toEqual([]);
  });

  it('se interrumpe tras varios fallos seguidos (sin conexión) y dice cuánto queda', async () => {
    const { datos } = await semilla();
    const filas = Array.from({ length: 12 }, (_, i) => ({ 'Matrícula*': `${3000 + i} GGG` }));
    const plan = prepararImportacion([tabla('Coches', T_COCHES, filas)], datos);
    expect(plan.coches).toHaveLength(12);
    let llamadas = 0;
    const nada: AccionesImportacion = {
      crearEmpresa: async () => null,
      crearConductor: async () => null,
      crearLicencia: async () => null,
      crearLicencias: async () => null,
      crearCoche: async () => {
        llamadas += 1;
        return null;
      },
      setTrabajando: async () => false,
    };
    const r = await ejecutarImportacion(plan, nada);
    expect(llamadas).toBe(MAX_FALLOS_SEGUIDOS);
    expect(r.coches).toBe(0);
    expect(r.fallos).toHaveLength(MAX_FALLOS_SEGUIDOS);
    expect(r.interrumpida).toBe(true);
    expect(r.pendientes).toBe(12 - MAX_FALLOS_SEGUIDOS);
  });

  it('un plan vacío no llama a nada', async () => {
    const { be, datos } = await semilla();
    const plan = prepararImportacion(hojasPlantilla().map(hojaExcelACruda), datos);
    const r = await ejecutarImportacion(plan, accionesDe(be));
    expect(r).toMatchObject({ empresas: 0, conductores: 0, licencias: 0, coches: 0, fallos: [], interrumpida: false });
    expect((await be.loadAll()).historial).toEqual([]);
  });
});

// ------------------------------------------------------- licencias vendidas

describe('excel · licencias vendidas', () => {
  const ESTADO = 'Estado (pedida/concedida/vendida)';

  it('reconoce el estado "vendida" y el título de antes sigue valiendo', () => {
    expect(leerEstado('Vendida')).toEqual({ ok: true, valor: 'vendida' });
    expect(leerEstado(' VENDIDO ')).toEqual({ ok: true, valor: 'vendida' });
    expect(normalizarCabecera(ESTADO)).toBe('estado');
    expect(normalizarCabecera('Estado (pedida/concedida)')).toBe('estado');
    expect(normalizarCabecera('Precio de venta')).toBe('precio de venta');
    // "Precio" a secas sigue siendo el coste; "Precio de venta" es otra columna
    const c = localizarCabecera([['Referencia', 'Precio', 'Precio de venta', 'Fecha venta']], COLUMNAS_LICENCIAS, 'referencia');
    expect([...(c?.columnas ?? [])]).toEqual([
      ['referencia', 0],
      ['coste', 1],
      ['precio_venta', 2],
      ['fecha_venta', 3],
    ]);
    expect(c?.desconocidas).toEqual([]);
  });

  it('una plantilla antigua (sin columnas de venta) se sigue importando igual', () => {
    const antiguos = T_LICENCIAS.filter((t) => t !== 'Precio de venta' && t !== 'Fecha de venta').map((t) =>
      t === ESTADO ? 'Estado (pedida/concedida)' : t,
    );
    const plan = prepararImportacion(
      [tabla('Licencias', antiguos, [{ 'Referencia*': 'VIG-01', 'Ciudad*': 'Vigo', 'Estado (pedida/concedida)': 'concedida', Coste: 1500 }])],
      datosBase(),
    );
    expect(plan.errores).toEqual([]);
    expect(plan.avisos).toEqual([]);
    expect(plan.generales).toEqual(['El archivo no tiene hoja «Coches»: solo se importan licencias.']);
    expect(plan.licencias.map((l) => l.datos)).toEqual([
      {
        referencia: 'VIG-01',
        ciudad: 'Vigo',
        estado: 'concedida',
        coste: 1500,
        fecha_solicitud: null,
        fecha_concesion: null,
        vencimiento_visado: null,
        notas: null,
        precio_venta: null,
        fecha_venta: null,
      },
    ]);
  });

  const archivo = (): HojaCruda[] => [
    tabla('Coches', T_COCHES, [
      /* 2 */ { 'Matrícula*': '3001 GGG', 'Licencia (referencia)': 'VEN-01', 'Trabajando (sí/no)': 'sí' },
      /* 3 */ { 'Matrícula*': '3002 GGG', 'Licencia (referencia)': 'BIO-09' },
      /* 4 */ { 'Matrícula*': '3003 GGG', 'Licencia (referencia)': 'VEN-05' },
    ]),
    tabla('Licencias', T_LICENCIAS, [
      /* 2 */ {
        'Referencia*': 'VEN-01',
        'Ciudad*': 'Vigo',
        [ESTADO]: 'vendida',
        Coste: 60000,
        'Precio de venta': '80.000,50',
        'Fecha de venta': '15/11/2026',
      },
      /* 3 */ { 'Referencia*': 'VEN-02', 'Ciudad*': 'Vigo', [ESTADO]: 'Vendida' },
      /* 4 */ { 'Referencia*': 'VEN-03', 'Ciudad*': 'Vigo', 'Precio de venta': 70000 },
      /* 5 */ { 'Referencia*': 'VEN-04', 'Ciudad*': 'Vigo', [ESTADO]: 'concedida', 'Precio de venta': 5, 'Fecha de venta': utc(2026, 1, 2) },
      /* 6 */ { 'Referencia*': 'VEN-05', 'Ciudad*': 'Vigo', [ESTADO]: 'vendida', 'Precio de venta': 'mucho' },
      /* 7 */ { 'Referencia*': 'VEN-06', 'Ciudad*': 'Vigo', [ESTADO]: 'vendida', 'Precio de venta': 0, 'Fecha de venta': '31/02/2026' },
      /* 8 */ { 'Referencia*': 'VEN-07', 'Ciudad*': 'Vigo', 'Fecha de venta': utc(2026, 12, 1), 'Precio de venta': 0 },
    ]),
  ];

  const conVendida = (): DatosActuales => {
    const d = datosBase();
    d.licencias.push({ ...licencia('L9', 'BIO-09', 'Bilbao', 'vendida'), precio_venta: 50000, fecha_venta: '2026-10-01' });
    return d;
  };

  it('planifica: vendida con su precio; sin precio es un error; lo que sobra se ignora con aviso', () => {
    const plan = prepararImportacion(archivo(), conVendida());
    const datosDe = (ref: string) => plan.licencias.find((l) => l.datos.referencia === ref)?.datos;

    expect(datosDe('VEN-01')).toMatchObject({ estado: 'vendida', coste: 60000, precio_venta: 80000.5, fecha_venta: '2026-11-15' });
    // estado vacío con datos de venta = vendida; sin fecha se avisa (se pondrá la de hoy)
    expect(datosDe('VEN-03')).toMatchObject({ estado: 'vendida', precio_venta: 70000, fecha_venta: null });
    expect(datosDe('VEN-07')).toMatchObject({ estado: 'vendida', precio_venta: 0, fecha_venta: '2026-12-01' });
    // concedida con datos de venta: se importa como concedida, sin ellos
    expect(datosDe('VEN-04')).toMatchObject({ estado: 'concedida', precio_venta: null, fecha_venta: null });
    expect(plan.licencias.map((l) => l.datos.referencia)).toEqual(['VEN-01', 'VEN-03', 'VEN-04', 'VEN-07']);

    expect(de(plan.errores, 'Licencias', 3)).toEqual(['Precio de venta: una licencia vendida necesita su precio de venta.']);
    expect(de(plan.errores, 'Licencias', 6)).toEqual([
      'Precio de venta: no se entiende el importe «mucho» (escribe solo el número, por ejemplo 1250,50).',
    ]);
    expect(de(plan.errores, 'Licencias', 7)).toEqual(['Fecha de venta: no se entiende la fecha «31/02/2026» (usa dd/mm/aaaa).']);
    expect(plan.errores).toHaveLength(3);

    expect(de(plan.avisos, 'Licencias', 4)).toEqual(['La licencia VEN-03 está vendida pero no tiene fecha de venta: se pone la de hoy.']);
    expect(de(plan.avisos, 'Licencias', 5)).toEqual([
      'La licencia VEN-04 tiene precio o fecha de venta pero su estado es «concedida»: esos datos de venta se ignoran.',
    ]);
    expect(de(plan.avisos, 'Licencias', 2)).toEqual([]);
  });

  it('un coche no puede llevar una licencia vendida: se importa sin licencia y sin trabajar', () => {
    const plan = prepararImportacion(archivo(), conVendida());
    // vendida que viene en el archivo
    expect(de(plan.avisos, 'Coches', 2)).toEqual([
      'La licencia VEN-01 está vendida: el coche se importa sin licencia.',
      'Trabajando = sí, pero el coche se queda sin licencia: el coche se importa como no trabajando.',
    ]);
    // vendida que ya estaba en la aplicación
    expect(de(plan.avisos, 'Coches', 3)).toEqual(['La licencia BIO-09 está vendida: el coche se importa sin licencia.']);
    // vendida con errores: no se importa, así que el coche tampoco la lleva
    expect(de(plan.avisos, 'Coches', 4)).toEqual([
      'La licencia VEN-05 tiene errores en la hoja Licencias y no se importa: el coche se importa sin licencia.',
    ]);
    expect(plan.coches.map((c) => [c.datos.matricula, c.licencia, c.trabajando])).toEqual([
      ['3001 GGG', null, false],
      ['3002 GGG', null, false],
      ['3003 GGG', null, false],
    ]);
  });

  it('al ejecutar, las vendidas entran vendidas, con su precio, y los coches sin licencia', async () => {
    const { be } = await semilla();
    await be.actualizarLicencia('lic-BIO-09', { estado: 'vendida', precio_venta: 50000 });
    const antes = await be.loadAll();
    const plan = prepararImportacion(archivo(), antes);
    const r = await ejecutarImportacion(plan, accionesDe(be));
    expect(r).toMatchObject({ licencias: 4, coches: 3, fallos: [], interrumpida: false });

    const despues = await be.loadAll();
    const porRef = (ref: string) => despues.licencias.find((l) => l.referencia === ref);
    expect(porRef('VEN-01')).toMatchObject({ estado: 'vendida', coste: 60000, precio_venta: 80000.5, fecha_venta: '2026-11-15' });
    expect(porRef('VEN-03')).toMatchObject({ estado: 'vendida', precio_venta: 70000 });
    expect(porRef('VEN-03')?.fecha_venta).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(porRef('VEN-04')).toMatchObject({ estado: 'concedida', precio_venta: null, fecha_venta: null });
    expect(porRef('VEN-02')).toBeUndefined();
    for (const m of ['3001 GGG', '3002 GGG', '3003 GGG']) {
      expect(despues.coches.find((c) => c.matricula === m)).toMatchObject({ licencia_id: null, trabajando: false });
    }
    for (const l of antes.licencias) expect(despues.licencias.find((x) => x.id === l.id)).toEqual(l);
  });

  it('ida y vuelta con ventas e ingresos: exportar e importar en vacío recrea las vendidas', async () => {
    const { be } = await semilla();
    await be.asignarLicencia('coche-1001BBB', 'lic-BIO-01');
    await be.setTrabajando('coche-1001BBB', true);
    await be.actualizarLicencia('lic-BIO-01', { coste: 60000 });
    // vender BIO-01 deja su coche sin licencia
    await be.actualizarLicencia('lic-BIO-01', { estado: 'vendida', precio_venta: 80000, fecha_venta: '2026-11-15' });
    await be.actualizarLicencia('lic-BIO-02', { estado: 'vendida', precio_venta: 0 });
    await be.guardarIngreso('coche-1001BBB', '2026-11-01', 3200);
    const origen = await be.loadAll();

    const hojas = hojasExportacion(origen).map(hojaExcelACruda);
    // sobre la misma aplicación: todo existe ya y la hoja Ingresos no molesta
    const igual = prepararImportacion(hojas, origen);
    expect(planVacio(igual)).toBe(true);
    expect(igual.errores).toEqual([]);
    expect(igual.avisos).toEqual([]);
    expect(igual.generales).toEqual([]);

    const plan = prepararImportacion(hojas, { empresas: [], conductores: [], licencias: [], coches: [] });
    expect(plan.errores).toEqual([]);
    expect(plan.avisos).toEqual([]);
    expect(plan.generales).toEqual([]);
    expect(plan.licencias).toHaveLength(origen.licencias.length);
    expect(plan.coches).toHaveLength(origen.coches.length);
    const vendidas = plan.licencias.filter((l) => l.datos.estado === 'vendida').map((l) => l.datos);
    expect(vendidas).toEqual([
      expect.objectContaining({ referencia: 'BIO-01', coste: 60000, precio_venta: 80000, fecha_venta: '2026-11-15' }),
      expect.objectContaining({ referencia: 'BIO-02', coste: null, precio_venta: 0, fecha_venta: origen.licencias.find((l) => l.referencia === 'BIO-02')?.fecha_venta }),
    ]);
    expect(plan.licencias.filter((l) => l.datos.estado !== 'vendida').every((l) => l.datos.precio_venta === null && l.datos.fecha_venta === null)).toBe(true);
    expect(plan.coches.find((c) => c.datos.matricula === '1001 BBB')).toMatchObject({ licencia: null, trabajando: false });
  });
});
