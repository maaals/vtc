// Datos iniciales del MODO DEMO. Son FICTICIOS y coinciden con supabase/seed.sql
// (el repositorio es público). Los datos reales del negocio viven fuera del
// repositorio: privado/datos-iniciales.sql para Supabase y, opcionalmente,
// src/lib/semilla.privada.ts para ver la demo local con los coches de verdad.
import type { Coche, Datos, Empresa, EstadoLicencia, Licencia, Perfil } from './types';

export interface CocheSemilla {
  matricula: string;
  marca_modelo?: string;
  notas?: string;
}

/** Forma del archivo opcional (no versionado) src/lib/semilla.privada.ts. */
export interface SemillaPrivada {
  PROPIETARIO: string;
  COCHES_POR_EMPRESA: Record<string, CocheSemilla[]>;
}

// Si existe semilla.privada.ts se usa en desarrollo y en la demo local; nunca en los tests.
const privados = import.meta.env.MODE === 'test'
  ? {}
  : import.meta.glob<SemillaPrivada>('./semilla.privada.ts', { eager: true });
const privada: SemillaPrivada | undefined = Object.values(privados)[0];

type NombreEmpresa = string;
const CREADO = '2026-12-10T12:00:00.000Z';

const soloMatricula = (matricula: string): CocheSemilla => ({ matricula });

const COCHES_EJEMPLO: Record<NombreEmpresa, CocheSemilla[]> = {
  'Empresa Norte, S.L.': [
    '1001 BBB', '1002 BBB', '1003 BBB', '1004 BBB', '1005 BBB', '1006 BBB', '1007 BBB', '1008 BBB', '1009 BBB',
  ].map(soloMatricula),
  'Empresa Sur': [
    '1010 CCC', '1011 CCC', '1012 CCC', '1013 CCC', '1014 CCC', '1015 CCC', '1016 CCC', '1017 CCC', '1018 CCC',
  ].map(soloMatricula),
  'Empresa Este': [
    { matricula: '1019 DDD' },
    { matricula: '1020 DDD' },
    { matricula: '1021 DDD' },
    { matricula: '1022 DDD' },
    { matricula: '1023 DDD', marca_modelo: 'Renault Megane' },
    { matricula: '1024 DDD', marca_modelo: 'Tesla', notas: 'Blanco' },
    { matricula: '1025 DDD' },
    { matricula: '1026 DDD' },
    { matricula: '1027 DDD' },
  ],
};

const COCHES_POR_EMPRESA = privada?.COCHES_POR_EMPRESA ?? COCHES_EJEMPLO;
const PROPIETARIO = privada?.PROPIETARIO ?? 'Renting Ejemplo, S.L.';
export const EMPRESAS_SEMILLA: string[] = Object.keys(COCHES_POR_EMPRESA);

interface GrupoLicencias {
  prefijo: string;
  ciudad: string;
  cantidad: number;
  estado: EstadoLicencia;
  fecha_solicitud: string;
  empresa: NombreEmpresa | null;
}

export const GRUPOS_LICENCIAS: GrupoLicencias[] = [
  { prefijo: 'BIO', ciudad: 'Bilbao', cantidad: 27, estado: 'concedida', fecha_solicitud: '2026-07-03', empresa: null },
  { prefijo: 'MAD', ciudad: 'Madrid', cantidad: 27, estado: 'pedida', fecha_solicitud: '2026-07-03', empresa: null },
  { prefijo: 'AND', ciudad: 'Andalucía', cantidad: 26, estado: 'pedida', fecha_solicitud: '2026-07-03', empresa: null },
  {
    prefijo: 'GAL',
    ciudad: 'Galicia',
    cantidad: 27,
    estado: 'pedida',
    fecha_solicitud: '2026-09-16',
    empresa: EMPRESAS_SEMILLA[0],
  },
  { prefijo: 'ALA', ciudad: 'Álava', cantidad: 27, estado: 'pedida', fecha_solicitud: '2026-09-16', empresa: null },
];

/** Los 4 socios de ejemplo del modo demo. */
export const USUARIOS_DEMO: Perfil[] = [
  { id: 'demo-socio-1', nombre: 'Socio 1', ultimo_visto: null },
  { id: 'demo-socio-2', nombre: 'Socio 2', ultimo_visto: null },
  { id: 'demo-socio-3', nombre: 'Socio 3', ultimo_visto: null },
  { id: 'demo-socio-4', nombre: 'Socio 4', ultimo_visto: null },
];

export function datosSemilla(): Datos {
  const empresas: Empresa[] = EMPRESAS_SEMILLA.map((nombre, i) => ({ id: `emp-${i + 1}`, nombre }));
  const idEmpresa = (nombre: string | null) => empresas.find((e) => e.nombre === nombre)?.id ?? null;

  const coches: Coche[] = [];
  for (const nombre of EMPRESAS_SEMILLA) {
    for (const c of COCHES_POR_EMPRESA[nombre]) {
      coches.push({
        id: `coche-${c.matricula.replace(' ', '')}`,
        matricula: c.matricula,
        marca_modelo: c.marca_modelo ?? null,
        empresa_id: idEmpresa(nombre),
        propietario: PROPIETARIO,
        tipo_coste: null,
        coste: null,
        fecha_inicio: null,
        vencimiento_itv: null,
        vencimiento_seguro: null,
        licencia_id: null,
        conductor_id: null,
        trabajando: false,
        notas: c.notas ?? null,
        creado_en: CREADO,
      });
    }
  }

  const licencias: Licencia[] = [];
  for (const g of GRUPOS_LICENCIAS) {
    for (let n = 1; n <= g.cantidad; n++) {
      const referencia = `${g.prefijo}-${String(n).padStart(2, '0')}`;
      licencias.push({
        id: `lic-${referencia}`,
        referencia,
        ciudad: g.ciudad,
        empresa_id: idEmpresa(g.empresa),
        estado: g.estado,
        coste: null,
        fecha_solicitud: g.fecha_solicitud,
        fecha_concesion: null,
        vencimiento_visado: null,
        notas: null,
        creado_en: CREADO,
        precio_venta: null,
        fecha_venta: null,
      });
    }
  }

  return {
    empresas,
    conductores: [],
    licencias,
    coches,
    ingresos: [],
    perfiles: USUARIOS_DEMO.map((u) => ({ ...u })),
    historial: [],
  };
}
