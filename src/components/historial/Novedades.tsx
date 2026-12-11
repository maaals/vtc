// Aviso al abrir la app: cambios hechos por los otros socios desde la última visita.
// Se marcan como vistos al cerrarlo.
import { useEffect, useMemo, useRef, useState } from 'react';
import { esPrimeraVisita, novedadesPara } from '../../lib/novedades';
import { useStore } from '../../lib/store';
import { Boton, BottomSheet } from '../ui';
import { ListaHistorial } from './ListaHistorial';

export function Novedades() {
  const { historial, perfiles, sesion, listo, marcarVisto } = useStore();
  const usuarioId = sesion?.usuarioId ?? null;
  const novedades = useMemo(() => novedadesPara(historial, perfiles, usuarioId), [historial, perfiles, usuarioId]);

  // Solo se abre al entrar o al volver a la app, nunca en mitad de lo que se esté haciendo.
  const [revisar, setRevisar] = useState(true);
  const [abierto, setAbierto] = useState(false);
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === 'visible') setRevisar(true);
    };
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, []);
  useEffect(() => {
    if (listo && revisar && novedades.length > 0) {
      setAbierto(true);
      setRevisar(false);
    }
  }, [listo, revisar, novedades.length]);

  // La primera vez no hay nada que enseñar: se anota la visita para empezar a contar desde ahora.
  const primera = listo && esPrimeraVisita(perfiles, usuarioId);
  const anotado = useRef(false);
  useEffect(() => {
    if (primera && !anotado.current) {
      anotado.current = true;
      void marcarVisto();
    }
  }, [primera, marcarVisto]);

  const cerrar = () => {
    setAbierto(false);
    void marcarVisto();
  };

  return (
    <BottomSheet
      abierto={abierto}
      onCerrar={cerrar}
      titulo="Novedades"
      pie={
        <Boton variante="primario" bloque onClick={cerrar}>
          Entendido
        </Boton>
      }
    >
      <p className="novedades-intro">
        {novedades.length === 1
          ? 'Hay 1 cambio de otro socio desde tu última visita.'
          : `Hay ${novedades.length} cambios de otros socios desde tu última visita.`}
      </p>
      <ListaHistorial entradas={novedades} alNavegar={cerrar} />
    </BottomSheet>
  );
}
