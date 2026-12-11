// Matrícula con aspecto de placa.
import './coches.css';

export function Matricula({ texto, grande }: { texto: string; grande?: boolean }) {
  return (
    <span className={`placa${grande ? ' placa--grande' : ''}`}>
      <span className="placa-banda" aria-hidden="true">
        E
      </span>
      <span className="placa-texto">{texto}</span>
    </span>
  );
}
