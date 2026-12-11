// Hoja para elegir una licencia SIN coche (o quitar la actual).
// No guarda nada: avisa con onElegir y quien la abre decide qué hacer.
import { useMemo, useState } from 'react';
import { Badge, BottomSheet, Boton, EmptyState, FilterChips, IconLicencia, SearchInput } from '../ui';
import { useStore } from '../../lib/store';
import { licenciasLibres } from '../../lib/reglas';
import { compararTexto, normalizarBusqueda } from '../../lib/formato';
import type { Licencia } from '../../lib/types';
import './coches.css';

export interface SelectorLicenciaProps {
  abierto: boolean;
  onCerrar: () => void;
  /** Matrícula del coche (para el título) */
  matricula: string;
  /** Licencia que tiene ahora el coche (o la elegida en el formulario) */
  licenciaActualId: string | null;
  /**
   * Coche que se está editando. Su licencia guardada cuenta como libre: así, si en
   * el formulario se cambió o se quitó sin guardar, se puede volver a elegir.
   */
  cocheId?: string;
  /** Si el coche está trabajando se avisa de que parará al quitar/cambiar a una pedida */
  trabajando?: boolean;
  /** Licencia elegida, o null para "Quitar licencia" */
  onElegir: (licencia: Licencia | null) => void;
  ocupado?: boolean;
}

type FiltroEstado = 'todas' | 'concedida' | 'pedida';

export function SelectorLicencia(props: SelectorLicenciaProps) {
  return (
    <BottomSheet
      abierto={props.abierto}
      onCerrar={props.onCerrar}
      titulo={props.licenciaActualId ? `Cambiar licencia · ${props.matricula}` : `Asignar licencia · ${props.matricula}`}
    >
      {/* el contenido se monta al abrir: la búsqueda empieza siempre vacía */}
      <Contenido {...props} />
    </BottomSheet>
  );
}

function Contenido({ licenciaActualId, cocheId, trabajando, onElegir, ocupado }: SelectorLicenciaProps) {
  const { licencias, coches, licenciaPorId, nombreEmpresa } = useStore();
  const [busqueda, setBusqueda] = useState('');
  const [estado, setEstado] = useState<FiltroEstado>('todas');

  const actual = licenciaPorId(licenciaActualId);
  const libres = useMemo(
    () =>
      licenciasLibres(licencias, cocheId ? coches.filter((c) => c.id !== cocheId) : coches).filter(
        (l) => l.id !== licenciaActualId,
      ),
    [licencias, coches, licenciaActualId, cocheId],
  );

  const q = normalizarBusqueda(busqueda);
  const porTexto = useMemo(
    () =>
      q
        ? libres.filter((l) => normalizarBusqueda(`${l.referencia} ${l.ciudad}`).includes(q) || normalizarBusqueda(`${l.ciudad} ${l.referencia}`).includes(q))
        : libres,
    [libres, q],
  );
  const nConcedidas = porTexto.filter((l) => l.estado === 'concedida').length;
  const visibles = estado === 'todas' ? porTexto : porTexto.filter((l) => l.estado === estado);

  // grupos por ciudad: primero las ciudades con licencias concedidas; dentro, concedidas primero
  const grupos = useMemo(() => {
    const mapa = new Map<string, Licencia[]>();
    for (const l of visibles) {
      const g = mapa.get(l.ciudad);
      if (g) g.push(l);
      else mapa.set(l.ciudad, [l]);
    }
    const lista = [...mapa.entries()].map(([ciudad, items]) => {
      items.sort(
        (a, b) =>
          Number(b.estado === 'concedida') - Number(a.estado === 'concedida') || compararTexto(a.referencia, b.referencia),
      );
      return { ciudad, items, concedidas: items.filter((l) => l.estado === 'concedida').length };
    });
    lista.sort((a, b) => Number(b.concedidas > 0) - Number(a.concedidas > 0) || compararTexto(a.ciudad, b.ciudad));
    return lista;
  }, [visibles]);

  return (
    <div className="selector-licencia">
      {actual ? (
        <div className="selector-actual">
          <div className="selector-actual-datos">
            <span className="texto-xs texto-2">Licencia actual</span>
            <span className="linea">
              <span className="matricula">{actual.referencia}</span>
              <span className="truncar">{actual.ciudad}</span>
              <Badge pequeno>{actual.estado === 'concedida' ? 'Concedida' : 'Pedida'}</Badge>
            </span>
            {trabajando ? <span className="texto-xs texto-2">Al quitarla, el coche dejará de trabajar.</span> : null}
          </div>
          <Boton variante="peligro-suave" pequeno disabled={ocupado} onClick={() => onElegir(null)}>
            Quitar licencia
          </Boton>
        </div>
      ) : null}

      <div className="selector-busqueda">
        <SearchInput value={busqueda} onChange={setBusqueda} placeholder="Buscar referencia o ciudad" />
        <FilterChips<FiltroEstado>
          ariaLabel="Filtrar por estado de la licencia"
          valor={estado}
          onChange={setEstado}
          opciones={[
            { valor: 'todas', etiqueta: 'Todas', cuenta: porTexto.length },
            { valor: 'concedida', etiqueta: 'Concedidas', cuenta: nConcedidas },
            { valor: 'pedida', etiqueta: 'Pedidas', cuenta: porTexto.length - nConcedidas },
          ]}
        />
      </div>

      {grupos.length === 0 ? (
        <EmptyState
          icono={<IconLicencia size={28} />}
          titulo={libres.length === 0 ? 'No hay licencias sin coche' : 'Ninguna licencia coincide'}
          texto={
            libres.length === 0
              ? 'Todas las licencias están asignadas. Añade una licencia nueva con el botón +.'
              : 'Prueba con otra referencia o ciudad.'
          }
        />
      ) : (
        grupos.map((g) => (
          <section key={g.ciudad} className="selector-grupo" aria-label={`Licencias de ${g.ciudad}`}>
            <h3 className="seccion-titulo selector-grupo-titulo">
              <span className="truncar">{g.ciudad}</span>
              <span className="texto-3">
                {g.items.length} {g.items.length === 1 ? 'libre' : 'libres'}
              </span>
            </h3>
            <ul className="lista">
              {g.items.map((l) => (
                <li key={l.id}>
                  <button type="button" className="fila" disabled={ocupado} onClick={() => onElegir(l)}>
                    <span className="fila-cuerpo">
                      <span className="fila-titulo matricula">{l.referencia}</span>
                      {l.empresa_id ? <span className="fila-sub">{nombreEmpresa(l.empresa_id)}</span> : null}
                    </span>
                    <span className="fila-fin">
                      <Badge pequeno>{l.estado === 'concedida' ? 'Concedida' : 'Pedida'}</Badge>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
