// Importar y exportar (/mas/datos): plantilla de Excel, importación con vista
// previa y exportación completa. La lógica está en src/lib/excel.ts; la librería
// de Excel solo se descarga al pulsar un botón (src/components/datos/libroExcel.ts).
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { Boton, ConfirmDialog, IconActualizar, IconImportar, IconLicencia, useToast } from '../components/ui';
import { Nota } from '../components/datos/Grupo';
import { ResumenImportacion } from '../components/datos/ResumenImportacion';
import { VistaPrevia } from '../components/datos/VistaPrevia';
import { TAMANO_MAXIMO, descargarLibro, leerArchivoExcel } from '../components/datos/libroExcel';
import '../components/datos/datos.css';
import {
  NOMBRE_PLANTILLA,
  contar,
  ejecutarImportacion,
  hojasExportacion,
  hojasPlantilla,
  leerLibro,
  nombreArchivoExportacion,
  planVacio,
  planificarImportacion,
  resumenCantidades,
  type LibroLeido,
  type PlanImportacion,
  type ProgresoImportacion,
  type ResultadoImportacion,
} from '../lib/excel';
import { useStore } from '../lib/store';

type Paso =
  | { tipo: 'inicio' }
  | { tipo: 'leyendo'; archivo: string }
  | { tipo: 'previa'; archivo: string; libro: LibroLeido }
  | { tipo: 'importando'; archivo: string; plan: PlanImportacion; progreso: ProgresoImportacion | null }
  | { tipo: 'hecho'; archivo: string; plan: PlanImportacion; resultado: ResultadoImportacion };

const TEXTO_FASE: Record<ProgresoImportacion['fase'], string> = {
  Empresas: 'Añadiendo empresas…',
  Conductores: 'Añadiendo conductores…',
  Licencias: 'Añadiendo licencias…',
  Coches: 'Añadiendo coches…',
};

