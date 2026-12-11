// Hoja de edición completa de un coche.
import { useMemo, useState } from 'react';
import {
  BottomSheet,
  Boton,
  DateField,
  EuroField,
  Field,
  Segmentos,
  SelectField,
  TextAreaField,
  TextField,
  useToast,
} from '../ui';
import { useStore } from '../../lib/store';
import { conductoresLibres, hayErrores, validarCoche, type Errores } from '../../lib/reglas';
import { compararTexto, normalizarMatricula, textoONull } from '../../lib/formato';
import type { Coche, CocheCambios, CocheInput, TipoCoste } from '../../lib/types';
import { InterruptorTrabajando } from './InterruptorTrabajando';
import { SelectorLicencia } from './SelectorLicencia';
import { motivoCortoNoTrabaja } from './acciones';
import './coches.css';

export interface FormularioCocheProps {
  coche: Coche;
  abierto: boolean;
  onCerrar: () => void;
}

type TipoForm = TipoCoste | 'ninguno';

/** Textos que cambian según sea compra o renting. */
export function etiquetasCoste(tipo: TipoCoste | null | undefined): { coste: string; fecha: string } {
  if (tipo === 'renting') return { coste: 'Cuota mensual', fecha: 'Inicio del renting' };
  if (tipo === 'compra') return { coste: 'Precio de compra', fecha: 'Fecha de compra' };
  return { coste: 'Coste', fecha: 'Fecha de inicio' };
}

export function FormularioCoche({ coche, abierto, onCerrar }: FormularioCocheProps) {
  if (!abierto) return null;
  // se monta al abrir: el formulario arranca siempre con los datos actuales
  return <Formulario coche={coche} onCerrar={onCerrar} />;
}

