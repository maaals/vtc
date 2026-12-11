import { beforeEach, describe, expect, it } from 'vitest';
import type { Backend } from './api';
import { almacenEnMemoria, crearBackendDemo, type Almacen } from './backend.demo';

let almacen: Almacen;
let be: Backend;

const COCHE_A = 'coche-1001BBB';
const COCHE_B = 'coche-1002BBB';
const BIO_01 = 'lic-BIO-01';
const BIO_02 = 'lic-BIO-02';
const MAD_01 = 'lic-MAD-01';

async function coche(id: string) {
  const c = (await be.loadAll()).coches.find((x) => x.id === id);
  if (!c) throw new Error('no existe');
  return c;
}

async function frases(): Promise<string[]> {
  return (await be.listarHistorial()).map((h) => h.descripcion);
}

beforeEach(async () => {
  almacen = almacenEnMemoria();
  be = crearBackendDemo(almacen);
  await be.signIn('demo-socio-1', '');
});

describe('backend demo · sesión', () => {
  it('exige sesión y la recuerda', async () => {
    const otro = crearBackendDemo(almacenEnMemoria());
    await expect(otro.loadAll()).rejects.toThrow('sesión');
    expect(otro.usuariosDemo()).toHaveLength(4);
    await expect(otro.signIn('nadie', '')).rejects.toThrow();

    const mismo = crearBackendDemo(almacen);
    expect((await mismo.getSession())?.nombre).toBe('Socio 1');
    await mismo.signOut();
    expect(await crearBackendDemo(almacen).getSession()).toBeNull();
  });

  it('avisa de los cambios de sesión', async () => {
    const vistos: (string | null)[] = [];
    const dejar = be.onAuthChange((s) => vistos.push(s?.nombre ?? null));
    await be.signOut();
    await be.signIn('demo-socio-2', '');
    dejar();
    await be.signOut();
    expect(vistos).toEqual([null, 'Socio 2']);
  });
});

describe('backend demo · datos iniciales', () => {
  it('carga la semilla sin historial', async () => {
    const d = await be.loadAll();
    expect(d.empresas).toHaveLength(3);
    expect(d.coches).toHaveLength(27);
    expect(d.licencias).toHaveLength(134);
    expect(d.historial).toHaveLength(0);
  });

  it('persiste en el almacén', async () => {
    await be.crearEmpresa({ nombre: 'Gotham' });
    const otro = crearBackendDemo(almacen);
    expect((await otro.loadAll()).empresas.map((e) => e.nombre)).toContain('Gotham');
    await otro.reiniciarDemo?.();
    expect((await otro.loadAll()).empresas).toHaveLength(3);
  });
});

