/* Run with: node --test tests/note-workflow.test.cjs */
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

// Load the real TypeScript actions with only auth, cache and database boundaries mocked.
function workflow() {
  const root = path.resolve(__dirname, '..');
  const cache = new Map();
  const calls = [];
  const permissions = new Set([
    'ventas.crear',
    'cotizaciones.crear',
    'cotizaciones.convertir',
    'cotizaciones.ver',
  ]);
  let rpcError = null;
  const client = {
    rpc: async (name, payload) => {
      calls.push({ name, payload });
      return {
        error: rpcError,
        data: { sale_id: 'sale', quote_id: 'quote', folio: 'TEST', total: 100, balance: 0 },
      };
    },
    from: (table) => {
      calls.push({ table });
      const query = {};
      for (const method of ['select', 'eq', 'is', 'neq', 'order', 'limit']) {
        query[method] = (...args) => {
          calls.push({ method, args });
          return query;
        };
      }
      query.then = (resolve) => Promise.resolve({ data: [], error: null }).then(resolve);
      return query;
    },
  };
  const mocks = {
    'server-only': {},
    'next/cache': { revalidatePath: () => {} },
    '@/lib/supabase/server': { createClient: async () => client },
    '@/lib/auth/requirePermission': {
      requirePermission: async (permission) =>
        permissions.has(permission)
          ? { ok: true, data: { userId: 'user' } }
          : { ok: false, error: 'Sin permiso' },
    },
  };
  function load(file) {
    const absolute = path.resolve(root, file);
    if (cache.has(absolute)) return cache.get(absolute).exports;
    const mod = new Module(absolute, module);
    cache.set(absolute, mod);
    mod.filename = absolute;
    mod.paths = Module._nodeModulePaths(path.dirname(absolute));
    const originalRequire = mod.require.bind(mod);
    mod.require = (name) => {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      if (name.startsWith('@/')) {
        const target = name.slice(2);
        return load(existsSync(path.join(root, `${target}.ts`)) ? `${target}.ts` : `${target}.tsx`);
      }
      return originalRequire(name);
    };
    const compiled = ts.transpileModule(readFileSync(absolute, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
        jsx: ts.JsxEmit.ReactJSX,
      },
      fileName: absolute,
    });
    mod._compile(compiled.outputText, absolute);
    return mod.exports;
  }
  return {
    load,
    calls,
    permissions,
    setRpcError: (error) => {
      rpcError = error;
    },
  };
}

const customerId = '11111111-1111-4111-8111-111111111111';
const presentationId = '22222222-2222-4222-8222-222222222222';
const warehouseId = '33333333-3333-4333-8333-333333333333';
const quoteId = '44444444-4444-4444-8444-444444444444';
const note = {
  customerId,
  globalDiscount: '',
  notes: 'Entrega por la tarde',
  lines: [{ presentationId, qty: '2', unitPrice: '50', lineDiscountPct: '' }],
};
const payment = {
  warehouseId,
  paymentMethod: 'efectivo',
  initialPayment: '',
  initialPaymentMethod: '',
};

test('a direct note validates before delivery/payment and ignores hidden quote conditions', () => {
  const { load } = workflow();
  const { saleNoteSchema, saleSchema } = load('lib/sales/schemas.ts');
  const result = saleNoteSchema.safeParse({
    ...note,
    date: '',
    validUntil: '',
    location: 'invalid quote-only URL',
  });
  assert.equal(result.success, true);
  assert.equal(result.data.lines[0].qty, 2);
  assert.equal(saleSchema.safeParse(note).success, false);
  assert.equal(saleSchema.safeParse({ ...note, ...payment }).success, true);
});

test('the shared note rejects missing customers, nonpositive quantities and repeated products', () => {
  const { saleNoteSchema } = workflow().load('lib/sales/schemas.ts');
  assert.equal(saleNoteSchema.safeParse({ ...note, customerId: '' }).success, false);
  assert.equal(
    saleNoteSchema.safeParse({ ...note, lines: [{ ...note.lines[0], qty: '0' }] }).success,
    false,
  );
  const duplicate = saleNoteSchema.safeParse({ ...note, lines: [...note.lines, ...note.lines] });
  assert.equal(duplicate.success, false);
  assert.deepEqual(duplicate.error.issues[0].path, ['lines', 1, 'presentationId']);
});

