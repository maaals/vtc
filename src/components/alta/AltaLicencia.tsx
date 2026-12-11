// Alta rápida de una licencia: referencia y ciudad obligatorias.
import { useId, useMemo, useState, type FormEvent } from 'react';
import { hoyISO, normalizarBusqueda } from '../../lib/formato';
import {
  ciudades,
  cochesSinLicencia,
  hayErrores,
  normalizarReferencia,
  siguientesReferencias,
  validarLicencia,
} from '../../lib/reglas';
import { useStore } from '../../lib/store';
import type { EstadoLicencia, Licencia, LicenciaInput } from '../../lib/types';
import {
  Boton,
  DateField,
  EuroField,
  IconAtras,
  Segmentos,
  SelectField,
  TextAreaField,
  TextField,
} from '../ui';
import { Seccion, type AltaHecha } from './Seccion';

export interface AltaLicenciaProps {
  onVolver: () => void;
  onHecho: (hecho: AltaHecha) => void;
}

const PATRON = /^[A-Z]+-\d+$/;

/** Siguiente código libre de la ciudad, solo si sus licencias siguen el patrón XXX-NN. */
function sugerirReferencia(ciudad: string, licencias: Licencia[]): string {
  if (!licencias.some((l) => l.ciudad === ciudad && PATRON.test(l.referencia))) return '';
  return siguientesReferencias(ciudad, 1, licencias)[0] ?? '';
}

