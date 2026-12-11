// Alertas: ITV, seguros y visados vencidos o que vencen en los próximos 60 días.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import '../components/mapa/mapa.css';
import { Badge, EmptyState, FilterChips, IconAlerta, IconCheck, IconChevronDerecha } from '../components/ui';
import { DIAS_AVISO, calcularAlertas, textoPlazo, type Alerta, type TipoAlerta } from '../lib/alertas';
import { formatFecha } from '../lib/formato';
import { useStore } from '../lib/store';

type Filtro = 'todas' | TipoAlerta;

const NOMBRE_TIPO: Record<TipoAlerta, string> = { ITV: 'ITV', Seguro: 'Seguro', Visado: 'Visado' };

function Grupo({ titulo, alertas }: { titulo: string; alertas: Alerta[] }) {
  if (alertas.length === 0) return null;
  return (
    <section className="pila-s">
      <h2 className="seccion-titulo">
        {titulo} · {alertas.length}
      </h2>
      <ul className="lista">
        {alertas.map((a) => (
          <li key={a.clave}>
            <Link to={a.ruta} className="fila">
              <div className="fila-cuerpo">
                <div className="fila-titulo">
                  {NOMBRE_TIPO[a.tipo]} · {a.titulo}
                </div>
                <div className="fila-sub">
                  {a.vencida ? 'Venció el' : 'Vence el'} {formatFecha(a.fecha)}
                  {a.detalle ? ` · ${a.detalle}` : ''}
                </div>
              </div>
              <div className="fila-fin">
                <Badge tono={a.vencida ? 'rojo' : a.dias <= 15 ? 'ambar' : 'gris'} pequeno sinPunto>
                  {textoPlazo(a.dias)}
                </Badge>
                <IconChevronDerecha size={18} />
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Alertas() {
  const { coches, licencias } = useStore();
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const todas = useMemo(() => calcularAlertas(coches, licencias), [coches, licencias]);
  const cuenta = (t: TipoAlerta) => todas.filter((a) => a.tipo === t).length;
  const visibles = filtro === 'todas' ? todas : todas.filter((a) => a.tipo === filtro);

  const conFecha =
    coches.filter((c) => c.vencimiento_itv || c.vencimiento_seguro).length +
    licencias.filter((l) => l.vencimiento_visado && l.estado !== 'vendida').length;

  if (todas.length === 0) {
    return (
      <div className="pagina">
        <EmptyState
          icono={conFecha > 0 ? <IconCheck size={28} /> : <IconAlerta size={28} />}
          titulo={conFecha > 0 ? 'Todo al día' : 'Sin alertas por ahora'}
          texto={
            conFecha > 0
              ? `No hay ITV, seguros ni visados vencidos o que venzan en los próximos ${DIAS_AVISO} días.`
              : `Cuando rellenes la ITV y el seguro de los coches o el visado de las licencias, aquí verás lo que vence en los próximos ${DIAS_AVISO} días.`
          }
        />
      </div>
    );
  }

  return (
    <div className="pagina">
      <FilterChips<Filtro>
        ariaLabel="Filtrar por tipo de alerta"
        valor={filtro}
        onChange={setFiltro}
        opciones={[
          { valor: 'todas', etiqueta: 'Todas', cuenta: todas.length },
          { valor: 'ITV', etiqueta: 'ITV', cuenta: cuenta('ITV') },
          { valor: 'Seguro', etiqueta: 'Seguros', cuenta: cuenta('Seguro') },
          { valor: 'Visado', etiqueta: 'Visados', cuenta: cuenta('Visado') },
        ]}
      />
      {visibles.length === 0 ? (
        <EmptyState icono={<IconCheck size={28} />} titulo="Nada de este tipo" texto="Prueba con otro filtro." />
      ) : (
        <>
          <Grupo titulo="Vencidas" alertas={visibles.filter((a) => a.vencida)} />
          <Grupo titulo={`Próximos ${DIAS_AVISO} días`} alertas={visibles.filter((a) => !a.vencida)} />
        </>
      )}
    </div>
  );
}
