// Iconos SVG en línea (trazo, 24x24). Uso: <IconCoche size={20} />
import type { ReactNode, SVGProps } from 'react';

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  /** Lado en píxeles (por defecto 24). */
  size?: number;
}

function crear(nombre: string, contenido: ReactNode) {
  function Icono({ size = 24, ...resto }: IconProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
        {...resto}
      >
        {contenido}
      </svg>
    );
  }
  Icono.displayName = nombre;
  return Icono;
}

export const IconInicio = crear('IconInicio', (
  <>
    <path d="M3 10.5 12 3l9 7.5" />
    <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
  </>
));

export const IconCoche = crear('IconCoche', (
  <>
    <path d="M5 11l1.6-4.2A2 2 0 0 1 8.5 5.5h7a2 2 0 0 1 1.9 1.3L19 11" />
    <rect x="3" y="11" width="18" height="6" rx="2" />
    <path d="M6 17v2M18 17v2" />
    <path d="M7 14h.01M17 14h.01" />
  </>
));

export const IconLicencia = crear('IconLicencia', (
  <>
    <rect x="4" y="3" width="16" height="18" rx="2" />
    <path d="M8 8h8M8 12h8M8 16h4" />
  </>
));

export const IconAlerta = crear('IconAlerta', (
  <>
    <path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9" />
    <path d="M10 20a2 2 0 0 0 4 0" />
  </>
));

export const IconMas = crear('IconMas', (
  <>
    <path d="M4 6h16M4 12h16M4 18h16" />
  </>
));

export const IconPlus = crear('IconPlus', <path d="M12 5v14M5 12h14" />);

export const IconCerrar = crear('IconCerrar', <path d="M6 6l12 12M18 6 6 18" />);

export const IconBuscar = crear('IconBuscar', (
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </>
));

export const IconChevronDerecha = crear('IconChevronDerecha', <path d="m9 6 6 6-6 6" />);

export const IconChevronAbajo = crear('IconChevronAbajo', <path d="m6 9 6 6 6-6" />);

export const IconAtras = crear('IconAtras', <path d="M19 12H5M11 6l-6 6 6 6" />);

export const IconEmpresa = crear('IconEmpresa', (
  <>
    <rect x="4" y="3" width="11" height="18" rx="1.5" />
    <path d="M15 9h4a1 1 0 0 1 1 1v11h-5" />
    <path d="M8 7h3M8 11h3M8 15h3" />
  </>
));

export const IconConductor = crear('IconConductor', (
  <>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  </>
));

export const IconEuro = crear('IconEuro', (
  <>
    <path d="M18 6.5A7 7 0 1 0 18 17.5" />
    <path d="M4 10h10M4 14h10" />
  </>
));

export const IconHistorial = crear('IconHistorial', (
  <>
    <path d="M3 12a9 9 0 1 0 3-6.7" />
    <path d="M3 4v4h4" />
    <path d="M12 7v5l3 2" />
  </>
));

export const IconImportar = crear('IconImportar', (
  <>
    <path d="M8 7 5 4 2 7M5 4v12" />
    <path d="M16 17l3 3 3-3M19 20V8" />
    <path d="M10 20h3M11 4h3" />
  </>
));

export const IconSalir = crear('IconSalir', (
  <>
    <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4" />
    <path d="M15 8l4 4-4 4M19 12H9" />
  </>
));

export const IconEditar = crear('IconEditar', (
  <>
    <path d="M4 20h4L19 9l-4-4L4 16v4z" />
    <path d="m13.5 6.5 4 4" />
  </>
));

export const IconBorrar = crear('IconBorrar', (
  <>
    <path d="M4 7h16M10 11v6M14 11v6" />
    <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" />
    <path d="M9 7V4h6v3" />
  </>
));

export const IconCheck = crear('IconCheck', <path d="m5 12.5 4.5 4.5L19 7.5" />);

export const IconMapa = crear('IconMapa', (
  <>
    <path d="M12 21s7-6.1 7-11.5A7 7 0 0 0 5 9.5C5 14.9 12 21 12 21z" />
    <circle cx="12" cy="9.5" r="2.5" />
  </>
));

export const IconCalendario = crear('IconCalendario', (
  <>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </>
));

export const IconInfo = crear('IconInfo', (
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 7.5v.5" />
  </>
));

export const IconAviso = crear('IconAviso', (
  <>
    <path d="M12 3.5 2.5 20h19L12 3.5z" />
    <path d="M12 10v4.5M12 17.5v.01" />
  </>
));

export const IconEnlace = crear('IconEnlace', (
  <>
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </>
));

export const IconTelefono = crear('IconTelefono', (
  <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />
));

export const IconActualizar = crear('IconActualizar', (
  <>
    <path d="M20 11a8 8 0 0 0-14.5-4M4 13a8 8 0 0 0 14.5 4" />
    <path d="M5 3v4h4M19 21v-4h-4" />
  </>
));
