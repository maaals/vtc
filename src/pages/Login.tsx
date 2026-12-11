import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { IconChevronDerecha, IconConductor, TextField } from '../components/ui';
import { useStore } from '../lib/store';

export default function Login() {
  const { sesion, cargandoSesion, esDemo, usuariosDemo, iniciarSesion } = useStore();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errores, setErrores] = useState<{ email?: string; password?: string }>({});
  const [entrando, setEntrando] = useState(false);

  if (sesion) {
    const desde = (location.state as { desde?: string } | null)?.desde;
    return <Navigate to={desde && desde !== '/login' ? desde : '/'} replace />;
  }

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const err: typeof errores = {};
    if (!email.trim()) err.email = 'Escribe tu correo.';
    if (!password) err.password = 'Escribe tu contraseña.';
    setErrores(err);
    if (Object.keys(err).length > 0 || entrando) return;
    setEntrando(true);
    await iniciarSesion(email, password);
    setEntrando(false);
  };

  const entrarDemo = async (id: string) => {
    if (entrando) return;
    setEntrando(true);
    await iniciarSesion(id, '');
    setEntrando(false);
  };

  return (
    <div className="login">
      <div className="login-caja">
        <div className="login-marca">
          <img src="./icons/icon.svg" alt="" width={52} height={52} />
          <div>
            <h1>VTC</h1>
            <p>Licencias y coches</p>
          </div>
        </div>

        {esDemo ? (
          <section className="tarjeta pila" aria-labelledby="titulo-demo">
            <div className="pila-s">
              <span className="badge badge--ambar badge--sin-punto" style={{ alignSelf: 'flex-start' }}>
                MODO DEMO
              </span>
              <h2 id="titulo-demo" style={{ fontSize: '1.125rem' }}>
                Elige con qué usuario entrar
              </h2>
              <p className="texto-2 texto-s">
                Es una demostración con datos de ejemplo: lo que cambies se guarda solo en este dispositivo.
              </p>
            </div>
            <div className="lista" style={{ boxShadow: 'none' }}>
              {usuariosDemo.map((u) => (
                <button key={u.id} type="button" className="fila" disabled={entrando} onClick={() => void entrarDemo(u.id)}>
                  <span className="fila-icono">
                    <IconConductor size={20} />
                  </span>
                  <span className="fila-cuerpo">
                    <span className="fila-titulo">{u.nombre}</span>
                  </span>
                  <span className="fila-fin">
                    <IconChevronDerecha size={20} />
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <form className="tarjeta pila" onSubmit={(e) => void enviar(e)} noValidate>
            <h2 style={{ fontSize: '1.125rem' }}>Iniciar sesión</h2>
            <TextField
              label="Correo electrónico"
              type="email"
              name="email"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={email}
              onChange={setEmail}
              error={errores.email}
            />
            <TextField
              label="Contraseña"
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={setPassword}
              error={errores.password}
            />
            <button type="submit" className="btn btn-primario btn-bloque" disabled={entrando || cargandoSesion}>
              {entrando ? 'Entrando…' : 'Entrar'}
            </button>
            <p className="texto-3 texto-xs" style={{ textAlign: 'center' }}>
              Acceso solo para socios. Si has olvidado la contraseña, pide que te la restablezcan.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
