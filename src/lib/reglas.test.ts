import { describe, expect, it } from 'vitest';
import {
  ciudadDeCoche,
  ciudades,
  cocheDeLicencia,
  cochesSinLicencia,
  contadores,
  estadoCoche,
  estadoLicencia,
  fraseHistorial,
  hayErrores,
  IMPORTE_MAL_ESCRITO,
  historialDe,
  licenciaTieneCoche,
  licenciasLibres,
  prefijoCiudad,
  puedeTrabajar,
  resumenPorCiudad,
  siguientesReferencias,
  validarCoche,
  validarImporte,
  validarLicencia,
} from './reglas';
import { datosSemilla } from './semilla';
import type { Coche, HistorialEntrada, Licencia } from './types';

function lic(p: Partial<Licencia> & { id: string }): Licencia {
  return {
    referencia: p.id.toUpperCase(),
    ciudad: 'Bilbao',
    empresa_id: null,
    estado: 'concedida',
    coste: null,
    fecha_solicitud: null,
    fecha_concesion: null,
    vencimiento_visado: null,
    notas: null,
    creado_en: null,
    ...p,
  };
}

function coche(p: Partial<Coche> & { id: string }): Coche {
  return {
    matricula: '1234 ABC',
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
    ...p,
  };
}

const licencias = [
  lic({ id: 'l1', referencia: 'BIO-01' }),
  lic({ id: 'l2', referencia: 'BIO-02' }),
  lic({ id: 'l3', referencia: 'BIO-03' }),
  lic({ id: 'l4', referencia: 'MAD-01', ciudad: 'Madrid', estado: 'pedida' }),
  lic({ id: 'l5', referencia: 'MAD-02', ciudad: 'Madrid', estado: 'pedida' }),
];
const coches = [
  coche({ id: 'c1', matricula: '1111 AAA', licencia_id: 'l1', trabajando: true }),
  coche({ id: 'c2', matricula: '2222 BBB', licencia_id: 'l2' }),
  coche({ id: 'c3', matricula: '3333 CCC', licencia_id: 'l4' }),
  coche({ id: 'c4', matricula: '4444 DDD' }),
];

describe('estados derivados', () => {
  it('estado visible de la licencia', () => {
    expect(estadoLicencia(licencias[0], coches)).toBe('Trabajando');
    expect(estadoLicencia(licencias[1], coches)).toBe('Con coche');
    expect(estadoLicencia(licencias[2], coches)).toBe('Concedida');
    expect(estadoLicencia(licencias[3], coches)).toBe('Pedida');
    expect(estadoLicencia(licencias[4], coches)).toBe('Pedida');
  });
  it('una pedida con coche sigue siendo Pedida pero se sabe que tiene coche', () => {
    expect(licenciaTieneCoche(licencias[3], coches)).toBe(true);
    expect(licenciaTieneCoche(licencias[4], coches)).toBe(false);
  });
  it('estado del coche', () => {
    expect(estadoCoche(coches[0])).toBe('Trabajando');
    expect(estadoCoche(coches[1])).toBe('Parado');
    expect(estadoCoche(coches[2])).toBe('Parado');
    expect(estadoCoche(coches[3])).toBe('Sin asignar');
  });
  it('la ciudad del coche es la de su licencia', () => {
    expect(ciudadDeCoche(coches[0], licencias)).toBe('Bilbao');
    expect(ciudadDeCoche(coches[2], licencias)).toBe('Madrid');
    expect(ciudadDeCoche(coches[3], licencias)).toBe('Sin asignar');
  });
  it('cocheDeLicencia', () => {
    expect(cocheDeLicencia('l1', coches)?.id).toBe('c1');
    expect(cocheDeLicencia('l3', coches)).toBeUndefined();
  });
});

