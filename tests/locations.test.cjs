const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

function setup() {
  const root = path.resolve(__dirname, '..');
  const cache = new Map();
  const permissions = new Set(['clientes.ver', 'clientes.editar', 'ventas.ver']);
  const calls = [];
  const responses = [];
  const client = {
    from(table) {
      const query = {};
      for (const method of [
        'select',
        'eq',
        'is',
        'neq',
        'limit',
        'order',
        'range',
        'update',
        'maybeSingle',
      ])
        query[method] = (...args) => {
          calls.push({ table, method, args });
          return query;
        };
      query.then = (resolve) =>
        Promise.resolve(responses.shift() ?? { data: null, error: null }).then(resolve);
      return query;
    },
  };
  const mocks = {
    'server-only': {},
    'next/cache': { revalidatePath() {} },
    '@/lib/activity/log': { logActivity: async () => {} },
    '@/lib/auth/requirePermission': {
      requirePermission: async (key) =>
        permissions.has(key) ? { ok: true, data: {} } : { ok: false, error: 'Sin permiso' },
    },
    '@/lib/supabase/server': { createClient: async () => client },
  };
  function load(file) {
    const filename = path.resolve(root, file);
    if (cache.has(filename)) return cache.get(filename).exports;
    const mod = new Module(filename, module);
    cache.set(filename, mod);
    mod.filename = filename;
    mod.paths = Module._nodeModulePaths(path.dirname(filename));
    const original = mod.require.bind(mod);
    mod.require = (name) => {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      if (name.startsWith('@/')) {
        const target = name.slice(2);
        return load(existsSync(path.join(root, `${target}.ts`)) ? `${target}.ts` : `${target}.tsx`);
      }
      return original(name);
    };
    mod._compile(
      ts.transpileModule(readFileSync(filename, 'utf8'), {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2020,
          esModuleInterop: true,
        },
        fileName: filename,
      }).outputText,
      filename,
    );
    return mod.exports;
  }
  return { load, permissions, calls, responses };
}

const customerId = '11111111-1111-4111-8111-111111111111';
const zoneId = '22222222-2222-4222-8222-222222222222';
const point = { lat: 19.4326, lng: -99.1332 };

test('map pins round-trip through the existing customer Maps link', () => {
  const { parseMapCoordinates, pointToMapsUrl } = setup().load('lib/locations/model.ts');
  assert.deepEqual(parseMapCoordinates(pointToMapsUrl(point)), point);
  assert.deepEqual(parseMapCoordinates('19.4326, -99.1332'), point);
  assert.deepEqual(parseMapCoordinates('https://maps.google.com/?q=19.4326,-99.1332'), point);
  assert.deepEqual(
    parseMapCoordinates('https://www.google.com/maps/search/?api=1&query=19.4326%2C-99.1332'),
    point,
  );
  assert.deepEqual(
    parseMapCoordinates('https://www.openstreetmap.org/?mlat=19.4326&mlon=-99.1332'),
    point,
  );
  assert.deepEqual(parseMapCoordinates('0, 0'), { lat: 0, lng: 0 });
});

test('a Google place pin takes priority over the camera and no location is invented', () => {
  const { parseMapCoordinates } = setup().load('lib/locations/model.ts');
  assert.deepEqual(
    parseMapCoordinates(
      'https://www.google.com/maps/place/Test/@20,-98,14z/data=!3d19.4326!4d-99.1332',
    ),
    point,
  );
  for (const input of [
    'https://www.google.com/maps/@20,-98,14z',
    'https://maps.app.goo.gl/abc',
    'https://google.com.evil.test/?q=19,-99',
    'https://example.com/?q=19,-99',
    'https://www.openstreetmap.org/?mlat=&mlon=',
    '91, 0',
    '0, 181',
    'NaN, 0',
    'Colonia Centro',
    'javascript:alert(1)',
  ])
    assert.equal(parseMapCoordinates(input), null, input);
});

test('location validation rejects invalid points, IDs and overlong addresses', () => {
  const { locationSchema } = setup().load('lib/locations/schemas.ts');
  const input = { customerId, address: '', zoneId: null };
  assert.equal(locationSchema.safeParse(input).success, true);
  assert.equal(locationSchema.safeParse({ ...input, coordinates: null }).success, true);
  for (const coordinates of [
    { lat: 91, lng: 0 },
    { lat: 0, lng: -181 },
    { lat: NaN, lng: 0 },
    { lat: Infinity, lng: 0 },
  ])
    assert.equal(locationSchema.safeParse({ ...input, coordinates }).success, false);
  assert.equal(locationSchema.safeParse({ ...input, customerId: 'bad' }).success, false);
  assert.equal(locationSchema.safeParse({ ...input, address: 'x'.repeat(201) }).success, false);
});

