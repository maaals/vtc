// Comprueba supabase/schema.sql y supabase/seed.sql DE VERDAD, ejecutándolos sin tocar
// en un PostgreSQL embebido (PGlite) con lo mínimo que aporta Supabase:
// esquema auth, auth.users, auth.uid(), roles anon/authenticated y los privilegios
// por defecto de Supabase (todo concedido a anon/authenticated en public), para que
// los REVOKE del esquema se pongan a prueba.
//
// Límites conocidos de esta prueba (no del SQL):
//  - No hay PostgREST ni GoTrue: "ser un usuario" se simula con SET ROLE + el ajuste
//    request.jwt.claim.sub que lee el auth.uid() de pega.
//  - `notify pgrst` se ejecuta pero nadie lo escucha.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

const leer = (ruta: string) => readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8');
const SCHEMA = leer('../supabase/schema.sql');
const SEED = leer('../supabase/seed.sql');
const SOCIOS = leer('../supabase/socios.sql');

const U_ANA = '00000000-0000-0000-0000-00000000000a'; // existe ANTES del esquema (backfill)
const U_LUIS = '00000000-0000-0000-0000-00000000000b'; // se crea DESPUÉS (trigger)
const U_SIN_NOMBRE = '00000000-0000-0000-0000-00000000000c';
const U_INTRUSO = '00000000-0000-0000-0000-00000000000d'; // se registra por su cuenta: nunca autorizado

const STUBS = `
  create schema if not exists auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  do $$ begin
    if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
    if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  end $$;
  grant usage on schema public, auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  -- como en Supabase: todo lo nuevo de public queda abierto a anon y authenticated
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
  insert into auth.users (id, email, raw_user_meta_data)
  values ('${U_ANA}', 'ana@example.com', '{"nombre": "Ana"}');
`;

let db: PGlite;

async function filas<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}
async function una<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  const r = await filas<T>(sql, params);
  expect(r.length).toBe(1);
  return r[0];
}
async function numero(sql: string, params: unknown[] = []): Promise<number> {
  return Number((await una<{ n: number | string }>(sql, params)).n);
}

