// Inversión y beneficio (/mas/inversion): lo gastado en licencias y coches, lo
// ingresado (ventas de licencias + ingresos de los coches) y el balance, con el
// beneficio de cada licencia vendida, los ingresos por mes y el desglose por
// ciudad y por empresa.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import '../components/inversion/inversion.css';
import '../components/ingresos/ingresos.css';
import { IconChevronDerecha, IconInfo, Segmentos } from '../components/ui';
import { formatEuros, formatEurosConSigno, formatFecha } from '../lib/formato';
import { nombreMes, nombreMesCorto } from '../lib/ingresos';
import { calcularInversion, type LineaInversion } from '../lib/inversion';
import { useStore } from '../lib/store';

type Vista = 'ciudad' | 'empresa';

function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

/** Clase de color de un balance o beneficio: verde si es positivo, rojo si es negativo. */
function signo(valor: number): string {
  return valor > 0 ? ' inv-mas' : valor < 0 ? ' inv-menos' : '';
}

function Linea({ linea, maximo }: { linea: LineaInversion; maximo: number }) {
  const ancho = (v: number) => `${maximo > 0 ? Math.min(100, Math.max(0, (v / maximo) * 100)) : 0}%`;
  return (
    <li className="inv-linea">
      <div className="inv-linea-cabecera">
        <span className="inv-linea-nombre">{linea.nombre}</span>
        <span className={`inv-linea-total${signo(linea.balance)}`} title="Balance">
          {formatEurosConSigno(linea.balance)}
        </span>
      </div>
      <p className="inv-linea-cuenta">
        {plural(linea.numLicencias, 'licencia', 'licencias')}
        {linea.numVendidas > 0 ? ` (${plural(linea.numVendidas, 'vendida', 'vendidas')})` : ''} ·{' '}
        {plural(linea.numCoches, 'coche', 'coches')}
      </p>
      <div className="inv-barras" aria-hidden="true">
        <div className="inv-barra">
          <span className="inv-barra-gastado" style={{ width: ancho(linea.total) }} />
        </div>
        <div className="inv-barra">
          <span className="inv-barra-ingresado" style={{ width: ancho(linea.ingresado) }} />
        </div>
      </div>
      <dl className="inv-linea-detalle">
        <div>
          <dt>
            <i className="inv-punto inv-punto--gastado" /> Gastado
          </dt>
          <dd>{formatEuros(linea.total)}</dd>
          <dd className="inv-linea-sub">
            Licencias {formatEuros(linea.licencias)}
            <br />
            Coches {formatEuros(linea.coches)}
          </dd>
        </div>
        <div>
          <dt>
            <i className="inv-punto inv-punto--ingresado" /> Ingresado
          </dt>
          <dd>{formatEuros(linea.ingresado)}</dd>
          <dd className="inv-linea-sub">
            Ventas {formatEuros(linea.ventas)}
            <br />
            Coches {formatEuros(linea.ingresosCoches)}
          </dd>
        </div>
      </dl>
    </li>
  );
}

