// Ficha de un coche: datos, acciones rápidas, ingresos, edición y borrado.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Badge,
  Boton,
  ConfirmDialog,
  EmptyState,
  IconBorrar,
  IconCoche,
  IconEditar,
  IconMapa,
  useToast,
} from '../components/ui';
import { useTitulo } from '../components/layout/contexto';
import { useCoche, useStore } from '../lib/store';
import { estadoCoche, fraseHistorial, puedeTrabajar, SIN_ASIGNAR } from '../lib/reglas';
import { diasHasta, formatEuros, formatFecha, formatFechaHora, textoOVacio } from '../lib/formato';
import { etiquetasCoste, FormularioCoche } from '../components/coches/FormularioCoche';
import { InterruptorTrabajando } from '../components/coches/InterruptorTrabajando';
import { IngresosCoche } from '../components/ingresos/IngresosCoche';
import { ingresosDeCoche, totalIngresos } from '../lib/ingresos';
import { Matricula } from '../components/coches/Matricula';
import { SelectorLicencia } from '../components/coches/SelectorLicencia';
import { motivoCortoNoTrabaja, useAccionesCoche } from '../components/coches/acciones';
import '../components/coches/coches.css';

const HISTORIAL_VISIBLE = 8;

/** Fecha de vencimiento con aviso si está caducada o a punto. */
function Vencimiento({ iso }: { iso: string | null }) {
  const dias = diasHasta(iso);
  return (
    <>
      {formatFecha(iso)}
      {dias !== null && dias < 0 ? (
        <>
          {' '}
          <Badge tono="rojo" pequeno sinPunto>
            Caducado
          </Badge>
        </>
      ) : dias !== null && dias <= 30 ? (
        <>
          {' '}
          <Badge tono="ambar" pequeno sinPunto>
            {dias === 0 ? 'Vence hoy' : dias === 1 ? 'Vence mañana' : `En ${dias} días`}
          </Badge>
        </>
      ) : null}
    </>
  );
}