describe('backend demo · reglas', () => {
  it('asignar licencia y ponerlo a trabajar', async () => {
    await be.asignarLicencia(COCHE_A, BIO_01);
    await be.setTrabajando(COCHE_A, true);
    expect(await coche(COCHE_A)).toMatchObject({ licencia_id: BIO_01, trabajando: true });
    expect(await frases()).toEqual([
      'puso a trabajar el 1001 BBB',
      'asignó el 1001 BBB a Bilbao (licencia BIO-01)',
    ]);
    const h = (await be.listarHistorial())[0];
    expect(h).toMatchObject({ usuario_nombre: 'Socio 1', tabla: 'coches', registro_id: COCHE_A, accion: 'trabajando' });
  });

  it('regla 2: no trabaja sin licencia ni con licencia pedida', async () => {
    await expect(be.setTrabajando(COCHE_A, true)).rejects.toThrow('no tiene licencia');
    await be.asignarLicencia(COCHE_A, MAD_01);
    await expect(be.setTrabajando(COCHE_A, true)).rejects.toThrow('todavía no está concedida');
    expect((await coche(COCHE_A)).trabajando).toBe(false);
    // un fallo no deja rastro en el historial
    expect(await frases()).toEqual(['asignó el 1001 BBB a Madrid (licencia MAD-01)']);
  });

  it('regla 3: al quitar la licencia deja de trabajar', async () => {
    await be.asignarLicencia(COCHE_A, BIO_01);
    await be.setTrabajando(COCHE_A, true);
    await be.asignarLicencia(COCHE_A, null);
    expect(await coche(COCHE_A)).toMatchObject({ licencia_id: null, trabajando: false });
    expect((await frases()).slice(0, 2)).toEqual(['paró el 1001 BBB', 'quitó la licencia al 1001 BBB']);
  });

  it('regla 1: mover la licencia a otro coche se la quita al primero', async () => {
    await be.asignarLicencia(COCHE_A, BIO_01);
    await be.setTrabajando(COCHE_A, true);
    await be.asignarLicencia(COCHE_B, BIO_01);
    expect(await coche(COCHE_A)).toMatchObject({ licencia_id: null, trabajando: false });
    expect(await coche(COCHE_B)).toMatchObject({ licencia_id: BIO_01, trabajando: false });
    expect((await frases()).slice(0, 3)).toEqual([
      'asignó el 1002 BBB a Bilbao (licencia BIO-01)',
      'paró el 1001 BBB',
      'quitó la licencia al 1001 BBB',
    ]);
    // por la edición directa no se puede duplicar
    await expect(be.actualizarCoche(COCHE_A, { licencia_id: BIO_01 })).rejects.toThrow('ya está asignada');
  });

  it('cambiar a otra licencia concedida mantiene el coche trabajando', async () => {
    await be.asignarLicencia(COCHE_A, BIO_01);
    await be.setTrabajando(COCHE_A, true);
    await be.asignarLicencia(COCHE_A, BIO_02);
    expect(await coche(COCHE_A)).toMatchObject({ licencia_id: BIO_02, trabajando: true });
    await be.asignarLicencia(COCHE_A, MAD_01);
    expect(await coche(COCHE_A)).toMatchObject({ licencia_id: MAD_01, trabajando: false });
  });

  it('regla 4: la licencia vuelve a pedida o se borra', async () => {
    await be.asignarLicencia(COCHE_A, BIO_01);
    await be.setTrabajando(COCHE_A, true);
    await be.actualizarLicencia(BIO_01, { estado: 'pedida' });
    expect(await coche(COCHE_A)).toMatchObject({ licencia_id: BIO_01, trabajando: false });
    expect((await frases()).slice(0, 2)).toEqual([
      'paró el 1001 BBB',
      'volvió a marcar como pedida la licencia BIO-01',
    ]);

    await be.actualizarLicencia(BIO_01, { estado: 'concedida' });
    await be.setTrabajando(COCHE_A, true);
    await be.borrarLicencia(BIO_01);
    expect(await coche(COCHE_A)).toMatchObject({ licencia_id: null, trabajando: false });
    expect((await frases()).slice(0, 3)).toEqual([
      'borró la licencia BIO-01 de Bilbao',
      'paró el 1001 BBB',
      'quitó la licencia al 1001 BBB',
    ]);
  });
});

