import { describe, expect, it } from 'vitest';
import { calcularAlertas, resumenAlertas, textoPlazo } from './alertas';
import { coordenadasDe } from './lugares';
import { ciudadesMapa, cochesDeCiudad } from './mapa';
import type { Coche, Licencia } from './types';

const licencia = (id: string, ciudad: string, estado: Licencia['estado'], extra: Partial<Licencia> = {}): Licencia => ({
  id,
  referencia: id.toUpperCase(),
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
  ...extra,
});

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

describe('coordenadasDe', () => {
  it('reconoce ciudades sin importar tildes ni mayúsculas', () => {
    expect(coordenadasDe('Bilbao')).toEqual({ lat: 43.263, lng: -2.935 });
    expect(coordenadasDe('  MÁLAGA ')).toEqual(coordenadasDe('malaga'));
    expect(coordenadasDe('A Coruña')).toEqual(coordenadasDe('La Coruña'));
  });

  it('sitúa provincias y comunidades en su capital', () => {
    expect(coordenadasDe('Álava')).toEqual(coordenadasDe('Vitoria-Gasteiz'));
    expect(coordenadasDe('Andalucía')).toEqual(coordenadasDe('Sevilla'));
    expect(coordenadasDe('Galicia')).toEqual(coordenadasDe('Santiago de Compostela'));
    expect(coordenadasDe('Castilla-La Mancha')).toEqual(coordenadasDe('Toledo'));
  });

  it('devuelve null si no la conoce', () => {
    expect(coordenadasDe('Villa Inventada')).toBeNull();
    expect(coordenadasDe('')).toBeNull();
    expect(coordenadasDe(null)).toBeNull();
  });
});

describe('ciudadesMapa', () => {
  const licencias = [
    licencia('bio-1', 'Bilbao', 'concedida'),
    licencia('bio-2', 'Bilbao', 'concedida'),
    licencia('bio-3', 'Bilbao', 'pedida'),
    licencia('bio-4', 'Bilbao', 'concedida'),
    licencia('mad-1', 'Madrid', 'pedida'),
    licencia('x-1', 'Villa Inventada', 'pedida'),
  ];
  const coches = [
    coche('c1', '1111 BBB', { licencia_id: 'bio-1', trabajando: true }),
    coche('c2', '2222 BBB', { licencia_id: 'bio-2' }),
    coche('c3', '3333 BBB'),
  ];
  const ciudades = ciudadesMapa(licencias, coches);
  const bilbao = ciudades.find((c) => c.ciudad === 'Bilbao')!;

  it('una entrada por ciudad, por orden alfabético', () => {
    expect(ciudades.map((c) => c.ciudad)).toEqual(['Bilbao', 'Madrid', 'Villa Inventada']);
  });

  it('separa coches trabajando, parados y licencias sin coche', () => {
    expect(bilbao.trabajando.map((c) => c.matricula)).toEqual(['1111 BBB']);
    expect(bilbao.parados.map((c) => c.matricula)).toEqual(['2222 BBB']);
    expect(cochesDeCiudad(bilbao)).toBe(2);
    expect(bilbao.totalLicencias).toBe(4);
    expect(bilbao.concedidas).toBe(3);
    expect(bilbao.pedidas).toBe(1);
  });

  it('las licencias sin coche van con las concedidas primero', () => {
    expect(bilbao.licenciasSinCoche.map((l) => l.id)).toEqual(['bio-4', 'bio-3']);
  });

  it('los coches sin licencia no pertenecen a ninguna ciudad', () => {
    const total = ciudades.reduce((n, c) => n + cochesDeCiudad(c), 0);
    expect(total).toBe(2);
  });

  it('una ciudad desconocida se queda sin coordenadas', () => {
    expect(ciudades.find((c) => c.ciudad === 'Villa Inventada')!.coords).toBeNull();
    expect(bilbao.coords).not.toBeNull();
  });
});

