// Lista de licencias: filtros por estado visible, ciudad y empresa, búsqueda por
// referencia, resumen por estado y grupos plegables por ciudad.
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Boton, EmptyState, FilterChips, IconChevronAbajo, IconLicencia, SearchInput } from '../components/ui';
import { useAbrirAlta } from '../components/layout/contexto';
import { useAccionesLicencia } from '../components/licencias/acciones';
import { guardarScrollLicencias, scrollLicenciasGuardado } from '../components/licencias/scroll';
import { TarjetaLicencia, tonoDeEstado } from '../components/licencias/TarjetaLicencia';
import '../components/licencias/licencias.css';
import { normalizarBusqueda } from '../lib/formato';
import { ESTADOS_LICENCIA, ciudades, estadoLicencia, ordenLicencias, type EstadoLicenciaVisible } from '../lib/reglas';
import { useStore } from '../lib/store';
import type { Coche, Licencia } from '../lib/types';

type FiltroEstado = 'todas' | EstadoLicenciaVisible;
const SIN_EMPRESA = '_sin';

interface Item {
  licencia: Licencia;
  estado: EstadoLicenciaVisible;
  coche: Coche | undefined;
}

type Cuentas = Record<EstadoLicenciaVisible, number>;

function contar(items: Item[]): Cuentas {
  const c: Cuentas = { Pedida: 0, Concedida: 0, 'Con coche': 0, Trabajando: 0, Vendida: 0 };
  for (const it of items) c[it.estado] += 1;
  return c;
}

/** Etiqueta de cada filtro de estado (en plural, como en la lista de coches). */
const ETIQUETA_FILTRO: Record<EstadoLicenciaVisible, string> = {
  Pedida: 'Pedidas',
  Concedida: 'Concedidas',
  'Con coche': 'Con coche',
  Trabajando: 'Trabajando',
  Vendida: 'Vendidas',
};

const PLURAL: Record<EstadoLicenciaVisible, [string, string]> = {
  Pedida: ['pedida', 'pedidas'],
  Concedida: ['concedida', 'concedidas'],
  'Con coche': ['con coche', 'con coche'],
  Trabajando: ['trabajando', 'trabajando'],
  Vendida: ['vendida', 'vendidas'],
};

function textoCuentas(c: Cuentas): string {
  return ESTADOS_LICENCIA.filter((e) => c[e] > 0)
    .map((e) => `${c[e]} ${PLURAL[e][c[e] === 1 ? 0 : 1]}`)
    .join(' · ');
}

// Grupos abiertos/cerrados a mano: se recuerdan al entrar en una ficha y volver.
const plegadoManual = new Map<string, boolean>();

/** Con más tarjetas que esto y sin filtros, los grupos empiezan plegados. */
const MAX_ABIERTAS = 40;

