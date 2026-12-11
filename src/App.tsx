import { HashRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Layout } from './components/layout/Layout';
import { useStore } from './lib/store';
import Alertas from './pages/Alertas';
import CocheFicha from './pages/CocheFicha';
import Conductores from './pages/Conductores';
import Datos from './pages/Datos';
import Historial from './pages/Historial';
import IngresosMes from './pages/IngresosMes';
import Inversion from './pages/Inversion';
import Coches from './pages/Coches';
import Empresas from './pages/Empresas';
import Inicio from './pages/Inicio';
import LicenciaFicha from './pages/LicenciaFicha';
import Licencias from './pages/Licencias';
import Login from './pages/Login';
import Mas from './pages/Mas';

function Cargando({ texto }: { texto: string }) {
  return (
    <div className="pantalla-centro" role="status" aria-live="polite">
      <div className="pila" style={{ alignItems: 'center' }}>
        <div className="giro" aria-hidden="true" />
        <p className="texto-2">{texto}</p>
      </div>
    </div>
  );
}

/** Solo deja pasar con sesión iniciada; si no, manda a /login. */
function Protegido() {
  const { sesion, cargandoSesion, cargando, listo, errorCarga, refrescar } = useStore();
  const location = useLocation();

  if (cargandoSesion) return <Cargando texto="Abriendo…" />;
  if (!sesion) return <Navigate to="/login" replace state={{ desde: location.pathname }} />;
  if (!listo) {
    if (errorCarga && !cargando) {
      return (
        <div className="pantalla-centro">
          <div className="pila" style={{ alignItems: 'center', maxWidth: 320 }}>
            <p className="negrita">No se han podido cargar los datos</p>
            <p className="texto-2 texto-s">{errorCarga}</p>
            <button type="button" className="btn btn-primario" onClick={() => void refrescar()}>
              Reintentar
            </button>
          </div>
        </div>
      );
    }
    return <Cargando texto="Cargando datos…" />;
  }
  return <Outlet />;
}

export default function App() {
  return (
    <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<Protegido />}>
          <Route element={<Layout />}>
            <Route path="/" element={<Inicio />} />
            <Route path="/coches" element={<Coches />} />
            <Route path="/coches/:id" element={<CocheFicha />} />
            <Route path="/licencias" element={<Licencias />} />
            <Route path="/licencias/:id" element={<LicenciaFicha />} />
            <Route path="/alertas" element={<Alertas />} />
            <Route path="/mas" element={<Mas />} />
            <Route path="/mas/empresas" element={<Empresas />} />
            <Route path="/mas/conductores" element={<Conductores />} />
            <Route path="/mas/ingresos" element={<IngresosMes />} />
            <Route path="/mas/inversion" element={<Inversion />} />
            <Route path="/mas/historial" element={<Historial />} />
            <Route path="/mas/datos" element={<Datos />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
