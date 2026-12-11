// Inversión (/mas/inversion): total gastado en licencias y coches, por ciudad y por empresa.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import '../components/inversion/inversion.css';
import { IconInfo, Segmentos } from '../components/ui';
import { formatEuros } from '../lib/formato';
import { calcularInversion, type LineaInversion } from '../lib/inversion';
import { useStore } from '../lib/store';

type Vista = 'ciudad' | 'empresa';

function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

function Linea({ linea, maximo }: { linea: LineaInversion; maximo: number }) {
  const ancho = (v: number) => `${maximo > 0 ? Math.max(0, (v / maximo) * 100) : 0}%`;
  return (
    <li className="inv-linea">
      <div className="inv-linea-cabecera">
        <span className="inv-linea-nombre">{linea.nombre}</span>
        <span className="inv-linea-total">{formatEuros(linea.total)}</span>
      </div>
      <div className="inv-barra" aria-hidden="true">
        <span className="inv-barra-licencias" style={{ width: ancho(linea.licencias) }} />
        <span className="inv-barra-coches" style={{ width: ancho(linea.coches) }} />
      </div>
      <dl className="inv-linea-detalle">
        <div>
          <dt>
            <i className="inv-punto inv-punto--licencias" /> {plural(linea.numLicencias, 'licencia', 'licencias')}
          </dt>
          <dd>{formatEuros(linea.licencias)}</dd>
        </div>
        <div>
          <dt>
            <i className="inv-punto inv-punto--coches" /> {plural(linea.numCoches, 'coche', 'coches')}
          </dt>
          <dd>{formatEuros(linea.coches)}</dd>
        </div>
      </dl>
    </li>
  );
}

export default function Inversion() {
  const { licencias, coches, empresas } = useStore();
  const [vista, setVista] = useState<Vista>('ciudad');
  const inv = useMemo(() => calcularInversion(licencias, coches, empresas), [licencias, coches, empresas]);
  const lineas = vista === 'ciudad' ? inv.porCiudad : inv.porEmpresa;
  const maximo = Math.max(0, ...lineas.map((l) => l.total));
  const faltan = inv.licenciasSinCoste > 0 || inv.cochesIncompletos > 0;

  return (
    <div className="pagina">
      <section className="inv-total" aria-label="Total invertido">
        <span className="inv-total-etiqueta">Total invertido</span>
        <span className="inv-total-cifra">{formatEuros(inv.total)}</span>
        <div className="inv-total-partes">
          <div>
            <span>
              <i className="inv-punto inv-punto--licencias" /> Licencias
            </span>
            <strong>{formatEuros(inv.licencias)}</strong>
          </div>
          <div>
            <span>
              <i className="inv-punto inv-punto--coches" /> Coches
            </span>
            <strong>{formatEuros(inv.coches)}</strong>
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
            <strong>Faltan datos: el total está incompleto</strong>
            <ul>
              {inv.licenciasSinCoste > 0 ? (
                <li>
                  <Link to="/licencias">{plural(inv.licenciasSinCoste, 'licencia', 'licencias')}</Link> sin coste.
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

      <p className="texto-s inv-pie">
        Las compras cuentan por su precio. El renting cuenta la cuota mensual por los meses pagados desde su fecha de
        inicio. El coche suma en la ciudad de su licencia.
      </p>
    </div>
  );
}