describe('backend demo · altas, ediciones e historial', () => {
  it('licencias', async () => {
    const l = await be.crearLicencia({ referencia: ' bio-28 ', ciudad: 'Bilbao' });
    expect(l).toMatchObject({ referencia: 'BIO-28', estado: 'pedida', coste: null });
    await expect(be.crearLicencia({ referencia: 'BIO-28', ciudad: 'Bilbao' })).rejects.toThrow('Ya existe');
    await be.actualizarLicencia(l.id, { estado: 'concedida' });
    const concedida = (await be.loadAll()).licencias.find((x) => x.id === l.id);
    expect(concedida?.fecha_concesion).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await be.actualizarLicencia(l.id, { coste: 1500.456, vencimiento_visado: '2027-01-01' });
    await be.actualizarLicencia(l.id, { coste: 1500.46 });
    expect(await frases()).toEqual([
      'editó la licencia BIO-28 (coste, visado)',
      'marcó como concedida la licencia BIO-28',
      'añadió la licencia BIO-28 en Bilbao',
    ]);
  });

  it('alta múltiple: todas o ninguna', async () => {
    await expect(
      be.crearLicencias([
        { referencia: 'VAL-01', ciudad: 'Valencia' },
        { referencia: 'BIO-01', ciudad: 'Bilbao' },
      ]),
    ).rejects.toThrow('Ya existe');
    expect((await be.loadAll()).licencias).toHaveLength(134);
    expect(await frases()).toEqual([]);
    const nuevas = await be.crearLicencias([
      { referencia: 'VAL-01', ciudad: 'Valencia' },
      { referencia: 'VAL-02', ciudad: 'Valencia' },
    ]);
    expect(nuevas).toHaveLength(2);
    expect((await be.loadAll()).licencias).toHaveLength(136);
  });

  it('coches', async () => {
    const c = await be.crearCoche({ matricula: '9999zzz', marca_modelo: '  ' });
    expect(c).toMatchObject({ matricula: '9999 ZZZ', marca_modelo: null, trabajando: false });
    await expect(be.crearCoche({ matricula: '9999 ZZZ' })).rejects.toThrow('Ya existe un coche');
    await expect(be.crearCoche({ matricula: '8888 YYY', trabajando: true })).rejects.toThrow('no tiene licencia');
    await be.actualizarCoche(c.id, { vencimiento_itv: '2027-05-01', vencimiento_seguro: '2027-06-01' });
    await be.actualizarCoche(c.id, { vencimiento_itv: '2027-05-01' });
    await be.borrarCoche(c.id);
    expect(await frases()).toEqual([
      'borró el coche 9999 ZZZ',
      'editó el coche 9999 ZZZ (ITV, seguro)',
      'añadió el coche 9999 ZZZ',
    ]);
  });

  it('empresas: al borrar se quitan de coches y licencias', async () => {
    const e = await be.crearEmpresa({ nombre: 'Gotham' });
    await expect(be.crearEmpresa({ nombre: 'Gotham' })).rejects.toThrow('Ya existe');
    await be.actualizarEmpresa(e.id, { nombre: 'Gotham, S.L.' });
    await be.actualizarCoche(COCHE_A, { empresa_id: e.id });
    await be.borrarEmpresa(e.id);
    expect((await coche(COCHE_A)).empresa_id).toBeNull();
    expect(await frases()).toEqual([
      'borró la empresa Gotham, S.L.',
      'editó el coche 1001 BBB (empresa)',
      'editó el coche 1001 BBB (empresa)',
      'renombró la empresa Gotham a Gotham, S.L.',
      'añadió la empresa Gotham',
    ]);
  });

  it('conductores: uno por coche', async () => {
    const p = await be.crearConductor({ nombre: 'Luis', telefono: ' 600 000 000 ' });
    expect(p.telefono).toBe('600 000 000');
    await be.actualizarCoche(COCHE_A, { conductor_id: p.id });
    await expect(be.actualizarCoche(COCHE_B, { conductor_id: p.id })).rejects.toThrow('ya está en otro coche');
    await be.actualizarConductor(p.id, { telefono: '611 111 111' });
    await be.borrarConductor(p.id);
    expect((await coche(COCHE_A)).conductor_id).toBeNull();
    expect((await frases())[0]).toBe('borró al conductor Luis');
    expect(await frases()).toContain('editó el conductor Luis (teléfono)');
  });
});

// ------------------------------------------------------------------ ventas
// Las mismas reglas y frases que los triggers de supabase/schema.sql (tests/sql.test.ts).

/** Espacio de no separación + símbolo: así escribe los importes la aplicación. */
const E = ' €';
const BIO_03 = 'lic-BIO-03';
const COCHE_C = 'coche-1003BBB';

async function licencia(id: string) {
  const l = (await be.loadAll()).licencias.find((x) => x.id === id);
  if (!l) throw new Error('no existe');
  return l;
}

/** Frases del historial en el orden en que pasaron (la más antigua primero). */
async function frasesEnOrden(): Promise<string[]> {
  return (await frases()).reverse();
}

const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

