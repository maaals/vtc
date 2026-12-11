// Vista previa de una importación: qué se va a añadir, qué se omite y qué está mal.
// No toca nada: solo pinta el plan calculado en src/lib/excel.ts.
import { Badge } from '../ui';
import { contar, planVacio, type CocheAImportar, type LicenciaAImportar, type PlanImportacion } from '../../lib/excel';
import { Grupo, Nota, pintarIncidencia } from './Grupo';
import './datos.css';

function pintarCoche(c: CocheAImportar) {
  const detalles = [
    c.datos.marca_modelo,
    c.licencia ? `licencia ${c.licencia.referencia}` : 'sin licencia',
    c.trabajando ? 'trabajando' : null,
    c.conductor ? c.conductor.nombre : null,
    c.empresa ? c.empresa.nombre : null,
  ].filter(Boolean);
  return (
    <>
      <span className="imex-item-donde">Fila {c.fila}</span>
      <span className="matricula">{c.datos.matricula}</span>
      {detalles.length > 0 ? ` · ${detalles.join(' · ')}` : ''}
    </>
  );
}

function pintarLicencia(l: LicenciaAImportar) {
  const detalles = [l.datos.ciudad, l.datos.estado, l.empresa ? l.empresa.nombre : null].filter(Boolean);
  return (
    <>
      <span className="imex-item-donde">Fila {l.fila}</span>
      <strong>{l.datos.referencia}</strong> · {detalles.join(' · ')}
    </>
  );
}

const pintarNombre = (nombre: string) => nombre;

export function VistaPrevia({ plan }: { plan: PlanImportacion }) {
  const vacio = planVacio(plan);
  return (
    <>
      {plan.generales.map((mensaje) => (
        <Nota key={mensaje} tono="ambar">
          {mensaje}
        </Nota>
      ))}

      <div className="imex-cifras">
        <div className="imex-cifra">
          <span className="imex-cifra-numero">{plan.coches.length}</span>
          <span className="imex-cifra-etiqueta">{plan.coches.length === 1 ? 'coche nuevo' : 'coches nuevos'}</span>
        </div>
        <div className="imex-cifra">
          <span className="imex-cifra-numero">{plan.licencias.length}</span>
          <span className="imex-cifra-etiqueta">{plan.licencias.length === 1 ? 'licencia nueva' : 'licencias nuevas'}</span>
        </div>
      </div>

      {plan.omitidas.length + plan.errores.length + plan.avisos.length > 0 ? (
        <div className="imex-resumen">
          {plan.errores.length > 0 ? (
            <Badge tono="rojo">{contar(plan.errores.length, 'error', 'errores')}</Badge>
          ) : null}
          {plan.avisos.length > 0 ? <Badge tono="ambar">{contar(plan.avisos.length, 'aviso', 'avisos')}</Badge> : null}
          {plan.omitidas.length > 0 ? (
            <Badge tono="gris">{contar(plan.omitidas.length, 'fila omitida', 'filas omitidas')}</Badge>
          ) : null}
        </div>
      ) : null}

      {vacio ? (
        <Nota tono="ambar">
          No hay nada nuevo que importar en este archivo.
          {plan.filasEjemplo > 0 ? ' Solo tiene la fila de ejemplo de la plantilla, que se ignora.' : ''}
        </Nota>
      ) : plan.filasEjemplo > 0 ? (
        <p className="imex-grupo-ayuda">La fila de ejemplo de la plantilla se ignora.</p>
      ) : null}

      <Grupo
        titulo="Filas con errores"
        tono="rojo"
        ayuda="Estas filas NO se importan. Corrígelas en el Excel y vuelve a elegir el archivo, o impórtalo sin ellas."
        elementos={plan.errores}
        pintar={pintarIncidencia}
      />
      <Grupo
        titulo="Avisos"
        tono="ambar"
        ayuda="Estas filas SÍ se importan, pero con el cambio que se indica."
        elementos={plan.avisos}
        pintar={pintarIncidencia}
      />
      <Grupo
        titulo="Filas omitidas"
        tono="gris"
        ayuda="No se importan porque ya existen en la aplicación o están repetidas en el archivo."
        elementos={plan.omitidas}
        pintar={pintarIncidencia}
      />
      <Grupo
        titulo="Empresas nuevas"
        tono="azul"
        ayuda="No existen todavía en la aplicación: se crean al importar."
        elementos={plan.empresasNuevas}
        pintar={pintarNombre}
      />
      <Grupo
        titulo="Conductores nuevos"
        tono="azul"
        ayuda="No existen todavía en la aplicación: se crean al importar."
        elementos={plan.conductoresNuevos}
        pintar={pintarNombre}
      />
      <Grupo titulo="Licencias que se añaden" tono="verde" elementos={plan.licencias} pintar={pintarLicencia} visibles={3} />
      <Grupo titulo="Coches que se añaden" tono="verde" elementos={plan.coches} pintar={pintarCoche} visibles={3} />
    </>
  );
}
