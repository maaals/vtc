// Hoja inferior para elegir un coche SIN licencia (búsqueda por matrícula).
import { useEffect, useMemo, useState } from 'react';
import { BottomSheet, EmptyState, IconCoche, SearchInput } from '../ui';
import { cochesSinLicencia, ordenCoches } from '../../lib/reglas';
import { normalizarBusqueda } from '../../lib/formato';
import { useStore } from '../../lib/store';
import type { Coche } from '../../lib/types';
import './licencias.css';

export interface SelectorCocheProps {
  abierto: boolean;
  titulo: string;
  /** Texto de ayuda bajo el título (opcional). */
  ayuda?: string;
  ocupado?: boolean;
  onElegir: (coche: Coche) => void;
  onCerrar: () => void;
}

export function SelectorCoche({ abierto, titulo, ayuda, ocupado, onElegir, onCerrar }: SelectorCocheProps) {
  const { coches, nombreEmpresa } = useStore();
  const [busqueda, setBusqueda] = useState('');

  useEffect(() => {
    if (abierto) setBusqueda('');
  }, [abierto]);

  const libres = useMemo(() => [...cochesSinLicencia(coches)].sort(ordenCoches), [coches]);
  const visibles = useMemo(() => {
    const q = normalizarBusqueda(busqueda);
    if (!q) return libres;
    return libres.filter((c) => normalizarBusqueda(c.matricula).includes(q));
  }, [libres, busqueda]);

  return (
    <BottomSheet abierto={abierto} onCerrar={onCerrar} titulo={titulo}>
      <div className="lic-selector">
        {ayuda ? <p className="texto-2 texto-s">{ayuda}</p> : null}
        {libres.length === 0 ? (
          <EmptyState
            icono={<IconCoche size={28} />}
            titulo="No hay coches sin licencia"
            texto="Todos los coches tienen ya una licencia. Quita la licencia a un coche o añade uno nuevo con el botón +."
          />
        ) : (
          <>
            <SearchInput
              value={busqueda}
              onChange={setBusqueda}
              placeholder="Buscar matrícula"
              ariaLabel="Buscar coche por matrícula"
            />
            <p className="texto-3 texto-xs" aria-live="polite">
              {visibles.length === 1 ? '1 coche sin licencia' : `${visibles.length} coches sin licencia`}
            </p>
            {visibles.length === 0 ? (
              <EmptyState titulo="Sin resultados" texto="Ningún coche libre coincide con esa matrícula." />
            ) : (
              <ul className="lista">
                {visibles.map((c) => {
                  const detalle = [c.marca_modelo, c.empresa_id ? nombreEmpresa(c.empresa_id) : 'Sin empresa']
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <li key={c.id}>
                      <button type="button" className="fila" disabled={ocupado} onClick={() => onElegir(c)}>
                        <span className="fila-icono" aria-hidden="true">
                          <IconCoche size={20} />
                        </span>
                        <span className="fila-cuerpo">
                          <span className="fila-titulo matricula">{c.matricula}</span>
                          <span className="fila-sub">{detalle}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>
    </BottomSheet>
  );
}
