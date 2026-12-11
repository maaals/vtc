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
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const leer = (ruta: string) => readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8');
const SCHEMA = leer('../supabase/schema.sql');
const SEED = leer('../supabase/seed.sql');
const SOCIOS = leer('../supabase/socios.sql');
// El esquema tal como está AHORA en la base de datos en uso (el del último commit
// publicado). Sirve para comprobar que schema.sql la actualiza sin perder nada.
const SCHEMA_V1 = leer('./fixtures/schema-v1.sql');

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
  const NEGOCIO = ['empresas', 'conductores', 'licencias', 'coches', 'historial', 'ingresos'];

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
  const TABLAS = ['empresas', 'conductores', 'licencias', 'coches', 'perfiles', 'historial', 'ingresos'];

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
    for (const t of ['empresas', 'conductores', 'licencias', 'coches', 'ingresos']) {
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

// =====================================================================
// VENTA DE LICENCIAS, INGRESOS Y ACTUALIZACIÓN DE UNA BASE DE DATOS EN USO
// =====================================================================
// Las mismas comprobaciones se pasan dos veces: en una base de datos NUEVA y en
// una creada con el esquema anterior (tests/fixtures/schema-v1.sql), con datos y
// movimientos, y actualizada después con el schema.sql de ahora.

/** Espacio de no separación + símbolo: así escribe los importes la aplicación. */
const E = ' €';
const TABLAS_V1 = ['empresas', 'conductores', 'licencias', 'coches', 'perfiles', 'historial'];

/** Lo que haría un socio en el día a día (vale para el esquema anterior y para el nuevo). */
async function cambiosRealistas() {
  // Luis se registra por su cuenta después de instalar el esquema: sin autorizar
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'luis.garcia@example.com', '{}')`, [U_LUIS]);
  const bio1 = await idLicencia('BIO-01');
  const bio2 = await idLicencia('BIO-02');
  const mad1 = await idLicencia('MAD-01');
  await comoAna(async () => {
    const pepe = await una<{ id: string }>(`insert into conductores (nombre, telefono) values ('Pepe', '600 000 000') returning id`);
    await db.query(`update coches set licencia_id = $1 where matricula = '1001 BBB'`, [bio1]);
    await db.query(`update coches set trabajando = true where matricula = '1001 BBB'`);
    await db.query(`update coches set licencia_id = $1 where matricula = '1002 BBB'`, [bio2]);
    await db.query(`update coches set licencia_id = $1 where matricula = '1010 CCC'`, [mad1]);
    await db.query(`update licencias set coste = 60000, vencimiento_visado = '2027-06-30' where referencia = 'BIO-01'`);
    await db.query(`update licencias set coste = 55000.50 where referencia = 'BIO-02'`);
    await db.query(
      `update coches set tipo_coste = 'renting', coste = 450.5, fecha_inicio = '2026-07-03', conductor_id = $1 where matricula = '1001 BBB'`,
      [pepe.id],
    );
    await db.query(`insert into licencias (referencia, ciudad, notas) values ('VAL-01', 'Valencia', 'En trámite')`);
    await db.query(`update licencias set estado = 'concedida', fecha_concesion = '2026-11-20' where referencia = 'VAL-01'`);
    await db.query(`insert into empresas (nombre) values ('Gotham, S.L.')`);
    await db.query(`update perfiles set nombre = 'Ana María', ultimo_visto = '2026-12-01T10:00:00Z' where id = $1`, [U_ANA]);
  });
}

type Volcado = Record<string, Record<string, unknown>[]>;

/** Todas las filas de todas las tablas, tal cual. */
async function volcado(tablas: string[] = TABLAS_V1): Promise<Volcado> {
  const v: Volcado = {};
  for (const t of tablas) {
    v[t] = (await filas<{ f: Record<string, unknown> }>(`select to_jsonb(x) as f from public.${t} x order by x.id`)).map((r) => r.f);
  }
  return v;
}

/** Todo lo que define el esquema: columnas, restricciones, índices, triggers, funciones, políticas y permisos. */
async function estructura() {
  return {
    columnas: await filas(
      `select table_name, ordinal_position, column_name, data_type, is_nullable, column_default, numeric_precision, numeric_scale
         from information_schema.columns where table_schema = 'public' order by table_name, ordinal_position`,
    ),
    restricciones: await filas(
      `select conrelid::regclass::text as tabla, conname, contype, pg_get_constraintdef(oid) as def
         from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2`,
    ),
    indices: await filas(`select tablename, indexname, indexdef from pg_indexes where schemaname = 'public' order by 1, 2`),
    triggers: await filas(
      `select tgrelid::regclass::text as tabla, tgname, pg_get_triggerdef(oid) as def
         from pg_trigger where not tgisinternal order by 1, 2`,
    ),
    funciones: await filas(
      `select proname, pg_get_functiondef(oid) as def from pg_proc where pronamespace = 'public'::regnamespace order by 1`,
    ),
    permisosFunciones: await filas(
      `select routine_name, grantee, privilege_type from information_schema.routine_privileges
        where routine_schema = 'public' order by 1, 2, 3`,
    ),
    politicas: await filas(
      `select tablename, policyname, permissive, roles::text as roles, cmd, qual, with_check
         from pg_policies where schemaname = 'public' order by 1, 2`,
    ),
    permisosTablas: await filas(
      `select table_name, grantee, privilege_type from information_schema.role_table_grants
        where table_schema = 'public' order by 1, 2, 3`,
    ),
    permisosColumnas: await filas(
      `select table_name, column_name, grantee, privilege_type from information_schema.column_privileges
        where table_schema = 'public' order by 1, 2, 3, 4`,
    ),
    rls: await filas(
      `select relname, relrowsecurity, relforcerowsecurity from pg_class
        where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1`,
    ),
  };
}

/** Base de datos nueva: esquema de ahora + semilla + los cambios de un día normal. */
async function montarNueva() {
  db = new PGlite();
  await db.exec(STUBS);
  await db.exec(SCHEMA);
  await db.exec(SEED);
  await cambiosRealistas();
}

/** Base de datos en uso con el esquema anterior (sin actualizar todavía). */
async function montarV1() {
  db = new PGlite();
  await db.exec(STUBS);
  await db.exec(SCHEMA_V1);
  await db.exec(SEED);
  await cambiosRealistas();
}

/** Base de datos en uso, actualizada pegando schema.sql (dos veces, por si acaso). */
async function montarActualizada() {
  await montarV1();
  await db.exec(SCHEMA);
  await db.exec(SCHEMA);
}

const hoyMadrid = async () =>
  (await una<{ h: string }>(`select to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM-DD') as h`)).h;

interface LicenciaBD {
  id: string;
  estado: string;
  precio: number | null;
  fecha_venta: string | null;
  fecha_concesion: string | null;
}
const licencia = (ref: string) =>
  una<LicenciaBD>(
    `select id, estado, precio_venta::float8 as precio, to_char(fecha_venta, 'YYYY-MM-DD') as fecha_venta,
            to_char(fecha_concesion, 'YYYY-MM-DD') as fecha_concesion
       from licencias where referencia = $1`,
    [ref],
  );
const frasesDesde = async (desde: number) => (await historialDesde(desde)).map((f) => f.descripcion);

describe('actualización de una base de datos en uso (esquema anterior → schema.sql)', () => {
  let anterior: PGlite;
  let antes: Volcado;
  let tras1: Volcado;
  let tras2: Volcado;
  let estructura1: Awaited<ReturnType<typeof estructura>>;
  let estructura2: Awaited<ReturnType<typeof estructura>>;
  const v1 = { rechazaVendida: false, sinIngresos: false, sinColumnas: false, restriccion: '' };

  beforeAll(async () => {
    anterior = db;
    await montarV1();
    // un intruso que se registra antes de actualizar: no debe quedar autorizado
    await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'intruso@example.org', '{}')`, [U_INTRUSO]);

    // el punto de partida es el esquema anterior de verdad
    v1.rechazaVendida = await db.query(`update licencias set estado = 'vendida' where referencia = 'BIO-20'`).then(
      () => false,
      (e: Error) => /check/i.test(e.message),
    );
    v1.sinIngresos =
      (await numero(
        `select count(*) as n from information_schema.tables where table_schema = 'public' and table_name = 'ingresos'`,
      )) === 0;
    v1.sinColumnas =
      (await numero(
        `select count(*) as n from information_schema.columns
          where table_schema = 'public' and table_name = 'licencias' and column_name in ('precio_venta', 'fecha_venta')`,
      )) === 0;
    v1.restriccion = (
      await una<{ def: string }>(
        `select pg_get_constraintdef(oid) as def from pg_constraint where conrelid = 'public.licencias'::regclass and contype = 'c'`,
      )
    ).def;

    antes = await volcado();
    await db.exec(SCHEMA);
    tras1 = await volcado();
    estructura1 = await estructura();
    await db.exec(SCHEMA);
    tras2 = await volcado();
    estructura2 = await estructura();
  });

  afterAll(async () => {
    const mia = db;
    db = anterior;
    await mia.close();
  });

  it('parte del esquema anterior: sin «vendida», sin columnas de venta y sin tabla de ingresos', () => {
    expect(v1).toEqual({
      rechazaVendida: true,
      sinIngresos: true,
      sinColumnas: true,
      restriccion: expect.stringContaining("'concedida'"),
    });
    expect(v1.restriccion).not.toContain('vendida');
  });

  it('había datos y movimientos de verdad antes de actualizar', () => {
    expect(antes.empresas).toHaveLength(4);
    expect(antes.conductores).toHaveLength(1);
    expect(antes.licencias).toHaveLength(135);
    expect(antes.coches).toHaveLength(27);
    expect(antes.perfiles).toHaveLength(3);
    expect(antes.historial).toHaveLength(11);
    expect(antes.coches.filter((c) => c.licencia_id !== null)).toHaveLength(3);
    expect(antes.coches.filter((c) => c.trabajando === true)).toHaveLength(1);
  });

  it('no se pierde ni cambia ninguna fila de empresas, conductores, coches, perfiles ni historial', () => {
    for (const t of ['empresas', 'conductores', 'coches', 'perfiles', 'historial']) {
      expect(tras1[t].length, t).toBe(antes[t].length);
      expect(tras1[t], t).toEqual(antes[t]);
    }
  });

  it('las licencias quedan idénticas, con las dos columnas nuevas vacías', () => {
    expect(tras1.licencias).toHaveLength(antes.licencias.length);
    expect(tras1.licencias).toEqual(antes.licencias.map((l) => ({ ...l, precio_venta: null, fecha_venta: null })));
    // una muestra a mano, por si la comparación en bloque escondiera algo
    const bio1 = tras1.licencias.find((l) => l.referencia === 'BIO-01');
    expect(bio1).toMatchObject({ estado: 'concedida', coste: 60000, vencimiento_visado: '2027-06-30', ciudad: 'Bilbao' });
    const val = tras1.licencias.find((l) => l.referencia === 'VAL-01');
    expect(val).toMatchObject({ estado: 'concedida', fecha_concesion: '2026-11-20', notas: 'En trámite', precio_venta: null });
    expect(tras1.licencias.filter((l) => l.estado === 'pedida')).toHaveLength(107);
    expect(tras1.licencias.filter((l) => l.estado === 'concedida')).toHaveLength(28);
  });

  it('los coches conservan su licencia, su conductor y si están trabajando', async () => {
    const c = await una<Record<string, unknown>>(
      `select c.trabajando, c.tipo_coste, c.coste::float8 as coste, to_char(c.fecha_inicio, 'YYYY-MM-DD') as fecha_inicio,
              l.referencia, d.nombre as conductor
         from coches c join licencias l on l.id = c.licencia_id join conductores d on d.id = c.conductor_id
        where c.matricula = '1001 BBB'`,
    );
    expect(c).toEqual({
      trabajando: true,
      tipo_coste: 'renting',
      coste: 450.5,
      fecha_inicio: '2026-07-03',
      referencia: 'BIO-01',
      conductor: 'Pepe',
    });
    expect((await coche('1002 BBB')).licencia_id).toBe(await idLicencia('BIO-02'));
    expect((await coche('1010 CCC')).licencia_id).toBe(await idLicencia('MAD-01'));
  });

  it('el historial se conserva entero, con sus frases y sus autores', () => {
    expect(tras1.historial.map((h) => h.descripcion)).toEqual(antes.historial.map((h) => h.descripcion));
    expect(tras1.historial.map((h) => h.descripcion)).toEqual(
      expect.arrayContaining([
        'asignó el 1001 BBB a Bilbao (licencia BIO-01)',
        'puso a trabajar el 1001 BBB',
        'editó la licencia BIO-01 (coste, visado)',
        'marcó como concedida la licencia VAL-01',
      ]),
    );
    expect(new Set(tras1.historial.map((h) => h.usuario_nombre))).toEqual(new Set(['Ana']));
  });

  it('nadie gana ni pierde acceso: perfiles.autorizado queda igual', async () => {
    const r = await filas<{ id: string; nombre: string; autorizado: boolean }>('select id, nombre, autorizado from perfiles order by id');
    expect(r).toEqual([
      { id: U_ANA, nombre: 'Ana María', autorizado: true },
      { id: U_LUIS, nombre: 'luis.garcia', autorizado: false },
      { id: U_INTRUSO, nombre: 'intruso', autorizado: false },
    ]);
    await comoAna(async () => expect(await numero('select count(*) as n from coches')).toBe(27));
    await comoLuis(async () => expect(await numero('select count(*) as n from coches')).toBe(0));
  });

  it('ejecutarlo otra vez no cambia nada (ni datos ni estructura)', () => {
    expect(tras2).toEqual(tras1);
    expect(estructura2).toEqual(estructura1);
  });

  it('actualizar no escribe nada en el historial ni crea ingresos', async () => {
    expect(await numero('select count(*) as n from historial')).toBe(antes.historial.length);
    expect(await numero('select count(*) as n from ingresos')).toBe(0);
  });

  it('sustituye la restricción antigua de estados por la nueva (una sola)', async () => {
    const r = await filas<{ conname: string; def: string }>(
      `select conname, pg_get_constraintdef(oid) as def from pg_constraint
        where conrelid = 'public.licencias'::regclass and contype = 'c' order by conname`,
    );
    expect(r.map((x) => x.conname)).toEqual(['licencias_estado_check', 'licencias_venta_check']);
    expect(r[0].def).toContain("'pedida'");
    expect(r[0].def).toContain("'concedida'");
    expect(r[0].def).toContain("'vendida'");
    await expect(
      comoAna(() => db.query(`insert into licencias (referencia, ciudad, estado) values ('BIO-91', 'Bilbao', 'otra')`)),
    ).rejects.toThrow(/check/i);
    expect(await numero(`select count(*) as n from licencias where referencia = 'BIO-91'`)).toBe(0);
  });

  it('queda con la misma estructura que una base de datos nueva', async () => {
    const actualizada = db;
    db = new PGlite();
    try {
      await db.exec(STUBS);
      await db.exec(SCHEMA);
      const nueva = await estructura();
      expect(Object.keys(nueva)).toEqual(Object.keys(estructura2));
      for (const [clave, valor] of Object.entries(nueva)) {
        expect(estructura2[clave as keyof typeof estructura2], clave).toEqual(valor);
      }
      // y no es una comparación vacía
      expect(nueva.columnas.length).toBeGreaterThan(50);
      expect(nueva.funciones.length).toBeGreaterThan(18);
      expect(nueva.politicas).toHaveLength(23);
      expect(nueva.triggers.length).toBeGreaterThanOrEqual(11);
    } finally {
      await db.close();
      db = actualizada;
    }
  });

  it('una base de datos anterior VACÍA también se actualiza', async () => {
    const actualizada = db;
    db = new PGlite();
    try {
      await db.exec(STUBS);
      await db.exec(SCHEMA_V1);
      await db.exec(SCHEMA);
      await db.exec(SCHEMA);
      await db.exec(SEED);
      expect(await numero('select count(*) as n from licencias')).toBe(134);
      expect(await numero('select count(*) as n from licencias where precio_venta is not null or fecha_venta is not null')).toBe(0);
    } finally {
      await db.close();
      db = actualizada;
    }
  });
});

describe.each([
  ['base de datos nueva', montarNueva],
  ['base de datos actualizada desde el esquema anterior', montarActualizada],
])('venta de licencias e ingresos · %s', (_nombre, montar) => {
  let anterior: PGlite;

  beforeAll(async () => {
    anterior = db;
    await montar();
  });

  afterAll(async () => {
    const mia = db;
    db = anterior;
    await mia.close();
  });

  it('los importes y los meses se escriben como en España', async () => {
    const r = await comoAna(() =>
      una(
        `select vtc_euros(80000) as a, vtc_euros(1234567.5) as b, vtc_euros(0) as c, vtc_euros(999.999) as d,
                vtc_euros(12.3) as e, vtc_euros(null) as f, vtc_euros(1000) as g, vtc_euros(9999999999.99) as h,
                vtc_mes('2026-11-01') as i, vtc_mes('2027-01-01') as j, vtc_mes('2026-09-01') as k`,
      ),
    );
    expect(r).toEqual({
      a: `80.000,00${E}`,
      b: `1.234.567,50${E}`,
      c: `0,00${E}`,
      d: `1.000,00${E}`,
      e: `12,30${E}`,
      f: '—',
      g: `1.000,00${E}`,
      h: `9.999.999.999,99${E}`,
      i: 'noviembre de 2026',
      j: 'enero de 2027',
      k: 'septiembre de 2026',
    });
  });

  // ------------------------------------------------------------- venta

  it('una licencia pedida no se puede vender', async () => {
    const desde = await ultimoHistorial();
    await expect(
      comoAna(() => db.query(`update licencias set estado = 'vendida', precio_venta = 1000 where referencia = 'MAD-05'`)),
    ).rejects.toThrow('Solo se puede vender una licencia concedida.');
    expect(await licencia('MAD-05')).toMatchObject({ estado: 'pedida', precio: null, fecha_venta: null });
    expect(await ultimoHistorial()).toBe(desde);
  });

  it('para vender hace falta el precio, y no puede ser negativo', async () => {
    await expect(comoAna(() => db.query(`update licencias set estado = 'vendida' where referencia = 'BIO-20'`))).rejects.toThrow(
      'Para vender la licencia hay que indicar el precio de venta.',
    );
    await expect(
      comoAna(() => db.query(`update licencias set estado = 'vendida', precio_venta = -1 where referencia = 'BIO-20'`)),
    ).rejects.toThrow('El precio de venta no puede ser negativo.');
    expect(await licencia('BIO-20')).toMatchObject({ estado: 'concedida', precio: null, fecha_venta: null });
  });

  it('vender una licencia sin coche: queda vendida, con su precio y la fecha de hoy (hora peninsular)', async () => {
    const desde = await ultimoHistorial();
    const hoy = await hoyMadrid();
    await comoAna(() => db.query(`update licencias set estado = 'vendida', precio_venta = 80000 where referencia = 'BIO-20'`));
    const l = await licencia('BIO-20');
    expect(l).toMatchObject({ estado: 'vendida', precio: 80000, fecha_venta: hoy });
    const h = await historialDesde(desde);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({
      usuario_nombre: 'Ana María',
      tabla: 'licencias',
      accion: 'vendida',
      descripcion: `vendió la licencia BIO-20 por 80.000,00${E}`,
      cambios: {
        estado: { antes: 'concedida', despues: 'vendida' },
        precio_venta: { antes: null, despues: 80000 },
        fecha_venta: { antes: null, despues: hoy },
      },
    });
    expect(await numero(`select count(*) as n from historial where registro_id = $1 and accion = 'vendida'`, [l.id])).toBe(1);

    // si se indica la fecha, se respeta; el precio puede ser 0 (regalada)
    await comoAna(() =>
      db.query(`update licencias set estado = 'vendida', precio_venta = 0, fecha_venta = '2026-11-15' where referencia = 'BIO-21'`),
    );
    expect(await licencia('BIO-21')).toMatchObject({ estado: 'vendida', precio: 0, fecha_venta: '2026-11-15' });
    expect((await frasesDesde(desde)).slice(1)).toEqual([`vendió la licencia BIO-21 por 0,00${E}`]);
  });

  it('al vender una licencia con coche, el coche queda sin asignar (y si trabajaba, se para)', async () => {
    const desde = await ultimoHistorial();
    expect(await coche('1001 BBB')).toMatchObject({ licencia_id: await idLicencia('BIO-01'), trabajando: true });
    await comoAna(() => db.query(`update licencias set estado = 'vendida', precio_venta = 1234567.5 where referencia = 'BIO-01'`));
    expect(await coche('1001 BBB')).toMatchObject({ licencia_id: null, trabajando: false });
    const h = await historialDesde(desde);
    expect(h.map((f) => f.descripcion)).toEqual([
      `vendió la licencia BIO-01 por 1.234.567,50${E}`,
      'quitó la licencia al 1001 BBB',
      'paró el 1001 BBB',
    ]);
    expect(h.map((f) => [f.tabla, f.accion])).toEqual([
      ['licencias', 'vendida'],
      ['coches', 'desasignar'],
      ['coches', 'parado'],
    ]);
    expect(new Set(h.map((f) => f.usuario_nombre))).toEqual(new Set(['Ana María']));

    // coche parado: solo pierde la licencia
    const desde2 = await ultimoHistorial();
    await comoAna(() => db.query(`update licencias set estado = 'vendida', precio_venta = 70000 where referencia = 'BIO-02'`));
    expect(await coche('1002 BBB')).toMatchObject({ licencia_id: null, trabajando: false });
    expect(await frasesDesde(desde2)).toEqual([`vendió la licencia BIO-02 por 70.000,00${E}`, 'quitó la licencia al 1002 BBB']);
    // los demás coches no se enteran
    expect((await coche('1010 CCC')).licencia_id).toBe(await idLicencia('MAD-01'));
    expect(await numero('select count(*) as n from coches where licencia_id is not null')).toBe(1);
  });

  it('una licencia vendida no se puede asignar a un coche: ni editando, ni al crearlo, ni con asignar_licencia', async () => {
    const desde = await ultimoHistorial();
    const vendida = await idLicencia('BIO-01');
    const c = await coche('1001 BBB');
    const error = 'La licencia BIO-01 está vendida: no se puede asignar a un coche.';
    await expect(
      comoAna(() => db.query(`update coches set licencia_id = $1 where matricula = '1001 BBB'`, [vendida])),
    ).rejects.toThrow(error);
    await expect(
      comoAna(() => db.query(`update coches set licencia_id = $1, trabajando = true where matricula = '1001 BBB'`, [vendida])),
    ).rejects.toThrow(error);
    await expect(
      comoAna(() => db.query(`insert into coches (matricula, licencia_id) values ('4444 HHH', $1)`, [vendida])),
    ).rejects.toThrow(error);
    await expect(comoAna(() => db.query('select asignar_licencia($1, $2)', [c.id, vendida]))).rejects.toThrow(error);
    // tampoco quitándosela "de paso" a otro coche: el que tiene MAD-01 no la pierde
    const otro = await coche('1010 CCC');
    await expect(comoAna(() => db.query('select asignar_licencia($1, $2)', [otro.id, vendida]))).rejects.toThrow(error);
    expect((await coche('1010 CCC')).licencia_id).toBe(await idLicencia('MAD-01'));
    expect((await coche('1001 BBB')).licencia_id).toBeNull();
    expect(await numero(`select count(*) as n from coches where matricula = '4444 HHH'`)).toBe(0);
    expect(await ultimoHistorial()).toBe(desde);
  });

  it('las comprobaciones de venta también bloquean la fila de la licencia (operaciones simultáneas)', async () => {
    const def = async (f: string) =>
      (await una<{ d: string }>(`select pg_get_functiondef('public.${f}'::regproc) as d`)).d.toLowerCase();
    expect(await def('vtc_coches_reglas')).toMatch(/from public\.licencias where id = new\.licencia_id for share/);
    expect(await def('asignar_licencia')).toMatch(/from public\.licencias where id = p_licencia for update/);
  });

  it('cambiar el precio o la fecha de una licencia vendida es una edición normal', async () => {
    const desde = await ultimoHistorial();
    await comoAna(() =>
      db.query(`update licencias set precio_venta = 82000.5, fecha_venta = '2026-12-01' where referencia = 'BIO-20'`),
    );
    expect(await licencia('BIO-20')).toMatchObject({ estado: 'vendida', precio: 82000.5, fecha_venta: '2026-12-01' });
    const h = await historialDesde(desde);
    expect(h.map((f) => f.descripcion)).toEqual(['editó la licencia BIO-20 (fecha de venta, precio de venta)']);
    expect(h[0]).toMatchObject({
      accion: 'editar',
      cambios: { precio_venta: { antes: 80000, despues: 82000.5 }, fecha_venta: { despues: '2026-12-01' } },
    });
    await comoAna(() => db.query(`update licencias set precio_venta = 82000 where referencia = 'BIO-20'`));
    expect((await frasesDesde(desde)).slice(1)).toEqual(['editó la licencia BIO-20 (precio de venta)']);

    // una vendida no puede quedarse sin precio; sin fecha se pone la de hoy
    await expect(comoAna(() => db.query(`update licencias set precio_venta = null where referencia = 'BIO-20'`))).rejects.toThrow(
      'Para vender la licencia hay que indicar el precio de venta.',
    );
    await expect(comoAna(() => db.query(`update licencias set precio_venta = -5 where referencia = 'BIO-20'`))).rejects.toThrow(
      'El precio de venta no puede ser negativo.',
    );
    await comoAna(() => db.query(`update licencias set fecha_venta = null where referencia = 'BIO-20'`));
    expect(await licencia('BIO-20')).toMatchObject({ estado: 'vendida', precio: 82000, fecha_venta: await hoyMadrid() });
    await comoAna(() => db.query(`update licencias set fecha_venta = '2026-12-01' where referencia = 'BIO-20'`));
  });

  it('una licencia que no está vendida nunca tiene precio ni fecha de venta', async () => {
    const desde = await ultimoHistorial();
    await comoAna(() =>
      db.query(`update licencias set precio_venta = 5, fecha_venta = '2026-01-01' where referencia in ('BIO-22', 'MAD-05')`),
    );
    expect(await licencia('BIO-22')).toMatchObject({ estado: 'concedida', precio: null, fecha_venta: null });
    expect(await licencia('MAD-05')).toMatchObject({ estado: 'pedida', precio: null, fecha_venta: null });
    expect(await ultimoHistorial()).toBe(desde); // no ha cambiado nada: sin historial
    await comoAna(() =>
      db.query(
        `insert into licencias (referencia, ciudad, estado, precio_venta, fecha_venta) values ('TMP-V1', 'Temporal', 'concedida', 10, '2026-01-01')`,
      ),
    );
    expect(await licencia('TMP-V1')).toMatchObject({ estado: 'concedida', precio: null, fecha_venta: null });
    await comoAna(() => db.query(`delete from licencias where referencia = 'TMP-V1'`));

    // y aunque el trigger no estuviera, la restricción de la tabla lo impide
    await db.exec('alter table public.licencias disable trigger vtc_licencias_antes');
    try {
      await expect(db.query(`update licencias set precio_venta = 5 where referencia = 'BIO-22'`)).rejects.toThrow(/licencias_venta_check/);
      await expect(db.query(`update licencias set fecha_venta = '2026-01-01' where referencia = 'BIO-22'`)).rejects.toThrow(
        /licencias_venta_check/,
      );
      await expect(db.query(`update licencias set estado = 'vendida' where referencia = 'BIO-22'`)).rejects.toThrow(/licencias_venta_check/);
      await expect(
        db.query(`update licencias set estado = 'vendida', precio_venta = -1, fecha_venta = '2026-01-01' where referencia = 'BIO-22'`),
      ).rejects.toThrow(/licencias_venta_check/);
      await expect(db.query(`update licencias set precio_venta = null where referencia = 'BIO-20'`)).rejects.toThrow(/licencias_venta_check/);
      await expect(db.query(`update licencias set estado = 'regalada' where referencia = 'BIO-22'`)).rejects.toThrow(/licencias_estado_check/);
    } finally {
      await db.exec('alter table public.licencias enable trigger vtc_licencias_antes');
    }
    expect(await licencia('BIO-22')).toMatchObject({ estado: 'concedida', precio: null, fecha_venta: null });
  });

  it('una licencia vendida no puede volver directamente a pedida', async () => {
    await expect(comoAna(() => db.query(`update licencias set estado = 'pedida' where referencia = 'BIO-02'`))).rejects.toThrow(
      'Para anular la venta, la licencia tiene que volver a «concedida».',
    );
    expect(await licencia('BIO-02')).toMatchObject({ estado: 'vendida', precio: 70000 });
  });

  it('anular la venta: vuelve a concedida, sin precio ni fecha, y se puede volver a usar', async () => {
    const desde = await ultimoHistorial();
    const antes = await licencia('BIO-20');
    await comoAna(() => db.query(`update licencias set estado = 'concedida' where referencia = 'BIO-20'`));
    expect(await licencia('BIO-20')).toEqual({ ...antes, estado: 'concedida', precio: null, fecha_venta: null });
    const h = await historialDesde(desde);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({
      tabla: 'licencias',
      accion: 'venta_anulada',
      descripcion: 'anuló la venta de la licencia BIO-20',
      cambios: {
        estado: { antes: 'vendida', despues: 'concedida' },
        precio_venta: { antes: 82000, despues: null },
        fecha_venta: { antes: '2026-12-01', despues: null },
      },
    });

    // aunque la misma sentencia intente conservar el precio, se borra
    await comoAna(() =>
      db.query(`update licencias set estado = 'concedida', precio_venta = 5, fecha_venta = '2026-01-01' where referencia = 'BIO-21'`),
    );
    expect(await licencia('BIO-21')).toMatchObject({ estado: 'concedida', precio: null, fecha_venta: null });
    expect((await frasesDesde(desde)).slice(1)).toEqual(['anuló la venta de la licencia BIO-21']);

    // vuelve a servir: se asigna y el coche trabaja
    const lic = await preparar('1003 BBB', 'BIO-20', true);
    expect(await coche('1003 BBB')).toMatchObject({ licencia_id: lic, trabajando: true });
    const c = await coche('1004 BBB');
    const bio21 = await idLicencia('BIO-21');
    await comoAna(() => db.query('select asignar_licencia($1, $2)', [c.id, bio21]));
    expect((await coche('1004 BBB')).licencia_id).toBe(bio21);
  });

  it('se puede dar de alta una licencia que ya está vendida (importación), siempre con su precio', async () => {
    const desde = await ultimoHistorial();
    await expect(
      comoAna(() => db.query(`insert into licencias (referencia, ciudad, estado) values ('IMP-01', 'Importada', 'vendida')`)),
    ).rejects.toThrow('Para vender la licencia hay que indicar el precio de venta.');
    await comoAna(() =>
      db.query(
        `insert into licencias (referencia, ciudad, estado, coste, precio_venta) values ('IMP-01', 'Importada', 'vendida', 50000, 70000)`,
      ),
    );
    expect(await licencia('IMP-01')).toMatchObject({ estado: 'vendida', precio: 70000, fecha_venta: await hoyMadrid() });
    await comoAna(() => db.query(`delete from licencias where referencia = 'IMP-01'`));
    expect(await frasesDesde(desde)).toEqual(['añadió la licencia IMP-01 en Importada', 'borró la licencia IMP-01 de Importada']);
  });

  it('las reglas de siempre siguen igual: pedida ↔ concedida, trabajar y borrar', async () => {
    const desde = await ultimoHistorial();
    await comoAna(() => db.query(`update licencias set estado = 'pedida', fecha_concesion = null where referencia = 'BIO-20'`));
    expect(await coche('1003 BBB')).toMatchObject({ licencia_id: await idLicencia('BIO-20'), trabajando: false });
    await comoAna(() => db.query(`update licencias set estado = 'concedida' where referencia = 'BIO-20'`));
    expect((await licencia('BIO-20')).fecha_concesion).toBe(await hoyMadrid());
    await comoAna(() => db.query(`update coches set trabajando = true where matricula = '1003 BBB'`));
    expect(await frasesDesde(desde)).toEqual([
      'volvió a marcar como pedida la licencia BIO-20',
      'paró el 1003 BBB',
      'marcó como concedida la licencia BIO-20',
      'puso a trabajar el 1003 BBB',
    ]);
    await expect(
      comoAna(() => db.query(`update coches set trabajando = true where matricula = '1010 CCC'`)),
    ).rejects.toThrow(/todavía no está concedida/);
    // borrar una licencia vendida no afecta a ningún coche
    const coches = await numero('select count(*) as n from coches where licencia_id is not null');
    await comoAna(() => db.query(`delete from licencias where referencia = 'BIO-02'`));
    expect(await numero('select count(*) as n from coches where licencia_id is not null')).toBe(coches);
  });

  // ---------------------------------------------------------- ingresos

  it('apuntar ingresos: toma la matrícula del coche y queda en el historial', async () => {
    const desde = await ultimoHistorial();
    const c = await coche('1004 BBB');
    const i = await comoAna(() =>
      una<{ id: string; matricula: string; notas: string | null; mes: string; importe: number }>(
        `insert into ingresos (coche_id, mes, importe) values ($1, '2026-11-01', 3200)
         returning id, matricula, notas, to_char(mes, 'YYYY-MM-DD') as mes, importe::float8 as importe`,
        [c.id],
      ),
    );
    expect(i).toMatchObject({ matricula: '1004 BBB', notas: null, mes: '2026-11-01', importe: 3200 });
    const h = await historialDesde(desde);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({
      usuario_nombre: 'Ana María',
      usuario_id: U_ANA,
      tabla: 'ingresos',
      accion: 'crear',
      descripcion: `apuntó 3.200,00${E} de ingresos del 1004 BBB en noviembre de 2026`,
      cambios: null,
    });
    expect(await numero(`select count(*) as n from historial where tabla = 'ingresos' and registro_id = $1`, [i.id])).toBe(1);

    // la matrícula que mande el cliente no cuenta: manda la del coche; las notas vacías son null
    const otro = await comoAna(() =>
      una<{ matricula: string; notas: string | null }>(
        `insert into ingresos (coche_id, matricula, mes, importe, notas) values ($1, 'FALSA', '2026-10-01', 0, '   ')
         returning matricula, notas`,
        [c.id],
      ),
    );
    expect(otro).toEqual({ matricula: '1004 BBB', notas: null });
    expect((await frasesDesde(desde)).slice(1)).toEqual([`apuntó 0,00${E} de ingresos del 1004 BBB en octubre de 2026`]);
  });

  it('ingresos: el mes es siempre el día 1, el importe no es negativo y no se repite coche y mes', async () => {
    const desde = await ultimoHistorial();
    const c = await coche('1004 BBB');
    const insertar = (mes: string, importe: number | null, cocheId: string | null = c.id) =>
      comoAna(() => db.query(`insert into ingresos (coche_id, mes, importe) values ($1, $2, $3)`, [cocheId, mes, importe]));
    await expect(insertar('2026-12-15', 100)).rejects.toThrow(/ingresos_mes_check/);
    await expect(insertar('2026-12-31', 100)).rejects.toThrow(/ingresos_mes_check/);
    await expect(insertar('2026-12-01', -0.01)).rejects.toThrow(/ingresos_importe_check/);
    await expect(insertar('2026-12-01', null)).rejects.toThrow(/null value|not-null/i);
    await expect(insertar('2026-11-01', 5)).rejects.toThrow(/ingresos_coche_mes_key/);
    await expect(insertar('2026-12-01', 5, '11111111-1111-1111-1111-111111111111')).rejects.toThrow(
      'El coche no existe (puede que otro socio lo haya borrado).',
    );
    await expect(insertar('2026-12-01', 5, null)).rejects.toThrow('Indica el coche de los ingresos.');
    await expect(
      comoAna(() => db.query(`update ingresos set mes = '2026-11-02' where coche_id = $1 and mes = '2026-11-01'`, [c.id])),
    ).rejects.toThrow(/ingresos_mes_check/);
    await expect(
      comoAna(() => db.query(`update ingresos set importe = -1 where coche_id = $1 and mes = '2026-11-01'`, [c.id])),
    ).rejects.toThrow(/ingresos_importe_check/);
    expect(await numero('select count(*) as n from ingresos')).toBe(2);
    expect(await ultimoHistorial()).toBe(desde);
    // el mismo mes en OTRO coche sí vale
    const d = await coche('1005 BBB');
    await insertar('2026-11-01', 2800.75, d.id);
    expect(await numero(`select count(*) as n from ingresos where mes = '2026-11-01'`)).toBe(2);
    expect((await una<{ t: number }>(`select sum(importe)::float8 as t from ingresos where mes = '2026-11-01'`)).t).toBe(6000.75);
  });

  it('guardar otra vez el mismo coche y mes sustituye el importe (upsert)', async () => {
    const desde = await ultimoHistorial();
    const c = await coche('1004 BBB');
    const guardar = (importe: number) =>
      comoAna(() =>
        db.query(
          `insert into ingresos (coche_id, mes, importe) values ($1, '2026-11-01', $2)
           on conflict (coche_id, mes) do update set importe = excluded.importe`,
          [c.id, importe],
        ),
      );
    await guardar(3500);
    expect(
      await filas(`select importe::float8 as importe, matricula from ingresos where coche_id = $1 and mes = '2026-11-01'`, [c.id]),
    ).toEqual([{ importe: 3500, matricula: '1004 BBB' }]);
    const h = await historialDesde(desde);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({
      tabla: 'ingresos',
      accion: 'editar',
      descripcion: `cambió a 3.500,00${E} los ingresos del 1004 BBB de noviembre de 2026`,
      cambios: { importe: { antes: 3200, despues: 3500 } },
    });
    // el mismo importe otra vez: ni cambia ni escribe historial
    await guardar(3500);
    expect(await ultimoHistorial()).toBe(desde + 1);
    // solo las notas
    await comoAna(() =>
      db.query(`update ingresos set notas = 'Faltan dos días' where coche_id = $1 and mes = '2026-11-01'`, [c.id]),
    );
    // importe y notas a la vez: una sola frase, la del importe
    await comoAna(() =>
      db.query(`update ingresos set notas = null, importe = 3600.4 where coche_id = $1 and mes = '2026-11-01'`, [c.id]),
    );
    expect((await frasesDesde(desde)).slice(1)).toEqual([
      'editó los ingresos del 1004 BBB de noviembre de 2026 (notas)',
      `cambió a 3.600,40${E} los ingresos del 1004 BBB de noviembre de 2026`,
    ]);
    expect(await numero('select count(*) as n from ingresos where coche_id = $1', [c.id])).toBe(2);
  });

  it('borrar un apunte de ingresos', async () => {
    const desde = await ultimoHistorial();
    const c = await coche('1004 BBB');
    await comoAna(async () => {
      expect((await db.query(`delete from ingresos where coche_id = $1 and mes = '2026-10-01'`, [c.id])).affectedRows).toBe(1);
    });
    const h = await historialDesde(desde);
    expect(h.map((f) => [f.tabla, f.accion, f.descripcion])).toEqual([
      ['ingresos', 'borrar', 'borró los ingresos del 1004 BBB de octubre de 2026'],
    ]);
    expect(h[0].cambios).toMatchObject({ matricula: '1004 BBB', mes: '2026-10-01', importe: 0 });
  });

  it('si se corrige la matrícula los apuntes la siguen; si se borra el coche, se conservan', async () => {
    const c = await comoAna(() => una<{ id: string }>(`insert into coches (matricula) values ('5555 JJJ') returning id`));
    await comoAna(() =>
      db.query(
        `insert into ingresos (coche_id, mes, importe, notas) values ($1, '2026-09-01', 1000, 'Septiembre'), ($1, '2026-10-01', 1500.5, null)`,
        [c.id],
      ),
    );
    const desde = await ultimoHistorial();
    await comoAna(() => db.query(`update coches set matricula = '5556jjj' where id = $1`, [c.id]));
    expect(await filas(`select matricula from ingresos where coche_id = $1 order by mes`, [c.id])).toEqual([
      { matricula: '5556 JJJ' },
      { matricula: '5556 JJJ' },
    ]);
    expect(await frasesDesde(desde)).toEqual(['editó el coche 5556 JJJ (matrícula)']);

    const antes = await numero('select count(*) as n from ingresos');
    const desde2 = await ultimoHistorial();
    await comoAna(() => db.query(`delete from coches where id = $1`, [c.id]));
    expect(await numero('select count(*) as n from ingresos')).toBe(antes);
    expect(
      await filas(
        `select coche_id, matricula, to_char(mes, 'YYYY-MM-DD') as mes, importe::float8 as importe, notas
           from ingresos where matricula = '5556 JJJ' order by mes`,
      ),
    ).toEqual([
      { coche_id: null, matricula: '5556 JJJ', mes: '2026-09-01', importe: 1000, notas: 'Septiembre' },
      { coche_id: null, matricula: '5556 JJJ', mes: '2026-10-01', importe: 1500.5, notas: null },
    ]);
    expect(await frasesDesde(desde2)).toEqual(['borró el coche 5556 JJJ']);

    // los apuntes de un coche borrado se pueden corregir y borrar
    const desde3 = await ultimoHistorial();
    await comoAna(async () => {
      await db.query(`update ingresos set importe = 1100 where matricula = '5556 JJJ' and mes = '2026-09-01'`);
      await db.query(`delete from ingresos where matricula = '5556 JJJ' and mes = '2026-09-01'`);
      await db.query(`delete from ingresos where matricula = '5556 JJJ'`);
    });
    expect(await frasesDesde(desde3)).toEqual([
      `cambió a 1.100,00${E} los ingresos del 5556 JJJ de septiembre de 2026`,
      'borró los ingresos del 5556 JJJ de septiembre de 2026',
      'borró los ingresos del 5556 JJJ de octubre de 2026',
    ]);
  });

  // ---------------------------------------------------------- seguridad

  it('RLS de ingresos: el socio autorizado lee, crea, cambia y borra', async () => {
    const c = await coche('1006 BBB');
    await comoAna(async () => {
      expect(await numero('select count(*) as n from ingresos')).toBe(2);
      const i = await una<{ id: string }>(`insert into ingresos (coche_id, mes, importe) values ($1, '2026-08-01', 10) returning id`, [c.id]);
      expect((await db.query(`update ingresos set importe = 20 where id = $1`, [i.id])).affectedRows).toBe(1);
      expect((await db.query(`delete from ingresos where id = $1`, [i.id])).affectedRows).toBe(1);
    });
  });

  it('RLS: un usuario sin autorizar no ve ni toca los ingresos, ni puede vender licencias', async () => {
    const desde = await ultimoHistorial();
    const c = await coche('1006 BBB');
    await comoLuis(async () => {
      expect((await una<{ s: boolean }>('select vtc_es_socio() as s')).s).toBe(false);
      expect(await numero('select count(*) as n from ingresos')).toBe(0);
      expect((await db.query(`update ingresos set importe = 1`)).affectedRows).toBe(0);
      expect((await db.query(`delete from ingresos`)).affectedRows).toBe(0);
      expect((await db.query(`update licencias set estado = 'vendida', precio_venta = 1`)).affectedRows).toBe(0);
      expect((await db.query(`update licencias set estado = 'concedida'`)).affectedRows).toBe(0);
    });
    await expect(
      comoLuis(() => db.query(`insert into ingresos (coche_id, matricula, mes, importe) values (null, '1006 BBB', '2026-08-01', 10)`)),
    ).rejects.toThrow(/row-level security/i);
    // con el id de un coche de verdad tampoco: ni siquiera lo ve
    await expect(
      comoLuis(() => db.query(`insert into ingresos (coche_id, mes, importe) values ($1, '2026-08-01', 10)`, [c.id])),
    ).rejects.toThrow(/El coche no existe|row-level security/i);
    await expect(
      comoLuis(() =>
        db.query(
          `insert into ingresos (coche_id, matricula, mes, importe) values (null, '1006 BBB', '2026-08-01', 10)
           on conflict (coche_id, mes) do update set importe = excluded.importe`,
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
    expect(await numero('select count(*) as n from ingresos')).toBe(2);
    expect(await numero(`select count(*) as n from licencias where estado = 'vendida'`)).toBe(1);
    expect(await ultimoHistorial()).toBe(desde);
  });

  it('anon no puede leer ni escribir ingresos, ni vender, ni usar las funciones nuevas', async () => {
    const c = await coche('1006 BBB');
    for (const sql of [
      `select * from ingresos limit 1`,
      `insert into ingresos (coche_id, mes, importe) values ('${c.id}', '2026-08-01', 10)`,
      `update ingresos set importe = 1`,
      `delete from ingresos`,
      `truncate ingresos`,
      `update licencias set estado = 'vendida', precio_venta = 1`,
      `select vtc_euros(1)`,
      `select vtc_mes('2026-01-01')`,
    ]) {
      await expect(como('anon', null, () => db.query(sql)), sql).rejects.toThrow(/permission denied/i);
    }
    expect(
      await numero(
        `select count(*) as n from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'`,
      ),
    ).toBe(0);
    expect(
      await numero(`select count(*) as n from pg_policies where schemaname = 'public' and not (roles = '{authenticated}')`),
    ).toBe(0);
    expect(await numero(`select count(*) as n from pg_policies where schemaname = 'public' and tablename = 'ingresos'`)).toBe(4);
    expect(
      await filas(
        `select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`,
      ),
    ).toEqual([]);
  });

  it('el historial sigue sin poder escribirse a mano (tampoco con las funciones nuevas)', async () => {
    const antes = await numero('select count(*) as n from historial');
    await expect(
      comoAna(() => db.query(`insert into historial (tabla, accion, descripcion) values ('ingresos', 'crear', 'falso')`)),
    ).rejects.toThrow(/permission denied|row-level security/i);
    await expect(comoAna(() => db.query(`update historial set descripcion = 'falso'`))).rejects.toThrow(/permission denied/i);
    await expect(comoAna(() => db.query(`delete from historial`))).rejects.toThrow(/permission denied/i);
    await expect(comoAna(() => db.query(`truncate historial`))).rejects.toThrow(/permission denied/i);
    await expect(
      comoAna(() => db.query(`select vtc_historial('ingresos', null, 'crear', 'falso', null)`)),
    ).rejects.toThrow(/permission denied/i);
    await expect(comoAna(() => db.query(`select vtc_ingresos_historial()`))).rejects.toThrow(/permission denied|trigger/i);
    await expect(
      comoLuis(() => db.query(`insert into historial (tabla, accion, descripcion) values ('ingresos', 'crear', 'falso')`)),
    ).rejects.toThrow(/permission denied|row-level security/i);
    expect(await numero('select count(*) as n from historial')).toBe(antes);
    expect(await numero(`select count(*) as n from historial where descripcion = 'falso'`)).toBe(0);
    // y el socio sigue leyéndolo, con las frases nuevas dentro
    await comoAna(async () => {
      expect(await numero(`select count(*) as n from historial where tabla = 'ingresos'`)).toBeGreaterThan(5);
      expect(await numero(`select count(*) as n from historial where accion in ('vendida', 'venta_anulada')`)).toBe(6);
    });
  });

  it('schema.sql se puede volver a ejecutar con ventas e ingresos ya apuntados: no toca nada', async () => {
    const tablas = [...TABLAS_V1, 'ingresos'];
    const antes = await volcado(tablas);
    expect(antes.ingresos).toHaveLength(2);
    expect(antes.licencias.filter((l) => l.estado === 'vendida')).toHaveLength(1);
    const estructuraAntes = await estructura();
    await db.exec(SCHEMA);
    await db.exec(SCHEMA);
    expect(await volcado(tablas)).toEqual(antes);
    expect(await estructura()).toEqual(estructuraAntes);
  });
});
