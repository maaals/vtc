// Piezas pequeñas de la pantalla "Importar y exportar": recuadro de aviso y
// grupo con lista desplegable (para que una vista previa larga no ocupe 20 pantallas).
import { useState, type ReactNode } from 'react';
import { Badge, IconAviso, IconCheck, IconInfo, type Tono } from '../ui';
import type { Incidencia, NotaImportacion } from '../../lib/excel';
import './datos.css';

export function Nota({ tono = 'azul', children }: { tono?: 'azul' | 'ambar' | 'rojo' | 'verde'; children: ReactNode }) {
  const Icono = tono === 'verde' ? IconCheck : tono === 'azul' ? IconInfo : IconAviso;
  return (
    <p className={`imex-nota${tono === 'azul' ? '' : ` imex-nota--${tono}`}`}>
      <Icono size={18} />
      <span>{children}</span>
    </p>
  );
}

export interface GrupoProps<T> {
  titulo: string;
  /** Color de la cifra */
  tono: Tono;
  /** Frase corta bajo el título */
  ayuda?: string;
  elementos: T[];
  pintar: (elemento: T) => ReactNode;
  /** Cuántos se ven sin desplegar (por defecto 4) */
  visibles?: number;
}

/** Título con su cifra y una lista que enseña los primeros elementos y un "Ver todos". */
export function Grupo<T>({ titulo, tono, ayuda, elementos, pintar, visibles = 4 }: GrupoProps<T>) {
  const [abierto, setAbierto] = useState(false);
  if (elementos.length === 0) return null;
  const lista = abierto ? elementos : elementos.slice(0, visibles);
  return (
    <section className="imex-grupo">
      <div className="imex-grupo-cabecera">
        <h3 className="imex-grupo-titulo">{titulo}</h3>
        <Badge tono={tono} sinPunto>
          {elementos.length}
        </Badge>
      </div>
      {ayuda ? <p className="imex-grupo-ayuda">{ayuda}</p> : null}
      <ul className="imex-lista">
        {lista.map((e, i) => (
          <li key={i} className="imex-item">
            {pintar(e)}
          </li>
        ))}
      </ul>
      {elementos.length > visibles ? (
        <button type="button" className="btn btn-texto btn-s imex-ver-mas" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
          {abierto ? 'Ver menos' : `Ver los ${elementos.length}`}
        </button>
      ) : null}
    </section>
  );
}

/** "Coches · fila 5 · 1234 ABC" + mensaje */
export function pintarIncidencia(i: Incidencia): ReactNode {
  return (
    <>
      <span className="imex-item-donde">
        {i.hoja} · fila {i.fila}
        {i.id ? (
          <>
            {' · '}
            <span className={i.hoja === 'Coches' ? 'matricula' : undefined}>{i.id}</span>
          </>
        ) : null}
      </span>
      {i.mensaje}
    </>
  );
}

const TIPO_NOTA: Record<NotaImportacion['tipo'], string> = {
  empresa: 'Empresa',
  conductor: 'Conductor',
  licencia: 'Licencia',
  coche: 'Coche',
};

/** "Coche · 1234 ABC · fila 5" + mensaje */
export function pintarNota(n: NotaImportacion): ReactNode {
  return (
    <>
      <span className="imex-item-donde">
        {TIPO_NOTA[n.tipo]} · <span className={n.tipo === 'coche' ? 'matricula' : undefined}>{n.id}</span>
        {n.fila !== null ? ` · fila ${n.fila}` : ''}
      </span>
      {n.mensaje}
    </>
  );
}
