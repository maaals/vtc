// Acciones rápidas sobre una licencia (asignar / quitar coche, marcar concedida,
// poner a trabajar). Las comparten la lista y la ficha: el hook devuelve las
// funciones y las hojas/diálogos que hay que pintar una sola vez.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BottomSheet, Boton, ConfirmDialog, DateField, IconInfo, useToast } from '../ui';
import { formatFecha, hoyISO } from '../../lib/formato';
import { useStore } from '../../lib/store';
import type { Coche, Licencia } from '../../lib/types';
import { SelectorCoche } from './SelectorCoche';
import './licencias.css';

export interface AccionesLicencia {
  /** Abre el selector de coche (asignar o cambiar). */
  asignar(licencia: Licencia): void;
  /** Pide confirmación y quita el coche. */
  quitar(licencia: Licencia): void;
  /** Abre la hoja "Marcar concedida" (pide la fecha). */
  conceder(licencia: Licencia): void;
  /** Pone a trabajar / para el coche de la licencia. */
  trabajando(licencia: Licencia, valor: boolean): void;
}

type Abierta = { tipo: 'asignar' | 'quitar' | 'conceder'; id: string } | null;

export function useAccionesLicencia(): { acciones: AccionesLicencia; hojas: ReactNode } {
  const store = useStore();
  const toast = useToast();
  const ref = useRef({ store, toast });
  ref.current = { store, toast };

  const [abierta, setAbierta] = useState<Abierta>(null);
  const [ocupado, setOcupado] = useState(false);
  const [fecha, setFecha] = useState<string | null>(null);

  // Funciones estables: las tarjetas (memo) no se repintan al abrir una hoja.
  const acciones = useMemo<AccionesLicencia>(
    () => ({
      asignar: (l) => setAbierta({ tipo: 'asignar', id: l.id }),
      quitar: (l) => setAbierta({ tipo: 'quitar', id: l.id }),
      conceder: (l) => {
        setFecha(hoyISO());
        setAbierta({ tipo: 'conceder', id: l.id });
      },
      trabajando: (l, valor) => {
        const { store: s, toast: t } = ref.current;
        const coche = s.cocheDeLicencia(l.id);
        if (!coche) return;
        void s.setTrabajando(coche.id, valor).then((ok) => {
          if (ok) t.ok(valor ? `${coche.matricula} trabajando en ${l.ciudad}` : `${coche.matricula} parado`);
        });
      },
    }),
    [],
  );

  const licencia = abierta ? store.licenciaPorId(abierta.id) : undefined;
  const coche = licencia ? store.cocheDeLicencia(licencia.id) : undefined;

  // Si otro socio borra la licencia mientras la hoja está abierta, se cierra.
  useEffect(() => {
    if (abierta && !licencia) setAbierta(null);
  }, [abierta, licencia]);

  const cerrar = useCallback(() => {
    if (!ocupado) setAbierta(null);
  }, [ocupado]);

  const elegirCoche = async (elegido: Coche) => {
    if (!licencia || ocupado) return;
    setOcupado(true);
    const ok = await store.asignarLicencia(elegido.id, licencia.id);
    setOcupado(false);
    if (ok) {
      toast.ok(`${elegido.matricula} asignado a ${licencia.ciudad} (${licencia.referencia})`);
      setAbierta(null);
    }
  };

  const confirmarQuitar = async () => {
    if (!licencia || !coche || ocupado) return;
    setOcupado(true);
    const ok = await store.asignarLicencia(coche.id, null);
    setOcupado(false);
    if (ok) {
      toast.ok(`${coche.matricula} queda sin asignar`);
      setAbierta(null);
    }
  };

  const errorFecha = !fecha
    ? 'Indica la fecha de concesión.'
    : licencia?.fecha_solicitud && fecha < licencia.fecha_solicitud
      ? `No puede ser anterior a la solicitud (${formatFecha(licencia.fecha_solicitud)}).`
      : undefined;

  const confirmarConceder = async () => {
    if (!licencia || ocupado || errorFecha || !fecha) return;
    setOcupado(true);
    const res = await store.actualizarLicencia(licencia.id, { estado: 'concedida', fecha_concesion: fecha });
    setOcupado(false);
    if (res) {
      toast.ok(`Licencia ${licencia.referencia} concedida`);
      setAbierta(null);
    }
  };

  const tipo = licencia ? abierta?.tipo : undefined;

  const hojas = (
    <>
      <SelectorCoche
        abierto={tipo === 'asignar'}
        titulo={coche ? 'Cambiar coche' : 'Asignar coche'}
        ayuda={
          licencia
            ? coche
              ? `Licencia ${licencia.referencia} · ${licencia.ciudad}. El ${coche.matricula} quedará sin asignar.`
              : `Licencia ${licencia.referencia} · ${licencia.ciudad}. Elige un coche sin licencia.`
            : undefined
        }
        ocupado={ocupado}
        onElegir={(c) => void elegirCoche(c)}
        onCerrar={cerrar}
      />

      <ConfirmDialog
        abierto={tipo === 'quitar' && !!coche}
        titulo="¿Quitar el coche?"
        mensaje={
          licencia && coche ? (
            <>
              El <strong className="matricula">{coche.matricula}</strong> dejará la licencia {licencia.referencia} y quedará
              «Sin asignar».{coche.trabajando ? ' Ahora está trabajando: dejará de trabajar.' : ''}
            </>
          ) : undefined
        }
        textoConfirmar="Quitar coche"
        peligro={!!coche?.trabajando}
        ocupado={ocupado}
        onConfirmar={() => void confirmarQuitar()}
        onCancelar={cerrar}
      />

      <BottomSheet
        abierto={tipo === 'conceder'}
        onCerrar={cerrar}
        titulo="Marcar concedida"
        pie={
          <Boton variante="primario" bloque disabled={ocupado || !!errorFecha} onClick={() => void confirmarConceder()}>
            {ocupado ? 'Guardando…' : 'Marcar como concedida'}
          </Boton>
        }
      >
        {licencia ? (
          <div className="pila">
            <p className="texto-2">
              Licencia <strong>{licencia.referencia}</strong> · {licencia.ciudad}
            </p>
            <DateField label="Fecha de concesión" value={fecha} onChange={setFecha} error={errorFecha} />
            {coche ? (
              <p className="lic-nota lic-nota--info">
                <IconInfo size={18} aria-hidden="true" />
                <span>Ya tiene el coche {coche.matricula}: después podrás ponerlo a trabajar.</span>
              </p>
            ) : null}
          </div>
        ) : null}
      </BottomSheet>
    </>
  );

  return { acciones, hojas };
}