export default function Licencias() {
  const { licencias, coches, empresas, nombreEmpresa } = useStore();
  const abrirAlta = useAbrirAlta();
  const { acciones, hojas } = useAccionesLicencia();
  const [params, setParams] = useSearchParams();
  const [, repintar] = useState(0);

  const estadoParam = params.get('estado') ?? '';
  const fEstado: FiltroEstado = (ESTADOS_LICENCIA as string[]).includes(estadoParam)
    ? (estadoParam as EstadoLicenciaVisible)
    : 'todas';
  const ciudadParam = params.get('ciudad') ?? '';
  const empresaParam = params.get('empresa') ?? '';
  const busqueda = params.get('q') ?? '';

  // al volver de una ficha, la lista queda donde estaba
  useLayoutEffect(() => {
    const y = scrollLicenciasGuardado();
    if (y > 0) window.scrollTo(0, y);
    const alMover = () => guardarScrollLicencias(window.scrollY);
    window.addEventListener('scroll', alMover, { passive: true });
    return () => window.removeEventListener('scroll', alMover);
  }, []);

  const fijar = (clave: string, valor: string) => {
    const p = new URLSearchParams(params);
    if (valor) p.set(clave, valor);
    else p.delete(clave);
    setParams(p, { replace: true });
  };

  const listaCiudades = useMemo(() => ciudades(licencias), [licencias]);

  // un filtro que ya no existe (ciudad sin licencias, empresa borrada) no debe dejar la
  // lista vacía sin que se vea por qué: se ignora y se quita de la dirección
  const fCiudad = listaCiudades.includes(ciudadParam) ? ciudadParam : '';
  const fEmpresa = empresaParam === SIN_EMPRESA || empresas.some((e) => e.id === empresaParam) ? empresaParam : '';
  useEffect(() => {
    if (fCiudad === ciudadParam && fEmpresa === empresaParam) return;
    const p = new URLSearchParams(params);
    if (fCiudad) p.set('ciudad', fCiudad);
    else p.delete('ciudad');
    if (fEmpresa) p.set('empresa', fEmpresa);
    else p.delete('empresa');
    setParams(p, { replace: true });
  }, [fCiudad, fEmpresa, ciudadParam, empresaParam, params, setParams]);

  const todos = useMemo<Item[]>(() => {
    const porLicencia = new Map<string, Coche>();
    for (const c of coches) if (c.licencia_id) porLicencia.set(c.licencia_id, c);
    return [...licencias].sort(ordenLicencias).map((licencia) => ({
      licencia,
      estado: estadoLicencia(licencia, coches),
      coche: porLicencia.get(licencia.id),
    }));
  }, [licencias, coches]);

  // Todo menos el filtro de estado: así las fichas de estado muestran sus cuentas.
  const base = useMemo(() => {
    const q = normalizarBusqueda(busqueda);
    return todos.filter(({ licencia }) => {
      if (fCiudad && licencia.ciudad !== fCiudad) return false;
      if (fEmpresa === SIN_EMPRESA ? licencia.empresa_id !== null : fEmpresa && licencia.empresa_id !== fEmpresa) return false;
      if (q && !normalizarBusqueda(licencia.referencia).includes(q)) return false;
      return true;
    });
  }, [todos, fCiudad, fEmpresa, busqueda]);

  const cuentas = useMemo(() => contar(base), [base]);
  const visibles = useMemo(() => (fEstado === 'todas' ? base : base.filter((i) => i.estado === fEstado)), [base, fEstado]);

  const grupos = useMemo(() => {
    const mapa = new Map<string, Item[]>();
    for (const it of visibles) {
      const g = mapa.get(it.licencia.ciudad);
      if (g) g.push(it);
      else mapa.set(it.licencia.ciudad, [it]);
    }
    return [...mapa.entries()].map(([ciudad, items]) => ({ ciudad, items, cuentas: contar(items) }));
  }, [visibles]);

  const hayFiltros = fEstado !== 'todas' || !!fCiudad || !!fEmpresa || !!busqueda;
  const abiertoPorDefecto = grupos.length <= 1 || !!busqueda || visibles.length <= MAX_ABIERTAS;
  const estaAbierto = (ciudad: string) => plegadoManual.get(ciudad) ?? abiertoPorDefecto;
  const alternar = (ciudad: string) => {
    plegadoManual.set(ciudad, !estaAbierto(ciudad));
    repintar((n) => n + 1);
  };
  const todosAbiertos = grupos.every((g) => estaAbierto(g.ciudad));
  const alternarTodos = () => {
    for (const g of grupos) plegadoManual.set(g.ciudad, !todosAbiertos);
    repintar((n) => n + 1);
  };

  const limpiar = () => setParams(new URLSearchParams(), { replace: true });

  if (licencias.length === 0) {
    return (
      <div className="pagina">
        <EmptyState
          icono={<IconLicencia size={28} />}
          titulo="Todavía no hay licencias"
          texto="Añade la primera licencia para empezar."
          accion={
            <Boton variante="primario" onClick={abrirAlta}>
              Añadir licencia
            </Boton>
          }
        />
      </div>
    );
  }

  const opcionesEstado: { valor: FiltroEstado; etiqueta: string; cuenta: number }[] = [
    { valor: 'todas', etiqueta: 'Todas', cuenta: base.length },
    ...ESTADOS_LICENCIA.map((e) => ({ valor: e as FiltroEstado, etiqueta: ETIQUETA_FILTRO[e], cuenta: cuentas[e] })),
  ];
  const cuentasVisibles = fEstado === 'todas' ? cuentas : contar(visibles);

  return (
    <>
      <div className="barra-filtros">
        <SearchInput
          value={busqueda}
          onChange={(v) => fijar('q', v)}
          placeholder="Buscar referencia (BIO-03)"
          ariaLabel="Buscar licencia por referencia"
        />
        <FilterChips
          opciones={opcionesEstado}
          valor={fEstado}
          onChange={(v) => fijar('estado', v === 'todas' ? '' : v)}
          ariaLabel="Filtrar por estado"
        />
        <div className="lic-selects">
          <select
            className={fCiudad ? 'campo-control activo' : 'campo-control'}
            aria-label="Filtrar por ciudad"
            value={fCiudad}
            onChange={(e) => fijar('ciudad', e.target.value)}
          >
            <option value="">Todas las ciudades</option>
            {listaCiudades.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            className={fEmpresa ? 'campo-control activo' : 'campo-control'}
            aria-label="Filtrar por empresa"
            value={fEmpresa}
            onChange={(e) => fijar('empresa', e.target.value)}
          >
            <option value="">Todas las empresas</option>
            {empresas.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
              </option>
            ))}
            <option value={SIN_EMPRESA}>Sin empresa</option>
          </select>
        </div>
      </div>

      <div className="pagina" style={{ paddingTop: 'var(--esp-2)' }}>
        <div className="lic-resumen">
          <div className="linea-entre">
            <p className="negrita" aria-live="polite">
              {visibles.length === 1 ? '1 licencia' : `${visibles.length} licencias`}
              {hayFiltros && visibles.length !== licencias.length ? (
                <span className="texto-3" style={{ fontWeight: 400 }}>
                  {' '}
                  de {licencias.length}
                </span>
              ) : null}
            </p>
            {hayFiltros ? (
              <Boton variante="texto" pequeno onClick={limpiar}>
                Quitar filtros
              </Boton>
            ) : grupos.length > 1 ? (
              <Boton variante="texto" pequeno onClick={alternarTodos}>
                {todosAbiertos ? 'Plegar todo' : 'Desplegar todo'}
              </Boton>
            ) : null}
          </div>
          {visibles.length > 0 ? (
            <>
              <div className="lic-barra" aria-hidden="true">
                {ESTADOS_LICENCIA.map((e) =>
                  cuentasVisibles[e] > 0 ? (
                    <span key={e} style={{ flexGrow: cuentasVisibles[e], flexBasis: 0, background: tonoDeEstado(e) }} />
                  ) : null,
                )}
              </div>
              <div className="lic-leyenda">
                {ESTADOS_LICENCIA.filter((e) => e !== 'Vendida' || cuentasVisibles[e] > 0).map((e) => (
                  <span key={e}>
                    <i style={{ background: tonoDeEstado(e) }} aria-hidden="true" />
                    {e} <strong>{cuentasVisibles[e]}</strong>
                  </span>
                ))}
              </div>
            </>
          ) : null}
        </div>

        {visibles.length === 0 ? (
          <EmptyState
            icono={<IconLicencia size={28} />}
            titulo="Ninguna licencia coincide"
            texto="Prueba con otra búsqueda o quita algún filtro."
            accion={
              <Boton variante="secundario" onClick={limpiar}>
                Quitar filtros
              </Boton>
            }
          />
        ) : (
          grupos.map((g) => {
            const abierto = estaAbierto(g.ciudad);
            const idGrupo = `lic-grupo-${normalizarBusqueda(g.ciudad)}`;
            return (
              <section key={g.ciudad} className="lic-grupo" aria-label={g.ciudad}>
                <button
                  type="button"
                  className="lic-grupo-cabecera"
                  aria-expanded={abierto}
                  aria-controls={idGrupo}
                  onClick={() => alternar(g.ciudad)}
                >
                  <span className="crece">
                    <span className="fila-titulo">{g.ciudad}</span>
                    <span className="fila-sub">{textoCuentas(g.cuentas)}</span>
                  </span>
                  <span className="lic-grupo-cuenta">{g.items.length}</span>
                  <IconChevronAbajo size={20} className="lic-grupo-flecha" aria-hidden="true" />
                </button>
                {abierto ? (
                  <ul className="lic-grupo-lista" id={idGrupo}>
                    {g.items.map((it) => (
                      <TarjetaLicencia
                        key={it.licencia.id}
                        licencia={it.licencia}
                        estado={it.estado}
                        coche={it.coche}
                        empresa={it.licencia.empresa_id ? nombreEmpresa(it.licencia.empresa_id) : null}
                        acciones={acciones}
                      />
                    ))}
                  </ul>
                ) : null}
              </section>
            );
          })
        )}
      </div>
      {hojas}
    </>
  );
}
