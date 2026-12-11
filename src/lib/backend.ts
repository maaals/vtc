// Elige el backend según la configuración. Las pantallas NO importan esto:
// usan los hooks de src/lib/store.tsx.
import type { Backend } from './api';
import { crearBackendDemo } from './backend.demo';
import { crearBackendSupabase } from './backend.supabase';
import { MODO_DEMO, SUPABASE_ANON_KEY, SUPABASE_URL } from '../config';

let instancia: Backend | null = null;

export function obtenerBackend(): Backend {
  if (!instancia) {
    instancia = MODO_DEMO ? crearBackendDemo() : crearBackendSupabase(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return instancia;
}
