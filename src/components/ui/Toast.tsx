// Avisos breves en la parte inferior. Uso: const toast = useToast(); toast.ok('Guardado');
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconAviso, IconCheck, IconInfo } from './icons';

export type TipoToast = 'ok' | 'error' | 'info';

export interface ToastApi {
  mostrar(mensaje: string, tipo?: TipoToast): void;
  ok(mensaje: string): void;
  error(mensaje: string): void;
  info(mensaje: string): void;
}

interface Aviso {
  id: number;
  mensaje: string;
  tipo: TipoToast;
}

const NADA: ToastApi = {
  mostrar: () => undefined,
  ok: () => undefined,
  error: () => undefined,
  info: () => undefined,
};

const Contexto = createContext<ToastApi>(NADA);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const siguiente = useRef(1);

  const quitar = useCallback((id: number) => {
    setAvisos((a) => a.filter((x) => x.id !== id));
  }, []);

  const mostrar = useCallback(
    (mensaje: string, tipo: TipoToast = 'info') => {
      const id = siguiente.current++;
      setAvisos((a) => [...a.filter((x) => x.mensaje !== mensaje).slice(-2), { id, mensaje, tipo }]);
      window.setTimeout(() => quitar(id), tipo === 'error' ? 6000 : 3200);
    },
    [quitar],
  );

  const api = useMemo<ToastApi>(
    () => ({
      mostrar,
      ok: (m) => mostrar(m, 'ok'),
      error: (m) => mostrar(m, 'error'),
      info: (m) => mostrar(m, 'info'),
    }),
    [mostrar],
  );

  return (
    <Contexto.Provider value={api}>
      {children}
      {createPortal(
        <div className="avisos" aria-live="polite" aria-atomic="false">
          {avisos.map((a) => (
            <button
              key={a.id}
              type="button"
              className={`aviso aviso--${a.tipo}`}
              role={a.tipo === 'error' ? 'alert' : 'status'}
              onClick={() => quitar(a.id)}
            >
              {a.tipo === 'ok' ? <IconCheck size={20} /> : a.tipo === 'error' ? <IconAviso size={20} /> : <IconInfo size={20} />}
              <span>{a.mensaje}</span>
            </button>
          ))}
        </div>,
        document.body,
      )}
    </Contexto.Provider>
  );
}

export function useToast(): ToastApi {
  return useContext(Contexto);
}