describe('backend demo · venta de licencias', () => {
  it('solo se vende una licencia concedida, con su precio (no negativo)', async () => {
    await expect(be.actualizarLicencia(MAD_01, { estado: 'vendida', precio_venta: 1000 })).rejects.toThrow(
      'Solo se puede vender una licencia concedida.',
    );
    await expect(be.actualizarLicencia(BIO_01, { estado: 'vendida' })).rejects.toThrow(
      'Para vender la licencia hay que indicar el precio de venta.',
    );
    await expect(be.actualizarLicencia(BIO_01, { estado: 'vendida', precio_venta: null })).rejects.toThrow(
      'Para vender la licencia hay que indicar el precio de venta.',
    );
    await expect(be.actualizarLicencia(BIO_01, { estado: 'vendida', precio_venta: -1 })).rejects.toThrow(
      'El precio de venta no puede ser negativo.',
    );
    await expect(be.actualizarLicencia(BIO_01, { estado: 'vendida', precio_venta: NaN })).rejects.toThrow('Escribe solo el importe');
    expect(await licencia(BIO_01)).toMatchObject({ estado: 'concedida', precio_venta: null, fecha_venta: null });
    expect(await licencia(MAD_01)).toMatchObject({ estado: 'pedida', precio_venta: null, fecha_venta: null });
    expect(await frases()).toEqual([]);
  });

  it('vender una licencia sin coche: queda vendida con su precio y la fecha de hoy', async () => {
    const l = await be.actualizarLicencia(BIO_01, { estado: 'vendida', precio_venta: 80000 });
    expect(l).toMatchObject({ estado: 'vendida', precio_venta: 80000, fecha_venta: hoy() });
    const h = await be.listarHistorial();
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({
      usuario_nombre: 'Socio 1',
      tabla: 'licencias',
      registro_id: BIO_01,
      accion: 'vendida',
      descripcion: `vendió la licencia BIO-01 por 80.000,00${E}`,
      cambios: {
        estado: { antes: 'concedida', despues: 'vendida' },
        precio_venta: { antes: null, despues: 80000 },
        fecha_venta: { antes: null, despues: hoy() },
      },
    });

    // con fecha indicada se respeta; el precio puede ser 0 y se redondea a céntimos
    await be.actualizarLicencia(BIO_02, { estado: 'vendida', precio_venta: 0, fecha_venta: '2026-11-15' });
    expect(await licencia(BIO_02)).toMatchObject({ estado: 'vendida', precio_venta: 0, fecha_venta: '2026-11-15' });
    await be.actualizarLicencia(BIO_03, { estado: 'vendida', precio_venta: 1234567.499 });
    expect((await licencia(BIO_03)).precio_venta).toBe(1234567.5);
    expect((await frasesEnOrden()).slice(1)).toEqual([
      `vendió la licencia BIO-02 por 0,00${E}`,
      `vendió la licencia BIO-03 por 1.234.567,50${E}`,
    ]);
  });

  it('al vender una licencia con coche, el coche queda sin asignar (y si trabajaba, se para)', async () => {
    await be.asignarLicencia(COCHE_A, BIO_01);
    await be.setTrabajando(COCHE_A, true);
    await be.asignarLicencia(COCHE_B, BIO_02);
    const antes = (await frases()).length;

    await be.actualizarLicencia(BIO_01, { estado: 'vendida', precio_venta: 80000 });
    expect(await coche(COCHE_A)).toMatchObject({ licencia_id: null, trabajando: false });
    await be.actualizarLicencia(BIO_02, { estado: 'vendida', precio_venta: 70000 });
    expect(await coche(COCHE_B)).toMatchObject({ licencia_id: null, trabajando: false });

    expect((await frasesEnOrden()).slice(antes)).toEqual([
      `vendió la licencia BIO-01 por 80.000,00${E}`,
      'quitó la licencia al 1001 BBB',
      'paró el 1001 BBB',
      `vendió la licencia BIO-02 por 70.000,00${E}`,
      'quitó la licencia al 1002 BBB',
    ]);
    expect((await be.loadAll()).coches.filter((c) => c.licencia_id)).toEqual([]);
  });

  it('una licencia vendida no se puede asignar: ni editando el coche, ni al crearlo, ni con asignarLicencia', async () => {
    await be.asignarLicencia(COCHE_B, BIO_02);
    await be.actualizarLicencia(BIO_01, { estado: 'vendida', precio_venta: 80000 });
    const antes = await be.loadAll();
    const error = 'La licencia BIO-01 está vendida: no se puede asignar a un coche.';

    await expect(be.actualizarCoche(COCHE_A, { licencia_id: BIO_01 })).rejects.toThrow(error);
    await expect(be.actualizarCoche(COCHE_A, { licencia_id: BIO_01, trabajando: true })).rejects.toThrow(error);
    await expect(be.crearCoche({ matricula: '4444 HHH', licencia_id: BIO_01 })).rejects.toThrow(error);
    await expect(be.asignarLicencia(COCHE_A, BIO_01)).rejects.toThrow(error);
    // tampoco quitándole "de paso" la suya a otro coche
    await expect(be.asignarLicencia(COCHE_B, BIO_01)).rejects.toThrow(error);

    const despues = await be.loadAll();
    expect(despues.coches).toEqual(antes.coches);
    expect(despues.historial).toEqual(antes.historial);
    expect((await coche(COCHE_B)).licencia_id).toBe(BIO_02);
  });

  it('cambiar el precio o la fecha de una vendida es una edición normal', async () => {
    await be.actualizarLicencia(BIO_01, { estado: 'vendida', precio_venta: 80000, fecha_venta: '2026-11-15' });
    await be.actualizarLicencia(BIO_01, { precio_venta: 82000.5, fecha_venta: '2026-12-01' });
    expect(await licencia(BIO_01)).toMatchObject({ estado: 'vendida', precio_venta: 82000.5, fecha_venta: '2026-12-01' });
    await be.actualizarLicencia(BIO_01, { precio_venta: 82000 });
    const h = await be.listarHistorial();
    expect(h.map((x) => x.descripcion).reverse().slice(1)).toEqual([
      'editó la licencia BIO-01 (fecha de venta, precio de venta)',
      'editó la licencia BIO-01 (precio de venta)',
    ]);
    expect(h[1]).toMatchObject({
      accion: 'editar',
      cambios: {
        precio_venta: { antes: 80000, despues: 82000.5 },
        fecha_venta: { antes: '2026-11-15', despues: '2026-12-01' },
      },
    });

    // no puede quedarse sin precio; sin fecha se pone la de hoy
    await expect(be.actualizarLicencia(BIO_01, { precio_venta: null })).rejects.toThrow(
      'Para vender la licencia hay que indicar el precio de venta.',
    );
    await expect(be.actualizarLicencia(BIO_01, { precio_venta: -5 })).rejects.toThrow('El precio de venta no puede ser negativo.');
    await be.actualizarLicencia(BIO_01, { fecha_venta: null });
    expect(await licencia(BIO_01)).toMatchObject({ estado: 'vendida', precio_venta: 82000, fecha_venta: hoy() });
  });

  it('una licencia que no está vendida nunca tiene precio ni fecha de venta', async () => {
    await be.actualizarLicencia(BIO_01, { precio_venta: 5, fecha_venta: '2026-01-01' });
    await be.actualizarLicencia(MAD_01, { precio_venta: 5, fecha_venta: '2026-01-01' });
    expect(await licencia(BIO_01)).toMatchObject({ estado: 'concedida', precio_venta: null, fecha_venta: null });
    expect(await licencia(MAD_01)).toMatchObject({ estado: 'pedida', precio_venta: null, fecha_venta: null });
    const nueva = await be.crearLicencia({ referencia: 'tmp-1', ciudad: 'Temporal', estado: 'concedida', precio_venta: 10, fecha_venta: '2026-01-01' });
    expect(nueva).toMatchObject({ estado: 'concedida', precio_venta: null, fecha_venta: null });
    // no ha cambiado nada más que el alta
    expect(await frases()).toEqual(['añadió la licencia TMP-1 en Temporal']);
  });

  it('anular la venta: vuelve a concedida, sin precio ni fecha, y se puede volver a usar', async () => {
    await be.actualizarLicencia(BIO_01, { estado: 'vendida', precio_venta: 80000, fecha_venta: '2026-11-15' });
    await expect(be.actualizarLicencia(BIO_01, { estado: 'pedida' })).rejects.toThrow(
      'Para anular la venta, la licencia tiene que volver a «concedida».',
    );
    expect((await licencia(BIO_01)).estado).toBe('vendida');

    const antes = await licencia(BIO_01);
    await be.actualizarLicencia(BIO_01, { estado: 'concedida' });
    expect(await licencia(BIO_01)).toEqual({ ...antes, estado: 'concedida', precio_venta: null, fecha_venta: null });
    const h = await be.listarHistorial();
    expect(h[0]).toMatchObject({
      tabla: 'licencias',
      accion: 'venta_anulada',
      descripcion: 'anuló la venta de la licencia BIO-01',
      cambios: {
        estado: { antes: 'vendida', despues: 'concedida' },
        precio_venta: { antes: 80000, despues: null },
        fecha_venta: { antes: '2026-11-15', despues: null },
      },
    });
    expect(h).toHaveLength(2);

    // aunque se intente conservar el precio al anular, se borra
    await be.actualizarLicencia(BIO_02, { estado: 'vendida', precio_venta: 1 });
    await be.actualizarLicencia(BIO_02, { estado: 'concedida', precio_venta: 5, fecha_venta: '2026-01-01' });
    expect(await licencia(BIO_02)).toMatchObject({ estado: 'concedida', precio_venta: null, fecha_venta: null });
    expect((await frases())[0]).toBe('anuló la venta de la licencia BIO-02');

    // vuelve a servir
    await be.asignarLicencia(COCHE_A, BIO_01);
    await be.setTrabajando(COCHE_A, true);
    expect(await coche(COCHE_A)).toMatchObject({ licencia_id: BIO_01, trabajando: true });
  });

  it('se puede dar de alta una licencia ya vendida (importación), siempre con su precio', async () => {
    await expect(be.crearLicencia({ referencia: 'IMP-01', ciudad: 'Importada', estado: 'vendida' })).rejects.toThrow(
      'Para vender la licencia hay que indicar el precio de venta.',
    );
    const [a, b] = await be.crearLicencias([
      { referencia: 'IMP-01', ciudad: 'Importada', estado: 'vendida', coste: 50000, precio_venta: 70000, fecha_venta: '2026-10-01' },
      { referencia: 'IMP-02', ciudad: 'Importada', estado: 'vendida', precio_venta: 0 },
    ]);
    expect(a).toMatchObject({ estado: 'vendida', coste: 50000, precio_venta: 70000, fecha_venta: '2026-10-01' });
    expect(b).toMatchObject({ estado: 'vendida', precio_venta: 0, fecha_venta: hoy() });
    expect(await frasesEnOrden()).toEqual(['añadió la licencia IMP-01 en Importada', 'añadió la licencia IMP-02 en Importada']);
    // todas o ninguna
    await expect(
      be.crearLicencias([
        { referencia: 'IMP-03', ciudad: 'Importada' },
        { referencia: 'IMP-04', ciudad: 'Importada', estado: 'vendida' },
      ]),
    ).rejects.toThrow('precio de venta');
    expect((await be.loadAll()).licencias.some((l) => l.referencia === 'IMP-03')).toBe(false);
  });

  it('las reglas de siempre siguen igual con una vendida de por medio', async () => {
    await be.asignarLicencia(COCHE_A, BIO_01);
    await be.setTrabajando(COCHE_A, true);
    await be.actualizarLicencia(BIO_02, { estado: 'vendida', precio_venta: 1 });
    await be.actualizarLicencia(BIO_01, { estado: 'pedida' });
    expect(await coche(COCHE_A)).toMatchObject({ licencia_id: BIO_01, trabajando: false });
    await be.actualizarLicencia(BIO_01, { estado: 'concedida' });
    await be.setTrabajando(COCHE_A, true);
    // borrar una vendida no afecta a ningún coche
    await be.borrarLicencia(BIO_02);
    expect(await coche(COCHE_A)).toMatchObject({ licencia_id: BIO_01, trabajando: true });
    expect((await frases())[0]).toBe('borró la licencia BIO-02 de Bilbao');
  });
});

