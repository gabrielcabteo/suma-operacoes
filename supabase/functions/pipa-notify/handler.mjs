// Notificações push das pendências em aberto.
// Ações: "digest" (agendador, com x-cron-secret), "public-key" e "test" (usuário autenticado).
const origin = 'https://gabrielcabteo.github.io';
const appUrl = origin + '/suma-operacoes/';
const headers = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
  'Content-Type': 'application/json',
};

const b64urlDecode = (s) => {
  const bin = atob(
    s
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(s.length / 4) * 4, '='),
  );
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const b64urlEncode = (bytes) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

// Chave pública VAPID no formato do navegador (ponto P-256 não comprimido: 0x04 || x || y).
export function applicationServerKey(exported) {
  const { x, y } = exported.publicKey;
  return b64urlEncode(Uint8Array.from([4, ...b64urlDecode(x), ...b64urlDecode(y)]));
}

// Comparação em tempo constante para o segredo do agendador.
export function sameSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function digestMessage(open, fresh) {
  const plural = (n, one, many) => (n === 1 ? one : many);
  return {
    title: 'Pendências em aberto',
    body:
      `${open} ${plural(open, 'serviço vencido', 'serviços vencidos')} sem conclusão` +
      (fresh ? ` (${fresh} ${plural(fresh, 'novo', 'novos')} desde ontem)` : '') +
      '. Toque para abrir a programação.',
    url: appUrl,
    tag: 'pipa-pendencias',
  };
}

export function testMessage(open) {
  return {
    title: 'Avisos ativados',
    body: open
      ? `Tudo certo. Agora há ${open} ${open === 1 ? 'pendência' : 'pendências'} em aberto. O resumo chega todo dia às 7h.`
      : 'Tudo certo. Quando houver pendências em aberto, o resumo chega todo dia às 7h.',
    url: appUrl,
    tag: 'pipa-teste',
  };
}

export function notifyHandler({
  secrets,
  storeVapid,
  generateKeys,
  authenticate,
  digest,
  result,
  send,
}) {
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
  async function vapid() {
    let stored = (await secrets()).vapid;
    if (!stored) {
      await storeVapid(JSON.stringify(await generateKeys()));
      stored = (await secrets()).vapid;
    }
    if (!stored) throw Error('Chaves indisponíveis');
    return JSON.parse(stored);
  }
  async function deliver(keys, rows, message) {
    const out = { sent: 0, failed: 0, removed: 0 };
    for (const row of rows) {
      const { ok, gone } = await send(
        keys,
        { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
        message(row),
      );
      await result(row.endpoint, ok, gone);
      if (ok) out.sent++;
      else if (gone) out.removed++;
      else out.failed++;
    }
    return out;
  }
  return async (req) => {
    if (req.headers.get('Origin') && req.headers.get('Origin') !== origin)
      return reply({ error: 'Origem não autorizada.' }, 403);
    if (req.method === 'OPTIONS') return new Response('ok', { headers });
    if (req.method !== 'POST') return reply({ error: 'Método indisponível.' }, 405);
    const raw = await req.text();
    if (raw.length > 1024) return reply({ error: 'Solicitação inválida.' }, 413);
    let action;
    try {
      action = JSON.parse(raw)?.action;
    } catch {
      return reply({ error: 'Solicitação inválida.' }, 400);
    }
    try {
      if (action === 'digest') {
        if (!sameSecret(req.headers.get('x-cron-secret'), (await secrets()).cron))
          return reply({ error: 'Não autorizado.' }, 401);
        const keys = await vapid();
        const rows = (await digest(null)).filter((r) => r.open_count > 0);
        return reply(await deliver(keys, rows, (r) => digestMessage(r.open_count, r.new_count)));
      }
      if (action !== 'public-key' && action !== 'test')
        return reply({ error: 'Ação desconhecida.' }, 400);
      const token = req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
      const userId = token ? await authenticate(token) : null;
      if (!userId) return reply({ error: 'Autenticação necessária.' }, 401);
      const keys = await vapid();
      if (action === 'public-key') return reply({ publicKey: applicationServerKey(keys) });
      const rows = await digest(userId);
      if (!rows.length)
        return reply({ error: 'Ative os avisos neste aparelho antes de testar.' }, 404);
      return reply(await deliver(keys, rows, (r) => testMessage(r.open_count)));
    } catch {
      return reply({ error: 'Envio de avisos indisponível no momento.' }, 502);
    }
  };
}
