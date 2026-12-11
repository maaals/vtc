// Configuración de Supabase.
//
// Solo la URL del proyecto y la clave PÚBLICA ("anon" / "publishable").
// Esa clave está pensada para ir en el navegador: la seguridad la ponen las
// políticas RLS de supabase/schema.sql. NUNCA pongas aquí la clave service_role.
//
// Si los dos valores están vacíos la aplicación arranca en MODO DEMO
// (datos de ejemplo guardados solo en este dispositivo).
//
// Para probar sin tocar los datos de verdad: `npm run dev:demo` arranca en el
// puerto 5174 SIEMPRE en modo demo, aunque Supabase esté configurado.

const URL_FIJA = 'https://esgethitvvgnmnwotbtn.supabase.co';
const CLAVE_ANON_FIJA = 'sb_publishable_fsuuULg0MCKyqTvdeo7Bqg_Amf84MbV';

const env = import.meta.env as Record<string, string | undefined>;

export const SUPABASE_URL: string = (env.VITE_SUPABASE_URL ?? '').trim() || URL_FIJA;
export const SUPABASE_ANON_KEY: string = (env.VITE_SUPABASE_ANON_KEY ?? '').trim() || CLAVE_ANON_FIJA;

/** true cuando no hay Supabase configurado o se arranca con `--mode demo`. */
export const MODO_DEMO: boolean = import.meta.env.MODE === 'demo' || !SUPABASE_URL || !SUPABASE_ANON_KEY;