export function AltaLicencia({ onVolver, onHecho }: AltaLicenciaProps) {
  const { coches, licencias, empresas, crearLicencia, asignarLicencia, nombreEmpresa } = useStore();
  const idLista = useId();

  const [ciudad, setCiudad] = useState('');
  const [referencia, setReferencia] = useState('');
  const [refTocada, setRefTocada] = useState(false);
  const [estado, setEstado] = useState<EstadoLicencia>('pedida');
  const [empresaId, setEmpresaId] = useState('');
  const [coste, setCoste] = useState<number | null>(null);
  const [fechaSolicitud, setFechaSolicitud] = useState<string | null>(null);
  const [fechaConcesion, setFechaConcesion] = useState<string | null>(null);
  const [visado, setVisado] = useState<string | null>(null);
  const [notas, setNotas] = useState('');
  const [cocheId, setCocheId] = useState('');

  const [masAbierto, setMasAbierto] = useState(false);
  const [cocheAbierto, setCocheAbierto] = useState(false);
  const [intentado, setIntentado] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const listaCiudades = useMemo(() => ciudades(licencias), [licencias]);
  const sinLicencia = useMemo(() => cochesSinLicencia(coches), [coches]);
  const coche = sinLicencia.find((c) => c.id === cocheId);

  /** Si la ciudad ya existe (aunque se escriba sin tilde o en minúsculas) se usa su nombre exacto. */
  const ciudadCanonica = (texto: string): string => {
    const limpio = texto.trim().replace(/\s+/g, ' ');
    const clave = normalizarBusqueda(limpio);
    return listaCiudades.find((c) => normalizarBusqueda(c) === clave) ?? limpio;
  };

  const cambiarCiudad = (texto: string) => {
    setCiudad(texto);
    if (!refTocada) setReferencia(sugerirReferencia(ciudadCanonica(texto), licencias));
  };

  const input: LicenciaInput = {
    referencia: normalizarReferencia(referencia),
    ciudad: ciudadCanonica(ciudad),
    estado,
    empresa_id: empresaId || null,
    coste,
    fecha_solicitud: fechaSolicitud,
    // concedida sin fecha: la de hoy (hora local), como promete la ayuda del campo
    fecha_concesion: estado === 'concedida' ? (fechaConcesion ?? hoyISO()) : null,
    vencimiento_visado: visado,
    notas: notas.trim() || null,
  };
  const errores = validarLicencia(input, licencias);
  const errorReferencia =
    intentado || (errores.referencia?.startsWith('Ya existe') ?? false) ? errores.referencia : undefined;

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (guardando) return;
    setIntentado(true);
    if (hayErrores(errores)) {
      if (errores.coste || errores.fecha_concesion) setMasAbierto(true);
      return;
    }
    setGuardando(true);
    const creada = await crearLicencia(input);
    if (!creada) {
      setGuardando(false);
      return; // el store ya ha avisado del error
    }
    let aviso: string | undefined;
    let asignada = false;
    if (coche) {
      asignada = await asignarLicencia(coche.id, creada.id);
      if (!asignada) {
        aviso = `La licencia se ha guardado, pero no se pudo asignar al coche ${coche.matricula}. Puedes asignarla después desde su ficha.`;
      }
    }
    setGuardando(false);
    // sin aviso flotante: la pantalla final ya confirma (y el aviso taparía sus botones)
    const partes = [creada.ciudad, creada.estado === 'concedida' ? 'Concedida' : 'Pedida'];
    if (asignada && coche) partes.push(`Coche ${coche.matricula}`);
    onHecho({ tipo: 'licencia', id: creada.id, nombre: creada.referencia, detalle: partes.join(' · '), aviso });
  };

  const resumenMas = [empresaId ? nombreEmpresa(empresaId) : '', notas.trim()].filter(Boolean).join(' · ');

  return (
    <form className="alta-form" onSubmit={guardar} noValidate>
      <Boton variante="texto" pequeno className="alta-volver" icono={<IconAtras size={18} />} onClick={onVolver}>
        Volver
      </Boton>

      <TextField
        label="Ciudad"
        value={ciudad}
        onChange={cambiarCiudad}
        onBlur={() => setCiudad((c) => ciudadCanonica(c))}
        list={idLista}
        placeholder="Bilbao"
        error={intentado ? errores.ciudad : undefined}
        autoFocus
        autoCapitalize="words"
        enterKeyHint="next"
      />
      <datalist id={idLista}>
        {listaCiudades.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>

      <div className="alta-referencia">
        <TextField
          label="Referencia"
          value={referencia}
          onChange={(v) => {
            setReferencia(v.toUpperCase());
            setRefTocada(v.trim() !== '');
          }}
          placeholder="BIO-28"
          error={errorReferencia}
          ayuda={!refTocada && referencia ? 'Siguiente código libre de esta ciudad. Puedes cambiarlo.' : undefined}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          maxLength={40}
        />
      </div>

      <Segmentos<EstadoLicencia>
        label="Estado"
        mostrarLabel
        value={estado}
        onChange={setEstado}
        opciones={[
          { valor: 'pedida', etiqueta: 'Pedida' },
          { valor: 'concedida', etiqueta: 'Concedida' },
        ]}
      />

      <Seccion
        titulo="Asignar coche"
        resumen={coche ? coche.matricula : 'Opcional'}
        abierta={cocheAbierto}
        onCambiar={setCocheAbierto}
      >
        {sinLicencia.length === 0 ? (
          <p className="alta-nota">No hay coches sin licencia.</p>
        ) : (
          <>
            <SelectField
              label="Coche sin licencia"
              value={coche ? cocheId : ''}
              onChange={setCocheId}
              opciones={sinLicencia.map((c) => ({
                valor: c.id,
                etiqueta: [c.matricula, c.marca_modelo, c.empresa_id ? nombreEmpresa(c.empresa_id) : null]
                  .filter(Boolean)
                  .join(' · '),
              }))}
              vacio="Sin coche por ahora"
            />
            {coche && estado === 'pedida' ? (
              <p className="alta-nota">El coche no podrá trabajar hasta que la licencia esté concedida.</p>
            ) : null}
          </>
        )}
      </Seccion>

      <Seccion titulo="Más datos" resumen={resumenMas || 'Opcional'} abierta={masAbierto} onCambiar={setMasAbierto}>
        <SelectField
          label="Empresa"
          value={empresaId}
          onChange={setEmpresaId}
          opciones={empresas.map((x) => ({ valor: x.id, etiqueta: x.nombre }))}
          vacio="Sin empresa"
        />
        <EuroField
          label="Coste de adquisición"
          value={coste}
          onChange={setCoste}
          error={intentado ? errores.coste : undefined}
        />
        <DateField label="Fecha de solicitud" value={fechaSolicitud} onChange={setFechaSolicitud} />
        {estado === 'concedida' ? (
          <DateField
            label="Fecha de concesión"
            value={fechaConcesion}
            onChange={setFechaConcesion}
            error={intentado ? errores.fecha_concesion : undefined}
            ayuda="Si la dejas vacía se guarda la fecha de hoy."
          />
        ) : null}
        <DateField label="Vencimiento del visado" value={visado} onChange={setVisado} />
        <TextAreaField label="Notas" value={notas} onChange={setNotas} />
      </Seccion>

      <div className="alta-pie">
        <Boton type="submit" variante="primario" bloque disabled={guardando}>
          {guardando ? 'Guardando…' : 'Guardar licencia'}
        </Boton>
      </div>
    </form>
  );
}
