// Teléfonos de los conductores: limpieza, validación amable, formato y enlace tel:.

/** Solo las cifras: "+34 600-123 456" -> "34600123456". */
export function cifrasTelefono(texto: string | null | undefined): string {
  return (texto ?? '').replace(/\D/g, '');
}

/** Lo que se guarda: sin espacios sobrantes; vacío -> null. */
export function limpiarTelefono(texto: string | null | undefined): string | null {
  const t = (texto ?? '').trim().replace(/\s+/g, ' ');
  return t === '' ? null : t;
}

/** Mensaje de error en español, o undefined si vale. Vacío vale: el teléfono es opcional. */
export function validarTelefono(texto: string | null | undefined): string | undefined {
  const t = limpiarTelefono(texto);
  if (!t) return undefined;
  if (!/^\+?[\d\s().-]+$/.test(t)) {
    return 'El teléfono solo puede llevar números y espacios (y un + delante si es de otro país).';
  }
  const n = cifrasTelefono(t).length;
  if (n < 9) return 'Al teléfono le faltan cifras: tiene que tener al menos 9.';
  if (n > 15) return 'Al teléfono le sobran cifras. Escribe un solo número.';
  return undefined;
}

/**
 * Para enseñarlo: los móviles y fijos españoles se agrupan de tres en tres
 * ("600123456" -> "600 123 456"). Cualquier otro formato se deja como está escrito.
 */
export function formatTelefono(texto: string | null | undefined): string {
  const t = (texto ?? '').trim().replace(/\s+/g, ' ');
  const m = /^(\+34)?([6-9]\d{2})(\d{3})(\d{3})$/.exec(t.replace(/\s/g, ''));
  if (!m) return t;
  return `${m[1] ? '+34 ' : ''}${m[2]} ${m[3]} ${m[4]}`;
}

/**
 * Valor para href: "600 123 456" -> "tel:600123456". null si no hay nada que marcar.
 * Si hay texto de más ("600123456 (tardes)") se queda con el primer número.
 */
export function enlaceTelefono(texto: string | null | undefined): string | null {
  const m = /\+?\d[\d\s().-]*\d/.exec(texto ?? '');
  if (!m) return null;
  const n = cifrasTelefono(m[0]);
  if (n.length < 3) return null;
  return `tel:${m[0].startsWith('+') ? '+' : ''}${n}`;
}