describe('reglas', () => {
  it('solo puede trabajar con licencia concedida', () => {
    expect(puedeTrabajar(coches[1], licencias).ok).toBe(true);
    const pedida = puedeTrabajar(coches[2], licencias);
    expect(pedida.ok).toBe(false);
    expect(pedida.motivo).toContain('todavía no está concedida');
    const sin = puedeTrabajar(coches[3], licencias);
    expect(sin.ok).toBe(false);
    expect(sin.motivo).toContain('no tiene licencia');
  });
  it('licencias libres y coches sin licencia', () => {
    expect(licenciasLibres(licencias, coches).map((l) => l.id)).toEqual(['l3', 'l5']);
    expect(licenciasLibres(licencias, coches, true).map((l) => l.id)).toEqual(['l3']);
    expect(cochesSinLicencia(coches).map((c) => c.id)).toEqual(['c4']);
  });
  it('ciudades ordenadas', () => {
    expect(ciudades([...licencias, lic({ id: 'l9', ciudad: 'Álava' })])).toEqual(['Álava', 'Bilbao', 'Madrid']);
  });
});

describe('contadores', () => {
  it('cuenta lo que se ve en Inicio', () => {
    expect(contadores({ coches, licencias })).toEqual({
      trabajando: 1,
      licenciasObtenidas: 3,
      licenciasPedidas: 2,
      cochesParados: 2,
      cochesSinAsignar: 1,
      totalCoches: 4,
      totalLicencias: 5,
      licenciasLibres: 1,
    });
  });
  it('"parados" y "sin asignar" cuadran con los estados de la lista de coches', () => {
    const c = contadores({ coches, licencias });
    const porEstado = (e: string) => coches.filter((x) => estadoCoche(x) === e).length;
    expect(c.trabajando).toBe(porEstado('Trabajando'));
    expect(c.cochesParados).toBe(porEstado('Parado'));
    expect(c.cochesSinAsignar).toBe(porEstado('Sin asignar'));
    expect(c.trabajando + c.cochesParados + c.cochesSinAsignar).toBe(c.totalCoches);
  });
  it('datos iniciales: 27 coches y 134 licencias', () => {
    const d = datosSemilla();
    expect(d.empresas.map((e) => e.nombre)).toEqual(['Empresa Norte, S.L.', 'Empresa Sur', 'Empresa Este']);
    expect(d.coches).toHaveLength(27);
    expect(new Set(d.coches.map((c) => c.matricula)).size).toBe(27);
    expect(d.coches.every((c) => !c.licencia_id && !c.trabajando && c.propietario === 'Renting Ejemplo, S.L.')).toBe(true);
    expect(d.licencias).toHaveLength(134);
    const c = contadores(d);
    expect(c.trabajando).toBe(0);
    expect(c.licenciasObtenidas).toBe(27);
    expect(c.licenciasPedidas).toBe(107);
    // ningún coche tiene licencia todavía: no hay parados, todos están sin asignar
    expect(c.cochesParados).toBe(0);
    expect(c.cochesSinAsignar).toBe(27);
    const r = resumenPorCiudad(d.licencias, d.coches);
    expect(r.map((x) => [x.ciudad, x.total])).toEqual([
      ['Álava', 27],
      ['Andalucía', 26],
      ['Bilbao', 27],
      ['Galicia', 27],
      ['Madrid', 27],
    ]);
    const galicia = d.licencias.filter((l) => l.ciudad === 'Galicia');
    expect(galicia.every((l) => l.empresa_id === d.empresas[0].id && l.fecha_solicitud === '2026-09-16')).toBe(true);
    expect(d.coches.find((x) => x.matricula === '1024 DDD')).toMatchObject({ marca_modelo: 'Tesla', notas: 'Blanco' });
  });
});

