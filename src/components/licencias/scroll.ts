// Posición de scroll de la lista de licencias al salir de ella, para volver al
// mismo sitio después de abrir una ficha (mismo patrón que la lista de coches).
let scrollGuardado = 0;

export function guardarScrollLicencias(y: number): void {
  scrollGuardado = y;
}

export function scrollLicenciasGuardado(): number {
  return scrollGuardado;
}