function Tarjeta({ icono, titulo, texto, children }: { icono: ReactNode; titulo: string; texto: ReactNode; children: ReactNode }) {
  return (
    <section className="tarjeta imex-tarjeta">
      <div className="imex-cabecera">
        <span className="fila-icono">{icono}</span>
        <div className="crece">
          <h2 className="imex-titulo">{titulo}</h2>
          <p className="imex-texto">{texto}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

export default function Datos() {
  const store = useStore();
  const { empresas, conductores, licencias, coches, ingresos, historial } = store;
  const toast = useToast();

  const entrada = useRef<HTMLInputElement>(null);
  const [paso, setPaso] = useState<Paso>({ tipo: 'inicio' });
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const [descargando, setDescargando] = useState<null | 'plantilla' | 'exportacion'>(null);

  const importando = paso.tipo === 'importando';
  const libro = paso.tipo === 'previa' ? paso.libro : null;

  // El plan se recalcula si los datos cambian mientras se mira la vista previa
  // (por ejemplo, otro socio añade un coche): siempre refleja lo que hay ahora.
  const plan = useMemo(
    () => (libro ? planificarImportacion(libro, { empresas, conductores, licencias, coches }) : null),
    [libro, empresas, conductores, licencias, coches],
  );

  // Aviso del navegador si se intenta cerrar la pestaña a mitad de la importación
  useEffect(() => {
    if (!importando) return;
    const avisar = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [importando]);

  // ------------------------------------------------------------ descargas

  const descargarPlantilla = async () => {
    if (descargando) return;
    setDescargando('plantilla');
    try {
      await descargarLibro(hojasPlantilla(), NOMBRE_PLANTILLA);
      toast.ok('Plantilla descargada');
    } catch {
      toast.error('No se ha podido crear la plantilla. Comprueba la conexión e inténtalo de nuevo.');
    }
    setDescargando(null);
  };

  const exportar = async () => {
    if (descargando) return;
    setDescargando('exportacion');
    try {
      const nombre = nombreArchivoExportacion();
      await descargarLibro(hojasExportacion({ empresas, conductores, licencias, coches, ingresos, historial }), nombre);
      toast.ok(`Excel descargado: ${nombre}`);
    } catch {
      toast.error('No se ha podido crear el Excel. Comprueba la conexión e inténtalo de nuevo.');
    }
    setDescargando(null);
  };

  // ------------------------------------------------------------- importar

  const elegirArchivo = () => {
    setErrorArchivo(null);
    entrada.current?.click();
  };

  const alElegir = async (ev: ChangeEvent<HTMLInputElement>) => {
    const archivo = ev.target.files?.[0];
    ev.target.value = ''; // para poder volver a elegir el mismo archivo
    if (!archivo || importando) return;
    setErrorArchivo(null);
    if (/\.(xls|xlsm|xlsb|csv|ods|numbers|pdf|txt)$/i.test(archivo.name)) {
      setErrorArchivo(
        `«${archivo.name}» no es un archivo .xlsx. Ábrelo en Excel (o en Hojas de cálculo de Google) y guárdalo como «Libro de Excel (.xlsx)».`,
      );
      return;
    }
    if (archivo.size > TAMANO_MAXIMO) {
      setErrorArchivo('El archivo es demasiado grande (más de 10 MB). Usa la plantilla solo con los coches y las licencias.');
      return;
    }
    setPaso({ tipo: 'leyendo', archivo: archivo.name });
    try {
      const hojas = await leerArchivoExcel(archivo);
      setPaso({ tipo: 'previa', archivo: archivo.name, libro: leerLibro(hojas) });
    } catch {
      setPaso({ tipo: 'inicio' });
      setErrorArchivo(
        `No se ha podido leer «${archivo.name}». Comprueba que es un Excel (.xlsx), que no está protegido con contraseña y que tienes conexión.`,
      );
    }
  };

  const cancelar = () => {
    setConfirmar(false);
    setErrorArchivo(null);
    setPaso({ tipo: 'inicio' });
  };

  const importar = async () => {
    if (paso.tipo !== 'previa' || !plan || planVacio(plan)) return;
    const { archivo } = paso;
    setConfirmar(false);
    setPaso({ tipo: 'importando', archivo, plan, progreso: null });
    const resultado = await ejecutarImportacion(plan, store, (progreso) =>
      setPaso((p) => (p.tipo === 'importando' ? { ...p, progreso } : p)),
    );
    setPaso({ tipo: 'hecho', archivo, plan, resultado });
    const anadido = resumenCantidades(resultado.coches, resultado.licencias);
    if (resultado.fallos.length > 0 || resultado.interrumpida) {
      toast.error(`Importación terminada con fallos${anadido ? `: se han añadido ${anadido}` : ''}.`);
    } else if (anadido) {
      toast.ok(`Importación terminada: ${anadido}`);
    }
  };

  const cantidades = plan ? resumenCantidades(plan.coches.length, plan.licencias.length) : '';
  const progreso = paso.tipo === 'importando' ? paso.progreso : null;
  const porcentaje = progreso && progreso.total > 0 ? Math.round((progreso.hecho / progreso.total) * 100) : 0;

  return (
    <div className="pagina">
      {/* ---------------------------------------------------- 1. plantilla */}
      <Tarjeta
        icono={<IconLicencia size={20} />}
        titulo="Plantilla"
        texto="Un Excel vacío con las columnas que hay que rellenar (hojas Coches y Licencias) y las instrucciones."
      >
        <Boton variante="secundario" bloque className="imex-boton" onClick={descargarPlantilla} disabled={descargando !== null || importando}>
          {descargando === 'plantilla' ? 'Preparando…' : 'Descargar plantilla'}
        </Boton>
      </Tarjeta>

      {/* ----------------------------------------------------- 2. importar */}
      <Tarjeta
        icono={<IconImportar size={20} />}
        titulo="Importar desde Excel"
        texto="Añade de golpe los coches y las licencias de un archivo .xlsx. Antes de añadir nada verás un resumen."
      >
        <input
          ref={entrada}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="solo-lectores"
          tabIndex={-1}
          aria-hidden="true"
          onChange={alElegir}
        />

        <Nota>
          La importación <strong>solo añade</strong> coches y licencias nuevos. Nunca cambia ni borra lo que ya hay: las
          matrículas y referencias que ya existen se omiten.
        </Nota>

        {paso.tipo === 'inicio' ? (
          <>
            {errorArchivo ? <Nota tono="rojo">{errorArchivo}</Nota> : null}
            <Boton variante="primario" bloque className="imex-boton" onClick={elegirArchivo}>
              Elegir archivo .xlsx
            </Boton>
          </>
        ) : null}

        {paso.tipo === 'leyendo' ? (
          <div className="linea" role="status">
            <span className="giro" aria-hidden="true" />
            <span className="crece texto-2">Leyendo {paso.archivo}…</span>
          </div>
        ) : null}

        {paso.tipo === 'previa' && plan ? (
          <>
            <div className="imex-archivo">
              <span className="imex-archivo-nombre">{paso.archivo}</span>
              <Boton variante="texto" pequeno onClick={elegirArchivo}>
                Elegir otro
              </Boton>
            </div>
            {errorArchivo ? <Nota tono="rojo">{errorArchivo}</Nota> : null}
            <VistaPrevia plan={plan} />
            <div className="imex-acciones">
              <Boton variante="primario" bloque className="imex-boton" disabled={planVacio(plan)} onClick={() => setConfirmar(true)}>
                {planVacio(plan) ? 'No hay nada que importar' : `Importar ${cantidades}`}
              </Boton>
              <Boton variante="secundario" bloque onClick={cancelar}>
                Cancelar
              </Boton>
            </div>
          </>
        ) : null}

        {paso.tipo === 'importando' ? (
          <div className="pila-s" role="status" aria-live="polite">
            <div className="imex-progreso" aria-hidden="true">
              <span style={{ width: `${porcentaje}%` }} />
            </div>
            <div className="imex-progreso-texto">
              <span>{progreso ? TEXTO_FASE[progreso.fase] : 'Empezando…'}</span>
              <span>{progreso ? `${progreso.hecho} de ${progreso.total}` : ''}</span>
            </div>
            <p className="imex-grupo-ayuda">No cierres la aplicación ni salgas de esta pantalla hasta que termine.</p>
          </div>
        ) : null}

        {paso.tipo === 'hecho' ? (
          <>
            <div className="imex-archivo">
              <span className="imex-archivo-nombre">{paso.archivo}</span>
            </div>
            <ResumenImportacion plan={paso.plan} resultado={paso.resultado} />
            <Boton variante="secundario" bloque className="imex-boton" icono={<IconActualizar size={20} />} onClick={cancelar}>
              Importar otro archivo
            </Boton>
          </>
        ) : null}
      </Tarjeta>

      {/* ----------------------------------------------------- 3. exportar */}
      <Tarjeta
        icono={<IconImportar size={20} />}
        titulo="Exportar todo a Excel"
        texto={
          <>
            Un archivo con {contar(coches.length, 'coche', 'coches')}, {contar(licencias.length, 'licencia', 'licencias')},{' '}
            {contar(conductores.length, 'conductor', 'conductores')}, {contar(empresas.length, 'empresa', 'empresas')},{' '}
            {contar(ingresos.length, 'apunte de ingresos', 'apuntes de ingresos')} y los últimos{' '}
            {contar(historial.length, 'movimiento', 'movimientos')} del historial. Sirve como copia; los coches y las
            licencias se pueden volver a importar (los ingresos y el historial, no).
          </>
        }
      >
        <Boton variante="secundario" bloque className="imex-boton" onClick={exportar} disabled={descargando !== null || importando}>
          {descargando === 'exportacion' ? 'Preparando…' : 'Exportar todo a Excel'}
        </Boton>
      </Tarjeta>

      <ConfirmDialog
        abierto={confirmar && plan !== null}
        titulo={`¿Importar ${cantidades}?`}
        mensaje={
          <>
            Se van a añadir a la aplicación
            {plan && plan.empresasNuevas.length + plan.conductoresNuevos.length > 0
              ? `, junto con ${[
                  plan.empresasNuevas.length > 0 ? contar(plan.empresasNuevas.length, 'empresa nueva', 'empresas nuevas') : '',
                  plan.conductoresNuevos.length > 0
                    ? contar(plan.conductoresNuevos.length, 'conductor nuevo', 'conductores nuevos')
                    : '',
                ]
                  .filter(Boolean)
                  .join(' y ')}`
              : ''}
            . No se cambia ni se borra nada de lo que ya hay, pero la importación no se puede deshacer de golpe.
          </>
        }
        textoConfirmar="Importar"
        onConfirmar={importar}
        onCancelar={() => setConfirmar(false)}
      />
    </div>
  );
}
