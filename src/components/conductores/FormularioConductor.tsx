// Hoja para añadir o editar un conductor: nombre, teléfono y coche asignado.
// La asignación vive en el coche (coches.conductor_id, único): para cambiarle el
// coche a un conductor primero se le quita el que tenía y después se le pone el nuevo.
import { useMemo, useState } from 'react';
import { BottomSheet, Boton, IconAviso, SelectField, TextField, useToast, type Opcion } from '../ui';
import { normalizarBusqueda } from '../../lib/formato';
import { ordenCoches } from '../../lib/reglas';
import { useStore } from '../../lib/store';
import type { Conductor, ConductorCambios } from '../../lib/types';
import { limpiarTelefono, validarTelefono } from './telefono';
import './conductores.css';

export interface FormularioConductorProps {
  abierto: boolean;
  /** null = alta; un conductor = edición */
  conductor: Conductor | null;
  onCerrar: () => void;
  /** Se llama cuando se ha dado de alta un conductor (aunque luego falle la asignación del coche). */
  onCreado?: (conductor: Conductor) => void;
}

const ID_FORM = 'form-conductor';
const ID_NOMBRE = 'conductor-nombre';
const ID_TELEFONO = 'conductor-telefono';

export function FormularioConductor({ abierto, conductor, onCerrar, onCreado }: FormularioConductorProps) {
  if (!abierto) return null;
  // se monta al abrir: el formulario arranca siempre con los datos actuales
  return <Formulario key={conductor?.id ?? 'nuevo'} inicial={conductor} onCerrar={onCerrar} onCreado={onCreado} />;
}

interface FormularioProps {
  inicial: Conductor | null;
  onCerrar: () => void;
  onCreado?: (conductor: Conductor) => void;
}