function Formulario({ coche, onCerrar }: { coche: Coche; onCerrar: () => void }) {
  const { coches, empresas, conductores, licenciaPorId, actualizarCoche } = useStore();
  const toast = useToast();

  const [matricula, setMatricula] = useState(coche.matricula);
  const [marcaModelo, setMarcaModelo] = useState(coche.marca_modelo ?? '');
  const [empresaId, setEmpresaId] = useState(coche.empresa_id ?? '');
  const [propietario, setPropietario] = useState(coche.propietario ?? '');
  const [tipo, setTipo] = useState<TipoForm>(coche.tipo_coste ?? 'ninguno');
  const [coste, setCoste] = useState<number | null>(coche.coste);
  const [fechaInicio, setFechaInicio] = useState<string | null>(coche.fecha_inicio);
  const [itv, setItv] = useState<string | null>(coche.vencimiento_itv);
  const [seguro, setSeguro] = useState<string | null>(coche.vencimiento_seguro);
  const [licenciaId, setLicenciaId] = useState<string | null>(coche.licencia_id);
  const [conductorId, setConductorId] = useState(coche.conductor_id ?? '');
  const [trabajando, setTrabajando] = useState(coche.trabajando);
  const [notas, setNotas] = useState(coche.notas ?? '');

  const [errores, setErrores] = useState<Errores<CocheInput>>({});
  const [guardando, setGuardando] = useState(false);
  const [selector, setSelector] = useState(false);

  const licencia = licenciaPorId(licenciaId);
  const puede = licencia?.estado === 'concedida';
  const tipoCoste: TipoCoste | null = tipo === 'ninguno' ? null : tipo;
  const etiquetas = etiquetasCoste(tipoCoste);

  const opcionesEmpresa = useMemo(
    () => [...empresas].sort((a, b) => compararTexto(a.nombre, b.nombre)).map((e) => ({ valor: e.id, etiqueta: e.nombre })),
    [empresas],
  );
  const opcionesConductor = useMemo(
    () =>
      conductoresLibres(conductores, coches, coche.id)
        .slice()
        .sort((a, b) => compararTexto(a.nombre, b.nombre))
        .map((c) => ({ valor: c.id, etiqueta: c.nombre })),
    [conductores, coches, coche.id],
  );

  const valores = (): Required<CocheInput> => ({
    matricula: normalizarMatricula(matricula),
    marca_modelo: textoONull(marcaModelo),
    empresa_id: empresaId || null,
    propietario: textoONull(propietario),
    tipo_coste: tipoCoste,
    coste,
    fecha_inicio: fechaInicio,
    vencimiento_itv: itv,
    vencimiento_seguro: seguro,
    licencia_id: licenciaId,
    conductor_id: conductorId || null,
    trabajando: trabajando && puede,
    notas: textoONull(notas),
  });

  const guardar = async () => {
    if (guardando) return;
    const v = valores();
    const errs = validarCoche(v, coches, coche.id);
    setErrores(errs);
    if (hayErrores(errs)) {
      toast.error(errs.matricula ?? 'Revisa los campos marcados.');
      if (errs.matricula) document.getElementById('coche-matricula')?.focus();
      return;
    }
    // solo se envía lo que ha cambiado (así el historial dice exactamente qué se tocó)
    const cambios: CocheCambios = {};
    const destino = cambios as Record<string, unknown>;
    const antes = coche as unknown as Record<string, unknown>;
    for (const [campo, valor] of Object.entries(v)) {
      if ((antes[campo] ?? null) !== (valor ?? null)) destino[campo] = valor;
    }
    if (Object.keys(cambios).length === 0) {
      onCerrar();
      return;
    }
    setGuardando(true);
    const r = await actualizarCoche(coche.id, cambios);
    setGuardando(false);
    if (r) {
      toast.ok('Cambios guardados');
      onCerrar();
    }
  };

  return (
    <>
      <BottomSheet
        abierto
        onCerrar={onCerrar}
        titulo={`Editar ${coche.matricula}`}
        cerrarAlTocarFuera={false}
        pie={
          <div className="botonera">
            <Boton variante="secundario" onClick={onCerrar} disabled={guardando}>
              Cancelar
            </Boton>
            <Boton variante="primario" type="submit" form="form-coche" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </Boton>
          </div>
        }
      >
        <form
          id="form-coche"
          className="pila"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void guardar();
          }}
        >
          <TextField
            label="Matrícula"
            id="coche-matricula"
            value={matricula}
            onChange={(t) => {
              setMatricula(t.toUpperCase());
              if (errores.matricula) setErrores((e) => ({ ...e, matricula: undefined }));
            }}
            onBlur={() => setMatricula((m) => normalizarMatricula(m))}
            error={errores.matricula}
            placeholder="1234 ABC"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            maxLength={12}
            style={{ fontFamily: 'var(--fuente-mono)', fontWeight: 700, letterSpacing: '0.04em' }}
          />
          <TextField
            label="Marca y modelo"
            value={marcaModelo}
            onChange={setMarcaModelo}
            placeholder="Toyota Corolla"
            opcional
          />
          <SelectField label="Empresa" value={empresaId} onChange={setEmpresaId} opciones={opcionesEmpresa} vacio="Sin empresa" />
          <TextField label="Propietario" value={propietario} onChange={setPropietario} opcional />

          <Segmentos<TipoForm>
            label="Tipo de coste"
            mostrarLabel
            value={tipo}
            onChange={setTipo}
            opciones={[
              { valor: 'ninguno', etiqueta: 'Sin indicar' },
              { valor: 'compra', etiqueta: 'Compra' },
              { valor: 'renting', etiqueta: 'Renting' },
            ]}
          />
          <div className="campos-2">
            <EuroField label={etiquetas.coste} value={coste} onChange={setCoste} error={errores.coste} />
            <DateField label={etiquetas.fecha} value={fechaInicio} onChange={setFechaInicio} />
          </div>
          <div className="campos-2">
            <DateField label="Vencimiento ITV" value={itv} onChange={setItv} />
            <DateField label="Vencimiento seguro" value={seguro} onChange={setSeguro} />
          </div>

          <Field label="Licencia asignada" error={errores.licencia_id}>
            <div className="form-licencia">
              <div className="form-licencia-valor">
                {licencia ? (
                  <>
                    <span className="matricula">{licencia.referencia}</span>
                    <span className="texto-s truncar">
                      {licencia.ciudad} · {licencia.estado === 'concedida' ? 'Concedida' : 'Pedida'}
                    </span>
                  </>
                ) : (
                  <span className="texto-2">Sin licencia (ciudad sin asignar)</span>
                )}
              </div>
              <Boton variante="secundario" pequeno onClick={() => setSelector(true)}>
                {licencia ? 'Cambiar' : 'Asignar'}
              </Boton>
            </div>
          </Field>

          <SelectField
            label="Conductor"
            value={conductorId}
            onChange={setConductorId}
            opciones={opcionesConductor}
            vacio="Sin conductor"
            error={errores.conductor_id}
            ayuda={
              conductores.length === 0
                ? 'Todavía no hay conductores dados de alta.'
                : 'Solo aparecen los conductores que no están en otro coche.'
            }
          />

          <div className="form-trabajando">
            <InterruptorTrabajando
              checked={trabajando && puede}
              onChange={setTrabajando}
              motivo={
                puede
                  ? undefined
                  : licencia
                    ? 'La licencia todavía no está concedida: el coche no puede estar trabajando.'
                    : 'El coche no tiene licencia: no puede estar trabajando.'
              }
              motivoCorto={motivoCortoNoTrabaja(licencia)}
            />
          </div>

          <TextAreaField label="Notas" value={notas} onChange={setNotas} opcional />
        </form>
      </BottomSheet>

      <SelectorLicencia
        abierto={selector}
        onCerrar={() => setSelector(false)}
        matricula={coche.matricula}
        cocheId={coche.id}
        licenciaActualId={licenciaId}
        trabajando={trabajando && puede}
        onElegir={(l) => {
          setLicenciaId(l ? l.id : null);
          if (!l || l.estado !== 'concedida') setTrabajando(false);
          setErrores((e) => ({ ...e, licencia_id: undefined }));
          setSelector(false);
        }}
      />
    </>
  );
}
