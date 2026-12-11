import { describe, expect, it } from 'vitest';
import { agruparPorDia, esPrimeraVisita, etiquetaDia, novedadesPara } from './novedades';
import type { HistorialEntrada, Perfil } from './types';

const entrada = (id: number, usuario_id: string | null, creado_en: string): HistorialEntrada => ({
  id,
  creado_en,
  usuario_id,
  usuario_nombre: usuario_id,
  tabla: 'coches',
  registro_id: 'c1',
  accion: 'editar',
  descripcion: 'editó el coche 1111 BBB',
  cambios: null,
});

const perfiles: Perfil[] = [
  { id: 'juan', nombre: 'Juan', ultimo_visto: '2026-12-10T10:00:00.000Z' },
  { id: 'edu', nombre: 'Edu', ultimo_visto: null },
];
const historial = [
  entrada(4, 'jorge', '2026-12-11T09:00:00.000Z'),
  entrada(3, 'juan', '2026-12-10T12:00:00.000Z'),
  entrada(2, 'emilio', '2026-12-10T10:00:01.000Z'),
  entrada(1, 'jorge', '2026-12-10T09:59:59.000Z'),
];

describe('novedadesPara', () => {
  it('solo cambios de otros socios posteriores a la última visita', () => {
    expect(novedadesPara(historial, perfiles, 'juan').map((h) => h.id)).toEqual([4, 2]);
  });

  it('sin visita anotada (primera vez) no hay novedades', () => {
    expect(novedadesPara(historial, perfiles, 'edu')).toEqual([]);
    expect(esPrimeraVisita(perfiles, 'edu')).toBe(true);
    expect(esPrimeraVisita(perfiles, 'juan')).toBe(false);
  });

  it('sin sesión o sin perfil no hay novedades', () => {
    expect(novedadesPara(historial, perfiles, null)).toEqual([]);
    expect(novedadesPara(historial, perfiles, 'nadie')).toEqual([]);
    expect(esPrimeraVisita(perfiles, 'nadie')).toBe(false);
  });
});

describe('etiquetaDia y agruparPorDia', () => {
  const ahora = new Date(2026, 11, 11, 18, 0);
  const local = (d: number, h: number) => new Date(2026, 11, d, h, 0).toISOString();

  it('hoy, ayer y fecha larga', () => {
    expect(etiquetaDia(local(11, 1), ahora)).toBe('hoy');
    expect(etiquetaDia(local(10, 23), ahora)).toBe('ayer');
    expect(etiquetaDia(local(8, 12), ahora)).toBe('martes, 8 de diciembre de 2026');
  });

  it('agrupa entradas seguidas del mismo día', () => {
    const grupos = agruparPorDia(
      [entrada(3, 'a', local(11, 9)), entrada(2, 'a', local(11, 8)), entrada(1, 'a', local(10, 8))],
      ahora,
    );
    expect(grupos.map((g) => [g.dia, g.entradas.map((e) => e.id)])).toEqual([
      ['hoy', [3, 2]],
      ['ayer', [1]],
    ]);
  });
});