test('saving only a colony preserves an existing short map link and unrelated customer fields', async () => {
  const context = setup();
  context.responses.push(
    { data: { id: customerId, zone_id: null }, error: null },
    { data: { id: 'sale' }, error: null },
    { data: { id: zoneId }, error: null },
    {
      data: {
        id: customerId,
        name: 'Cliente',
        address: 'Calle 1',
        zone_id: zoneId,
        maps_url: 'https://maps.app.goo.gl/abc',
      },
      error: null,
    },
  );
  const { saveCustomerLocationAction } = context.load('lib/locations/actions.ts');
  const result = await saveCustomerLocationAction({
    customerId,
    zoneId,
    address: 'Calle 1',
    name: 'Do not change',
  });
  assert.equal(result.ok, true);
  const patch = context.calls.find((call) => call.method === 'update').args[0];
  assert.deepEqual(patch, { address: 'Calle 1', zone_id: zoneId });
  assert.equal(result.data.mapsUrl, 'https://maps.app.goo.gl/abc');
});

test('an explicit pin is saved as coordinates and only explicit removal clears it', async () => {
  for (const coordinates of [point, null]) {
    const context = setup();
    const { pointToMapsUrl } = context.load('lib/locations/model.ts');
    const url = coordinates ? pointToMapsUrl(coordinates) : null;
    context.responses.push(
      { data: { id: customerId, zone_id: null }, error: null },
      { data: { id: 'sale' }, error: null },
      {
        data: { id: customerId, name: 'Cliente', address: null, zone_id: null, maps_url: url },
        error: null,
      },
    );
    const result = await context
      .load('lib/locations/actions.ts')
      .saveCustomerLocationAction({ customerId, zoneId: null, address: '', coordinates });
    assert.equal(result.ok, true);
    assert.equal(context.calls.find((call) => call.method === 'update').args[0].maps_url, url);
  }
});

test('location editing requires both module access and customer-edit permission', async () => {
  for (const permission of ['clientes.ver', 'clientes.editar', 'ventas.ver']) {
    const context = setup();
    context.permissions.delete(permission);
    const result = await context
      .load('lib/locations/actions.ts')
      .saveCustomerLocationAction({ customerId, zoneId: null, address: '', coordinates: point });
    assert.equal(result.ok, false);
    assert.equal(context.calls.length, 0);
  }
});

test('a customer without purchases and an inactive new zone cannot be updated', async () => {
  for (const sale of [null, { id: 'sale' }]) {
    const context = setup();
    context.responses.push(
      { data: { id: customerId, zone_id: null }, error: null },
      { data: sale, error: null },
      { data: null, error: null },
    );
    const result = await context
      .load('lib/locations/actions.ts')
      .saveCustomerLocationAction({ customerId, zoneId, address: '' });
    assert.equal(result.ok, false);
    assert.equal(
      context.calls.some((call) => call.method === 'update'),
      false,
    );
  }
});

test('buyer lookup is paginated, uses active sales, and imports existing map pins', async () => {
  const context = setup();
  const row = {
    id: customerId,
    folio: 'CLI-1',
    name: 'Cliente',
    business_name: null,
    phone: null,
    address: null,
    zone_id: null,
    maps_url: 'https://maps.google.com/?q=19.4326,-99.1332',
    is_active: true,
  };
  context.responses.push(
    {
      data: Array.from({ length: 500 }, (_, index) => ({ ...row, id: String(index) })),
      error: null,
    },
    { data: [row], error: null },
    { data: [], error: null },
  );
  const result = await context.load('lib/locations/queries.ts').loadCustomerLocations();
  assert.equal(result.customers.length, 501);
  assert.deepEqual(result.customers[500].coordinates, point);
  assert.ok(
    context.calls.some(
      (call) => call.method === 'select' && call.args[0].includes('sales!inner(id)'),
    ),
  );
  assert.ok(
    context.calls.some(
      (call) =>
        call.method === 'eq' && call.args[0] === 'sales.status' && call.args[1] === 'activa',
    ),
  );
  assert.ok(
    context.calls.some(
      (call) => call.table === 'customers' && call.method === 'range' && call.args[0] === 500,
    ),
  );
});

test('Ubicaciones belongs to Más and is hidden without both read permissions', () => {
  const { NAVIGATION, canSeeNavItem } = setup().load('lib/navigation.ts');
  const item = NAVIGATION.find((group) => group.label === 'Más').items.find(
    (entry) => entry.href === '/ubicaciones',
  );
  assert.ok(item);
  assert.equal(canSeeNavItem(item, new Set(['clientes.ver'])), false);
  assert.equal(canSeeNavItem(item, new Set(['ventas.ver'])), false);
  assert.equal(canSeeNavItem(item, new Set(['clientes.ver', 'ventas.ver'])), true);
});