describe('calcularAlertas', () => {
  const hoy = new Date(2026, 11, 11); // 11/12/2026
  const coches = [
    coche('c1', '1111 BBB', { vencimiento_itv: '2026-12-01', vencimiento_seguro: '2027-02-09' }),
    coche('c2', '2222 BBB', { vencimiento_itv: '2027-02-10', vencimiento_seguro: '2026-12-11' }),
    coche('c3', '3333 BBB', { vencimiento_itv: '2027-06-01' }),
  ];
  const licencias = [licencia('bio-1', 'Bilbao', 'concedida', { vencimiento_visado: '2026-12-31' })];
  const alertas = calcularAlertas(coches, licencias, hoy);

  it('incluye lo vencido y lo que vence en 60 días, de más urgente a menos', () => {
    expect(alertas.map((a) => [a.tipo, a.titulo, a.dias])).toEqual([
      ['ITV', '1111 BBB', -10],
      ['Seguro', '2222 BBB', 0],
      ['Visado', 'BIO-1', 20],
      ['Seguro', '1111 BBB', 60],
    ]);
  });

  it('deja fuera lo que vence a partir del día 61 y lo que no tiene fecha', () => {
    expect(alertas.some((a) => a.titulo === '3333 BBB')).toBe(false);
    expect(alertas.some((a) => a.tipo === 'ITV' && a.titulo === '2222 BBB')).toBe(false);
  });

  it('resume vencidas y próximas', () => {
    expect(resumenAlertas(alertas)).toEqual({ total: 4, vencidas: 1, proximas: 3 });
    expect(alertas[0].vencida).toBe(true);
    expect(alertas[1].vencida).toBe(false);
  });

  it('enlaza con la ficha correspondiente', () => {
    expect(alertas[0].ruta).toBe('/coches/c1');
    expect(alertas[2].ruta).toBe('/licencias/bio-1');
    expect(alertas[2].detalle).toBe('Bilbao');
  });

  it('describe el plazo en español', () => {
    expect(textoPlazo(-10)).toBe('Venció hace 10 días');
    expect(textoPlazo(-1)).toBe('Venció ayer');
    expect(textoPlazo(0)).toBe('Vence hoy');
    expect(textoPlazo(1)).toBe('Vence mañana');
    expect(textoPlazo(20)).toBe('Faltan 20 días');
  });
});

describe('licencias vendidas en el mapa y en las alertas', () => {
  const vendida = (id: string, ciudad: string, extra: Partial<Licencia> = {}) =>
    licencia(id, ciudad, 'vendida', { precio_venta: 80000, fecha_venta: '2026-11-15', ...extra });
  const licencias = [
    licencia('bio-1', 'Bilbao', 'concedida'),
    licencia('bio-2', 'Bilbao', 'pedida'),
    vendida('bio-3', 'Bilbao'),
    vendida('tol-1', 'Toledo'),
    vendida('tol-2', 'Toledo'),
  ];
  const coches = [coche('c1', '1111 BBB', { licencia_id: 'bio-1', trabajando: true })];
  const ciudades = ciudadesMapa(licencias, coches);

  it('las vendidas no cuentan en su ciudad', () => {
    const bilbao = ciudades.find((c) => c.ciudad === 'Bilbao')!;
    expect(bilbao.totalLicencias).toBe(2);
    expect(bilbao.concedidas).toBe(1);
    expect(bilbao.pedidas).toBe(1);
    expect(bilbao.licenciasSinCoche.map((l) => l.id)).toEqual(['bio-2']);
    expect(bilbao.trabajando.map((c) => c.matricula)).toEqual(['1111 BBB']);
  });

  it('una ciudad en la que solo quedan vendidas desaparece del mapa y de la lista', () => {
    expect(ciudades.map((c) => c.ciudad)).toEqual(['Bilbao']);
    expect(ciudadesMapa([vendida('tol-1', 'Toledo')], [])).toEqual([]);
  });

  it('es lo mismo que si las vendidas no existieran', () => {
    expect(ciudades).toEqual(ciudadesMapa(licencias.filter((l) => l.estado !== 'vendida'), coches));
  });

  it('el visado de una licencia vendida no genera alertas', () => {
    const hoy = new Date(2026, 11, 11);
    const conVisado = [
      licencia('bio-1', 'Bilbao', 'concedida', { vencimiento_visado: '2026-12-31' }),
      vendida('bio-3', 'Bilbao', { vencimiento_visado: '2026-12-01' }),
      vendida('tol-1', 'Toledo', { vencimiento_visado: '2026-12-20' }),
    ];
    const alertas = calcularAlertas([], conVisado, hoy);
    expect(alertas.map((a) => [a.tipo, a.titulo])).toEqual([['Visado', 'BIO-1']]);
    expect(resumenAlertas(alertas)).toEqual({ total: 1, vencidas: 0, proximas: 1 });
  });
});