// ---------------------------------------------------------------- ingresos

describe('backend demo · ingresos', () => {
  async function ingresos() {
    return (await be.loadAll()).ingresos;
  }

  it('la semilla no trae ingresos y las licencias no tienen datos de venta', async () => {
    const d = await be.loadAll();
    expect(d.ingresos).toEqual([]);
    expect(d.licencias.every((l) => l.precio_venta === null && l.fecha_venta === null)).toBe(true);
  });

  it('apuntar ingresos: toma la matrícula del coche y queda en el historial', async () => {
    const i = await be.guardarIngreso(COCHE_A, '2026-11', 3200);
    expect(i).toMatchObject({ coche_id: COCHE_A, matricula: '1001 BBB', mes: '2026-11-01', importe: 3200, notas: null });
    expect(i?.id).toBeTruthy();
    const h = await be.listarHistorial();
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({
      usuario_nombre: 'Socio 1',
      tabla: 'ingresos',
      registro_id: i?.id,
      accion: 'crear',
      descripcion: `apuntó 3.200,00${E} de ingresos del 1001 BBB en noviembre de 2026`,
      cambios: null,
    });
    // el mes se puede dar como "aaaa-mm", "aaaa-mm-01" o cualquier día de ese mes; importe 0 vale; notas vacías = null
    const o = await be.guardarIngreso(COCHE_A, '2026-10-17', 0, '   ');
    expect(o).toMatchObject({ mes: '2026-10-01', importe: 0, notas: null });
    expect((await frases())[0]).toBe(`apuntó 0,00${E} de ingresos del 1001 BBB en octubre de 2026`);
    expect(await ingresos()).toHaveLength(2);
  });

  it('guardar otra vez el mismo coche y mes sustituye el importe (no duplica)', async () => {
    const primero = await be.guardarIngreso(COCHE_A, '2026-11', 3200, 'Mes flojo');
    const segundo = await be.guardarIngreso(COCHE_A, '2026-11-01', 3500);
    expect(segundo).toMatchObject({ id: primero?.id, importe: 3500, notas: 'Mes flojo' }); // sin indicar notas se conservan
    expect(await ingresos()).toHaveLength(1);
    const h = await be.listarHistorial();
    expect(h[0]).toMatchObject({
      tabla: 'ingresos',
      accion: 'editar',
      descripcion: `cambió a 3.500,00${E} los ingresos del 1001 BBB de noviembre de 2026`,
      cambios: { importe: { antes: 3200, despues: 3500 } },
    });
    // el mismo importe otra vez: ni cambia ni escribe historial
    await be.guardarIngreso(COCHE_A, '2026-11', 3500);
    expect(await be.listarHistorial()).toHaveLength(2);
    // solo las notas; después importe y notas a la vez (una sola frase, la del importe)
    await be.guardarIngreso(COCHE_A, '2026-11', 3500, 'Faltan dos días');
    await be.guardarIngreso(COCHE_A, '2026-11', 3600.4, null);
    expect((await frasesEnOrden()).slice(2)).toEqual([
      'editó los ingresos del 1001 BBB de noviembre de 2026 (notas)',
      `cambió a 3.600,40${E} los ingresos del 1001 BBB de noviembre de 2026`,
    ]);
    expect((await ingresos())[0]).toMatchObject({ importe: 3600.4, notas: null });
    // el mismo mes en OTRO coche es otro apunte
    await be.guardarIngreso(COCHE_B, '2026-11', 2800.75);
    expect((await ingresos()).filter((i) => i.mes === '2026-11-01')).toHaveLength(2);
  });

  it('importe vacío = borrar el apunte; borrarIngreso también', async () => {
    await be.guardarIngreso(COCHE_A, '2026-10', 0);
    const nov = await be.guardarIngreso(COCHE_A, '2026-11', 3200);
    expect(await be.guardarIngreso(COCHE_A, '2026-10', null)).toBeNull();
    expect((await ingresos()).map((i) => i.mes)).toEqual(['2026-11-01']);
    const h = await be.listarHistorial();
    expect(h[0]).toMatchObject({
      tabla: 'ingresos',
      accion: 'borrar',
      descripcion: 'borró los ingresos del 1001 BBB de octubre de 2026',
      cambios: { coche_id: COCHE_A, matricula: '1001 BBB', mes: '2026-10-01', importe: 0 },
    });
    // borrar lo que no existe no hace nada
    expect(await be.guardarIngreso(COCHE_A, '2026-09', null)).toBeNull();
    await be.borrarIngreso('no-existe');
    expect(await be.listarHistorial()).toHaveLength(3);

    await be.borrarIngreso(nov?.id ?? '');
    expect(await ingresos()).toEqual([]);
    expect((await frases())[0]).toBe('borró los ingresos del 1001 BBB de noviembre de 2026');
  });

  it('rechaza importes negativos o mal escritos, meses que no valen y coches que no existen', async () => {
    await expect(be.guardarIngreso(COCHE_A, '2026-11', -0.01)).rejects.toThrow('Los ingresos no pueden ser negativos.');
    await expect(be.guardarIngreso(COCHE_A, '2026-11', NaN)).rejects.toThrow('Escribe solo el importe');
    await expect(be.guardarIngreso(COCHE_A, '', 100)).rejects.toThrow('Indica el mes');
    await expect(be.guardarIngreso(COCHE_A, '2026-13', 100)).rejects.toThrow('Indica el mes');
    await expect(be.guardarIngreso('no-existe', '2026-11', 100)).rejects.toThrow('El coche no existe');
    expect(await ingresos()).toEqual([]);
    expect(await frases()).toEqual([]);
    // redondea a céntimos
    expect((await be.guardarIngreso(COCHE_A, "2026-11", 100.006))?.importe).toBe(100.01);
  });

  it('se devuelven del mes más reciente al más antiguo', async () => {
    await be.guardarIngreso(COCHE_B, '2026-10', 1);
    await be.guardarIngreso(COCHE_A, '2026-12', 2);
    await be.guardarIngreso(COCHE_B, '2026-12', 3);
    await be.guardarIngreso(COCHE_A, '2025-12', 4);
    expect((await ingresos()).map((i) => [i.mes, i.matricula])).toEqual([
      ['2026-12-01', '1001 BBB'],
      ['2026-12-01', '1002 BBB'],
      ['2026-10-01', '1002 BBB'],
      ['2025-12-01', '1001 BBB'],
    ]);
  });

  it('si se corrige la matrícula los apuntes la siguen; si se borra el coche, se conservan', async () => {
    await be.guardarIngreso(COCHE_C, '2026-09', 1000, 'Septiembre');
    await be.guardarIngreso(COCHE_C, '2026-10', 1500.5);
    await be.actualizarCoche(COCHE_C, { matricula: '5556jjj' });
    expect((await ingresos()).map((i) => i.matricula)).toEqual(['5556 JJJ', '5556 JJJ']);
    expect((await frases())[0]).toBe('editó el coche 5556 JJJ (matrícula)');

    await be.borrarCoche(COCHE_C);
    expect((await ingresos()).map((i) => [i.coche_id, i.matricula, i.mes, i.importe, i.notas])).toEqual([
      [null, '5556 JJJ', '2026-10-01', 1500.5, null],
      [null, '5556 JJJ', '2026-09-01', 1000, 'Septiembre'],
    ]);
    expect((await frases())[0]).toBe('borró el coche 5556 JJJ');

    // los apuntes de un coche borrado se pueden borrar uno a uno
    const [oct] = await ingresos();
    await be.borrarIngreso(oct.id);
    expect((await frases())[0]).toBe('borró los ingresos del 5556 JJJ de octubre de 2026');
    expect(await ingresos()).toHaveLength(1);
  });

  it('una operación que falla no deja nada a medias', async () => {
    await be.guardarIngreso(COCHE_A, '2026-11', 3200);
    const antes = JSON.stringify(await be.loadAll());
    await expect(be.guardarIngreso(COCHE_A, '2026-11', -5)).rejects.toThrow();
    expect(JSON.stringify(await be.loadAll())).toBe(antes);
    // y lo guardado sobrevive a recargar la aplicación
    const otra = crearBackendDemo(almacen);
    expect((await otra.loadAll()).ingresos).toHaveLength(1);
  });

  it('carga sin romperse los datos guardados por una versión anterior (sin ventas ni ingresos)', async () => {
    await be.asignarLicencia(COCHE_A, BIO_01);
    const guardado = JSON.parse(almacen.getItem('vtc-demo-datos-v1') ?? '{}') as Record<string, unknown>;
    delete guardado.ingresos;
    guardado.licencias = (guardado.licencias as Record<string, unknown>[]).map((l) => {
      const { precio_venta: _p, fecha_venta: _f, ...resto } = l;
      return resto;
    });
    almacen.setItem('vtc-demo-datos-v1', JSON.stringify(guardado));

    const vieja = crearBackendDemo(almacen);
    const d = await vieja.loadAll();
    expect(d.ingresos).toEqual([]);
    expect(d.licencias).toHaveLength(134);
    expect(d.licencias.every((l) => l.precio_venta === null && l.fecha_venta === null)).toBe(true);
    expect(d.coches.find((c) => c.id === COCHE_A)?.licencia_id).toBe(BIO_01);
    expect(d.historial).toHaveLength(1);
    // y se puede seguir trabajando con ellos
    await vieja.guardarIngreso(COCHE_A, '2026-11', 100);
    await vieja.actualizarLicencia(BIO_02, { estado: 'vendida', precio_venta: 10 });
    expect((await vieja.loadAll()).ingresos).toHaveLength(1);
  });

  it('reiniciar la demo borra también ventas e ingresos', async () => {
    await be.guardarIngreso(COCHE_A, '2026-11', 100);
    await be.actualizarLicencia(BIO_01, { estado: 'vendida', precio_venta: 10 });
    await be.reiniciarDemo?.();
    const d = await be.loadAll();
    expect(d.ingresos).toEqual([]);
    expect(d.licencias.filter((l) => l.estado === 'vendida')).toEqual([]);
  });
});
