// Ficha de una licencia: estado y progreso, coche asignado, venta, datos,
// historial, edición y borrado.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Badge,
  Boton,
  ConfirmDialog,
  EmptyState,
  IconBorrar,
  IconChevronDerecha,
  IconCoche,
  IconEditar,
  IconEuro,
  IconInfo,
  IconLicencia,
  Switch,
  useToast,
} from '../components/ui';
import { useTitulo } from '../components/layout/contexto';
import { Beneficio, useAccionesLicencia } from '../components/licencias/acciones';
import { FormularioLicencia } from '../components/licencias/FormularioLicencia';
import { Progreso } from '../components/licencias/Progreso';
import '../components/licencias/licencias.css';
import { formatEuros, formatFecha, formatFechaHora, textoOVacio } from '../lib/formato';
import { beneficioVenta, estadoLicencia, fraseHistorial } from '../lib/reglas';
import { useLicencia, useStore } from '../lib/store';

const MAX_HISTORIAL = 8;

export default function LicenciaFicha() {
  const { id } = useParams();
  const licencia = useLicencia(id);
  const { coches, cocheDeLicencia, nombreEmpresa, historialDe, borrarLicencia } = useStore();
  const { acciones, hojas } = useAccionesLicencia();
  const toast = useToast();
  const navigate = useNavigate();
  const [editando, setEditando] = useState(false);
  const [borrando, setBorrando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [todoHistorial, setTodoHistorial] = useState(false);

  useTitulo(licencia ? `Licencia ${licencia.referencia}` : null);

  if (!licencia) {
    return (
      <div className="pagina">
        <EmptyState
          icono={<IconLicencia size={28} />}
          titulo="Esta licencia ya no existe"
          texto="Puede que otro socio la haya borrado."
          accion={
            <Link to="/licencias" className="btn btn-secundario">
              Ver todas las licencias
            </Link>
          }
        />
      </div>
    );
  }

  const coche = cocheDeLicencia(licencia.id);
  const estado = estadoLicencia(licencia, coches);
  const pedida = licencia.estado === 'pedida';
  const vendida = licencia.estado === 'vendida';
  const beneficio = vendida ? beneficioVenta(licencia.precio_venta, licencia.coste) : null;
  const historial = historialDe('licencias', licencia.id);
  const historialVisible = todoHistorial ? historial : historial.slice(0, MAX_HISTORIAL);

  const borrar = async () => {
    if (ocupado) return;
    setOcupado(true);
    const ok = await borrarLicencia(licencia.id);
    setOcupado(false);
    if (ok) {
      toast.ok(`Licencia ${licencia.referencia} borrada`);
      navigate('/licencias', { replace: true });
    } else {
      setBorrando(false);
    }
  };

  return (
    <div className="pagina">
      <section className="tarjeta pila" aria-label="Estado de la licencia">
        <div className="linea-entre" style={{ alignItems: 'flex-start' }}>
          <div className="crece">
            <h2 className="lic-ficha-ref">{licencia.referencia}</h2>
            <p className="texto-2" style={{ overflowWrap: 'anywhere' }}>
              {licencia.ciudad}
              {licencia.empresa_id ? ` · ${nombreEmpresa(licencia.empresa_id)}` : ''}
            </p>
          </div>
          <Badge>{estado}</Badge>
        </div>
        {vendida ? (
          <>
            <dl className="lic-venta" aria-label="Venta de la licencia">
              <div>
                <dt>Compra</dt>
                <dd>{formatEuros(licencia.coste)}</dd>
              </div>
              <div>
                <dt>Venta · {formatFecha(licencia.fecha_venta)}</dt>
                <dd>{formatEuros(licencia.precio_venta)}</dd>
              </div>
              <div className="lic-venta-ancho">
                <dt>Beneficio</dt>
                <dd>
                  {beneficio !== null ? (
                    <Beneficio valor={beneficio} etiqueta={false} />
                  ) : (
                    <span className="texto-3">No se puede calcular: falta el coste de adquisición</span>
                  )}
                </dd>
              </div>
            </dl>
            <p className="texto-s texto-2">
              Esta licencia ya no es vuestra: no cuenta en Inicio ni en el mapa y no se puede asignar a ningún coche.
            </p>
            <div className="lic-ficha-botones">
              <Boton variante="secundario" onClick={() => setEditando(true)}>
                Corregir venta
              </Boton>
              <Boton variante="peligro-suave" onClick={() => acciones.anularVenta(licencia)}>
                Anular venta
              </Boton>
            </div>
          </>
        ) : (
          <Progreso estado={estado} />
        )}
        {pedida ? (
          <>
            {coche ? (
              <p className="lic-nota lic-nota--info">
                <IconInfo size={18} aria-hidden="true" />
                <span>Ya tiene coche asignado. Podrá trabajar cuando la licencia esté concedida.</span>
              </p>
            ) : null}
            <Boton variante="primario" bloque onClick={() => acciones.conceder(licencia)}>
              Marcar como concedida
            </Boton>
          </>
        ) : null}
      </section>

      {vendida ? null : (
      <section className="pila-s" aria-labelledby="lic-titulo-coche">
        <h2 className="seccion-titulo" id="lic-titulo-coche">
          Coche asignado
        </h2>
        <div className="tarjeta pila">
          {coche ? (
            <>
              <Link to={`/coches/${encodeURIComponent(coche.id)}`} className="lic-coche">
                <span className="fila-icono" aria-hidden="true">
                  <IconCoche size={20} />
                </span>
                <span className="fila-cuerpo">
                  <span className="fila-titulo matricula">{coche.matricula}</span>
                  <span className="fila-sub">
                    {[coche.marca_modelo, coche.empresa_id ? nombreEmpresa(coche.empresa_id) : 'Sin empresa']
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <IconChevronDerecha size={20} className="texto-3" aria-hidden="true" />
              </Link>
              {!pedida ? (
                <div className="linea-entre">
                  <span className="negrita">Trabajando</span>
                  <Switch
                    checked={coche.trabajando}
                    onChange={(v) => acciones.trabajando(licencia, v)}
                    ariaLabel={`${coche.matricula} trabajando`}
                  />
                </div>
              ) : null}
              <div className="lic-ficha-botones">
                <Boton variante="secundario" onClick={() => acciones.asignar(licencia)}>
                  Cambiar coche
                </Boton>
                <Boton variante="peligro-suave" onClick={() => acciones.quitar(licencia)}>
                  Quitar coche
                </Boton>
              </div>
            </>
          ) : (
            <>
              <p className="texto-2">Esta licencia no tiene coche.</p>
              <Boton variante={pedida ? 'secundario' : 'primario'} bloque onClick={() => acciones.asignar(licencia)}>
                Asignar coche
              </Boton>
            </>
          )}
        </div>
      </section>
      )}

      {licencia.estado === 'concedida' ? (
        <section className="pila-s" aria-labelledby="lic-titulo-venta">
          <h2 className="seccion-titulo" id="lic-titulo-venta">
            Venta
          </h2>
          <div className="tarjeta pila">
            <p className="texto-2">
              Si vendéis esta licencia, apuntad aquí el precio: el beneficio se suma en «Inversión y beneficio».
            </p>
            <Boton variante="secundario" bloque icono={<IconEuro size={18} />} onClick={() => acciones.vender(licencia)}>
              Vender licencia
            </Boton>
          </div>
        </section>
      ) : null}

      <section className="pila-s" aria-labelledby="lic-titulo-datos">
        <div className="linea-entre">
          <h2 className="seccion-titulo" id="lic-titulo-datos">
            Datos
          </h2>
          <Boton variante="texto" pequeno icono={<IconEditar size={18} />} onClick={() => setEditando(true)}>
            Editar
          </Boton>
        </div>
        <div className="tarjeta">
          <dl className="datos">
            <div className="dato">
              <dt>Referencia</dt>
              <dd>{licencia.referencia}</dd>
            </div>
            <div className="dato">
              <dt>Ciudad</dt>
              <dd>{licencia.ciudad}</dd>
            </div>
            <div className="dato dato--ancho">
              <dt>Empresa</dt>
              <dd>{nombreEmpresa(licencia.empresa_id)}</dd>
            </div>
            <div className="dato">
              <dt>Estado</dt>
              <dd>{pedida ? 'Pedida' : vendida ? 'Vendida' : 'Concedida'}</dd>
            </div>
            <div className="dato">
              <dt>Coste de adquisición</dt>
              <dd>{formatEuros(licencia.coste)}</dd>
            </div>
            {vendida ? (
              <>
                <div className="dato">
                  <dt>Precio de venta</dt>
                  <dd>{formatEuros(licencia.precio_venta)}</dd>
                </div>
                <div className="dato">
                  <dt>Fecha de venta</dt>
                  <dd>{formatFecha(licencia.fecha_venta)}</dd>
                </div>
              </>
            ) : null}
            <div className="dato">
              <dt>Fecha de solicitud</dt>
              <dd>{formatFecha(licencia.fecha_solicitud)}</dd>
            </div>
            <div className="dato">
              <dt>Fecha de concesión</dt>
              <dd>{formatFecha(licencia.fecha_concesion)}</dd>
            </div>
            <div className="dato dato--ancho">
              <dt>Vencimiento del visado</dt>
              <dd>{formatFecha(licencia.vencimiento_visado)}</dd>
            </div>
            <div className="dato dato--ancho">
              <dt>Notas</dt>
              <dd className="lic-notas">{textoOVacio(licencia.notas)}</dd>
            </div>
          </dl>
        </div>
      </section>

      {historial.length > 0 ? (
        <section className="pila-s" aria-labelledby="lic-titulo-historial">
          <h2 className="seccion-titulo" id="lic-titulo-historial">
            Historial
          </h2>
          <div className="tarjeta pila">
            <ul className="lic-historial">
              {historialVisible.map((h) => (
                <li key={h.id}>
                  <div>{fraseHistorial(h)}</div>
                  <div className="texto-3 texto-xs">{formatFechaHora(h.creado_en)}</div>
                </li>
              ))}
            </ul>
            {historial.length > MAX_HISTORIAL && !todoHistorial ? (
              <Boton variante="texto" pequeno onClick={() => setTodoHistorial(true)}>
                Ver todo ({historial.length})
              </Boton>
            ) : null}
          </div>
        </section>
      ) : null}

      <div className="lic-ficha-botones">
        <Boton variante="secundario" icono={<IconEditar size={18} />} onClick={() => setEditando(true)}>
          Editar
        </Boton>
        <Boton variante="peligro-suave" icono={<IconBorrar size={18} />} onClick={() => setBorrando(true)}>
          Borrar licencia
        </Boton>
      </div>

      <FormularioLicencia abierto={editando} licencia={licencia} onCerrar={() => setEditando(false)} />

      <ConfirmDialog
        abierto={borrando}
        titulo={`¿Borrar la licencia ${licencia.referencia}?`}
        mensaje={
          coche ? (
            <>
              Tiene asignado el coche <strong className="matricula">{coche.matricula}</strong>: quedará «Sin asignar»
              {coche.trabajando ? ' y dejará de trabajar' : ''}. Esta acción no se puede deshacer.
            </>
          ) : (
            'Esta acción no se puede deshacer.'
          )
        }
        textoConfirmar="Borrar"
        peligro
        ocupado={ocupado}
        onConfirmar={() => void borrar()}
        onCancelar={() => {
          if (!ocupado) setBorrando(false);
        }}
      />

      {hojas}
    </div>
  );
}