export default function Inversion() {
  const { licencias, coches, empresas, ingresos } = useStore();
  const [vista, setVista] = useState<Vista>('ciudad');
  const inv = useMemo(
    () => calcularInversion(licencias, coches, empresas, ingresos),
    [licencias, coches, empresas, ingresos],
  );
  const lineas = vista === 'ciudad' ? inv.porCiudad : inv.porEmpresa;
  const maximo = Math.max(0, ...lineas.map((l) => Math.max(l.total, l.ingresado)));
  const faltan = inv.licenciasSinCoste > 0 || inv.cochesIncompletos > 0;
  // del mes actual hacia atrás
  const meses = useMemo(() => [...inv.ingresosPorMes].reverse(), [inv.ingresosPorMes]);
  const maximoMes = Math.max(0, ...meses.map((m) => m.total));
  const ingresosEn12 = inv.ingresosCoches - inv.ingresosOtrosMeses;

  return (
    <div className="pagina">
      <section className="inv-total" aria-label="Balance">
        <span className="inv-total-etiqueta">Balance</span>
        <span className={`inv-total-cifra${signo(inv.balance)}`}>{formatEurosConSigno(inv.balance)}</span>
        <span className="inv-total-nota">Ingresado menos gastado</span>
        <div className="inv-total-partes">
          <div>
            <span>
              <i className="inv-punto inv-punto--gastado" /> Gastado
            </span>
            <strong>{formatEuros(inv.total)}</strong>
            <small>
              Licencias {formatEuros(inv.licencias)}
              <br />
              Coches {formatEuros(inv.coches)}
            </small>
          </div>
          <div>
            <span>
              <i className="inv-punto inv-punto--ingresado" /> Ingresado
            </span>
            <strong>{formatEuros(inv.ingresado)}</strong>
            <small>
              Ventas de licencias {formatEuros(inv.ventasLicencias)}
              <br />
              Coches {formatEuros(inv.ingresosCoches)}
            </small>
          </div>
        </div>
        {inv.rentingMensual > 0 ? (
          <p className="inv-total-nota">Renting actual: {formatEuros(inv.rentingMensual)} al mes</p>
        ) : null}
      </section>

      {faltan ? (
        <div className="inv-aviso" role="note">
          <IconInfo size={20} />
          <div>
            <strong>Faltan datos: lo gastado está incompleto</strong>
            <ul>
              {inv.licenciasSinCoste > 0 ? (
                <li>
                  <Link to="/licencias">{plural(inv.licenciasSinCoste, 'licencia', 'licencias')}</Link> sin coste de
                  adquisición
                  {inv.ventasSinCoste > 0
                    ? ` (${inv.ventasSinCoste === 1 ? 'una de ellas vendida' : `${inv.ventasSinCoste} de ellas vendidas`})`
                    : ''}
                  .
                </li>
              ) : null}
              {inv.cochesIncompletos > 0 ? (
                <li>
                  <Link to="/coches">{plural(inv.cochesIncompletos, 'coche', 'coches')}</Link> sin coste, sin tipo
                  (compra o renting) o en renting sin fecha de inicio.
                </li>
              ) : null}
            </ul>
          </div>
        </div>
      ) : null}

      <section className="pila-s" aria-labelledby="inv-titulo-ventas">
        <h2 className="seccion-titulo" id="inv-titulo-ventas">
          Beneficio por venta de licencias
        </h2>
        {inv.ventas.length === 0 ? (
          <p className="tarjeta texto-2">Todavía no se ha vendido ninguna licencia.</p>
        ) : (
          <>
            <div className="inv-resumen">
              <span>
                {plural(inv.ventas.length, 'licencia vendida', 'licencias vendidas')}
                {inv.ventasSinCoste > 0 ? ` · ${inv.ventas.length - inv.ventasSinCoste} con coste conocido` : ''}
              </span>
              <strong className={signo(inv.beneficioVentas).trim()}>{formatEurosConSigno(inv.beneficioVentas)}</strong>
            </div>
            {inv.ventasSinCoste > 0 ? (
              <div className="inv-aviso" role="note">
                <IconInfo size={20} />
                <div>
                  {inv.ventasSinCoste === 1
                    ? 'Hay 1 licencia vendida sin coste de adquisición: su beneficio no se puede calcular y no entra en esta suma.'
                    : `Hay ${inv.ventasSinCoste} licencias vendidas sin coste de adquisición: su beneficio no se puede calcular y no entra en esta suma.`}
                </div>
              </div>
            ) : null}
            <ul className="lista">
              {inv.ventas.map((v) => (
                <li key={v.id}>
                  <Link to={`/licencias/${encodeURIComponent(v.id)}`} className="fila inv-venta">
                    <span className="fila-cuerpo">
                      <span className="inv-venta-cabecera">
                        <span className="inv-venta-ref">{v.referencia}</span>
                        <span className="inv-venta-ciudad">
                          {v.ciudad}
                          {v.fechaVenta ? ` · ${formatFecha(v.fechaVenta)}` : ''}
                        </span>
                      </span>
                      <span className="inv-venta-cifras">
                        <span>Compra {v.coste === null ? 'sin coste' : formatEuros(v.coste)}</span>
                        <span>Venta {formatEuros(v.precioVenta)}</span>
                      </span>
                      <span className="inv-venta-beneficio">
                        Beneficio:{' '}
                        {v.beneficio === null ? (
                          <span className="texto-3">no se puede calcular</span>
                        ) : (
                          <strong className={signo(v.beneficio).trim()}>{formatEurosConSigno(v.beneficio)}</strong>
                        )}
                      </span>
                    </span>
                    <span className="fila-fin">
                      <IconChevronDerecha size={20} aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="pila-s" aria-labelledby="inv-titulo-meses">
        <div className="linea-entre">
          <h2 className="seccion-titulo" id="inv-titulo-meses">
            Ingresos de los coches por mes
          </h2>
          <Link to="/mas/ingresos" className="btn btn-texto btn-s">
            Apuntar
          </Link>
        </div>
        <div className="tarjeta pila">
          {inv.ingresosCoches === 0 ? (
            <p className="texto-2">
              Todavía no hay ingresos apuntados. Se apuntan en «Ingresos del mes» o en la ficha de cada coche.
            </p>
          ) : (
            <>
              <ul className="ing-meses" aria-label="Ingresos de los últimos 12 meses">
                {meses.map((m) => (
                  <li key={m.mes} className={m.total === 0 ? 'ing-meses-vacio' : undefined}>
                    <span className="ing-meses-nombre" title={nombreMes(m.mes)}>
                      {nombreMesCorto(m.mes)}
                    </span>
                    <span className="ing-meses-barra" aria-hidden="true">
                      <span style={{ width: `${maximoMes > 0 ? (m.total / maximoMes) * 100 : 0}%` }} />
                    </span>
                    <span className="ing-meses-cifra">{m.total === 0 ? '—' : formatEuros(m.total)}</span>
                  </li>
                ))}
              </ul>
              <dl className="inv-sumas">
                <div>
                  <dt>Últimos 12 meses</dt>
                  <dd>{formatEuros(ingresosEn12)}</dd>
                </div>
                {inv.ingresosOtrosMeses !== 0 ? (
                  <div>
                    <dt>Otros meses</dt>
                    <dd>{formatEuros(inv.ingresosOtrosMeses)}</dd>
                  </div>
                ) : null}
                <div className="inv-sumas-total">
                  <dt>Total ingresado por los coches</dt>
                  <dd>{formatEuros(inv.ingresosCoches)}</dd>
                </div>
              </dl>
            </>
          )}
        </div>
      </section>

      <section className="pila-s" aria-labelledby="inv-titulo-desglose">
        <h2 className="seccion-titulo" id="inv-titulo-desglose">
          Desglose
        </h2>
        <Segmentos<Vista>
          label="Desglose"
          value={vista}
          onChange={setVista}
          opciones={[
            { valor: 'ciudad', etiqueta: 'Por ciudad' },
            { valor: 'empresa', etiqueta: 'Por empresa' },
          ]}
        />

        {lineas.length > 0 ? (
          <ul className="inv-lineas">
            {lineas.map((l) => (
              <Linea key={l.nombre} linea={l} maximo={maximo} />
            ))}
          </ul>
        ) : (
          <p className="texto-2 texto-s">Aún no hay licencias ni coches.</p>
        )}
      </section>

      <p className="texto-s inv-pie">
        Gastado: las licencias cuentan por su coste de adquisición (también las vendidas) y los coches comprados por su
        precio; el renting cuenta la cuota mensual por los meses pagados desde su fecha de inicio. Ingresado: el precio de
        venta de las licencias vendidas y los ingresos apuntados de cada coche. El coche y sus ingresos suman en la ciudad
        de su licencia actual; los ingresos de coches ya borrados van a «Sin asignar» y «Sin empresa».
      </p>
    </div>
  );
}