test('saving a quotation only saves the quote; it never registers a sale', async () => {
  const { load, calls } = workflow();
  const { saveQuoteAction } = load('lib/quotes/actions.ts');
  const result = await saveQuoteAction({
    ...note,
    date: '2026-09-22',
    validUntil: '2026-10-07',
    proposedPayment: '',
  });
  assert.equal(result.ok, true);
  assert.deepEqual(
    calls.map((call) => call.name),
    ['save_quote'],
  );
  assert.equal(calls[0].payload.payload.lines[0].unit_price, 50);
});

test('direct sale registration creates no intermediate quotation and preserves manual price', async () => {
  const { load, calls } = workflow();
  const { registerSaleAction } = load('lib/sales/actions.ts');
  const result = await registerSaleAction({ ...note, ...payment });
  assert.equal(result.ok, true);
  assert.deepEqual(
    calls.map((call) => call.name),
    ['register_sale'],
  );
  assert.equal(calls[0].payload.payload.lines[0].unit_price, 50);
  assert.equal(calls[0].payload.payload.quote_id, undefined);
});

test('resuming a quotation uses its ID and the existing atomic conversion, not new draft products', async () => {
  const { load, calls } = workflow();
  const { convertQuoteAction } = load('lib/sales/actions.ts');
  const result = await convertQuoteAction({ quoteId, ...payment, lines: note.lines });
  assert.equal(result.ok, true);
  assert.deepEqual(
    calls.map((call) => call.name),
    ['convert_quote_to_sale'],
  );
  assert.equal(calls[0].payload.p_quote_id, quoteId);
  assert.equal(calls[0].payload.p_payment.lines, undefined);
});

test('converted/expired quotation and credit-confirmation responses remain authoritative', async () => {
  const context = workflow();
  const { convertQuoteAction } = context.load('lib/sales/actions.ts');
  for (const message of ['quote_converted', 'quote_expired']) {
    context.setRpcError({ message });
    assert.equal((await convertQuoteAction({ quoteId, ...payment })).ok, false);
  }
  context.setRpcError({
    message: 'credit_limit_confirm',
    details: JSON.stringify({ limit: 100, available: 20, owed: 50 }),
  });
  const result = await convertQuoteAction({ quoteId, ...payment, paymentMethod: 'credito' });
  assert.equal(result.ok, true);
  assert.equal(result.data.status, 'confirm_credit');
});

test('permissions for saving, selling and converting remain independent', async () => {
  const { load, permissions, calls } = workflow();
  permissions.clear();
  const { registerSaleAction, convertQuoteAction } = load('lib/sales/actions.ts');
  const { saveQuoteAction } = load('lib/quotes/actions.ts');
  assert.equal((await registerSaleAction({ ...note, ...payment })).ok, false);
  assert.equal((await convertQuoteAction({ quoteId, ...payment })).ok, false);
  assert.equal((await saveQuoteAction({ ...note })).ok, false);
  assert.equal(calls.length, 0);
});

test('pending lookup validates permission and customer before a scoped, unconverted-only query', async () => {
  const { load, permissions, calls } = workflow();
  const { pendingCustomerQuotesAction } = load('lib/quotes/pendingActions.ts');
  assert.equal((await pendingCustomerQuotesAction('invalid')).ok, false);
  assert.equal(calls.length, 0);
  permissions.delete('cotizaciones.ver');
  assert.equal((await pendingCustomerQuotesAction(customerId)).ok, false);
  assert.equal(calls.length, 0);
  permissions.add('cotizaciones.ver');
  assert.equal((await pendingCustomerQuotesAction(customerId)).ok, true);
  assert.ok(
    calls.some(
      (call) =>
        call.method === 'eq' && call.args[0] === 'customer_id' && call.args[1] === customerId,
    ),
  );
  assert.ok(
    calls.some(
      (call) => call.method === 'is' && call.args[0] === 'sale_id' && call.args[1] === null,
    ),
  );
  assert.ok(
    calls.some(
      (call) => call.method === 'neq' && call.args[0] === 'status' && call.args[1] === 'convertida',
    ),
  );
});
