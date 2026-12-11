// Lista de entradas del historial agrupadas por día: "Javier asignó el 1234 ABC a Bilbao".
import { Link } from 'react-router-dom';
import { agruparPorDia, horaDe } from '../../lib/novedades';
import { useStore } from '../../lib/store';
import type { HistorialEntrada } from '../../lib/types';
import '../inversion/inversion.css';

export function ListaHistorial({ entradas, alNavegar }: { entradas: HistorialEntrada[]; alNavegar?: () => void }) {
  const { cochePorId, licenciaPorId, ingresos } = useStore();

  /** Ficha a la que lleva la entrada, si el coche o la licencia siguen existiendo. */
  const rutaDe = (h: HistorialEntrada): string | null => {
    if (!h.registro_id) return null;
    if (h.tabla === 'coches' && cochePorId(h.registro_id)) return `/coches/${h.registro_id}`;
    if (h.tabla === 'licencias' && licenciaPorId(h.registro_id)) return `/licencias/${h.registro_id}`;
    if (h.tabla === 'ingresos') {
      // un apunte de ingresos lleva a la ficha de su coche (si el apunte y el coche siguen ahí)
      const cocheId = ingresos.find((i) => i.id === h.registro_id)?.coche_id;
      if (cocheId && cochePorId(cocheId)) return `/coches/${cocheId}`;
    }
    return null;
  };

  return (
    <>
      {agruparPorDia(entradas).map((g) => (
        <section key={g.dia}>
          <h2 className="hist-dia">{g.dia}</h2>
          <ul className="lista">
            {g.entradas.map((h) => {
              const nombre = h.usuario_nombre?.trim() || 'Alguien';
              const cuerpo = (
                <>
                  <span className="hist-inicial" aria-hidden="true">
                    {nombre.charAt(0).toUpperCase()}
                  </span>
                  <span className="hist-texto">
                    <strong>{nombre}</strong> {h.descripcion}
                    <span className="hist-hora">{horaDe(h.creado_en)}</span>
                  </span>
                </>
              );
              const ruta = rutaDe(h);
              return (
                <li key={h.id}>
                  {ruta ? (
                    <Link to={ruta} className="hist-fila" onClick={alNavegar}>
                      {cuerpo}
                    </Link>
                  ) : (
                    <div className="hist-fila">{cuerpo}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}
