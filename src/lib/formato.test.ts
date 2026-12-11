import { describe, expect, it } from 'vitest';
import {
  diasHasta,
  eurosParaInput,
  formatEuros,
  formatEurosConSigno,
  formatFecha,
  hoyISO,
  matriculaValida,
  normalizarBusqueda,
  normalizarMatricula,
  parseEuros,
  parseFecha,
  textoONull,
  textoOVacio,
} from './formato';

const plano = (s: string) => s.replace(/[  ]/g, ' ');

describe('formatEuros', () => {
  it('formatea con miles y dos decimales', () => {
    expect(plano(formatEuros(1234.5))).toBe('1.234,50 €');
    expect(plano(formatEuros(0))).toBe('0,00 €');
    expect(plano(formatEuros(1234567.891))).toBe('1.234.567,89 €');
    expect(plano(formatEuros(999))).toBe('999,00 €');
  });
  it('vacío -> raya', () => {
    expect(formatEuros(null)).toBe('—');
    expect(formatEuros(undefined)).toBe('—');
    expect(formatEuros(Number.NaN)).toBe('—');
  });
});

describe('formatEurosConSigno', () => {
  it('pone + a los positivos, deja el signo de los negativos y el cero sin signo', () => {
    expect(plano(formatEurosConSigno(20000))).toBe('+20.000,00 €');
    expect(plano(formatEurosConSigno(0.5))).toBe('+0,50 €');
    expect(plano(formatEurosConSigno(-500)).replace('\u2212', '-')).toBe('-500,00 €');
    expect(plano(formatEurosConSigno(0))).toBe('0,00 €');
  });
  it('vacío -> raya', () => {
    expect(formatEurosConSigno(null)).toBe('—');
    expect(formatEurosConSigno(undefined)).toBe('—');
  });
});

describe('parseEuros', () => {
  it('entiende los formatos habituales', () => {
    expect(parseEuros('1.234,50')).toBe(1234.5);
    expect(parseEuros('1234,5')).toBe(1234.5);
    expect(parseEuros('1234.5')).toBe(1234.5);
    expect(parseEuros('1.234')).toBe(1234);
    expect(parseEuros('12.500 €')).toBe(12500);
    expect(parseEuros(' 300 ')).toBe(300);
    expect(parseEuros('0,999')).toBe(1);
  });
  it('vacío o inválido -> null', () => {
    expect(parseEuros('')).toBeNull();
    expect(parseEuros(null)).toBeNull();
    expect(parseEuros('abc')).toBeNull();
    expect(parseEuros('-5')).toBeNull();
    expect(parseEuros('1,2,3')).toBeNull();
  });
  it('eurosParaInput', () => {
    expect(eurosParaInput(1234.5)).toBe('1234,50');
    expect(eurosParaInput(null)).toBe('');
  });
});

describe('fechas', () => {
  it('formatFecha dd/mm/aaaa', () => {
    expect(formatFecha('2026-07-03')).toBe('03/07/2026');
    expect(formatFecha('2026-09-16T10:00:00Z')).toBe('16/09/2026');
    expect(formatFecha(null)).toBe('—');
    expect(formatFecha('')).toBe('—');
    expect(formatFecha('ayer')).toBe('—');
  });
  it('parseFecha', () => {
    expect(parseFecha('03/07/2026')).toBe('2026-07-03');
    expect(parseFecha('3-7-26')).toBe('2026-07-03');
    expect(parseFecha('2026-07-03')).toBe('2026-07-03');
    expect(parseFecha('31/02/2026')).toBeNull();
    expect(parseFecha('hola')).toBeNull();
    expect(parseFecha('')).toBeNull();
  });
  it('hoyISO y diasHasta', () => {
    const ahora = new Date(2026, 11, 10, 15, 30);
    expect(hoyISO(ahora)).toBe('2026-12-10');
    expect(diasHasta('2026-12-10', ahora)).toBe(0);
    expect(diasHasta('2026-12-25', ahora)).toBe(15);
    expect(diasHasta('2026-12-01', ahora)).toBe(-9);
    expect(diasHasta(null, ahora)).toBeNull();
  });
});

describe('matrículas', () => {
  it('normaliza a "1234 ABC"', () => {
    expect(normalizarMatricula('1234abc')).toBe('1234 ABC');
    expect(normalizarMatricula(' 1234  abc ')).toBe('1234 ABC');
    expect(normalizarMatricula('1234-ABC')).toBe('1234 ABC');
    expect(normalizarMatricula('1025 ddd')).toBe('1025 DDD');
    expect(normalizarMatricula('')).toBe('');
    expect(normalizarMatricula(null)).toBe('');
  });
  it('otros formatos: solo mayúsculas', () => {
    expect(normalizarMatricula('bi 1234 ab')).toBe('BI 1234 AB');
  });
  it('matriculaValida', () => {
    expect(matriculaValida('1234abc')).toBe(true);
    expect(matriculaValida('123 ABC')).toBe(false);
    expect(matriculaValida('')).toBe(false);
  });
});

describe('textos', () => {
  it('textoOVacio / textoONull', () => {
    expect(textoOVacio(null)).toBe('—');
    expect(textoOVacio('  ')).toBe('—');
    expect(textoOVacio('Tesla')).toBe('Tesla');
    expect(textoOVacio(0)).toBe('0');
    expect(textoONull('  ')).toBeNull();
    expect(textoONull(' a ')).toBe('a');
  });
  it('normalizarBusqueda', () => {
    expect(normalizarBusqueda('Álava 01')).toBe('alava01');
    expect(normalizarBusqueda('1234 NKZ')).toBe('1234nkz');
    expect(normalizarBusqueda('BIO-03')).toBe('bio03');
  });
});
