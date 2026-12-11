// Alta rápida de un coche: solo la matrícula es obligatoria.
import { useMemo, useState, type FormEvent } from 'react';
import { normalizarMatricula } from '../../lib/formato';
import { conductoresLibres, hayErrores, licenciasLibres, validarCoche } from '../../lib/reglas';
import { useStore } from '../../lib/store';
import type { CocheInput, TipoCoste } from '../../lib/types';
import {
  Boton,
  DateField,
  EuroField,
  IconAtras,
  Segmentos,
  SelectField,
  Switch,
  TextField,
} from '../ui';
import { Seccion, type AltaHecha } from './Seccion';

export interface AltaCocheProps {
  onVolver: () => void;
  onHecho: (hecho: AltaHecha) => void;
}

export function AltaCoche({ onVolver, onHecho }: AltaCocheProps) {
  const { coches, licencias, empresas, conductores, crearCoche } = useStore();

  const [matricula, setMatricula] = useState('');
  const [marca, setMarca] = useState('');
  const [empresaId, setEmpresaId] = useState('');
  const [tipoCoste, setTipoCoste] = useState<TipoCoste | null>(null);
  const [coste, setCoste] = useState<number | null>(null);
  const [fechaInicio, setFechaInicio] = useState<string | null>(null);
  const [itv, setItv] = useState<string | null>(null);
  const [seguro, setSeguro] = useState<string | null>(null);
  const [conductorId, setConductorId] = useState('');
  const [ciudad, setCiudad] = useState('');
  const [licenciaId, setLicenciaId] = useState('');
  const [trabajando, setTrabajando] = useState(false);

  const [masAbierto, setMasAbierto] = useState(false);
  const [licAbierta, setLicAbierta] = useState(false);
  const [intentado, setIntentado] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const libres = useMemo(() => licenciasLibres(licencias, coches), [licencias, coches]);
  const ciudadesLibres = useMemo(() => {
    const cuenta = new Map<string, number>();
    for (const l of libres) cuenta.set(l.ciudad, (cuenta.get(l.ciudad) ?? 0) + 1);
    return [...cuenta.entries()].map(([c, n]) => ({ valor: c, etiqueta: `${c} (${n} ${n === 1 ? 'libre' : 'libres'})` }));
  }, [libres]);
  const deCiudad = useMemo(() => libres.filter((l) => l.ciudad === ciudad), [libres, ciudad]);
  // si otro socio la ocupa mientras tanto, deja de estar elegida
  const licencia = libres.find((l) => l.id === licenciaId);
  const concedida = licencia?.estado === 'concedida';
  const conductores_ = useMemo(() => conductoresLibres(conductores, coches), [conductores, coches]);

  const input: CocheInput = {
    matricula: normalizarMatricula(matricula),
    marca_modelo: marca.trim() || null,
    empresa_id: empresaId || null,
    tipo_coste: tipoCoste,
    coste,
    fecha_inicio: fechaInicio,
    vencimiento_itv: itv,
    vencimiento_seguro: seguro,
    conductor_id: conductorId || null,
    licencia_id: licencia?.id ?? null,
    trabajando: concedida && trabajando,
  };
  const errores = validarCoche(input, coches);
  // el duplicado se avisa en cuanto la matrícula está completa
  const errorMatricula =
    intentado || (errores.matricula?.startsWith('Ya existe') ?? false) ? errores.matricula : undefined;

  const elegirCiudad = (c: string) => {
    setCiudad(c);
    const primera = libres.find((l) => l.ciudad === c);
    setLicenciaId(primera?.id ?? '');
    if (primera?.estado !== 'concedida') setTrabajando(false);
  };

  const elegirLicencia = (id: string) => {
    setLicenciaId(id);
    if (libres.find((l) => l.id === id)?.estado !== 'concedida') setTrabajando(false);
  };

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (guardando) return;
    setIntentado(true);
    if (hayErrores(errores)) {
      if (errores.coste || errores.conductor_id) setMasAbierto(true);
      if (errores.licencia_id) setLicAbierta(true);
      return;
    }
    setGuardando(true);
    // el coche se crea ya con su licencia: una sola operación
    const creado = await crearCoche(input);
    setGuardando(false);
    if (!creado) return; // el store ya ha avisado del error
    // sin aviso flotante: la pantalla final ya confirma (y el aviso taparía sus botones)
    const partes: string[] = [];
    if (licencia) partes.push(`${licencia.ciudad} (${licencia.referencia})`);
    else partes.push('Sin licencia');
    if (creado.trabajando) partes.push('Trabajando');
    onHecho({ tipo: 'coche', id: creado.id, nombre: creado.matricula, detalle: partes.join(' · ') });
  };

  const resumenMas = [marca.trim(), empresas.find((x) => x.id === empresaId)?.nombre].filter(Boolean).join(' · ');

  return (
    <form className="alta-form" onSubmit={guardar} noValidate>
      <Boton variante="texto" pequeno className="alta-volver" icono={<IconAtras size={18} />} onClick={onVolver}>
        Volver
      </Boton>

      <div className="alta-matricula">
        <TextField
          label="Matrícula"
          value={matricula}
          onChange={(v) => setMatricula(v.toUpperCase())}
          onBlur={() => setMatricula((m) => normalizarMatricula(m))}
          placeholder="1234 ABC"
          error={errorMatricula}
          autoFocus
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          maxLength={10}
          enterKeyHint="done"
        />
      </div>

      <Seccion
        titulo="Asignar licencia"
        resumen={licencia ? `${licencia.referencia} · ${licencia.ciudad}` : 'Opcional'}
        abierta={licAbierta}
        onCambiar={setLicAbierta}
      >
        {libres.length === 0 ? (
          <p className="alta-nota">No hay licencias libres: todas tienen ya un coche.</p>
        ) : (
          <>
            <SelectField
              label="Ciudad"
              value={ciudad}
              onChange={elegirCiudad}
              opciones={ciudadesLibres}
              vacio="Sin licencia por ahora"
            />
            {ciudad ? (
              <SelectField
                label="Licencia"
                value={licencia ? licenciaId : ''}
                onChange={elegirLicencia}
                opciones={deCiudad.map((l) => ({
                  valor: l.id,
                  etiqueta: `${l.referencia} · ${l.estado === 'concedida' ? 'Concedida' : 'Pedida'}`,
                }))}
                vacio={licencia ? undefined : 'Elige una licencia'}
                error={errores.licencia_id}
              />
            ) : null}
            {licencia && concedida ? (
              <Switch checked={trabajando} onChange={setTrabajando} label="Ya está trabajando" />
            ) : null}
            {licencia && !concedida ? (
              <p className="alta-nota">
                Esta licencia todavía está pedida: el coche no podrá trabajar hasta que se conceda.
              </p>
            ) : null}
          </>
        )}
      </Seccion>

      <Seccion titulo="Más datos" resumen={resumenMas || 'Opcional'} abierta={masAbierto} onCambiar={setMasAbierto}>
        <TextField label="Marca y modelo" value={marca} onChange={setMarca} placeholder="Toyota Corolla" />
        <SelectField
          label="Empresa"
          value={empresaId}
          onChange={setEmpresaId}
          opciones={empresas.map((x) => ({ valor: x.id, etiqueta: x.nombre }))}
          vacio="Sin empresa"
        />
        <Segmentos<TipoCoste>
          label="Tipo de coste"
          mostrarLabel
          value={tipoCoste}
          onChange={(v) => setTipoCoste((actual) => (actual === v ? null : v))}
          opciones={[
            { valor: 'compra', etiqueta: 'Compra' },
            { valor: 'renting', etiqueta: 'Renting' },
          ]}
        />
        <EuroField label="Coste" value={coste} onChange={setCoste} error={intentado ? errores.coste : undefined} />
        <DateField
          label={tipoCoste === 'renting' ? 'Inicio del renting' : tipoCoste === 'compra' ? 'Fecha de compra' : 'Fecha de inicio'}
          value={fechaInicio}
          onChange={setFechaInicio}
        />
        <DateField label="Vencimiento de la ITV" value={itv} onChange={setItv} />
        <DateField label="Vencimiento del seguro" value={seguro} onChange={setSeguro} />
        {conductores.length > 0 ? (
          <SelectField
            label="Conductor"
            value={conductorId}
            onChange={setConductorId}
            opciones={conductores_.map((x) => ({ valor: x.id, etiqueta: x.nombre }))}
            vacio="Sin conductor"
            error={errores.conductor_id}
            ayuda={conductores_.length === 0 ? 'Todos los conductores están ya en un coche.' : undefined}
          />
        ) : null}
      </Seccion>

      <div className="alta-pie">
        <Boton type="submit" variante="primario" bloque disabled={guardando}>
          {guardando ? 'Guardando…' : 'Guardar coche'}
        </Boton>
      </div>
    </form>
  );
}
