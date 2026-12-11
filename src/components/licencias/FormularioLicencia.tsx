// Hoja de edición de una licencia (todos los campos).
import { useEffect, useId, useMemo, useState } from 'react';
import {
  BottomSheet,
  Boton,
  ConfirmDialog,
  DateField,
  EuroField,
  IconAviso,
  Segmentos,
  SelectField,
  TextAreaField,
  TextField,
  useToast,
} from '../ui';
import { hoyISO, textoONull } from '../../lib/formato';
import { beneficioVenta, ciudades, hayErrores, normalizarReferencia, validarLicencia, type Errores } from '../../lib/reglas';
import { useStore } from '../../lib/store';
import type { EstadoLicencia, Licencia, LicenciaInput } from '../../lib/types';
import { Beneficio } from './acciones';
import './licencias.css';

interface Borrador {
  referencia: string;
  ciudad: string;
  empresa_id: string;
  estado: EstadoLicencia;
  coste: number | null;
  fecha_solicitud: string | null;
  fecha_concesion: string | null;
  vencimiento_visado: string | null;
  notas: string;
  /** Solo se usan (y se envían) si la licencia está vendida. */
  precio_venta: number | null;
  fecha_venta: string | null;
}

function borradorDe(l: Licencia): Borrador {
  return {
    referencia: l.referencia,
    ciudad: l.ciudad,
    empresa_id: l.empresa_id ?? '',
    estado: l.estado,
    coste: l.coste,
    fecha_solicitud: l.fecha_solicitud,
    fecha_concesion: l.fecha_concesion,
    vencimiento_visado: l.vencimiento_visado,
    notas: l.notas ?? '',
    precio_venta: l.precio_venta,
    fecha_venta: l.fecha_venta,
  };
}

const ESTADOS: { valor: EstadoLicencia; etiqueta: string }[] = [
  { valor: 'pedida', etiqueta: 'Pedida' },
  { valor: 'concedida', etiqueta: 'Concedida' },
];

export interface FormularioLicenciaProps {
  abierto: boolean;
  licencia: Licencia;
  onCerrar: () => void;
}

