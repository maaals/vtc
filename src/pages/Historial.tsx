// Historial (/mas/historial): quién cambió qué y cuándo.
import { useMemo, useState } from 'react';
import { ListaHistorial } from '../components/historial/ListaHistorial';
import { EmptyState, FilterChips, IconHistorial, SelectField } from '../components/ui';
import { compararTexto } from '../lib/formato';
import { useStore } from '../lib/store';

type Tipo = '' | 'coches' | 'licencias' | 'ingresos' | 'conductores' | 'empresas';

/** Entradas que se cargan (ver backend: últimas 300). */
const LIMITE = 300;

export default function Historial() {
  const { historial } = useStore();
  const [persona, setPersona] = useState('');
  const [tipo, setTipo] = useState<Tipo>('');

  const personas = useMemo(() => {
    const cuenta = new Map<string, number>();
    for (const h of historial) {
      const n = h.usuario_nombre?.trim() || 'Alguien';
      cuenta.set(n, (cuenta.get(n) ?? 0) + 1);
    }
    return [...cuenta.entries()].sort((a, b) => compararTexto(a[0], b[0]));
  }, [historial]);

  const visibles = historial.filter(
    (h) => (!persona || (h.usuario_nombre?.trim() || 'Alguien') === persona) && (!tipo || h.tabla === tipo),
  );

  if (historial.length === 0) {
    return (
      <div className="pagina">
        <EmptyState
          icono={<IconHistorial size={28} />}
          titulo="Aún no hay cambios"
          texto="Aquí aparecerá cada cambio que hagáis: quién lo hizo, qué cambió y cuándo."
        />
      </div>
    );
  }

  return (
    <div className="pagina">
      <FilterChips
        ariaLabel="Filtrar por persona"
        valor={persona}
        onChange={setPersona}
        opciones={[
          { valor: '', etiqueta: 'Todos', cuenta: historial.length },
          ...personas.map(([n, c]) => ({ valor: n, etiqueta: n, cuenta: c })),
        ]}
      />
      <SelectField<Tipo>
        label="Tipo de cambio"
        value={tipo}
        onChange={setTipo}
        opciones={[
          { valor: '', etiqueta: 'Todos los cambios' },
          { valor: 'coches', etiqueta: 'Coches' },
          { valor: 'licencias', etiqueta: 'Licencias' },
          { valor: 'ingresos', etiqueta: 'Ingresos' },
          { valor: 'conductores', etiqueta: 'Conductores' },
          { valor: 'empresas', etiqueta: 'Empresas' },
        ]}
      />
      {visibles.length > 0 ? (
        <ListaHistorial entradas={visibles} />
      ) : (
        <p className="texto-2 texto-s">Ningún cambio con esos filtros.</p>
      )}
      {historial.length >= LIMITE ? (
        <p className="texto-s" style={{ color: 'var(--color-texto-3)' }}>
          Se muestran los últimos {LIMITE} cambios.
        </p>
      ) : null}
    </div>
  );
}
