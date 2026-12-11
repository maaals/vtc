import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ConfirmDialog,
  IconActualizar,
  IconCalendario,
  IconChevronDerecha,
  IconConductor,
  IconEmpresa,
  IconEuro,
  IconHistorial,
  IconImportar,
  IconSalir,
  useToast,
} from '../components/ui';
import { useStore } from '../lib/store';

export default function Mas() {
  const { sesion, empresas, conductores, esDemo, cerrarSesion, reiniciarDemo } = useStore();
  const toast = useToast();
  const [confirmarSalir, setConfirmarSalir] = useState(false);
  const [confirmarReinicio, setConfirmarReinicio] = useState(false);

  return (
    <div className="pagina">
      <ul className="lista">
        <li>
          <Link to="/mas/empresas" className="fila">
            <span className="fila-icono">
              <IconEmpresa size={20} />
            </span>
            <span className="fila-cuerpo">
              <span className="fila-titulo">Empresas</span>
            </span>
            <span className="fila-fin">
              <span className="texto-s">{empresas.length}</span>
              <IconChevronDerecha size={20} />
            </span>
          </Link>
        </li>
        <li>
          <Link to="/mas/conductores" className="fila">
            <span className="fila-icono">
              <IconConductor size={20} />
            </span>
            <span className="fila-cuerpo">
              <span className="fila-titulo">Conductores</span>
            </span>
            <span className="fila-fin">
              <span className="texto-s">{conductores.length}</span>
              <IconChevronDerecha size={20} />
            </span>
          </Link>
        </li>
        <li>
          <Link to="/mas/ingresos" className="fila">
            <span className="fila-icono">
              <IconCalendario size={20} />
            </span>
            <span className="fila-cuerpo">
              <span className="fila-titulo">Ingresos del mes</span>
              <span className="fila-sub">Apuntar lo que ha ingresado cada coche</span>
            </span>
            <span className="fila-fin">
              <IconChevronDerecha size={20} />
            </span>
          </Link>
        </li>
        <li>
          <Link to="/mas/inversion" className="fila">
            <span className="fila-icono">
              <IconEuro size={20} />
            </span>
            <span className="fila-cuerpo">
              <span className="fila-titulo">Inversión y beneficio</span>
              <span className="fila-sub">Gastado, ingresado y balance</span>
            </span>
            <span className="fila-fin">
              <IconChevronDerecha size={20} />
            </span>
          </Link>
        </li>
        <li>
          <Link to="/mas/historial" className="fila">
            <span className="fila-icono">
              <IconHistorial size={20} />
            </span>
            <span className="fila-cuerpo">
              <span className="fila-titulo">Historial</span>
            </span>
            <span className="fila-fin">
              <IconChevronDerecha size={20} />
            </span>
          </Link>
        </li>
        <li>
          <Link to="/mas/datos" className="fila">
            <span className="fila-icono">
              <IconImportar size={20} />
            </span>
            <span className="fila-cuerpo">
              <span className="fila-titulo">Importar y exportar</span>
            </span>
            <span className="fila-fin">
              <IconChevronDerecha size={20} />
            </span>
          </Link>
        </li>
      </ul>

      <ul className="lista">
        {esDemo ? (
          <li>
            <button type="button" className="fila" onClick={() => setConfirmarReinicio(true)}>
              <span className="fila-icono">
                <IconActualizar size={20} />
              </span>
              <span className="fila-cuerpo">
                <span className="fila-titulo">Restaurar datos de ejemplo</span>
                <span className="fila-sub">Solo en modo demo</span>
              </span>
            </button>
          </li>
        ) : null}
        <li>
          <button type="button" className="fila" onClick={() => setConfirmarSalir(true)}>
            <span className="fila-icono" style={{ background: 'var(--color-rojo-suave)', color: 'var(--color-rojo)' }}>
              <IconSalir size={20} />
            </span>
            <span className="fila-cuerpo">
              <span className="fila-titulo" style={{ color: 'var(--color-rojo)' }}>
                Cerrar sesión
              </span>
              <span className="fila-sub">Has entrado como {sesion?.nombre ?? '—'}</span>
            </span>
          </button>
        </li>
      </ul>

      <ConfirmDialog
        abierto={confirmarSalir}
        titulo="¿Cerrar sesión?"
        mensaje="Tendrás que volver a entrar para usar la aplicación."
        textoConfirmar="Cerrar sesión"
        onCancelar={() => setConfirmarSalir(false)}
        onConfirmar={() => {
          setConfirmarSalir(false);
          void cerrarSesion();
        }}
      />
      <ConfirmDialog
        abierto={confirmarReinicio}
        titulo="¿Restaurar los datos de ejemplo?"
        mensaje="Se perderán los cambios que hayas hecho en esta demostración."
        textoConfirmar="Restaurar"
        peligro
        onCancelar={() => setConfirmarReinicio(false)}
        onConfirmar={() => {
          setConfirmarReinicio(false);
          void reiniciarDemo().then(() => toast.ok('Datos de ejemplo restaurados'));
        }}
      />
    </div>
  );
}