describe('validación', () => {
  it('coche', () => {
    expect(validarCoche({ matricula: '' }, coches).matricula).toBeTruthy();
    expect(validarCoche({ matricula: '12 AB' }, coches).matricula).toContain('4 números');
    expect(validarCoche({ matricula: '1111aaa' }, coches).matricula).toContain('Ya existe');
    expect(hayErrores(validarCoche({ matricula: '1111aaa' }, coches, 'c1'))).toBe(false);
    expect(hayErrores(validarCoche({ matricula: '9999 ZZZ', coste: 100 }, coches))).toBe(false);
    expect(validarCoche({ matricula: '9999 ZZZ', coste: -1 }, coches).coste).toContain('negativo');
    expect(hayErrores(validarCoche({ matricula: '9999 ZZZ', coste: 0 }, coches))).toBe(false);
    expect(hayErrores(validarCoche({ matricula: '9999 ZZZ', coste: null }, coches))).toBe(false);
    // NaN = importe mal escrito en el campo (EuroField): no se puede guardar
    expect(validarCoche({ matricula: '9999 ZZZ', coste: NaN }, coches).coste).toBe(IMPORTE_MAL_ESCRITO);
    expect(validarCoche({ matricula: '9999 ZZZ', licencia_id: 'l1' }, coches).licencia_id).toBeTruthy();
  });
  it('licencia', () => {
    expect(validarLicencia({ referencia: '', ciudad: '' }, licencias)).toMatchObject({
      referencia: expect.any(String),
      ciudad: expect.any(String),
    });
    expect(validarLicencia({ referencia: 'bio-01', ciudad: 'Bilbao' }, licencias).referencia).toContain('Ya existe');
    expect(hayErrores(validarLicencia({ referencia: 'bio-01', ciudad: 'Bilbao' }, licencias, 'l1'))).toBe(false);
    expect(validarLicencia({ referencia: 'X-1', ciudad: 'X', coste: NaN }, licencias).coste).toBe(IMPORTE_MAL_ESCRITO);
    expect(validarLicencia({ referencia: 'X-1', ciudad: 'X', coste: -5 }, licencias).coste).toContain('negativo');
    expect(validarImporte(undefined)).toBeUndefined();
    expect(validarImporte(1250.5)).toBeUndefined();
    expect(validarImporte(Infinity)).toBe(IMPORTE_MAL_ESCRITO);
    expect(
      validarLicencia(
        { referencia: 'X-1', ciudad: 'X', fecha_solicitud: '2026-07-03', fecha_concesion: '2026-07-01' },
        licencias,
      ).fecha_concesion,
    ).toBeTruthy();
  });
});

describe('referencias', () => {
  it('prefijo de ciudad', () => {
    expect(prefijoCiudad('Bilbao', licencias)).toBe('BIO');
    expect(prefijoCiudad('Álava')).toBe('ALA');
    expect(prefijoCiudad('San Sebastián')).toBe('SAN');
  });
  it('siguientes referencias libres', () => {
    expect(siguientesReferencias('Bilbao', 2, licencias)).toEqual(['BIO-04', 'BIO-05']);
    expect(siguientesReferencias('Valencia', 1, licencias)).toEqual(['VAL-01']);
    expect(siguientesReferencias('Bilbao', 1, datosSemilla().licencias)).toEqual(['BIO-28']);
  });
});

describe('historial', () => {
  const h = (p: Partial<HistorialEntrada>): HistorialEntrada => ({
    id: 1,
    creado_en: '2026-12-10T10:00:00Z',
    usuario_id: 'u',
    usuario_nombre: 'Ana',
    tabla: 'coches',
    registro_id: 'c1',
    accion: 'editar',
    descripcion: 'editó el coche 1111 AAA (ITV)',
    cambios: null,
    ...p,
  });
  const filas = [
    h({ id: 3, accion: 'asignar', cambios: { licencia_id: { antes: null, despues: 'l1' } } }),
    h({ id: 2, tabla: 'licencias', registro_id: 'l1', accion: 'concedida' }),
    h({ id: 1, registro_id: 'c2' }),
  ];
  it('filtra por registro e incluye asignaciones en la licencia', () => {
    expect(historialDe(filas, 'coches', 'c1').map((x) => x.id)).toEqual([3]);
    expect(historialDe(filas, 'licencias', 'l1').map((x) => x.id)).toEqual([3, 2]);
    expect(historialDe(filas, 'licencias', 'l2')).toEqual([]);
  });
  it('frase con el nombre delante', () => {
    expect(fraseHistorial(filas[2])).toBe('Ana editó el coche 1111 AAA (ITV)');
    expect(fraseHistorial(h({ usuario_nombre: null }))).toContain('Alguien');
  });
});