function Formulario({ inicial, onCerrar, onCreado }: FormularioProps) {
  const { conductores, coches, ciudadDeCoche, nombreConductor, crearConductor, actualizarConductor, actualizarCoche } =
    useStore();
  const toast = useToast();

  // En un alta, si el conductor se crea pero falla la asignación del coche, la hoja
  // sigue abierta editando al conductor recién creado (así no se crea dos veces).
  const [actual, setActual] = useState<Conductor | null>(inicial);
  const [nombre, setNombre] = useState(inicial?.nombre ?? '');
  const [telefono, setTelefono] = useState(inicial?.telefono ?? '');
  const [cocheId, setCocheId] = useState(() =>
    inicial ? (coches.find((c) => c.conductor_id === inicial.id)?.id ?? '') : '',
  );
  const [intentado, setIntentado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);

  const idActual = actual?.id ?? null;
  const creadoAqui = !inicial && actual !== null;

  /** Coche que tiene ahora mismo el conductor (según los datos cargados). */
  const cocheActual = idActual ? coches.find((c) => c.conductor_id === idActual) : undefined;
  /** Coche elegido en el desplegable (si lo han borrado mientras tanto cuenta como "Sin coche"). */
  const elegido = cocheId ? coches.find((c) => c.id === cocheId) : undefined;
  const idElegido = elegido?.id ?? '';

  // coches sin conductor + el suyo (+ el elegido, por si otro socio se lo acaba de dar a otro)
  const opciones = useMemo<Opcion[]>(
    () =>
      coches
        .filter((c) => !c.conductor_id || c.conductor_id === idActual || c.id === idElegido)
        .sort(ordenCoches)
        .map((c) => {
          const deOtro = !!c.conductor_id && c.conductor_id !== idActual;
          const ciudad = c.licencia_id ? ciudadDeCoche(c) : 'sin licencia';
          return {
            valor: c.id,
            etiqueta: `${c.matricula} · ${ciudad}${deOtro ? ' (ya tiene conductor)' : ''}`,
            disabled: deOtro,
          };
        }),
    [coches, idActual, idElegido, ciudadDeCoche],
  );

  // ---- validación
  const limpio = nombre.trim().replace(/\s+/g, ' ');
  const tel = limpiarTelefono(telefono);
  const telAntes = limpiarTelefono(actual?.telefono);
  const errorNombre = !limpio && intentado ? 'Escribe el nombre del conductor.' : undefined;
  // un teléfono que ya estaba guardado y no se toca no impide guardar lo demás
  const telefonoMal = tel !== telAntes ? validarTelefono(tel) : undefined;
  const errorTelefono = intentado ? telefonoMal : undefined;
  const errorCoche =
    elegido?.conductor_id && elegido.conductor_id !== idActual
      ? `El ${elegido.matricula} ya tiene conductor (${nombreConductor(elegido.conductor_id)}). Elige otro coche.`
      : undefined;

  /** Otro conductor con el mismo nombre: se avisa, pero se deja guardar. */
  const tocayo = limpio
    ? conductores.find((c) => c.id !== idActual && normalizarBusqueda(c.nombre) === normalizarBusqueda(limpio))
    : undefined;

  const sucio =
    limpio !== (actual?.nombre ?? '') || tel !== telAntes || idElegido !== (cocheActual?.id ?? '');

  const ayudaCoche =
    coches.length === 0
      ? 'Todavía no hay coches dados de alta.'
      : cocheActual && idElegido !== cocheActual.id
        ? `El ${cocheActual.matricula} se quedará sin conductor.`
        : opciones.length === 0
          ? 'Todos los coches tienen ya conductor.'
          : 'Solo aparecen los coches que no tienen conductor.';

  const cerrar = () => {
    if (!ocupado) onCerrar();
  };

  /**
   * Guarda paso a paso. Devuelve el aviso de "hecho" ('' = no había nada que guardar)
   * o null si algo falló (el store ya ha enseñado el motivo; aquí se explica cómo ha quedado).
   */
  const ejecutar = async (): Promise<string | null> => {
    let c = actual;
    let hecho = '';
    let datosGuardados = false;

    // 1) el conductor
    if (!c) {
      c = await crearConductor({ nombre: limpio, telefono: tel });
      if (!c) return null;
      onCreado?.(c);
      hecho = 'Conductor añadido';
    } else {
      const cambios: ConductorCambios = {};
      if (c.nombre !== limpio) cambios.nombre = limpio;
      if (tel !== telAntes) cambios.telefono = tel;
      if (Object.keys(cambios).length > 0) {
        const r = await actualizarConductor(c.id, cambios);
        if (!r) return null;
        c = r;
        setActual(r);
        datosGuardados = true;
        hecho = 'Cambios guardados';
      }
    }

    // 2) su coche
    const anterior = cocheActual;
    const nuevo = elegido;
    if ((anterior?.id ?? '') === (nuevo?.id ?? '')) return hecho;

    const inicio = datosGuardados ? 'El nombre y el teléfono se han guardado, pero no' : 'No';
    if (anterior) {
      const r = await actualizarCoche(anterior.id, { conductor_id: null });
      if (!r) {
        setFallo(`${inicio} se ha podido cambiar el coche: sigue con el ${anterior.matricula}. Inténtalo otra vez.`);
        return null;
      }
    }
    if (nuevo) {
      const r = await actualizarCoche(nuevo.id, { conductor_id: c.id });
      if (!r) {
        if (!actual) {
          // alta: el conductor ya existe; a partir de ahora la hoja lo edita
          setActual(c);
          setFallo(
            `${c.nombre} ya está añadido, pero no se ha podido asignarle el coche ${nuevo.matricula}. ` +
              'Pulsa Guardar para intentarlo otra vez o elige otro coche.',
          );
        } else if (!anterior) {
          setFallo(`${inicio} se ha podido asignarle el coche ${nuevo.matricula}. Inténtalo otra vez o elige otro coche.`);
        } else if (await actualizarCoche(anterior.id, { conductor_id: c.id })) {
          // se le devuelve el coche que tenía para no dejarlo a medias
          setFallo(
            `${inicio} se ha podido asignarle el coche ${nuevo.matricula}: sigue con el ${anterior.matricula}. ` +
              'Inténtalo otra vez o elige otro coche.',
          );
        } else {
          setFallo(
            `${inicio} se ha podido asignarle el coche ${nuevo.matricula} y ahora está sin coche ` +
              `(antes tenía el ${anterior.matricula}). Pulsa Guardar para intentarlo otra vez.`,
          );
        }
        return null;
      }
    }

    if (!actual) return nuevo ? `Conductor añadido con el coche ${nuevo.matricula}` : hecho;
    return 'Cambios guardados';
  };

  const guardar = async () => {
    if (ocupado) return;
    setIntentado(true);
    if (!limpio) {
      document.getElementById(ID_NOMBRE)?.focus();
      return;
    }
    if (telefonoMal) {
      document.getElementById(ID_TELEFONO)?.focus();
      return;
    }
    if (errorCoche) return;
    setFallo(null);
    setOcupado(true);
    const hecho = await ejecutar();
    setOcupado(false);
    if (hecho === null) return;
    if (hecho) toast.ok(hecho);
    onCerrar();
  };

  return (
    <BottomSheet
      abierto
      onCerrar={cerrar}
      titulo={inicial ? 'Editar conductor' : 'Nuevo conductor'}
      cerrarAlTocarFuera={!sucio && !ocupado}
      pie={
        <div className="botonera">
          <Boton variante="secundario" onClick={cerrar} disabled={ocupado}>
            {creadoAqui ? 'Cerrar' : 'Cancelar'}
          </Boton>
          <Boton variante="primario" type="submit" form={ID_FORM} disabled={ocupado}>
            {ocupado ? 'Guardando…' : 'Guardar'}
          </Boton>
        </div>
      }
    >
      <form
        id={ID_FORM}
        className="conductores-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void guardar();
        }}
      >
        <div className="pila-s">
          <TextField
            label="Nombre"
            id={ID_NOMBRE}
            value={nombre}
            onChange={setNombre}
            error={errorNombre}
            placeholder="Nombre y apellidos"
            autoFocus={!inicial}
            autoCapitalize="words"
            maxLength={120}
            enterKeyHint="next"
            onKeyDown={(e) => {
              // "Siguiente" en el teclado del móvil: pasa al teléfono en vez de guardar
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                document.getElementById(ID_TELEFONO)?.focus();
              }
            }}
          />
          {tocayo ? (
            <p className="conductores-aviso" role="status">
              <IconAviso size={18} />
              <span>
                Ya hay otro conductor que se llama {tocayo.nombre}. Si es otra persona puedes guardarlo igualmente.
              </span>
            </p>
          ) : null}
        </div>

        <TextField
          label="Teléfono"
          id={ID_TELEFONO}
          type="tel"
          inputMode="tel"
          value={telefono}
          onChange={setTelefono}
          error={errorTelefono}
          opcional
          placeholder="600 123 456"
          maxLength={30}
          enterKeyHint="done"
        />

        <SelectField
          label="Coche asignado"
          value={idElegido}
          onChange={setCocheId}
          opciones={opciones}
          vacio="Sin coche"
          opcional
          error={errorCoche}
          ayuda={ayudaCoche}
          disabled={opciones.length === 0}
        />

        {fallo ? (
          <p className="conductores-aviso conductores-aviso--error" role="alert">
            <IconAviso size={18} />
            <span>{fallo}</span>
          </p>
        ) : null}
      </form>
    </BottomSheet>
  );
}
