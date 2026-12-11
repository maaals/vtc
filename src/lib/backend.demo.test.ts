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
