// Empresas (/mas/empresas): lista con sus coches y licencias, alta, renombrar y borrar.
import { useMemo, useState, type FormEvent } from 'react';
import {
  BottomSheet,
  Boton,
  ConfirmDialog,
  EmptyState,
  IconBorrar,
  IconEditar,
  IconEmpresa,
  IconPlus,
  TextField,
  useToast,
} from '../components/ui';
import { compararTexto, normalizarBusqueda } from '../lib/formato';
import { useStore } from '../lib/store';
import type { Empresa } from '../lib/types';
import '../components/alta/alta.css';

function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

/** null = cerrado; 'nueva' = alta; Empresa = renombrar */
type Edicion = null | 'nueva' | Empresa;

export default function Empresas() {
  const { empresas, coches, licencias, crearEmpresa, actualizarEmpresa, borrarEmpresa } = useStore();
  const toast = useToast();

  const [edicion, setEdicion] = useState<Edicion>(null);
  const [nombre, setNombre] = useState('');
  const [intentado, setIntentado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aBorrar, setABorrar] = useState<Empresa | null>(null);

  const filas = useMemo(() => {
    const nCoches = new Map<string, number>();
    const nLicencias = new Map<string, number>();
    for (const c of coches) if (c.empresa_id) nCoches.set(c.empresa_id, (nCoches.get(c.empresa_id) ?? 0) + 1);
    for (const l of licencias) if (l.empresa_id) nLicencias.set(l.empresa_id, (nLicencias.get(l.empresa_id) ?? 0) + 1);
    return [...empresas]
      .sort((a, b) => compararTexto(a.nombre, b.nombre))
      .map((e) => ({ empresa: e, coches: nCoches.get(e.id) ?? 0, licencias: nLicencias.get(e.id) ?? 0 }));
  }, [empresas, coches, licencias]);

  const abrir = (e: Edicion) => {
    setEdicion(e);
    setNombre(e && e !== 'nueva' ? e.nombre : '');
    setIntentado(false);
  };

  const idActual = edicion && edicion !== 'nueva' ? edicion.id : null;
  const limpio = nombre.trim().replace(/\s+/g, ' ');
  const repetida = empresas.some((e) => e.id !== idActual && normalizarBusqueda(e.nombre) === normalizarBusqueda(limpio));
  const error = !limpio
    ? intentado
      ? 'Escribe el nombre de la empresa.'
      : undefined
    : repetida
      ? `Ya existe la empresa ${limpio}.`
      : undefined;

  const guardar = async (ev: FormEvent) => {
    ev.preventDefault();
    if (ocupado || !edicion) return;
    setIntentado(true);
    if (!limpio || repetida) return;
    if (edicion !== 'nueva' && edicion.nombre === limpio) {
      setEdicion(null);
      return;
    }
    setOcupado(true);
    const resultado =
      edicion === 'nueva' ? await crearEmpresa({ nombre: limpio }) : await actualizarEmpresa(edicion.id, { nombre: limpio });
    setOcupado(false);
    if (!resultado) return; // el store ya ha avisado del error
    toast.ok(edicion === 'nueva' ? 'Empresa añadida' : 'Nombre cambiado');
    setEdicion(null);
  };

  const borrar = async () => {
    if (!aBorrar || ocupado) return;
    setOcupado(true);
    const ok = await borrarEmpresa(aBorrar.id);
    setOcupado(false);
    if (ok) toast.ok('Empresa borrada');
    setABorrar(null);
  };

  const filaABorrar = aBorrar ? filas.find((f) => f.empresa.id === aBorrar.id) : undefined;
  const afectados = filaABorrar ? filaABorrar.coches + filaABorrar.licencias : 0;

  return (
    <div className="pagina pila">
      {filas.length === 0 ? (
        <EmptyState
          icono={<IconEmpresa size={28} />}
          titulo="Todavía no hay empresas"
          texto="Añade las sociedades a nombre de las que están los coches y las licencias."
          accion={
            <Boton variante="primario" icono={<IconPlus size={20} />} onClick={() => abrir('nueva')}>
              Añadir empresa
            </Boton>
          }
        />
      ) : (
        <>
          <ul className="lista">
            {filas.map(({ empresa, coches: nc, licencias: nl }) => (
              <li key={empresa.id} className="fila empresas-fila">
                <span className="fila-icono">
                  <IconEmpresa size={20} />
                </span>
                <span className="fila-cuerpo">
                  <span className="fila-titulo empresas-nombre">{empresa.nombre}</span>
                  <span className="fila-sub">
                    {plural(nc, 'coche', 'coches')} · {plural(nl, 'licencia', 'licencias')}
                  </span>
                </span>
                <span className="empresas-acciones">
                  <button
                    type="button"
                    className="btn btn-icono"
                    aria-label={`Cambiar el nombre de ${empresa.nombre}`}
                    onClick={() => abrir(empresa)}
                  >
                    <IconEditar size={20} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-icono"
                    aria-label={`Borrar ${empresa.nombre}`}
                    onClick={() => setABorrar(empresa)}
                  >
                    <IconBorrar size={20} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <Boton variante="secundario" bloque icono={<IconPlus size={20} />} onClick={() => abrir('nueva')}>
            Añadir empresa
          </Boton>
        </>
      )}

      <BottomSheet
        abierto={edicion !== null}
        onCerrar={() => (ocupado ? undefined : setEdicion(null))}
        titulo={edicion === 'nueva' ? 'Nueva empresa' : 'Cambiar nombre'}
      >
        <form className="empresas-form" onSubmit={guardar} noValidate>
          <TextField
            label="Nombre"
            value={nombre}
            onChange={setNombre}
            error={error}
            placeholder="Nombre de la sociedad"
            autoFocus
            autoCapitalize="words"
            maxLength={120}
            enterKeyHint="done"
          />
          <div className="botonera">
            <Boton variante="secundario" onClick={() => setEdicion(null)} disabled={ocupado}>
              Cancelar
            </Boton>
            <Boton type="submit" variante="primario" disabled={ocupado}>
              {ocupado ? 'Guardando…' : 'Guardar'}
            </Boton>
          </div>
        </form>
      </BottomSheet>

      <ConfirmDialog
        abierto={aBorrar !== null}
        titulo={aBorrar ? `¿Borrar ${aBorrar.nombre}?` : ''}
        mensaje={
          filaABorrar && afectados > 0 ? (
            <>
              Tiene {plural(filaABorrar.coches, 'coche', 'coches')} y{' '}
              {plural(filaABorrar.licencias, 'licencia', 'licencias')}. No se borran: se quedarán sin empresa y podrás
              asignarles otra después.
            </>
          ) : (
            'No tiene coches ni licencias. Esta acción no se puede deshacer.'
          )
        }
        textoConfirmar="Borrar"
        peligro
        ocupado={ocupado}
        onConfirmar={borrar}
        onCancelar={() => setABorrar(null)}
      />
    </div>
  );
}
