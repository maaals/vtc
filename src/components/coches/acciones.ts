// Acciones rápidas sobre un coche (trabajando / licencia) con sus avisos.
import { useCallback } from 'react';
import { useToast } from '../ui';
import { useStore } from '../../lib/store';
import { puedeTrabajar } from '../../lib/reglas';
import type { Coche, Licencia } from '../../lib/types';

/** Explicación corta de por qué un coche no puede trabajar (undefined si puede). */
export function motivoCortoNoTrabaja(licencia: Licencia | undefined): string | undefined {
  if (!licencia) return 'Sin licencia';
  if (licencia.estado !== 'concedida') return 'Licencia aún no concedida';
  return undefined;
}

export function useAccionesCoche() {
  const { licencias, setTrabajando, asignarLicencia } = useStore();
  const toast = useToast();

  const cambiarTrabajando = useCallback(
    async (coche: Coche, valor: boolean): Promise<boolean> => {
      if (valor) {
        const c = puedeTrabajar(coche, licencias);
        if (!c.ok) {
          toast.info(c.motivo ?? 'Este coche no puede trabajar todavía.');
          return false;
        }
      }
      const ok = await setTrabajando(coche.id, valor);
      if (ok) toast.ok(valor ? `${coche.matricula} está trabajando` : `${coche.matricula} está parado`);
      return ok;
    },
    [licencias, setTrabajando, toast],
  );

  /** Asigna la licencia (o la quita con null). */
  const asignar = useCallback(
    async (coche: Coche, licencia: Licencia | null): Promise<boolean> => {
      const ok = await asignarLicencia(coche.id, licencia ? licencia.id : null);
      if (ok) {
        toast.ok(
          licencia
            ? `${coche.matricula} asignado a ${licencia.ciudad} (${licencia.referencia})`
            : `Licencia quitada al ${coche.matricula}`,
        );
      }
      return ok;
    },
    [asignarLicencia, toast],
  );

  return { cambiarTrabajando, asignar };
}
