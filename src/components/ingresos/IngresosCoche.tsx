// Sección "Ingresos" de la ficha de un coche: total, lista por meses y hoja para
// apuntar, corregir o borrar los ingresos de un mes.
import { useEffect, useId, useMemo, useState } from 'react';
import {
  BottomSheet,
  Boton,
  ConfirmDialog,
  EuroField,
  Field,
  IconBorrar,
  IconChevronDerecha,
  IconInfo,
  IconPlus,
  TextAreaField,
  useToast,
} from '../ui';
import { formatEuros, textoONull } from '../../lib/formato';
import {
  INGRESO_NEGATIVO,
  ingresoDe,
  ingresosDeCoche,
  mesActual,
  mesParaInput,
  nombreMes,
  normalizarMes,
  totalIngresos,
  validarMes,
} from '../../lib/ingresos';
import { useStore } from '../../lib/store';
import type { Coche, Ingreso } from '../../lib/types';
import '../licencias/licencias.css';
import './ingresos.css';

/** Meses que se enseñan sin pulsar "Ver todos". */
const MESES_VISIBLES = 12;

export function IngresosCoche({ coche }: { coche: Coche }) {
  const { ingresos, guardarIngreso, borrarIngreso } = useStore();
  const toast = useToast();
  const idMes = useId();

  const lista = useMemo(() => ingresosDeCoche(ingresos, coche.id), [ingresos, coche.id]);
  const total = useMemo(() => totalIngresos(lista), [lista]);

  const [abierta, setAbierta] = useState(false);
  /** Apunte que se está corrigiendo (null = se apunta uno nuevo). */
  const [editado, setEditado] = useState<Ingreso | null>(null);
  const [mes, setMes] = useState('');
  const [importe, setImporte] = useState<number | null>(null);
  const [notas, setNotas] = useState('');
  const [intentado, setIntentado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [borrando, setBorrando] = useState<Ingreso | null>(null);
  const [todos, setTodos] = useState(false);
  /** Cambia cada vez que se abre la hoja: el campo de euros empieza limpio. */
  const [vez, setVez] = useState(0);

  // si otro socio borra el apunte mientras se corrige, la hoja se cierra
  useEffect(() => {
    if (abierta && editado && !ingresos.some((i) => i.id === editado.id)) setAbierta(false);
  }, [abierta, editado, ingresos]);

  const abrirNuevo = () => {
    // primer mes sin apuntar, empezando por el actual y yendo hacia atrás
    const apuntados = new Set(lista.map((i) => i.mes));
    let propuesto = mesActual();
    for (let i = 0; i < 24 && apuntados.has(propuesto); i++) {
      const [a, m] = propuesto.split('-').map(Number);
      propuesto = m === 1 ? `${a - 1}-12-01` : `${a}-${String(m - 1).padStart(2, '0')}-01`;
    }
    setEditado(null);
    setMes(mesParaInput(propuesto));
    setImporte(null);
    setNotas('');
    setIntentado(false);
    setVez((v) => v + 1);
    setAbierta(true);
  };

  const abrirEdicion = (i: Ingreso) => {
    setEditado(i);
    setMes(mesParaInput(i.mes));
    setImporte(i.importe);
    setNotas(i.notas ?? '');
    setIntentado(false);
    setVez((v) => v + 1);
    setAbierta(true);
  };

  const mesISO = normalizarMes(mes);
  const errorMes = editado ? undefined : validarMes(mes);
  const errorImporte =
    importe === null
      ? 'Indica el importe.'
      : Number.isNaN(importe)
        ? undefined // el propio campo avisa de que no es un importe
        : importe < 0
          ? INGRESO_NEGATIVO
          : undefined;
  const malEscrito = importe !== null && Number.isNaN(importe);
  /** Al apuntar uno nuevo en un mes que ya tiene apunte, se avisa de que se sustituye. */
  const yaApuntado = !editado && mesISO ? ingresoDe(ingresos, coche.id, mesISO) : undefined;

  const cerrar = () => {
    if (!ocupado) setAbierta(false);
  };

  const guardar = async () => {
    if (ocupado) return;
    setIntentado(true);
    if (errorMes || errorImporte || malEscrito || !mesISO || importe === null) return;
    setOcupado(true);
    const ok = await guardarIngreso(coche.id, mesISO, importe, textoONull(notas));
    setOcupado(false);
    if (ok) {
      toast.ok(`${formatEuros(importe)} en ${nombreMes(mesISO)}`);
      setAbierta(false);
    }
  };

  const borrar = async () => {
    if (!borrando || ocupado) return;
    setOcupado(true);
    const ok = await borrarIngreso(borrando.id);
    setOcupado(false);
    if (ok) {
      toast.ok(`Ingresos de ${nombreMes(borrando.mes)} borrados`);
      setAbierta(false);
    }
    setBorrando(null);
  };

  const visibles = todos ? lista : lista.slice(0, MESES_VISIBLES);

  return (
    <section className="pila-s" aria-labelledby="ing-titulo-coche">
      <div className="linea-entre">
        <h2 className="seccion-titulo" id="ing-titulo-coche">
          Ingresos
        </h2>
        <Boton variante="texto" pequeno icono={<IconPlus size={18} />} onClick={abrirNuevo}>
          Apuntar mes
        </Boton>
      </div>

      {lista.length === 0 ? (
        <div className="tarjeta pila">
          <p className="texto-2">Todavía no hay ingresos apuntados de este coche.</p>
          <Boton variante="secundario" bloque onClick={abrirNuevo}>
            Apuntar ingresos de un mes
          </Boton>
        </div>
      ) : (
        <>
          <div className="ing-total" aria-label="Total de ingresos del coche">
            <span className="ing-total-etiqueta">
              Total · {lista.length === 1 ? '1 mes' : `${lista.length} meses`}
            </span>
            <span className="ing-total-cifra">{formatEuros(total)}</span>
          </div>
          <ul className="lista">
            {visibles.map((i) => (
              <li key={i.id}>
                <button
                  type="button"
                  className="fila ing-mes"
                  onClick={() => abrirEdicion(i)}
                  aria-label={`${nombreMes(i.mes)}: ${formatEuros(i.importe)}. Corregir o borrar`}
                >
                  <span className="fila-cuerpo">
                    <span className="fila-titulo ing-mes-nombre">{nombreMes(i.mes)}</span>
                    {i.notas ? <span className="fila-sub">{i.notas}</span> : null}
                  </span>
                  <span className="fila-fin">
                    <span className="ing-importe">{formatEuros(i.importe)}</span>
                    <IconChevronDerecha size={20} aria-hidden="true" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {lista.length > MESES_VISIBLES && !todos ? (
            <Boton variante="texto" bloque onClick={() => setTodos(true)}>
              Ver todos los meses ({lista.length})
            </Boton>
          ) : null}
        </>
      )}

      <BottomSheet
        abierto={abierta}
        onCerrar={cerrar}
        titulo={editado ? `Ingresos de ${nombreMes(editado.mes)}` : 'Apuntar ingresos'}
        cerrarAlTocarFuera={false}
        pie={
          <div className="botonera">
            <Boton variante="secundario" disabled={ocupado} onClick={cerrar}>
              Cancelar
            </Boton>
            <Boton variante="primario" disabled={ocupado} onClick={() => void guardar()}>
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
            void guardar();
          }}
        >
          <p className="texto-2">
            Coche <strong className="matricula">{coche.matricula}</strong>
          </p>
          {/* el mes ocupa todo el ancho: "septiembre de 2026" no cabe en media columna */}
          <div className="pila">
            {/* al corregir, el mes no se cambia (ya está en el título de la hoja) */}
            {editado ? null : (
              <Field label="Mes" htmlFor={idMes} error={intentado ? errorMes : undefined}>
                <input
                  id={idMes}
                  className="campo-control"
                  type="month"
                  lang="es-ES"
                  placeholder="aaaa-mm"
                  max={mesParaInput(mesActual())}
                  value={mes}
                  aria-invalid={intentado && errorMes ? true : undefined}
                  onChange={(e) => setMes(e.target.value)}
                />
              </Field>
            )}
            <EuroField
              key={vez}
              label="Importe"
              value={importe}
              onChange={setImporte}
              error={intentado ? errorImporte : undefined}
            />
          </div>
          {yaApuntado ? (
            <p className="lic-nota lic-nota--info ing-nota">
              <IconInfo size={18} aria-hidden="true" />
              <span>
                En {nombreMes(yaApuntado.mes)} ya hay {formatEuros(yaApuntado.importe)} apuntados: al guardar se cambian
                por este importe.
              </span>
            </p>
          ) : null}
          <TextAreaField label="Notas" opcional value={notas} onChange={setNotas} rows={2} />
          {editado ? (
            <Boton
              variante="peligro-suave"
              bloque
              icono={<IconBorrar size={18} />}
              disabled={ocupado}
              onClick={() => setBorrando(editado)}
            >
              Borrar los ingresos de este mes
            </Boton>
          ) : null}
          {/* permite guardar con Intro desde cualquier campo */}
          <button type="submit" hidden tabIndex={-1} />
        </form>
      </BottomSheet>

      <ConfirmDialog
        abierto={!!borrando}
        titulo="¿Borrar estos ingresos?"
        mensaje={
          borrando ? (
            <>
              Se borrarán los {formatEuros(borrando.importe)} apuntados al{' '}
              <strong className="matricula">{coche.matricula}</strong> en {nombreMes(borrando.mes)}.
            </>
          ) : undefined
        }
        textoConfirmar="Borrar"
        peligro
        ocupado={ocupado}
        onConfirmar={() => void borrar()}
        onCancelar={() => {
          if (!ocupado) setBorrando(null);
        }}
      />
    </section>
  );
}
