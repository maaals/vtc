import { describe, expect, it } from 'vitest';
import { cifrasTelefono, enlaceTelefono, formatTelefono, limpiarTelefono, validarTelefono } from './telefono';

describe('teléfonos de conductores', () => {
  it('limpia espacios y convierte vacío en null', () => {
    expect(limpiarTelefono('  600  123 456 ')).toBe('600 123 456');
    expect(limpiarTelefono('   ')).toBeNull();
    expect(limpiarTelefono(null)).toBeNull();
  });

  it('se queda solo con las cifras', () => {
    expect(cifrasTelefono('+34 600-123.456')).toBe('34600123456');
    expect(cifrasTelefono(null)).toBe('');
  });

  it('acepta vacío y los formatos habituales', () => {
    expect(validarTelefono('')).toBeUndefined();
    expect(validarTelefono(null)).toBeUndefined();
    expect(validarTelefono('600123456')).toBeUndefined();
    expect(validarTelefono('600 12 34 56')).toBeUndefined();
    expect(validarTelefono('+34 600 123 456')).toBeUndefined();
    expect(validarTelefono('(944) 12-34-56')).toBeUndefined();
  });

  it('avisa de letras, de números cortos y de dos números juntos', () => {
    expect(validarTelefono('600123456 tardes')).toMatch(/solo puede llevar/);
    expect(validarTelefono('600 123')).toMatch(/faltan cifras/);
    expect(validarTelefono('600123456 611222333')).toMatch(/sobran cifras/);
  });

  it('agrupa de tres en tres los números españoles y deja el resto como está', () => {
    expect(formatTelefono('600123456')).toBe('600 123 456');
    expect(formatTelefono('600 12 34 56')).toBe('600 123 456');
    expect(formatTelefono('+34600123456')).toBe('+34 600 123 456');
    expect(formatTelefono('+33 1 23 45 67 89')).toBe('+33 1 23 45 67 89');
    expect(formatTelefono(null)).toBe('');
  });

  it('prepara el enlace tel:', () => {
    expect(enlaceTelefono('600 123 456')).toBe('tel:600123456');
    expect(enlaceTelefono('+34 600-123-456')).toBe('tel:+34600123456');
    expect(enlaceTelefono('600123456 / 611222333')).toBe('tel:600123456');
    expect(enlaceTelefono('no tiene')).toBeNull();
    expect(enlaceTelefono(null)).toBeNull();
  });
});