/** Ejecuta fn como si fuera una petición de la API con ese rol y ese usuario. */
async function como<T>(rol: 'anon' | 'authenticated', uid: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${rol};`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}
const comoAna = <T>(fn: () => Promise<T>) => como('authenticated', U_ANA, fn);
const comoLuis = <T>(fn: () => Promise<T>) => como('authenticated', U_LUIS, fn);

interface CocheBD {
  id: string;
  matricula: string;
  licencia_id: string | null;
  trabajando: boolean;
}
const coche = (matricula: string) => una<CocheBD>('select * from coches where matricula = $1', [matricula]);
const idLicencia = async (ref: string) =>
  (await una<{ id: string }>('select id from licencias where referencia = $1', [ref])).id;

/** Frases del historial posteriores a `desde` (id), en orden. */
async function historialDesde(desde: number) {
  return filas<{ usuario_nombre: string; usuario_id: string | null; tabla: string; accion: string; descripcion: string; cambios: unknown }>(
    'select usuario_nombre, usuario_id, tabla, accion, descripcion, cambios from historial where id > $1 order by id',
    [desde],
  );
}
const ultimoHistorial = () => numero('select coalesce(max(id), 0) as n from historial');

/** Deja el coche con esa licencia y (si se pide) trabajando, como Ana. */
async function preparar(matricula: string, ref: string, trabajando: boolean) {
  const lic = await idLicencia(ref);
  await comoAna(async () => {
    await db.query('update coches set licencia_id = $1 where matricula = $2', [lic, matricula]);
    if (trabajando) await db.query('update coches set trabajando = true where matricula = $1', [matricula]);
  });
  return lic;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(STUBS);
  await db.exec(SCHEMA);
  await db.exec(SEED);
});

describe('schema.sql + seed.sql', () => {
  it('carga 3 empresas, 27 coches y 134 licencias (27/27/26/27/27)', async () => {
    expect(await numero('select count(*) as n from empresas')).toBe(3);
    expect(await numero('select count(*) as n from coches')).toBe(27);
    expect(await numero('select count(*) as n from licencias')).toBe(134);
    const porCiudad = await filas<{ ciudad: string; n: string; estados: string }>(
      `select ciudad, count(*) as n, string_agg(distinct estado, ',') as estados
         from licencias group by ciudad order by ciudad`,
    );
    const mapa = Object.fromEntries(porCiudad.map((f) => [f.ciudad, [Number(f.n), f.estados]]));
    expect(mapa).toEqual({
      'Álava': [27, 'pedida'],
      'Andalucía': [26, 'pedida'],
      Bilbao: [27, 'concedida'],
      Galicia: [27, 'pedida'],
      Madrid: [27, 'pedida'],
    });
  });

  it('los datos de la semilla son los pedidos', async () => {
    const porEmpresa = await filas<{ nombre: string; n: string }>(
      `select e.nombre, count(c.id) as n from empresas e left join coches c on c.empresa_id = e.id
        group by e.nombre order by e.nombre`,
    );
    expect(porEmpresa.map((f) => [f.nombre, Number(f.n)])).toEqual([
      ['Empresa Este', 9],
      ['Empresa Norte, S.L.', 9],
      ['Empresa Sur', 9],
    ]);
    expect(
      await numero(
        `select count(*) as n from coches where licencia_id is not null or trabajando
            or propietario <> 'Renting Ejemplo, S.L.' or coste is not null or tipo_coste is not null`,
      ),
    ).toBe(0);
    expect(await una('select marca_modelo, notas from coches where matricula = $1', ['1024 DDD'])).toEqual({
      marca_modelo: 'Tesla',
      notas: 'Blanco',
    });
    expect(await una('select marca_modelo, notas from coches where matricula = $1', ['1023 DDD'])).toEqual({
      marca_modelo: 'Renault Megane',
      notas: null,
    });
    expect(await numero(`select count(*) as n from licencias where coste is not null`)).toBe(0);
    // solo Galicia tiene empresa (Empresa Norte)
    const conEmpresa = await filas<{ ciudad: string; nombre: string }>(
      `select distinct l.ciudad, e.nombre from licencias l join empresas e on e.id = l.empresa_id`,
    );
    expect(conEmpresa).toEqual([{ ciudad: 'Galicia', nombre: 'Empresa Norte, S.L.' }]);
    const fechas = await filas<{ ciudad: string; f: string }>(
      `select distinct ciudad, to_char(fecha_solicitud, 'YYYY-MM-DD') as f from licencias order by ciudad`,
    );
    expect(Object.fromEntries(fechas.map((f) => [f.ciudad, f.f]))).toEqual({
      'Álava': '2026-09-16',
      'Andalucía': '2026-07-03',
      Bilbao: '2026-07-03',
      Galicia: '2026-09-16',
      Madrid: '2026-07-03',
    });
    expect(await numero(`select count(*) as n from licencias where referencia in ('BIO-01','BIO-27','AND-26','ALA-27')`)).toBe(4);
    expect(await numero(`select count(*) as n from licencias where referencia = 'AND-27'`)).toBe(0);
  });

  it('la semilla no escribe en el historial', async () => {
    expect(await numero('select count(*) as n from historial')).toBe(0);
  });

  it('se pueden ejecutar los dos archivos otra vez sin fallar ni duplicar', async () => {
    await db.exec(SCHEMA);
    await db.exec(SEED);
    expect(await numero('select count(*) as n from empresas')).toBe(3);
    expect(await numero('select count(*) as n from coches')).toBe(27);
    expect(await numero('select count(*) as n from licencias')).toBe(134);
    expect(await numero('select count(*) as n from historial')).toBe(0);
    expect(await numero('select count(*) as n from perfiles')).toBe(1);
    // el ajuste "sin historial" de la semilla no se queda puesto en la sesión
    expect((await una<{ v: string | null }>(`select current_setting('vtc.sin_historial', true) as v`)).v ?? '').toBe('');
  });

  it('RLS activado en todas las tablas', async () => {
    const r = await filas<{ relname: string }>(
      `select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`,
    );
    expect(r).toEqual([]);
  });
});

describe('perfiles', () => {
  it('crea el perfil de los usuarios que ya existían y de los nuevos', async () => {
    await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'luis.garcia@example.com', '{}')`, [U_LUIS]);
    await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, null, null)`, [U_SIN_NOMBRE]);
    const r = await filas<{ id: string; nombre: string; autorizado: boolean }>(
      'select id, nombre, autorizado from perfiles order by id',
    );
    // solo quien ya existía al ejecutar el esquema por primera vez queda autorizado
    expect(r).toEqual([
      { id: U_ANA, nombre: 'Ana', autorizado: true },
      { id: U_LUIS, nombre: 'luis.garcia', autorizado: false },
      { id: U_SIN_NOMBRE, nombre: 'Usuario', autorizado: false },
    ]);
  });

  it('al borrar el usuario se borra su perfil', async () => {
    await db.query('delete from auth.users where id = $1', [U_SIN_NOMBRE]);
    expect(await numero('select count(*) as n from perfiles')).toBe(2);
  });
});

describe('autorización de socios', () => {
  const NEGOCIO = ['empresas', 'conductores', 'licencias', 'coches', 'historial'];

  it('un usuario sin autorizar no ve nada (solo su propio perfil)', async () => {
    // que haya algo en el historial que NO deba ver
    await comoAna(() => db.exec(`insert into empresas (nombre) values ('Tmp0'); delete from empresas where nombre = 'Tmp0';`));
    expect(await numero('select count(*) as n from historial')).toBeGreaterThan(0);
    await comoLuis(async () => {
      for (const t of NEGOCIO) expect(await numero(`select count(*) as n from ${t}`), t).toBe(0);
      expect(await filas<{ id: string }>('select id from perfiles')).toEqual([{ id: U_LUIS }]);
      expect((await una<{ s: boolean }>('select vtc_es_socio() as s')).s).toBe(false);
    });
    expect(await comoAna(async () => (await una<{ s: boolean }>('select vtc_es_socio() as s')).s)).toBe(true);
  });

  it('un usuario sin autorizar no puede crear, editar, borrar ni asignar', async () => {
    const antes = await ultimoHistorial();
    for (const sql of [
      `insert into empresas (nombre) values ('Intrusa')`,
      `insert into conductores (nombre) values ('Intruso')`,
      `insert into licencias (referencia, ciudad) values ('INT-01', 'Intrusa')`,
      `insert into coches (matricula) values ('6666 XXX')`,
    ]) {
      await expect(comoLuis(() => db.query(sql)), sql).rejects.toThrow(/row-level security/i);
    }
    await comoLuis(async () => {
      expect((await db.query(`update coches set notas = 'x'`)).affectedRows).toBe(0);
      expect((await db.query(`update licencias set estado = 'concedida'`)).affectedRows).toBe(0);
      expect((await db.query(`delete from coches`)).affectedRows).toBe(0);
      expect((await db.query(`delete from licencias`)).affectedRows).toBe(0);
      expect((await db.query(`delete from empresas`)).affectedRows).toBe(0);
    });
    const c = await coche('1001 BBB');
    const lic = await idLicencia('BIO-01');
    await expect(comoLuis(() => db.query('select asignar_licencia($1, $2)', [c.id, lic]))).rejects.toThrow(
      /El coche no existe/,
    );
    expect((await coche('1001 BBB')).licencia_id).toBeNull();
    expect(await numero('select count(*) as n from coches')).toBe(27);
    expect(await numero('select count(*) as n from licencias')).toBe(134);
    expect(await numero('select count(*) as n from empresas')).toBe(3);
    expect(await ultimoHistorial()).toBe(antes);
  });

  it('nadie puede autorizarse a sí mismo ni a otros desde la API', async () => {
    await expect(comoLuis(() => db.query(`update perfiles set autorizado = true where id = $1`, [U_LUIS]))).rejects.toThrow(
      /permission denied/i,
    );
    await expect(comoAna(() => db.query(`update perfiles set autorizado = true where id = $1`, [U_LUIS]))).rejects.toThrow(
      /permission denied/i,
    );
    // su nombre sí puede cambiarlo, y eso no le da acceso
    await comoLuis(async () => {
      expect((await db.query(`update perfiles set nombre = 'luis.garcia' where id = $1`, [U_LUIS])).affectedRows).toBe(1);
      expect(await numero('select count(*) as n from coches')).toBe(0);
    });
    expect((await una<{ autorizado: boolean }>('select autorizado from perfiles where id = $1', [U_LUIS])).autorizado).toBe(false);
  });

  it('volver a ejecutar schema.sql no autoriza a quien se haya registrado después', async () => {
    await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'intruso@example.org', '{}')`, [U_INTRUSO]);
    await db.exec(SCHEMA);
    const r = await filas<{ id: string; autorizado: boolean }>('select id, autorizado from perfiles order by id');
    expect(r).toEqual([
      { id: U_ANA, autorizado: true },
      { id: U_LUIS, autorizado: false },
      { id: U_INTRUSO, autorizado: false },
    ]);
  });

  it('socios.sql autoriza solo los correos indicados', async () => {
    expect(SOCIOS).toContain("'socio1@example.com'");
    await db.exec(SOCIOS); // con los correos de ejemplo no autoriza a nadie
    expect(await numero('select count(*) as n from perfiles where autorizado')).toBe(1);
    await db.exec(SOCIOS.replace('socio1@example.com', 'luis.garcia@example.com'));
    const r = await filas<{ id: string; autorizado: boolean }>('select id, autorizado from perfiles order by id');
    expect(r).toEqual([
      { id: U_ANA, autorizado: true },
      { id: U_LUIS, autorizado: true },
      { id: U_INTRUSO, autorizado: false },
    ]);
    await comoLuis(async () => {
      expect(await numero('select count(*) as n from coches')).toBe(27);
      expect(await numero('select count(*) as n from perfiles')).toBe(3);
    });
    // el intruso sigue sin ver nada, y al borrarlo desaparece su perfil
    await como('authenticated', U_INTRUSO, async () => {
      expect(await numero('select count(*) as n from coches')).toBe(0);
      expect(await numero('select count(*) as n from historial')).toBe(0);
    });
    await db.query('delete from auth.users where id = $1', [U_INTRUSO]);
    expect(await numero('select count(*) as n from perfiles')).toBe(2);
  });

  it('una base de datos anterior (sin la columna) conserva el acceso de sus perfiles al actualizar', async () => {
    await db.exec(`
      drop policy perfiles_select on public.perfiles;
      alter table public.perfiles drop column autorizado;
    `);
    await db.exec(SCHEMA);
    expect(await numero('select count(*) as n from perfiles where autorizado')).toBe(2);
    await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, null, null)`, [U_SIN_NOMBRE]);
    expect((await una<{ autorizado: boolean }>('select autorizado from perfiles where id = $1', [U_SIN_NOMBRE])).autorizado).toBe(false);
    await db.query('delete from auth.users where id = $1', [U_SIN_NOMBRE]);
  });
});

describe('reglas de negocio', () => {
  it('un coche sin licencia no puede trabajar', async () => {
    await expect(
      comoAna(() => db.query(`update coches set trabajando = true where matricula = '1001 BBB'`)),
    ).rejects.toThrow(/1001 BBB no tiene licencia/);
    await expect(
      comoAna(() => db.query(`insert into coches (matricula, trabajando) values ('1111 BBB', true)`)),
    ).rejects.toThrow(/no tiene licencia/);
    expect((await coche('1001 BBB')).trabajando).toBe(false);
  });

  it('un coche con licencia pedida no puede trabajar', async () => {
    await preparar('1001 BBB', 'MAD-01', false);
    await expect(
      comoAna(() => db.query(`update coches set trabajando = true where matricula = '1001 BBB'`)),
    ).rejects.toThrow(/todavía no está concedida/);
    // tampoco en la misma sentencia que la asigna
    const mad2 = await idLicencia('MAD-02');
    await expect(
      comoAna(() => db.query(`update coches set licencia_id = $1, trabajando = true where matricula = '1002 BBB'`, [mad2])),
    ).rejects.toThrow(/todavía no está concedida/);
    expect((await coche('1001 BBB')).trabajando).toBe(false);
  });

  it('con licencia concedida sí puede trabajar', async () => {
    await preparar('1003 BBB', 'BIO-10', true);
    expect((await coche('1003 BBB')).trabajando).toBe(true);
  });

  it('una licencia solo puede estar en un coche', async () => {
    const lic = await idLicencia('BIO-10');
    await expect(
      comoAna(() => db.query(`update coches set licencia_id = $1 where matricula = '1004 BBB'`, [lic])),
    ).rejects.toThrow(/unique|duplicate/i);
  });

  it('si el coche pierde la licencia deja de trabajar', async () => {
    await preparar('1005 BBB', 'BIO-11', true);
    await comoAna(() => db.query(`update coches set licencia_id = null where matricula = '1005 BBB'`));
    const c = await coche('1005 BBB');
    expect(c.licencia_id).toBeNull();
    expect(c.trabajando).toBe(false);
  });

  it('asignar_licencia mueve la licencia entre coches y el anterior deja de trabajar', async () => {
    const lic = await preparar('1006 BBB', 'BIO-01', true);
    const destino = await coche('1007 BBB');
    const desde = await ultimoHistorial();
    await comoAna(() => db.query('select asignar_licencia($1, $2)', [destino.id, lic]));

    const antes = await coche('1006 BBB');
    expect(antes.licencia_id).toBeNull();
    expect(antes.trabajando).toBe(false);
    const ahora = await coche('1007 BBB');
    expect(ahora.licencia_id).toBe(lic);
    expect(ahora.trabajando).toBe(false);

    const h = await historialDesde(desde);
    expect(h.map((f) => f.descripcion)).toEqual([
      'quitó la licencia al 1006 BBB',
      'paró el 1006 BBB',
      'asignó el 1007 BBB a Bilbao (licencia BIO-01)',
    ]);
    expect(h.map((f) => f.accion)).toEqual(['desasignar', 'parado', 'asignar']);
    expect(new Set(h.map((f) => f.usuario_nombre))).toEqual(new Set(['Ana']));

    // repetir la misma asignación no cambia nada ni escribe historial
    await comoAna(() => db.query('select asignar_licencia($1, $2)', [destino.id, lic]));
    expect(await ultimoHistorial()).toBe(desde + 3);

    // con NULL la quita
    await comoAna(() => db.query('select asignar_licencia($1, null)', [destino.id]));
    expect((await coche('1007 BBB')).licencia_id).toBeNull();
    expect((await historialDesde(desde + 3)).map((f) => f.descripcion)).toEqual(['quitó la licencia al 1007 BBB']);
  });

  it('asignar_licencia avisa en español si el coche o la licencia no existen', async () => {
    const nada = '11111111-1111-1111-1111-111111111111';
    await expect(comoAna(() => db.query('select asignar_licencia($1, null)', [nada]))).rejects.toThrow(/El coche no existe/);
    const c = await coche('1007 BBB');
    await expect(comoAna(() => db.query('select asignar_licencia($1, $2)', [c.id, nada]))).rejects.toThrow(
      /La licencia no existe/,
    );
  });

  it('si la licencia vuelve a pedida, su coche deja de trabajar (y conserva la licencia)', async () => {
    const lic = await preparar('1008 BBB', 'BIO-02', true);
    const desde = await ultimoHistorial();
    await comoAna(() => db.query(`update licencias set estado = 'pedida' where id = $1`, [lic]));
    const c = await coche('1008 BBB');
    expect(c.licencia_id).toBe(lic);
    expect(c.trabajando).toBe(false);
    expect((await historialDesde(desde)).map((f) => f.descripcion).sort()).toEqual(
      ['paró el 1008 BBB', 'volvió a marcar como pedida la licencia BIO-02'].sort(),
    );
  });

  it('si se borra la licencia, el coche queda sin asignar y parado', async () => {
    const lic = await preparar('1009 BBB', 'BIO-03', true);
    const desde = await ultimoHistorial();
    await comoAna(() => db.query('delete from licencias where id = $1', [lic]));
    const c = await coche('1009 BBB');
    expect(c.licencia_id).toBeNull();
    expect(c.trabajando).toBe(false);
    const h = await historialDesde(desde);
    expect(h.map((f) => f.descripcion).sort()).toEqual(
      ['borró la licencia BIO-03 de Bilbao', 'paró el 1009 BBB', 'quitó la licencia al 1009 BBB'].sort(),
    );
    expect(new Set(h.map((f) => f.usuario_nombre))).toEqual(new Set(['Ana']));
  });

  it('las comprobaciones bloquean la fila de la licencia (operaciones simultáneas)', async () => {
    // PGlite tiene una sola conexión: no se puede provocar la carrera, pero sí
    // comprobar que el bloqueo que la evita está en las funciones instaladas.
    const def = async (f: string) =>
      (await una<{ d: string }>(`select pg_get_functiondef('public.${f}'::regproc) as d`)).d.toLowerCase();
    expect(await def('vtc_coches_reglas')).toMatch(/from public\.licencias where id = new\.licencia_id for share/);
    expect(await def('asignar_licencia')).toMatch(/from public\.licencias where id = p_licencia for update/);
  });

  it('al conceder sin fecha se pone la de hoy en hora peninsular; si se indica, se respeta', async () => {
    await comoAna(async () => {
      await db.exec(`insert into licencias (referencia, ciudad) values ('TMP-01', 'Temporal'), ('TMP-02', 'Temporal'), ('TMP-03', 'Temporal')`);
      await db.query(`update licencias set estado = 'concedida' where referencia = 'TMP-01'`);
      await db.query(`update licencias set estado = 'concedida', fecha_concesion = '2026-01-15' where referencia = 'TMP-02'`);
    });
    const r = await filas<{ referencia: string; f: string | null; hoy: string }>(
      `select referencia, to_char(fecha_concesion, 'YYYY-MM-DD') as f,
              to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM-DD') as hoy
         from licencias where referencia like 'TMP-%' order by referencia`,
    );
    expect(r[0].f).toBe(r[0].hoy);
    expect(r[1].f).toBe('2026-01-15');
    expect(r[2].f).toBeNull(); // pedida: sin fecha
    // la zona horaria es la peninsular de verdad (no un alias de UTC)
    expect(
      (await una<{ h: string }>(`select to_char(timestamptz '2026-07-01 23:30:00+00' at time zone 'Europe/Madrid', 'YYYY-MM-DD') as h`)).h,
    ).toBe('2026-07-02');
    await comoAna(() => db.exec(`delete from licencias where referencia like 'TMP-%'`));
  });

  it('un coche trabajando al que se cambia a una licencia pedida se para en vez de fallar', async () => {
    await preparar('1010 CCC', 'BIO-04', true);
    const mad = await idLicencia('MAD-03');
    await comoAna(() => db.query(`update coches set licencia_id = $1 where matricula = '1010 CCC'`, [mad]));
    const c = await coche('1010 CCC');
    expect(c.licencia_id).toBe(mad);
    expect(c.trabajando).toBe(false);
  });

  it('normaliza la matrícula y la referencia, y rechaza duplicados', async () => {
    await comoAna(() => db.query(`insert into coches (matricula) values (' 4321xyz ')`));
    expect(await numero(`select count(*) as n from coches where matricula = '4321 XYZ'`)).toBe(1);
    await expect(comoAna(() => db.query(`insert into coches (matricula) values ('4321-XYZ')`))).rejects.toThrow(
      /unique|duplicate/i,
    );
    await comoAna(() => db.query(`insert into licencias (referencia, ciudad) values (' bio-90 ', ' Bilbao ')`));
    expect(await una(`select ciudad, estado from licencias where referencia = 'BIO-90'`)).toEqual({
      ciudad: 'Bilbao',
      estado: 'pedida',
    });
    await expect(
      comoAna(() => db.query(`insert into licencias (referencia, ciudad, estado) values ('BIO-91', 'Bilbao', 'otra')`)),
    ).rejects.toThrow(/check/i);
    await comoAna(() => db.exec(`delete from coches where matricula = '4321 XYZ'; delete from licencias where referencia = 'BIO-90';`));
  });
});

describe('historial', () => {
  it('escribe frases en español con el nombre del perfil', async () => {
    const desde = await ultimoHistorial();
    const bio5 = await idLicencia('BIO-05');
    await como('authenticated', U_LUIS, async () => {
      await db.query(`insert into coches (matricula) values ('1234 ABC')`);
      await db.query(`update coches set licencia_id = $1 where matricula = '1234 ABC'`, [bio5]);
      await db.query(`update coches set trabajando = true where matricula = '1234 ABC'`);
      await db.query(`update coches set trabajando = false where matricula = '1234 ABC'`);
      await db.query(
        `update coches set vencimiento_itv = '2027-01-01', vencimiento_seguro = '2027-02-01' where matricula = '1234 ABC'`,
      );
      // nada cambia => ninguna fila
      await db.query(`update coches set trabajando = false, notas = notas where matricula = '1234 ABC'`);
      // licencia + trabajando en la misma sentencia => dos filas
      await db.query(`update coches set licencia_id = null where matricula = '1234 ABC'`);
      await db.query(`update coches set licencia_id = $1, trabajando = true where matricula = '1234 ABC'`, [bio5]);
      await db.query(`insert into licencias (referencia, ciudad) values ('BIO-28', 'Bilbao')`);
      await db.query(`update licencias set estado = 'concedida' where referencia = 'BIO-28'`);
      await db.query(`update licencias set coste = 1500, vencimiento_visado = '2028-01-01' where referencia = 'BIO-28'`);
      await db.query(`delete from licencias where referencia = 'BIO-28'`);
      await db.query(`insert into empresas (nombre) values ('Gotham')`);
      await db.query(`update empresas set nombre = 'Gotham, S.L.' where nombre = 'Gotham'`);
      await db.query(`delete from empresas where nombre = 'Gotham, S.L.'`);
      await db.query(`insert into conductores (nombre) values ('Pepe')`);
      await db.query(`update conductores set telefono = '600000000' where nombre = 'Pepe'`);
      await db.query(`delete from conductores where nombre = 'Pepe'`);
      await db.query(`delete from coches where matricula = '1234 ABC'`);
    });
    const h = await historialDesde(desde);
    expect(h.map((f) => f.descripcion)).toEqual([
      'añadió el coche 1234 ABC',
      'asignó el 1234 ABC a Bilbao (licencia BIO-05)',
      'puso a trabajar el 1234 ABC',
      'paró el 1234 ABC',
      'editó el coche 1234 ABC (ITV, seguro)',
      'quitó la licencia al 1234 ABC',
      'asignó el 1234 ABC a Bilbao (licencia BIO-05)',
      'puso a trabajar el 1234 ABC',
      'añadió la licencia BIO-28 en Bilbao',
      'marcó como concedida la licencia BIO-28',
      'editó la licencia BIO-28 (coste, visado)',
      'borró la licencia BIO-28 de Bilbao',
      'añadió la empresa Gotham',
      'renombró la empresa Gotham a Gotham, S.L.',
      'borró la empresa Gotham, S.L.',
      'añadió al conductor Pepe',
      'editó el conductor Pepe (teléfono)',
      'borró al conductor Pepe',
      'borró el coche 1234 ABC',
    ]);
    expect(new Set(h.map((f) => f.usuario_nombre))).toEqual(new Set(['luis.garcia']));
    expect(new Set(h.map((f) => f.usuario_id))).toEqual(new Set([U_LUIS]));
    expect(h[0]).toMatchObject({ tabla: 'coches', accion: 'crear', cambios: null });
    expect(h[4]).toMatchObject({
      accion: 'editar',
      cambios: {
        vencimiento_itv: { antes: null, despues: '2027-01-01' },
        vencimiento_seguro: { antes: null, despues: '2027-02-01' },
      },
    });
    // al concederla sin fecha, se pone la de hoy
    expect(h[9]).toMatchObject({ tabla: 'licencias', accion: 'concedida' });
  });

  it('un cambio hecho sin usuario queda como "Sistema"', async () => {
    const desde = await ultimoHistorial();
    await db.exec(`insert into empresas (nombre) values ('Temporal'); delete from empresas where nombre = 'Temporal';`);
    const h = await historialDesde(desde);
    expect(h.map((f) => [f.usuario_nombre, f.usuario_id])).toEqual([
      ['Sistema', null],
      ['Sistema', null],
    ]);
  });
});

describe('seguridad (RLS y permisos)', () => {
  const TABLAS = ['empresas', 'conductores', 'licencias', 'coches', 'perfiles', 'historial'];

  it('authenticated puede leer todas las tablas', async () => {
    await comoAna(async () => {
      expect(await numero('select count(*) as n from coches')).toBeGreaterThanOrEqual(27);
      expect(await numero('select count(*) as n from licencias')).toBeGreaterThan(100);
      expect(await numero('select count(*) as n from empresas')).toBe(3);
      expect(await numero('select count(*) as n from conductores')).toBe(0);
      expect(await numero('select count(*) as n from perfiles')).toBe(2);
      expect(await numero('select count(*) as n from historial')).toBeGreaterThan(0);
    });
  });

  it('authenticated puede crear, editar y borrar empresas, conductores, licencias y coches', async () => {
    await comoAna(async () => {
      const e = await una<{ id: string }>(`insert into empresas (nombre) values ('Prueba') returning id`);
      expect((await db.query(`update empresas set nombre = 'Prueba 2' where id = $1`, [e.id])).affectedRows).toBe(1);

      const d = await una<{ id: string }>(`insert into conductores (nombre, telefono) values ('Marta', '611') returning id`);
      expect((await db.query(`update conductores set telefono = '622' where id = $1`, [d.id])).affectedRows).toBe(1);

      const l = await una<{ id: string }>(
        `insert into licencias (referencia, ciudad, empresa_id, estado) values ('PRU-01', 'Prueba', $1, 'concedida') returning id`,
        [e.id],
      );
      expect((await db.query(`update licencias set coste = 10.5 where id = $1`, [l.id])).affectedRows).toBe(1);

      const c = await una<{ id: string }>(
        `insert into coches (matricula, empresa_id, licencia_id, conductor_id, trabajando)
         values ('9999 ZZZ', $1, $2, $3, true) returning id`,
        [e.id, l.id, d.id],
      );
      expect((await db.query(`update coches set marca_modelo = 'Toyota' where id = $1`, [c.id])).affectedRows).toBe(1);

      expect((await db.query(`delete from coches where id = $1`, [c.id])).affectedRows).toBe(1);
      expect((await db.query(`delete from licencias where id = $1`, [l.id])).affectedRows).toBe(1);
      expect((await db.query(`delete from conductores where id = $1`, [d.id])).affectedRows).toBe(1);
      expect((await db.query(`delete from empresas where id = $1`, [e.id])).affectedRows).toBe(1);
    });
  });

  it('borrar una empresa deja sus coches y licencias sin empresa', async () => {
    await comoAna(async () => {
      const e = await una<{ id: string }>(`insert into empresas (nombre) values ('Efímera') returning id`);
      await db.query(`insert into coches (matricula, empresa_id) values ('7777 KKK', $1)`, [e.id]);
      await db.query(`delete from empresas where id = $1`, [e.id]);
      expect((await una<{ empresa_id: string | null }>(`select empresa_id from coches where matricula = '7777 KKK'`)).empresa_id).toBeNull();
      await db.query(`delete from coches where matricula = '7777 KKK'`);
    });
  });

  it('authenticated no puede escribir en el historial directamente', async () => {
    const antes = await numero('select count(*) as n from historial');
    await expect(
      comoAna(() => db.query(`insert into historial (tabla, accion, descripcion) values ('coches', 'crear', 'falso')`)),
    ).rejects.toThrow(/permission denied|row-level security/i);
    await expect(comoAna(() => db.query(`update historial set descripcion = 'falso'`))).rejects.toThrow(
      /permission denied/i,
    );
    await expect(comoAna(() => db.query(`delete from historial`))).rejects.toThrow(/permission denied/i);
    await expect(comoAna(() => db.query(`truncate historial`))).rejects.toThrow(/permission denied/i);
    // tampoco llamando a la función interna
    await expect(
      comoAna(() => db.query(`select vtc_historial('coches', null, 'crear', 'falso', null)`)),
    ).rejects.toThrow(/permission denied/i);
    expect(await numero('select count(*) as n from historial')).toBe(antes);
    expect(await numero(`select count(*) as n from historial where descripcion = 'falso'`)).toBe(0);
  });

  it('perfiles: cada uno solo cambia el suyo; no se crean ni se borran a mano', async () => {
    await comoAna(async () => {
      expect((await db.query(`update perfiles set nombre = 'Ana María', ultimo_visto = now() where id = $1`, [U_ANA])).affectedRows).toBe(1);
      expect((await db.query(`update perfiles set nombre = 'Hackeado' where id = $1`, [U_LUIS])).affectedRows).toBe(0);
    });
    await expect(
      comoAna(() => db.query(`insert into perfiles (id, nombre) values ('22222222-2222-2222-2222-222222222222', 'X')`)),
    ).rejects.toThrow(/permission denied|foreign key|row-level security/i);
    await expect(comoAna(() => db.query(`delete from perfiles`))).rejects.toThrow(/permission denied/i);
    const r = await filas<{ nombre: string }>('select nombre from perfiles order by id');
    expect(r.map((f) => f.nombre)).toEqual(['Ana María', 'luis.garcia']);

    // el nombre nuevo es el que sale en el historial
    const desde = await ultimoHistorial();
    await comoAna(() => db.exec(`insert into empresas (nombre) values ('Tmp2'); delete from empresas where nombre = 'Tmp2';`));
    expect(new Set((await historialDesde(desde)).map((f) => f.usuario_nombre))).toEqual(new Set(['Ana María']));
  });

  it('anon no puede leer ni escribir nada', async () => {
    for (const t of TABLAS) {
      await expect(como('anon', null, () => db.query(`select * from ${t} limit 1`)), t).rejects.toThrow(
        /permission denied/i,
      );
    }
    for (const t of ['empresas', 'conductores', 'licencias', 'coches']) {
      await expect(como('anon', null, () => db.query(`delete from ${t}`)), t).rejects.toThrow(/permission denied/i);
    }
    await expect(como('anon', null, () => db.query(`insert into empresas (nombre) values ('Anon')`))).rejects.toThrow(
      /permission denied/i,
    );
    const c = await coche('1001 BBB');
    await expect(como('anon', null, () => db.query('select asignar_licencia($1, null)', [c.id]))).rejects.toThrow(
      /permission denied/i,
    );
    await expect(como('anon', null, () => db.query('select vtc_es_socio()'))).rejects.toThrow(/permission denied/i);
  });

  it('anon no tiene ningún privilegio sobre tablas ni políticas a su nombre', async () => {
    expect(
      await numero(
        `select count(*) as n from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'`,
      ),
    ).toBe(0);
    expect(
      await numero(`select count(*) as n from pg_policies where schemaname = 'public' and not (roles = '{authenticated}')`),
    ).toBe(0);
  });
});
