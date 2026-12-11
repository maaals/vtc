// Conductores (/mas/conductores): lista con su teléfono y su coche, alta, edición y borrado.
import { useMemo, useState } from 'react';
import {
  Badge,
  Boton,
  ConfirmDialog,
  EmptyState,
  IconBorrar,
  IconConductor,
  IconEditar,
  IconPlus,
  IconTelefono,
  SearchInput,
  useToast,
} from '../components/ui';
import { Matricula } from '../components/coches/Matricula';
import { FormularioConductor } from '../components/conductores/FormularioConductor';
import { cifrasTelefono, enlaceTelefono, formatTelefono } from '../components/conductores/telefono';
import { compararTexto, normalizarBusqueda } from '../lib/formato';
import { conductoresLibres, estadoCoche } from '../lib/reglas';
import { useStore } from '../lib/store';
import type { Coche, Conductor } from '../lib/types';
import '../components/conductores/conductores.css';

/** A partir de cuántos conductores se enseña el buscador. */
const MINIMO_PARA_BUSCAR = 6;

/** null = cerrado; 'nuevo' = alta; Conductor = edición */
type Edicion = null | 'nuevo' | Conductor;

function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

export default function Conductores() {
  const { conductores, coches, ciudadDeCoche, borrarConductor } = useStore();
  const toast = useToast();

  const [busqueda, setBusqueda] = useState('');
  const [edicion, setEdicion] = useState<Edicion>(null);
  const [aBorrar, setABorrar] = useState<Conductor | null>(null);
  const [ocupado, setOcupado] = useState(false);

  /** Coche de cada conductor (como mucho uno: coches.conductor_id es único). */
  const cocheDe = useMemo(() => {
    const mapa = new Map<string, Coche>();
    for (const c of coches) if (c.conductor_id) mapa.set(c.conductor_id, c);
    return mapa;
  }, [coches]);

  const ordenados = useMemo(() => [...conductores].sort((a, b) => compararTexto(a.nombre, b.nombre)), [conductores]);

  const visibles = useMemo(() => {
    const q = normalizarBusqueda(busqueda);
    if (!q) return ordenados;
    // si solo se han escrito números se compara cifra a cifra ("600 12" encuentra "600.123.456")
    const qCifras = /^[\d\s+().-]+$/.test(busqueda.trim()) ? cifrasTelefono(busqueda) : '';
    return ordenados.filter(
      (c) =>
        normalizarBusqueda(c.nombre).includes(q) ||
        normalizarBusqueda(c.telefono).includes(q) ||
        (qCifras !== '' && cifrasTelefono(c.telefono).includes(qCifras)),
    );
  }, [ordenados, busqueda]);

  const total = conductores.length;
  const sinCoche = useMemo(() => conductoresLibres(conductores, coches).length, [conductores, coches]);
  const conBuscador = total > MINIMO_PARA_BUSCAR || busqueda.trim() !== '';

  const borrar = async () => {
    if (!aBorrar || ocupado) return;
    setOcupado(true);
    const ok = await borrarConductor(aBorrar.id);
    setOcupado(false);
    if (ok) toast.ok('Conductor borrado');
    setABorrar(null);
  };

  const cocheABorrar = aBorrar ? cocheDe.get(aBorrar.id) : undefined;

  return (
    <>
      {total === 0 ? (
        <div className="pagina">
          <EmptyState
            icono={<IconConductor size={28} />}
            titulo="Todavía no hay conductores"
            texto="Añade a las personas que conducen los coches. A cada una le podrás asignar su coche."
            accion={
              <Boton variante="primario" icono={<IconPlus size={20} />} onClick={() => setEdicion('nuevo')}>
                Añadir conductor
              </Boton>
            }
          />
        </div>
      ) : (
        <>
          {/* pegada bajo la barra superior: "Añadir conductor" siempre a la vista */}
          <div className="barra-filtros">
            <Boton variante="primario" bloque icono={<IconPlus size={20} />} onClick={() => setEdicion('nuevo')}>
              Añadir conductor
            </Boton>
            {conBuscador ? (
              <SearchInput
                value={busqueda}
                onChange={setBusqueda}
                placeholder="Buscar nombre o teléfono"
                ariaLabel="Buscar conductor por nombre o teléfono"
              />
            ) : null}
          </div>

          <div className="pagina conductores-pagina">
            <p className="texto-s texto-2 conductores-resultado" role="status" aria-live="polite">
              {visibles.length === total
                ? `${plural(total, 'conductor', 'conductores')}${sinCoche > 0 ? ` · ${sinCoche} sin coche` : ''}`
                : `${visibles.length} de ${total} conductores`}
            </p>

            {visibles.length === 0 ? (
              <EmptyState
                icono={<IconConductor size={28} />}
                titulo="Ningún conductor coincide"
                texto="Prueba con otro nombre o con otro teléfono."
                accion={
                  <Boton variante="secundario" onClick={() => setBusqueda('')}>
                    Borrar búsqueda
                  </Boton>
                }
              />
            ) : (
              <ul className="lista">
                {visibles.map((conductor) => {
                  const coche = cocheDe.get(conductor.id);
                  const estado = coche ? estadoCoche(coche) : null;
                  const enlace = enlaceTelefono(conductor.telefono);
                  const telefono = formatTelefono(conductor.telefono);
                  return (
                    <li key={conductor.id} className="fila conductores-fila">
                      <div className="fila-cuerpo conductores-cuerpo">
                        <span className="fila-titulo conductores-nombre">{conductor.nombre}</span>
                        {enlace ? (
                          <a
                            className="conductores-telefono"
                            href={enlace}
                            aria-label={`Llamar a ${conductor.nombre}, ${telefono}`}
                          >
                            <IconTelefono size={16} />
                            <span>{telefono}</span>
                          </a>
                        ) : (
                          <span className="conductores-sin-telefono">{telefono || 'Sin teléfono'}</span>
                        )}
                      </div>
                      <span className="conductores-acciones">
                        <button
                          type="button"
                          className="btn btn-icono"
                          aria-label={`Editar a ${conductor.nombre}`}
                          onClick={() => setEdicion(conductor)}
                        >
                          <IconEditar size={20} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-icono"
                          aria-label={`Borrar a ${conductor.nombre}`}
                          onClick={() => setABorrar(conductor)}
                        >
                          <IconBorrar size={20} />
                        </button>
                      </span>
                      <div className="conductores-coche">
                        {coche && estado ? (
                          <>
                            <span className="solo-lectores">Coche: </span>
                            <Matricula texto={coche.matricula} />
                            {/* sin licencia no hay ciudad: lo dice la etiqueta "Sin asignar" */}
                            {estado !== 'Sin asignar' ? (
                              <span className="conductores-ciudad">{ciudadDeCoche(coche)}</span>
                            ) : null}
                            <Badge pequeno>{estado}</Badge>
                          </>
                        ) : (
                          <span className="conductores-sin-coche">Sin coche</span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}

      {/* onCreado: el recién añadido tiene que verse aunque hubiera una búsqueda escrita */}
      <FormularioConductor
        abierto={edicion !== null}
        conductor={edicion === 'nuevo' ? null : edicion}
        onCerrar={() => setEdicion(null)}
        onCreado={() => setBusqueda('')}
      />

      <ConfirmDialog
        abierto={aBorrar !== null}
        titulo={aBorrar ? `¿Borrar a ${aBorrar.nombre}?` : ''}
        mensaje={
          cocheABorrar ? (
            <>
              Su coche, el <strong className="matricula">{cocheABorrar.matricula}</strong>, no se borra: se quedará sin
              conductor y podrás asignarle otro después. Esta acción no se puede deshacer.
            </>
          ) : (
            'No tiene ningún coche asignado. Esta acción no se puede deshacer.'
          )
        }
        textoConfirmar="Borrar"
        peligro
        ocupado={ocupado}
        onConfirmar={borrar}
        onCancelar={() => (ocupado ? undefined : setABorrar(null))}
      />
    </>
  );
}
