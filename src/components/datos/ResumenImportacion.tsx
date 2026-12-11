// Resumen final de una importación: añadido / omitido / fallido, con los motivos.
import { contar, type PlanImportacion, type ResultadoImportacion } from '../../lib/excel';
import { Grupo, Nota, pintarIncidencia, pintarNota } from './Grupo';
import './datos.css';

export function ResumenImportacion({ plan, resultado }: { plan: PlanImportacion; resultado: ResultadoImportacion }) {
  const anadidos = resultado.coches + resultado.licencias + resultado.empresas + resultado.conductores;
  const noImportadas = plan.omitidas.length + new Set(plan.errores.map((e) => `${e.hoja}-${e.fila}`)).size;
  const extras = [
    resultado.empresas > 0 ? contar(resultado.empresas, 'empresa', 'empresas') : '',
    resultado.conductores > 0 ? contar(resultado.conductores, 'conductor', 'conductores') : '',
  ].filter(Boolean);
  const todoBien = resultado.fallos.length === 0 && !resultado.interrumpida;

  return (
    <>
      {resultado.interrumpida ? (
        <Nota tono="rojo">
          La importación se ha parado tras varios fallos seguidos (¿se ha ido la conexión?). Han quedado{' '}
          {contar(resultado.pendientes, 'registro', 'registros')} sin intentar. Puedes volver a elegir el mismo archivo: lo
          que ya se ha añadido se omitirá.
        </Nota>
      ) : todoBien ? (
        <Nota tono="verde">{anadidos > 0 ? 'Importación terminada.' : 'No se ha añadido nada.'}</Nota>
      ) : (
        <Nota tono="ambar">
          Importación terminada con {contar(resultado.fallos.length, 'fallo', 'fallos')}. Lo demás se ha añadido bien.
        </Nota>
      )}

      <div className="imex-cifras">
        <div className="imex-cifra">
          <span className="imex-cifra-numero">{resultado.coches}</span>
          <span className="imex-cifra-etiqueta">
            {resultado.coches === 1 ? 'coche añadido' : 'coches añadidos'} de {plan.coches.length}
          </span>
        </div>
        <div className="imex-cifra">
          <span className="imex-cifra-numero">{resultado.licencias}</span>
          <span className="imex-cifra-etiqueta">
            {resultado.licencias === 1 ? 'licencia añadida' : 'licencias añadidas'} de {plan.licencias.length}
          </span>
        </div>
      </div>

      {extras.length > 0 || noImportadas > 0 ? (
        <p className="imex-grupo-ayuda">
          {extras.length > 0 ? `También se han creado ${extras.join(' y ')}. ` : ''}
          {noImportadas > 0
            ? `${contar(noImportadas, 'fila del archivo no se ha importado', 'filas del archivo no se han importado')} (ya existían, estaban repetidas o tenían errores).`
            : ''}
        </p>
      ) : null}

      <Grupo
        titulo="No se han podido añadir"
        tono="rojo"
        ayuda="Puedes volver a importar el mismo archivo para reintentarlo: lo que ya se ha añadido se omitirá."
        elementos={resultado.fallos}
        pintar={pintarNota}
        visibles={6}
      />
      <Grupo
        titulo="Añadidos, pero incompletos"
        tono="ambar"
        ayuda="Se han añadido, pero falta lo que se indica. Complétalo a mano desde su ficha."
        elementos={resultado.avisos}
        pintar={pintarNota}
        visibles={6}
      />
      <Grupo titulo="Avisos de la vista previa" tono="ambar" elementos={plan.avisos} pintar={pintarIncidencia} visibles={2} />
      <Grupo titulo="Filas con errores (no importadas)" tono="rojo" elementos={plan.errores} pintar={pintarIncidencia} visibles={2} />
      <Grupo titulo="Filas omitidas" tono="gris" elementos={plan.omitidas} pintar={pintarIncidencia} visibles={2} />
    </>
  );
}
