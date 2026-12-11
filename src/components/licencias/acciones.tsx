// Acciones rápidas sobre una licencia (asignar / quitar coche, marcar concedida,
// poner a trabajar, vender y anular la venta). Las comparten la lista y la ficha: el hook devuelve las
// funciones y las hojas/diálogos que hay que pintar una sola vez.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BottomSheet, Boton, ConfirmDialog, DateField, EuroField, IconAviso, IconInfo, useToast } from '../ui';
import { formatEuros, formatEurosConSigno, formatFecha, hoyISO } from '../../lib/formato';
import { beneficioVenta, validarPrecioVenta } from '../../lib/reglas';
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
  /** Abre la hoja "Vender licencia" (pide precio y fecha). Solo licencias concedidas. */
  vender(licencia: Licencia): void;
  /** Pide confirmación y anula la venta: la licencia vuelve a «Concedida». */
  anularVenta(licencia: Licencia): void;
}

type Abierta = { tipo: 'asignar' | 'quitar' | 'conceder' | 'vender' | 'anular'; id: string } | null;

/** "Beneficio: +20.000,00 €" (verde) / "Pérdida: -5.000,00 €" (rojo). Nada si no se puede calcular. */
export function Beneficio({ valor, etiqueta = true }: { valor: number | null; etiqueta?: boolean }) {
  if (valor === null) return null;
  const clase = valor > 0 ? 'lic-beneficio lic-beneficio--mas' : valor < 0 ? 'lic-beneficio lic-beneficio--menos' : 'lic-beneficio';
  return (
    <span className={clase}>
      {etiqueta ? 'Beneficio: ' : ''}
      {formatEurosConSigno(valor)}
    </span>
  );
}

export function useAccionesLicencia(): { acciones: AccionesLicencia; hojas: ReactNode } {
  const store = useStore();
  const toast = useToast();
  const ref = useRef({ store, toast });
  ref.current = { store, toast };

  const [abierta, setAbierta] = useState<Abierta>(null);
  const [ocupado, setOcupado] = useState(false);
  const [fecha, setFecha] = useState<string | null>(null);
  // venta
  const [precio, setPrecio] = useState<number | null>(null);
  const [fechaVenta, setFechaVenta] = useState<string | null>(null);
  const [intentado, setIntentado] = useState(false);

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
      vender: (l) => {
        setPrecio(null);
        setFechaVenta(hoyISO());
        setIntentado(false);
        setAbierta({ tipo: 'vender', id: l.id });
      },
      anularVenta: (l) => setAbierta({ tipo: 'anular', id: l.id }),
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

  // ---- venta
  const errorPrecio = validarPrecioVenta(precio);
  const errorFechaVenta = !fechaVenta ? 'Indica la fecha de venta.' : undefined;
  const beneficio = errorPrecio ? null : beneficioVenta(precio, licencia?.coste);

  const confirmarVender = async () => {
    if (!licencia || ocupado) return;
    setIntentado(true);
    if (errorPrecio || errorFechaVenta || precio === null) return;
    setOcupado(true);
    const res = await store.actualizarLicencia(licencia.id, {
      estado: 'vendida',
      precio_venta: precio,
      fecha_venta: fechaVenta,
    });
    setOcupado(false);
    if (res) {
      toast.ok(`Licencia ${licencia.referencia} vendida por ${formatEuros(res.precio_venta)}`);
      setAbierta(null);
    }
  };

  const confirmarAnular = async () => {
    if (!licencia || ocupado) return;
    setOcupado(true);
    // basta con volver a «concedida»: la base de datos borra el precio y la fecha de venta
    const res = await store.actualizarLicencia(licencia.id, { estado: 'concedida' });
    setOcupado(false);
    if (res) {
      toast.ok(`Venta de la licencia ${licencia.referencia} anulada`);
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

      <BottomSheet
        abierto={tipo === 'vender'}
        onCerrar={cerrar}
        titulo="Vender licencia"
        cerrarAlTocarFuera={false}
        pie={
          <div className="botonera">
            <Boton variante="secundario" disabled={ocupado} onClick={cerrar}>
              Cancelar
            </Boton>
            <Boton variante="primario" disabled={ocupado} onClick={() => void confirmarVender()}>
              {ocupado ? 'Guardando…' : 'Vender'}
            </Boton>
          </div>
        }
      >
        {licencia ? (
          <form
            className="pila"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void confirmarVender();
            }}
          >
            <p className="texto-2">
              Licencia <strong>{licencia.referencia}</strong> · {licencia.ciudad}
            </p>
            <div className="campos-2">
              <EuroField
                key={licencia.id}
                label="Precio de venta"
                value={precio}
                onChange={setPrecio}
                error={intentado ? errorPrecio : undefined}
              />
              <DateField
                label="Fecha de venta"
                value={fechaVenta}
                onChange={setFechaVenta}
                error={intentado ? errorFechaVenta : undefined}
              />
            </div>
            <dl className="lic-venta" aria-live="polite">
              <div>
                <dt>Coste de adquisición</dt>
                <dd>{formatEuros(licencia.coste)}</dd>
              </div>
              <div>
                <dt>Beneficio</dt>
                <dd>
                  {beneficio !== null ? (
                    <Beneficio valor={beneficio} etiqueta={false} />
                  ) : licencia.coste === null ? (
                    <span className="texto-3">No se puede calcular: la licencia no tiene coste</span>
                  ) : (
                    <span className="texto-3">Escribe el precio</span>
                  )}
                </dd>
              </div>
            </dl>
            {coche ? (
              <p className="lic-nota" role="alert">
                <IconAviso size={18} aria-hidden="true" />
                <span>
                  El coche <strong className="matricula">{coche.matricula}</strong> tiene esta licencia: al venderla quedará
                  «Sin asignar»{coche.trabajando ? ' y dejará de trabajar' : ''}.
                </span>
              </p>
            ) : null}
            <p className="texto-s texto-3">
              La licencia pasará a «Vendida»: dejará de contar en Inicio y en el mapa y no se podrá asignar a ningún coche.
              Se puede deshacer con «Anular venta».
            </p>
            {/* permite vender con Intro desde cualquier campo */}
            <button type="submit" hidden tabIndex={-1} />
          </form>
        ) : null}
      </BottomSheet>

      <ConfirmDialog
        abierto={tipo === 'anular'}
        titulo="¿Anular la venta?"
        mensaje={
          licencia ? (
            <>
              La licencia {licencia.referencia} volverá a «Concedida» y se borrarán su precio de venta (
              {formatEuros(licencia.precio_venta)}) y su fecha de venta. No recupera el coche que tenía: habrá que
              asignárselo otra vez.
            </>
          ) : undefined
        }
        textoConfirmar="Anular venta"
        peligro
        ocupado={ocupado}
        onConfirmar={() => void confirmarAnular()}
        onCancelar={cerrar}
      />
    </>
  );

  return { acciones, hojas };
}
