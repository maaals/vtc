// Ingresos del mes (/mas/ingresos): se apuntan de una vez los ingresos de todos
// los coches en un mes. Una fila por coche, se escribe el importe y "Guardar"
// guarda solo las filas que han cambiado.
import { memo, useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import '../components/licencias/licencias.css';
import '../components/ingresos/ingresos.css';
import {
  Badge,
  Boton,
  ConfirmDialog,
  EmptyState,
  IconAviso,
  IconBorrar,
  IconChevronAbajo,
  IconChevronDerecha,
  IconCoche,
  useToast,
} from '../components/ui';
import { eurosParaInput, formatEuros, parseEuros } from '../lib/formato';
import {
  filasIngresosMes,
  mesActual,
  nombreMes,
  nombreMesCorto,
  sumarImportes,
  sumarMeses,
  type FilaIngresoMes,
} from '../lib/ingresos';
import { IMPORTE_MAL_ESCRITO, SIN_ASIGNAR, estadoCoche } from '../lib/reglas';
import { useStore, type CambioIngreso } from '../lib/store';
import type { Ingreso } from '../lib/types';

/** Lo escrito en cada fila (solo las filas tocadas), por id de coche. */
type Borrador = Record<string, string>;

// Lo escrito y sin guardar sobrevive a salir de la pantalla y volver (la app no
// puede impedir que se cambie de pantalla): se recupera con su aviso.
let pendiente: { mes: string; textos: Borrador } | null = null;

interface Valor {
  /** Importe escrito (null = vacío). */
  importe: number | null;
  error?: string;
}

function leer(texto: string): Valor {
  if (texto.trim() === '') return { importe: null };
  const n = parseEuros(texto);
  // (parseEuros no admite signo: un importe negativo también cae aquí)
  if (n === null) return { importe: null, error: IMPORTE_MAL_ESCRITO };
  return { importe: n };
}

function mismoImporte(a: number | null, b: number | null): boolean {
  if (a === null || b === null) return a === b;
  return Math.round(a * 100) === Math.round(b * 100);
}

interface FilaProps {
  cocheId: string;
  matricula: string;
  ciudad: string;
  estado: string;
  /** Lo guardado en la base de datos, como texto ("" si no hay apunte). */
  guardado: string;
  /** Lo escrito (undefined = sin tocar). */
  texto: string | undefined;
  cambiado: boolean;
  error: string | undefined;
  /** Motivo por el que no se pudo guardar la última vez. */
  fallo: string | undefined;
  deshabilitado: boolean;
  onCambiar: (cocheId: string, texto: string) => void;
}

/** Intro pasa al importe del coche siguiente (como "Siguiente" en el teclado del móvil). */
function alPulsarTecla(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const campos = Array.from(document.querySelectorAll<HTMLInputElement>('input.ing-campo'));
  const siguiente = campos[campos.indexOf(e.currentTarget) + 1];
  if (siguiente) {
    siguiente.focus();
    siguiente.select();
  } else {
    e.currentTarget.blur();
  }
}

const Fila = memo(function Fila({
  cocheId,
  matricula,
  ciudad,
  estado,
  guardado,
  texto,
  cambiado,
  error,
  fallo,
  deshabilitado,
  onCambiar,
}: FilaProps) {
  const idCampo = `ing-${cocheId}`;
  const mensaje = error ?? fallo;
  return (
    <li className={`ing-fila${cambiado ? ' ing-fila--cambiada' : ''}${mensaje ? ' ing-fila--error' : ''}`}>
      <label className="ing-fila-coche" htmlFor={idCampo}>
        <span className="ing-fila-matricula matricula">{matricula}</span>
        <span className="ing-fila-ciudad">
          {ciudad}
          {estado === 'Parado' ? <span className="texto-3"> · parado</span> : null}
        </span>
      </label>
      <div className="campo-con-sufijo ing-fila-importe">
        <input
          id={idCampo}
          className="campo-control ing-campo"
          type="text"
          inputMode="decimal"
          enterKeyHint="next"
          autoComplete="off"
          placeholder="0,00"
          disabled={deshabilitado}
          value={texto ?? guardado}
          aria-label={`Ingresos del ${matricula}`}
          aria-invalid={mensaje ? true : undefined}
          aria-describedby={mensaje ? `${idCampo}-error` : undefined}
          onChange={(e) => onCambiar(cocheId, e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={alPulsarTecla}
        />
        <span className="campo-sufijo" aria-hidden="true">
          €
        </span>
      </div>
      {mensaje ? (
        <p className="ing-fila-error" id={`${idCampo}-error`} role="alert">
          {error ? error : `No se ha guardado: ${fallo}`}
        </p>
      ) : null}
    </li>
  );
});

export default function IngresosMes() {
  const { coches, ingresos, licenciaPorId, guardarIngresos, borrarIngreso } = useStore();
  const toast = useToast();
  const actual = mesActual();

  const [mes, setMes] = useState(() => pendiente?.mes ?? actual);
  const [textos, setTextos] = useState<Borrador>(() => pendiente?.textos ?? {});
  const [otrosAbierto, setOtrosAbierto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [fallos, setFallos] = useState<Record<string, string>>({});
  /** Mes al que se quiere ir habiendo cambios sin guardar (pide confirmación). */
  const [destino, setDestino] = useState<string | null>(null);
  /** Apunte de un coche borrado que se quiere borrar (pide confirmación). */
  const [borrando, setBorrando] = useState<Ingreso | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const borrarApunte = async () => {
    if (!borrando || ocupado) return;
    setOcupado(true);
    const ok = await borrarIngreso(borrando.id);
    setOcupado(false);
    if (ok) toast.ok(`Ingresos del ${borrando.matricula} de ${nombreMes(borrando.mes)} borrados`);
    setBorrando(null);
  };

  const filas = useMemo(() => filasIngresosMes(coches, ingresos, mes), [coches, ingresos, mes]);
  const todas = useMemo(() => [...filas.principales, ...filas.otros], [filas]);

  const guardadoDe = (f: FilaIngresoMes) => f.ingreso?.importe ?? null;

  // Filas cambiadas y con error, y el total "en pantalla" (lo guardado + lo escrito).
  const { cambios, errores, total } = useMemo(() => {
    const cambios: CambioIngreso[] = [];
    const errores: Record<string, string> = {};
    const importes: (number | null)[] = filas.huerfanos.map((i) => i.importe);
    for (const f of todas) {
      const guardado = guardadoDe(f);
      const texto = textos[f.coche.id];
      if (texto === undefined) {
        importes.push(guardado);
        continue;
      }
      const v = leer(texto);
      if (v.error) {
        errores[f.coche.id] = v.error;
        importes.push(guardado);
        continue;
      }
      importes.push(v.importe);
      if (!mismoImporte(v.importe, guardado)) cambios.push({ cocheId: f.coche.id, mes, importe: v.importe });
    }
    return { cambios, errores, total: sumarImportes(importes) };
  }, [todas, filas.huerfanos, textos, mes]);

  const cambiados = useMemo(() => new Set(cambios.map((c) => c.cocheId)), [cambios]);
  const numErrores = Object.keys(errores).length;
  const sinGuardar = cambios.length > 0 || numErrores > 0;

  // lo escrito se recuerda al salir de la pantalla
  useEffect(() => {
    pendiente = sinGuardar ? { mes, textos } : null;
  }, [sinGuardar, mes, textos]);

  // al cerrar o recargar la pestaña con cambios, el navegador pregunta
  useEffect(() => {
    if (!sinGuardar) return;
    const avisar = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [sinGuardar]);

  // si hay cambios en un coche de "Otros coches", el grupo se abre para que se vean
  const cambiosEnOtros = filas.otros.some((f) => cambiados.has(f.coche.id) || f.coche.id in errores);
  const otrosVisible = otrosAbierto || cambiosEnOtros;

  const cambiar = useCallback((cocheId: string, texto: string) => {
    setTextos((prev) => ({ ...prev, [cocheId]: texto }));
    setFallos((prev) => {
      if (!(cocheId in prev)) return prev;
      const { [cocheId]: _quitado, ...resto } = prev;
      return resto;
    });
  }, []);

  const irA = (nuevo: string) => {
    if (nuevo > actual || nuevo === mes || guardando) return;
    if (sinGuardar) {
      setDestino(nuevo);
      return;
    }
    setTextos({});
    setFallos({});
    setMes(nuevo);
  };

  const descartarEIr = () => {
    if (!destino) return;
    setTextos({});
    setFallos({});
    setMes(destino);
    setDestino(null);
  };

  const guardar = async () => {
    if (guardando || cambios.length === 0) return;
    if (numErrores > 0) {
      toast.error(numErrores === 1 ? 'Hay un importe mal escrito.' : `Hay ${numErrores} importes mal escritos.`);
      document.querySelector<HTMLInputElement>('.ing-fila--error input')?.focus();
      return;
    }
    setGuardando(true);
    const enviados = cambios;
    const res = await guardarIngresos(enviados);
    setGuardando(false);
    const fallidos = new Map(res.fallidos.map((f) => [f.cocheId, f.motivo]));
    // lo guardado deja de ser "escrito"; lo que ha fallado se queda para reintentar
    setTextos((prev) => {
      const sig: Borrador = {};
      for (const [id, texto] of Object.entries(prev)) if (fallidos.has(id)) sig[id] = texto;
      return sig;
    });
    setFallos(Object.fromEntries(fallidos));
    const n = res.guardados;
    if (fallidos.size === 0) {
      toast.ok(n === 1 ? '1 coche guardado' : `${n} coches guardados`);
    } else {
      toast.error(
        `${n === 1 ? '1 coche guardado' : `${n} coches guardados`}, ${
          fallidos.size === 1 ? '1 no se ha podido guardar' : `${fallidos.size} no se han podido guardar`
        }.`,
      );
    }
  };

  if (coches.length === 0 && filas.huerfanos.length === 0) {
    return (
      <div className="pagina">
        <EmptyState
          icono={<IconCoche size={28} />}
          titulo="Todavía no hay coches"
          texto="Añade los coches para poder apuntar sus ingresos de cada mes."
          accion={
            <Link to="/coches" className="btn btn-secundario">
              Ir a Coches
            </Link>
          }
        />
      </div>
    );
  }

  const pintar = (f: FilaIngresoMes) => {
    const licencia = f.coche.licencia_id ? licenciaPorId(f.coche.licencia_id) : undefined;
    return (
      <Fila
        key={f.coche.id}
        cocheId={f.coche.id}
        matricula={f.coche.matricula}
        ciudad={licencia?.ciudad ?? SIN_ASIGNAR}
        estado={estadoCoche(f.coche)}
        guardado={eurosParaInput(guardadoDe(f))}
        texto={textos[f.coche.id]}
        cambiado={cambiados.has(f.coche.id)}
        error={errores[f.coche.id]}
        fallo={fallos[f.coche.id]}
        deshabilitado={guardando}
        onCambiar={cambiar}
      />
    );
  };

  const numFallos = Object.keys(fallos).length;
  const apuntados = todas.filter((f) => f.ingreso).length + filas.huerfanos.length;

  return (
    <>
      <div className="pagina ing-pagina">
        <div className="ing-selector" role="group" aria-label="Mes">
          <button
            type="button"
            className="btn btn-icono ing-selector-boton"
            aria-label="Mes anterior"
            disabled={guardando}
            onClick={() => irA(sumarMeses(mes, -1))}
          >
            <IconChevronDerecha size={22} className="ing-flecha-atras" aria-hidden="true" />
          </button>
          <div className="ing-selector-mes" aria-live="polite">
            <span className="ing-selector-nombre">{nombreMes(mes)}</span>
            {mes !== actual ? (
              <button type="button" className="ing-selector-hoy" onClick={() => irA(actual)}>
                Ir al mes actual
              </button>
            ) : (
              <span className="ing-selector-sub">Mes actual</span>
            )}
          </div>
          <button
            type="button"
            className="btn btn-icono ing-selector-boton"
            aria-label="Mes siguiente"
            disabled={guardando || mes >= actual}
            onClick={() => irA(sumarMeses(mes, 1))}
          >
            <IconChevronDerecha size={22} aria-hidden="true" />
          </button>
        </div>
        <div className="ing-total">
          <span className="ing-total-etiqueta">
            Total del mes{sinGuardar ? ' (con lo escrito)' : ` · ${apuntados === 1 ? '1 apunte' : `${apuntados} apuntes`}`}
          </span>
          <span className="ing-total-cifra">{formatEuros(total)}</span>
        </div>

        {numFallos > 0 ? (
          <div className="lic-nota ing-nota" role="alert">
            <IconAviso size={18} aria-hidden="true" />
            <span>
              {numFallos === 1 ? 'Un coche no se ha podido guardar' : `${numFallos} coches no se han podido guardar`}:
              están marcados en rojo. Lo escrito sigue ahí: pulsa «Guardar» para reintentarlo.
            </span>
          </div>
        ) : null}

        {filas.principales.length > 0 ? (
          <ul className="lista ing-lista" aria-label={`Ingresos de ${nombreMes(mes)} por coche`}>
            {filas.principales.map(pintar)}
          </ul>
        ) : (
          <p className="texto-2 texto-s">Ningún coche tiene licencia ni está trabajando ahora mismo.</p>
        )}

        {filas.otros.length > 0 ? (
          <section className="pila-s" aria-label="Otros coches">
            <button
              type="button"
              className="lic-grupo-cabecera"
              aria-expanded={otrosVisible}
              onClick={() => setOtrosAbierto(!otrosVisible)}
              disabled={cambiosEnOtros}
            >
              <span className="crece">
                <span className="fila-titulo">Otros coches</span>
                <span className="fila-sub">Sin licencia y sin ingresos apuntados este mes</span>
              </span>
              <span className="lic-grupo-cuenta">{filas.otros.length}</span>
              <IconChevronAbajo size={20} className="lic-grupo-flecha" aria-hidden="true" />
            </button>
            {otrosVisible ? <ul className="lista ing-lista">{filas.otros.map(pintar)}</ul> : null}
          </section>
        ) : null}

        {filas.huerfanos.length > 0 ? (
          <section className="pila-s" aria-label="Coches borrados">
            <h2 className="seccion-titulo">Coches que ya no están</h2>
            <ul className="lista">
              {filas.huerfanos.map((i) => (
                <li key={i.id} className="fila">
                  <span className="fila-cuerpo">
                    <span className="fila-titulo matricula">{i.matricula}</span>
                    <span className="fila-sub">Coche borrado: su apunte se conserva</span>
                  </span>
                  <span className="fila-fin">
                    <span className="ing-importe">{formatEuros(i.importe)}</span>
                    <button
                      type="button"
                      className="btn btn-icono"
                      aria-label={`Borrar los ingresos del ${i.matricula}`}
                      onClick={() => setBorrando(i)}
                    >
                      <IconBorrar size={20} aria-hidden="true" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <p className="texto-s texto-3">
          Deja un importe vacío para borrar el apunte de ese coche. Las notas de cada mes se escriben en la ficha del
          coche.
        </p>
      </div>

      <div className="ing-guardar" role="region" aria-label="Guardar ingresos">
        <div className="ing-guardar-interior">
          <span className="ing-guardar-texto" aria-live="polite">
            {numErrores > 0 ? (
              <Badge tono="rojo" sinPunto>
                {numErrores === 1 ? '1 importe mal escrito' : `${numErrores} importes mal escritos`}
              </Badge>
            ) : cambios.length > 0 ? (
              <strong>{cambios.length === 1 ? '1 cambio sin guardar' : `${cambios.length} cambios sin guardar`}</strong>
            ) : (
              <span className="texto-2">Sin cambios</span>
            )}
            <span className="ing-guardar-total">
              {nombreMesCorto(mes)} · {formatEuros(total)}
            </span>
          </span>
          <Boton
            variante="primario"
            disabled={guardando || cambios.length === 0}
            onClick={() => void guardar()}
            className="ing-guardar-boton"
          >
            {guardando ? 'Guardando…' : 'Guardar'}
          </Boton>
        </div>
      </div>

      <ConfirmDialog
        abierto={!!destino}
        titulo="Hay cambios sin guardar"
        mensaje={
          destino ? (
            <>
              Si cambias a {nombreMes(destino)} se pierde lo que has escrito en {nombreMes(mes)} y todavía no has
              guardado.
            </>
          ) : undefined
        }
        textoConfirmar="Descartar"
        textoCancelar="Seguir aquí"
        peligro
        onConfirmar={descartarEIr}
        onCancelar={() => setDestino(null)}
      />

      <ConfirmDialog
        abierto={!!borrando}
        titulo="¿Borrar estos ingresos?"
        mensaje={
          borrando ? (
            <>
              Se borrarán los {formatEuros(borrando.importe)} apuntados al{' '}
              <strong className="matricula">{borrando.matricula}</strong> (coche ya borrado) en {nombreMes(borrando.mes)}.
            </>
          ) : undefined
        }
        textoConfirmar="Borrar"
        peligro
        ocupado={ocupado}
        onConfirmar={() => void borrarApunte()}
        onCancelar={() => {
          if (!ocupado) setBorrando(null);
        }}
      />
    </>
  );
}