export default function CocheFicha() {
  const { id } = useParams();
  const coche = useCoche(id);
  const { licencias, ingresos, licenciaDeCoche, nombreEmpresa, conductorPorId, historialDe, borrarCoche } = useStore();
  const { cambiarTrabajando, asignar } = useAccionesCoche();
  const toast = useToast();
  const navigate = useNavigate();

  const [editando, setEditando] = useState(false);
  const [selector, setSelector] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);
  const [borrando, setBorrando] = useState(false);
  const [todoElHistorial, setTodoElHistorial] = useState(false);

  useTitulo(coche?.matricula);

  if (!coche) {
    if (borrando) return null;
    return (
      <div className="pagina">
        <EmptyState
          icono={<IconCoche size={28} />}
          titulo="Este coche ya no existe"
          texto="Puede que otro socio lo haya borrado."
          accion={
            <Link to="/coches" className="btn btn-primario">
              Ver todos los coches
            </Link>
          }
        />
      </div>
    );
  }

  const licencia = licenciaDeCoche(coche);
  const estado = estadoCoche(coche);
  const comprobacion = puedeTrabajar(coche, licencias);
  const conductor = conductorPorId(coche.conductor_id);
  const etiquetas = etiquetasCoste(coche.tipo_coste);
  const historial = historialDe('coches', coche.id);
  const historialVisible = todoElHistorial ? historial : historial.slice(0, HISTORIAL_VISIBLE);
  // al borrar el coche, sus ingresos apuntados no se borran: siguen contando en el balance
  const ingresosDelCoche = ingresosDeCoche(ingresos, coche.id);
  const avisoIngresos =
    ingresosDelCoche.length > 0
      ? ` Sus ingresos apuntados (${formatEuros(totalIngresos(ingresosDelCoche))}) se conservan y siguen contando en «Inversión y beneficio».`
      : '';

  const borrar = async () => {
    setBorrando(true);
    const ok = await borrarCoche(coche.id);
    if (ok) {
      toast.ok(`Coche ${coche.matricula} borrado`);
      navigate('/coches', { replace: true });
    } else {
      setBorrando(false);
      setConfirmarBorrado(false);
    }
  };

  return (
    <div className="pagina">
      <section className="tarjeta ficha-cabecera" aria-label="Estado del coche">
        <div className="ficha-cabecera-arriba">
          <Matricula texto={coche.matricula} grande />
          <Badge>{estado}</Badge>
        </div>
        <div className="ficha-ciudad">
          <IconMapa size={20} aria-hidden="true" />
          {licencia ? (
            <span className="truncar">
              <strong>{licencia.ciudad}</strong> · licencia{' '}
              <Link to={`/licencias/${licencia.id}`} className="matricula">
                {licencia.referencia}
              </Link>
              {licencia.estado !== 'concedida' ? ' (pedida)' : ''}
            </span>
          ) : (
            <span>
              <strong>{SIN_ASIGNAR}</strong> · sin licencia
            </span>
          )}
        </div>
        <div className="ficha-acciones">
          <InterruptorTrabajando
            checked={coche.trabajando}
            onChange={(v) => void cambiarTrabajando(coche, v)}
            motivo={comprobacion.ok ? undefined : comprobacion.motivo}
            motivoCorto={motivoCortoNoTrabaja(licencia)}
          />
          <Boton variante="secundario" pequeno onClick={() => setSelector(true)}>
            {licencia ? 'Cambiar licencia' : 'Asignar licencia'}
          </Boton>
        </div>
      </section>

      <section className="tarjeta" aria-label="Datos del coche">
        <dl className="datos">
          <div className="dato dato--ancho">
            <dt>Marca y modelo</dt>
            <dd>{textoOVacio(coche.marca_modelo)}</dd>
          </div>
          <div className="dato">
            <dt>Empresa</dt>
            <dd>{nombreEmpresa(coche.empresa_id)}</dd>
          </div>
          <div className="dato">
            <dt>Propietario</dt>
            <dd>{textoOVacio(coche.propietario)}</dd>
          </div>
          <div className="dato">
            <dt>Conductor</dt>
            <dd>{textoOVacio(conductor?.nombre)}</dd>
          </div>
          <div className="dato">
            <dt>Tipo de coste</dt>
            <dd>{coche.tipo_coste === 'compra' ? 'Compra' : coche.tipo_coste === 'renting' ? 'Renting' : '—'}</dd>
          </div>
          <div className="dato">
            <dt>{etiquetas.coste}</dt>
            <dd>
              {formatEuros(coche.coste)}
              {coche.tipo_coste === 'renting' && coche.coste !== null ? ' al mes' : ''}
            </dd>
          </div>
          <div className="dato">
            <dt>{etiquetas.fecha}</dt>
            <dd>{formatFecha(coche.fecha_inicio)}</dd>
          </div>
          <div className="dato">
            <dt>Vencimiento ITV</dt>
            <dd>
              <Vencimiento iso={coche.vencimiento_itv} />
            </dd>
          </div>
          <div className="dato">
            <dt>Vencimiento seguro</dt>
            <dd>
              <Vencimiento iso={coche.vencimiento_seguro} />
            </dd>
          </div>
          <div className="dato dato--ancho">
            <dt>Notas</dt>
            <dd className="ficha-notas">{textoOVacio(coche.notas)}</dd>
          </div>
        </dl>
      </section>

      <div className="botonera">
        <Boton variante="peligro-suave" icono={<IconBorrar size={20} />} onClick={() => setConfirmarBorrado(true)}>
          Borrar
        </Boton>
        <Boton variante="primario" icono={<IconEditar size={20} />} onClick={() => setEditando(true)}>
          Editar
        </Boton>
      </div>

      <IngresosCoche coche={coche} />

      {historial.length > 0 ? (
        <section className="pila-s" aria-label="Historial del coche">
          <h2 className="seccion-titulo">Historial</h2>
          <div className="tarjeta">
            <ul className="ficha-historial">
              {historialVisible.map((h) => (
                <li key={h.id}>
                  <span>{fraseHistorial(h)}</span>
                  <span className="texto-xs texto-3">{formatFechaHora(h.creado_en)}</span>
                </li>
              ))}
            </ul>
            {historial.length > HISTORIAL_VISIBLE && !todoElHistorial ? (
              <Boton variante="texto" bloque onClick={() => setTodoElHistorial(true)}>
                Ver todo ({historial.length})
              </Boton>
            ) : null}
          </div>
        </section>
      ) : null}

      <FormularioCoche coche={coche} abierto={editando} onCerrar={() => setEditando(false)} />

      <SelectorLicencia
        abierto={selector}
        onCerrar={() => setSelector(false)}
        matricula={coche.matricula}
        licenciaActualId={coche.licencia_id}
        trabajando={coche.trabajando}
        ocupado={ocupado}
        onElegir={(l) => {
          if (ocupado) return;
          setOcupado(true);
          void asignar(coche, l).then((ok) => {
            setOcupado(false);
            if (ok) setSelector(false);
          });
        }}
      />

      <ConfirmDialog
        abierto={confirmarBorrado}
        titulo={`¿Borrar el coche ${coche.matricula}?`}
        mensaje={
          licencia
            ? `Se borrará el coche y la licencia ${licencia.referencia} (${licencia.ciudad}) quedará libre. No se puede deshacer.${avisoIngresos}`
            : `Se borrará el coche con todos sus datos. No se puede deshacer.${avisoIngresos}`
        }
        textoConfirmar="Borrar coche"
        peligro
        ocupado={borrando}
        onCancelar={() => setConfirmarBorrado(false)}
        onConfirmar={() => void borrar()}
      />
    </div>
  );
}