export function FormularioLicencia({ abierto, licencia, onCerrar }: FormularioLicenciaProps) {
  const { licencias, empresas, cocheDeLicencia, actualizarLicencia } = useStore();
  const toast = useToast();
  const idLista = useId();
  const [b, setB] = useState<Borrador>(() => borradorDe(licencia));
  const [errores, setErrores] = useState<Errores<LicenciaInput>>({});
  const [ocupado, setOcupado] = useState(false);
  const [avisoParar, setAvisoParar] = useState(false);

  // Cada vez que se abre, parte de los datos actuales.
  useEffect(() => {
    if (abierto) {
      setB(borradorDe(licencia));
      setErrores({});
      setAvisoParar(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, licencia.id]);

  const coche = cocheDeLicencia(licencia.id);
  // Una licencia vendida no cambia de estado aquí (se vende y se anula la venta con
  // sus propias acciones): el formulario solo deja corregir el precio y la fecha.
  const vendida = licencia.estado === 'vendida';
  const listaCiudades = useMemo(() => ciudades(licencias), [licencias]);
  const vuelveAPedida = licencia.estado === 'concedida' && b.estado === 'pedida';
  const pararaCoche = vuelveAPedida && !!coche?.trabajando;

  const cambiar = <K extends keyof Borrador>(campo: K, valor: Borrador[K]) => {
    setB((prev) => ({ ...prev, [campo]: valor }));
    if (campo in errores) setErrores((prev) => ({ ...prev, [campo]: undefined }));
  };

  const cambiarEstado = (estado: EstadoLicencia) => {
    setB((prev) => ({
      ...prev,
      estado,
      fecha_concesion: estado === 'pedida' ? null : (prev.fecha_concesion ?? licencia.fecha_concesion ?? hoyISO()),
    }));
    setErrores((prev) => ({ ...prev, fecha_concesion: undefined }));
  };

  const datos = (): LicenciaInput => ({
    referencia: normalizarReferencia(b.referencia),
    ciudad: b.ciudad.trim(),
    empresa_id: b.empresa_id || null,
    estado: vendida ? 'vendida' : b.estado,
    coste: b.coste,
    fecha_solicitud: b.fecha_solicitud,
    // concedida sin fecha: la de hoy en hora local (igual en demo y en Supabase)
    fecha_concesion: vendida ? b.fecha_concesion : b.estado === 'concedida' ? (b.fecha_concesion ?? hoyISO()) : null,
    vencimiento_visado: b.vencimiento_visado,
    notas: textoONull(b.notas),
    // los datos de venta solo viajan si la licencia está vendida
    ...(vendida ? { precio_venta: b.precio_venta, fecha_venta: b.fecha_venta ?? licencia.fecha_venta ?? hoyISO() } : {}),
  });

  const guardar = async (confirmado: boolean) => {
    if (ocupado) return;
    const input = datos();
    const errs = validarLicencia(input, licencias, licencia.id);
    setErrores(errs);
    if (hayErrores(errs)) {
      toast.error('Revisa los campos marcados.');
      return;
    }
    if (pararaCoche && !confirmado) {
      setAvisoParar(true);
      return;
    }
    setOcupado(true);
    const res = await actualizarLicencia(licencia.id, input);
    setOcupado(false);
    if (res) {
      setAvisoParar(false);
      toast.ok(`Licencia ${res.referencia} guardada`);
      onCerrar();
    }
  };

  return (
    <>
      <BottomSheet
        abierto={abierto}
        onCerrar={() => {
          if (!ocupado) onCerrar();
        }}
        titulo="Editar licencia"
        cerrarAlTocarFuera={false}
        pie={
          <div className="botonera">
            <Boton variante="secundario" disabled={ocupado} onClick={onCerrar}>
              Cancelar
            </Boton>
            <Boton variante="primario" disabled={ocupado} onClick={() => void guardar(false)}>
              {ocupado ? 'Guardando…' : 'Guardar'}
            </Boton>
          </div>
        }
      >
        <form
          className="pila"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void guardar(false);
          }}
        >
          <div className="campos-2">
            <TextField
              label="Referencia"
              value={b.referencia}
              onChange={(v) => cambiar('referencia', v)}
              error={errores.referencia}
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={40}
            />
            <TextField
              label="Ciudad"
              value={b.ciudad}
              onChange={(v) => cambiar('ciudad', v)}
              error={errores.ciudad}
              list={idLista}
              maxLength={60}
            />
          </div>
          <datalist id={idLista}>
            {listaCiudades.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>

          <SelectField
            label="Empresa"
            opcional
            value={b.empresa_id}
            onChange={(v) => cambiar('empresa_id', v)}
            vacio="Sin empresa"
            opciones={empresas.map((e) => ({ valor: e.id, etiqueta: e.nombre }))}
          />

          {vendida ? (
            <>
              <div className="campos-2">
                <EuroField
                  label="Precio de venta"
                  value={b.precio_venta}
                  onChange={(v) => cambiar('precio_venta', v)}
                  error={errores.precio_venta}
                />
                <DateField
                  label="Fecha de venta"
                  value={b.fecha_venta}
                  onChange={(v) => cambiar('fecha_venta', v)}
                  error={errores.fecha_venta}
                />
              </div>
              <p className="texto-s texto-2">
                Licencia vendida.{' '}
                {beneficioVenta(b.precio_venta, b.coste) !== null ? (
                  <Beneficio valor={beneficioVenta(b.precio_venta, b.coste)} />
                ) : null}{' '}
                Para que vuelva a ser vuestra, usa «Anular venta» en la ficha.
              </p>
            </>
          ) : (
            <Segmentos label="Estado" mostrarLabel value={b.estado} onChange={cambiarEstado} opciones={ESTADOS} />
          )}
          {vuelveAPedida && coche ? (
            <p className="lic-nota" role="alert">
              <IconAviso size={18} aria-hidden="true" />
              <span>
                {coche.trabajando
                  ? `El coche ${coche.matricula} está trabajando con esta licencia: al guardar dejará de trabajar.`
                  : `El coche ${coche.matricula} seguirá asignado, pero no podrá trabajar hasta que se conceda.`}
              </span>
            </p>
          ) : null}

          <div className="campos-2">
            <DateField
              label="Fecha de solicitud"
              value={b.fecha_solicitud}
              onChange={(v) => cambiar('fecha_solicitud', v)}
              error={errores.fecha_solicitud}
            />
            {b.estado !== 'pedida' ? (
              <DateField
                label="Fecha de concesión"
                value={b.fecha_concesion}
                onChange={(v) => cambiar('fecha_concesion', v)}
                error={errores.fecha_concesion}
              />
            ) : null}
          </div>

          <div className="campos-2">
            <DateField
              label="Vencimiento del visado"
              value={b.vencimiento_visado}
              onChange={(v) => cambiar('vencimiento_visado', v)}
              error={errores.vencimiento_visado}
            />
            <EuroField
              label="Coste de adquisición"
              value={b.coste}
              onChange={(v) => cambiar('coste', v)}
              error={errores.coste}
            />
          </div>

          <TextAreaField label="Notas" opcional value={b.notas} onChange={(v) => cambiar('notas', v)} rows={3} />
          {/* permite guardar con Intro desde cualquier campo */}
          <button type="submit" hidden tabIndex={-1} />
        </form>
      </BottomSheet>

      <ConfirmDialog
        abierto={avisoParar}
        titulo="El coche dejará de trabajar"
        mensaje={
          coche ? (
            <>
              Si la licencia {licencia.referencia} vuelve a «Pedida», el coche{' '}
              <strong className="matricula">{coche.matricula}</strong> dejará de trabajar. ¿Guardar de todos modos?
            </>
          ) : undefined
        }
        textoConfirmar="Guardar y parar"
        peligro
        ocupado={ocupado}
        onConfirmar={() => void guardar(true)}
        onCancelar={() => setAvisoParar(false)}
      />
    </>
  );
}
