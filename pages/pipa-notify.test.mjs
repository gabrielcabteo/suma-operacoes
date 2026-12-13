import assert from 'node:assert/strict';
import {
  applicationServerKey,
  digestMessage,
  notifyHandler,
  sameSecret,
  testMessage,
} from '../supabase/functions/pipa-notify/handler.mjs';

// A chave pública no formato do navegador é igual ao export "raw" do WebCrypto.
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
  'sign',
  'verify',
]);
const exported = {
  publicKey: await crypto.subtle.exportKey('jwk', pair.publicKey),
  privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey),
};
const raw = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url');
assert.equal(applicationServerKey(exported), raw);

assert.equal(sameSecret('abc', 'abc'), true);
assert.equal(sameSecret('abc', 'abd'), false);
assert.equal(sameSecret(null, 'abc'), false);
assert.equal(sameSecret('', ''), false);

assert.match(digestMessage(1, 0).body, /^1 serviço vencido sem conclusão\./);
assert.match(
  digestMessage(3, 2).body,
  /^3 serviços vencidos sem conclusão \(2 novos desde ontem\)\./,
);
assert.match(testMessage(0).body, /Quando houver pendências/);

function fixture({ vapid = null, cron = 'segredo-do-cron' } = {}) {
  const state = { vapid, stored: 0, sent: [], results: [] };
  const rows = [
    {
      endpoint: 'https://push.test/a',
      p256dh: 'p'.repeat(30),
      auth: 'a'.repeat(10),
      user_id: 'u1',
      open_count: 3,
      new_count: 1,
    },
    {
      endpoint: 'https://push.test/b',
      p256dh: 'p'.repeat(30),
      auth: 'a'.repeat(10),
      user_id: 'u2',
      open_count: 0,
      new_count: 0,
    },
    {
      endpoint: 'https://push.test/gone',
      p256dh: 'p'.repeat(30),
      auth: 'a'.repeat(10),
      user_id: 'u3',
      open_count: 2,
      new_count: 0,
    },
  ];
  const handler = notifyHandler({
    secrets: async () => ({ vapid: state.vapid, cron }),
    storeVapid: async (keys) => {
      state.stored++;
      state.vapid = keys;
    },
    generateKeys: async () => exported,
    authenticate: async (token) => (token === 'token-u1' ? 'u1' : null),
    digest: async (user) => (user ? rows.filter((r) => r.user_id === user) : rows),
    result: async (endpoint, ok, gone) => state.results.push({ endpoint, ok, gone }),
    send: async (keys, sub, message) => {
      state.sent.push({ endpoint: sub.endpoint, message });
      return sub.endpoint.endsWith('/gone') ? { ok: false, gone: true } : { ok: true, gone: false };
    },
  });
  const call = (body, h = {}) =>
    handler(
      new Request('https://fn.test/', { method: 'POST', headers: h, body: JSON.stringify(body) }),
    );
  return { state, call, handler };
}

{
  // O agendador precisa do segredo certo.
  const { call, state } = fixture();
  assert.equal((await call({ action: 'digest' })).status, 401);
  assert.equal((await call({ action: 'digest' }, { 'x-cron-secret': 'errado' })).status, 401);
  assert.equal(state.sent.length, 0);
}
{
  // Resumo: gera as chaves na primeira vez, envia só a quem tem pendência e remove aparelho que saiu.
  const { call, state } = fixture();
  const res = await call({ action: 'digest' }, { 'x-cron-secret': 'segredo-do-cron' });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { sent: 1, failed: 0, removed: 1 });
  assert.equal(state.stored, 1);
  assert.deepEqual(
    state.sent.map((s) => s.endpoint),
    ['https://push.test/a', 'https://push.test/gone'],
  );
  assert.match(
    state.sent[0].message.body,
    /3 serviços vencidos sem conclusão \(1 novo desde ontem\)/,
  );
  assert.deepEqual(state.results.at(-1), {
    endpoint: 'https://push.test/gone',
    ok: false,
    gone: true,
  });
}
{
  // Chave pública e teste exigem login; chaves existentes não são recriadas.
  const { call, state } = fixture({ vapid: JSON.stringify(exported) });
  assert.equal((await call({ action: 'public-key' })).status, 401);
  assert.equal(
    (await call({ action: 'public-key' }, { Authorization: 'Bearer outro' })).status,
    401,
  );
  const key = await call({ action: 'public-key' }, { Authorization: 'Bearer token-u1' });
  assert.deepEqual(await key.json(), { publicKey: raw });
  const test = await call({ action: 'test' }, { Authorization: 'Bearer token-u1' });
  assert.deepEqual(await test.json(), { sent: 1, failed: 0, removed: 0 });
  assert.equal(state.sent[0].message.title, 'Avisos ativados');
  assert.equal(state.stored, 0);
}
{
  const { call, handler } = fixture();
  assert.equal(
    (await call({ action: 'apagar-tudo' }, { Authorization: 'Bearer token-u1' })).status,
    400,
  );
  assert.equal((await call('x'.repeat(2000))).status, 413);
  const foreign = await handler(
    new Request('https://fn.test/', {
      method: 'POST',
      headers: { Origin: 'https://outro.site' },
      body: '{}',
    }),
  );
  assert.equal(foreign.status, 403);
}
console.log(
  'Notify checks passed: chave VAPID, segredo do agendador, resumo, teste, aparelhos removidos.',
);
