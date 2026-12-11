// Estructura común tras iniciar sesión: barra superior, contenido, pestañas y botón "+".
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { calcularAlertas } from '../../lib/alertas';
import { useStore } from '../../lib/store';
import { AltaRapida, type EstadoAlta } from '../alta/AltaRapida';
import { Novedades } from '../historial/Novedades';
import {
  BottomSheet,
  Fab,
  IconAlerta,
  IconAtras,
  IconCoche,
  IconInicio,
  IconLicencia,
  IconMas,
} from '../ui';
import { LayoutContexto, type LayoutApi } from './contexto';

interface InfoRuta {
  titulo: string;
  /** Ruta a la que vuelve el botón "atrás" (solo pantallas de detalle). */
  atras?: string;
  fab: boolean;
}

function infoDeRuta(ruta: string): InfoRuta {
  if (ruta === '/') return { titulo: 'Inicio', fab: true };
  if (ruta === '/coches') return { titulo: 'Coches', fab: true };
  if (ruta.startsWith('/coches/')) return { titulo: 'Coche', atras: '/coches', fab: false };
  if (ruta === '/licencias') return { titulo: 'Licencias', fab: true };
  if (ruta.startsWith('/licencias/')) return { titulo: 'Licencia', atras: '/licencias', fab: false };
  if (ruta === '/alertas') return { titulo: 'Alertas', fab: true };
  if (ruta === '/mas') return { titulo: 'Más', fab: true };
  if (ruta === '/mas/empresas') return { titulo: 'Empresas', atras: '/mas', fab: false };
  if (ruta === '/mas/conductores') return { titulo: 'Conductores', atras: '/mas', fab: false };
  if (ruta === '/mas/ingresos') return { titulo: 'Ingresos del mes', atras: '/mas', fab: false };
  if (ruta === '/mas/inversion') return { titulo: 'Inversión y beneficio', atras: '/mas', fab: false };
  if (ruta === '/mas/historial') return { titulo: 'Historial', atras: '/mas', fab: false };
  if (ruta === '/mas/datos') return { titulo: 'Importar y exportar', atras: '/mas', fab: false };
  if (ruta.startsWith('/mas/')) return { titulo: 'Más', atras: '/mas', fab: false };
  return { titulo: 'VTC', fab: true };
}

const ALTA_INICIAL: EstadoAlta = { titulo: 'Añadir', protegido: false };

const PESTANAS = [
  { a: '/', etiqueta: 'Inicio', Icono: IconInicio, fin: true },
  { a: '/coches', etiqueta: 'Coches', Icono: IconCoche, fin: false },
  { a: '/licencias', etiqueta: 'Licencias', Icono: IconLicencia, fin: false },
  { a: '/alertas', etiqueta: 'Alertas', Icono: IconAlerta, fin: false },
  { a: '/mas', etiqueta: 'Más', Icono: IconMas, fin: false },
];

export function Layout() {
  const { esDemo, coches, licencias } = useStore();
  const numAlertas = useMemo(() => calcularAlertas(coches, licencias).length, [coches, licencias]);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [tituloPropio, setTituloPropio] = useState<string | null>(null);
  const [altaAbierta, setAltaAbierta] = useState(false);
  const [estadoAlta, setEstadoAlta] = useState<EstadoAlta>(ALTA_INICIAL);

  const info = infoDeRuta(pathname);

  // al cambiar de pantalla (p. ej. con el botón atrás del móvil) se cierra la hoja
  useEffect(() => {
    setAltaAbierta(false);
  }, [pathname]);

  // cada pantalla empieza arriba (las listas que recuerdan su posición la restauran después,
  // en su propio useEffect, que se ejecuta más tarde que este)
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    if (!altaAbierta) setEstadoAlta(ALTA_INICIAL);
  }, [altaAbierta]);

  const setTitulo = useCallback((t: string | null) => setTituloPropio(t), []);
  const abrirAlta = useCallback(() => setAltaAbierta(true), []);
  const api = useMemo<LayoutApi>(() => ({ setTitulo, abrirAlta }), [setTitulo, abrirAlta]);

  const volver = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate(info.atras ?? '/', { replace: true });
  };

  return (
    <LayoutContexto.Provider value={api}>
      <div className={`app${esDemo ? ' app--demo' : ''}`}>
        <header className="topbar">
          <div className="topbar-interior">
            {info.atras ? (
              <button type="button" className="topbar-boton" onClick={volver} aria-label="Volver">
                <IconAtras />
              </button>
            ) : null}
            <h1 className="topbar-titulo">{tituloPropio ?? info.titulo}</h1>
          </div>
          {esDemo ? (
            <div className="cinta-demo" role="note">
              MODO DEMO · datos de ejemplo
            </div>
          ) : null}
        </header>

        <main className={`contenido${info.fab ? '' : ' contenido--sin-fab'}`}>
          <Outlet />
        </main>

        {info.fab ? <Fab onClick={abrirAlta} ariaLabel="Añadir coche o licencia" /> : null}

        <nav className="tabbar" aria-label="Secciones">
          <div className="tabbar-interior">
            {PESTANAS.map(({ a, etiqueta, Icono, fin }) => (
              <NavLink key={a} to={a} end={fin} className={({ isActive }) => `tab${isActive ? ' activa' : ''}`}>
                <Icono size={24} />
                <span>{etiqueta}</span>
                {a === '/alertas' && numAlertas > 0 ? (
                  <span className="tab-aviso" aria-label={`${numAlertas} alertas`}>
                    {numAlertas > 99 ? '99+' : numAlertas}
                  </span>
                ) : null}
              </NavLink>
            ))}
          </div>
        </nav>

        <BottomSheet
          abierto={altaAbierta}
          onCerrar={() => setAltaAbierta(false)}
          titulo={estadoAlta.titulo}
          cerrarAlTocarFuera={!estadoAlta.protegido}
        >
          <AltaRapida onClose={() => setAltaAbierta(false)} onEstado={setEstadoAlta} />
        </BottomSheet>

        <Novedades />
      </div>
    </LayoutContexto.Provider>
  );
}
