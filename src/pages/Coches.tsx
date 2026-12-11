// Lista de coches: búsqueda, filtros y acciones rápidas en cada tarjeta.
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Boton, EmptyState, FilterChips, IconCoche, SearchInput } from '../components/ui';
import { useAbrirAlta } from '../components/layout/contexto';
import { useStore } from '../lib/store';
import { ciudades, estadoCoche, licenciasEnCartera, ordenCoches, puedeTrabajar, SIN_ASIGNAR } from '../lib/reglas';
import { compararTexto, normalizarBusqueda } from '../lib/formato';
import type { Coche, Licencia } from '../lib/types';
import { TarjetaCoche } from '../components/coches/TarjetaCoche';
import { SelectorLicencia } from '../components/coches/SelectorLicencia';
import { useAccionesCoche } from '../components/coches/acciones';
import {
  FILTROS_VACIOS,
  guardarScrollCoches,
  hayFiltros,
  scrollCochesGuardado,
  SIN_EMPRESA,
  useFiltrosCoches,
  type FiltroEstado,
} from '../components/coches/filtros';
import '../components/coches/coches.css';

export default function Coches() {
  const { coches, licencias, empresas, licenciaPorId, cochePorId, nombreEmpresa, conductorPorId } = useStore();
  const abrirAlta = useAbrirAlta();
  const { cambiarTrabajando, asignar } = useAccionesCoche();
  const [filtros, cambiarFiltros] = useFiltrosCoches();
  const [selectorId, setSelectorId] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  // al volver de una ficha, la lista queda donde estaba
  useLayoutEffect(() => {
    const y = scrollCochesGuardado();
    if (y > 0) window.scrollTo(0, y);
    const alMover = () => guardarScrollCoches(window.scrollY);
    window.addEventListener('scroll', alMover, { passive: true });
    return () => window.removeEventListener('scroll', alMover);
  }, []);

  // opciones de los desplegables
  // (las licencias vendidas no tienen coche: su ciudad no hace falta aquí)
  const opcionesCiudad = useMemo(() => [...ciudades(licenciasEnCartera(licencias)), SIN_ASIGNAR], [licencias]);
  const opcionesEmpresa = useMemo(() => [...empresas].sort((a, b) => compararTexto(a.nombre, b.nombre)), [empresas]);
  const haySinEmpresa = coches.some((c) => !c.empresa_id);

  // un filtro que ya no existe (empresa borrada, ciudad sin licencias) no debe dejar la lista vacía
  const ciudad = opcionesCiudad.includes(filtros.ciudad) ? filtros.ciudad : '';
  const empresa =
    filtros.empresa === SIN_EMPRESA || opcionesEmpresa.some((e) => e.id === filtros.empresa) ? filtros.empresa : '';
  useEffect(() => {
    if (ciudad !== filtros.ciudad || empresa !== filtros.empresa) cambiarFiltros({ ciudad, empresa });
  }, [ciudad, empresa, filtros.ciudad, filtros.empresa, cambiarFiltros]);

  const q = normalizarBusqueda(filtros.busqueda);

  // todo menos el estado (para que los contadores de los chips cuadren con lo demás)
  const base = useMemo(() => {
    return coches
      .filter((c) => {
        if (q && !normalizarBusqueda(c.matricula).includes(q)) return false;
        if (ciudad) {
          const l: Licencia | undefined = licenciaPorId(c.licencia_id);
          if ((l?.ciudad ?? SIN_ASIGNAR) !== ciudad) return false;
        }
        if (empresa === SIN_EMPRESA) {
          if (c.empresa_id) return false;
        } else if (empresa && c.empresa_id !== empresa) return false;
        return true;
      })
      .sort(ordenCoches);
  }, [coches, q, ciudad, empresa, licenciaPorId]);

  const cuenta = useMemo(() => {
    const n = { Trabajando: 0, Parado: 0, 'Sin asignar': 0 };
    for (const c of base) n[estadoCoche(c)] += 1;
    return n;
  }, [base]);

  const visibles = filtros.estado === 'todos' ? base : base.filter((c) => estadoCoche(c) === filtros.estado);

  const onTrabajando = useCallback((coche: Coche, valor: boolean) => void cambiarTrabajando(coche, valor), [cambiarTrabajando]);
  const onLicencia = useCallback((coche: Coche) => setSelectorId(coche.id), []);

  const cocheSelector = cochePorId(selectorId);
  const filtrando = hayFiltros({ ...filtros, ciudad, empresa });

  if (coches.length === 0) {
    return (
      <div className="pagina">
        <EmptyState
          icono={<IconCoche size={28} />}
          titulo="Todavía no hay coches"
          texto="Añade el primero con su matrícula."
          accion={
            <Boton variante="primario" onClick={abrirAlta}>
              Añadir coche
            </Boton>
          }
        />
      </div>
    );
  }

  return (
    <>
      <div className="barra-filtros">
        <SearchInput
          value={filtros.busqueda}
          onChange={(busqueda) => cambiarFiltros({ busqueda })}
          placeholder="Buscar matrícula"
          ariaLabel="Buscar coche por matrícula"
        />
        <div className="coches-selects">
          <select
            className={`coches-select${ciudad ? ' activo' : ''}`}
            aria-label="Filtrar por ciudad"
            value={ciudad}
            onChange={(e) => cambiarFiltros({ ciudad: e.target.value })}
          >
            <option value="">Todas las ciudades</option>
            {opcionesCiudad.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            className={`coches-select${empresa ? ' activo' : ''}`}
            aria-label="Filtrar por empresa"
            value={empresa}
            onChange={(e) => cambiarFiltros({ empresa: e.target.value })}
          >
            <option value="">Todas las empresas</option>
            {opcionesEmpresa.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
              </option>
            ))}
            {haySinEmpresa ? <option value={SIN_EMPRESA}>Sin empresa</option> : null}
          </select>
        </div>
        <FilterChips<FiltroEstado>
          ariaLabel="Filtrar por estado"
          valor={filtros.estado}
          onChange={(estado) => cambiarFiltros({ estado })}
          opciones={[
            { valor: 'todos', etiqueta: 'Todos', cuenta: base.length },
            { valor: 'Trabajando', etiqueta: 'Trabajando', cuenta: cuenta.Trabajando },
            { valor: 'Parado', etiqueta: 'Parados', cuenta: cuenta.Parado },
            { valor: 'Sin asignar', etiqueta: 'Sin asignar', cuenta: cuenta['Sin asignar'] },
          ]}
        />
      </div>

      <div className="pagina coches-pagina">
        <div className="linea-entre coches-resultado">
          <span className="texto-s texto-2" role="status" aria-live="polite">
            {visibles.length === coches.length
              ? `${coches.length} ${coches.length === 1 ? 'coche' : 'coches'}`
              : `${visibles.length} de ${coches.length} coches`}
          </span>
          {filtrando ? (
            <Boton variante="texto" pequeno onClick={() => cambiarFiltros(FILTROS_VACIOS)}>
              Quitar filtros
            </Boton>
          ) : null}
        </div>

        {visibles.length === 0 ? (
          <EmptyState
            icono={<IconCoche size={28} />}
            titulo="Ningún coche coincide"
            texto="Cambia la búsqueda o los filtros."
            accion={
              <Boton variante="secundario" onClick={() => cambiarFiltros(FILTROS_VACIOS)}>
                Quitar filtros
              </Boton>
            }
          />
        ) : (
          <ul className="coches-lista">
            {visibles.map((c) => {
              const comprobacion = puedeTrabajar(c, licencias);
              return (
                <TarjetaCoche
                  key={c.id}
                  coche={c}
                  licencia={licenciaPorId(c.licencia_id)}
                  empresa={nombreEmpresa(c.empresa_id)}
                  conductor={conductorPorId(c.conductor_id)?.nombre ?? '—'}
                  motivo={comprobacion.ok ? undefined : comprobacion.motivo}
                  onTrabajando={onTrabajando}
                  onLicencia={onLicencia}
                />
              );
            })}
          </ul>
        )}
      </div>

      <SelectorLicencia
        abierto={!!cocheSelector}
        onCerrar={() => setSelectorId(null)}
        matricula={cocheSelector?.matricula ?? ''}
        licenciaActualId={cocheSelector?.licencia_id ?? null}
        trabajando={cocheSelector?.trabajando}
        ocupado={ocupado}
        onElegir={(licencia) => {
          if (!cocheSelector || ocupado) return;
          setOcupado(true);
          void asignar(cocheSelector, licencia).then((ok) => {
            setOcupado(false);
            if (ok) setSelectorId(null);
          });
        }}
      />
    </>
  );
}
