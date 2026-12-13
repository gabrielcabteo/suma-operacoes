// Simula o Supabase (Auth, REST e RPC) no navegador do teste. Nenhum dado real é usado.
export const SUPABASE_URL = 'https://fake-supabase.test';
// Chave pública P-256 de exemplo (65 bytes, formato do navegador).
export const FAKE_VAPID_PUBLIC =
  'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM';

// O Chromium de teste não fala com o serviço de push real: simula a inscrição do navegador.
export async function fakeBrowserPush(context) {
  await context.grantPermissions(['notifications'], { origin: 'http://127.0.0.1:4173' });
  await context.addInitScript(() => {
    // O Chromium sem interface responde "denied" mesmo com a permissão concedida.
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
    Notification.requestPermission = async () => 'granted';
    let current = null;
    const endpoint = 'https://push.example.test/sub/123';
    const make = (key) => ({
      endpoint,
      options: { applicationServerKey: key.buffer },
      toJSON: () => ({ endpoint, keys: { p256dh: 'p'.repeat(40), auth: 'a'.repeat(16) } }),
      unsubscribe: async () => {
        current = null;
        return true;
      },
    });
    PushManager.prototype.subscribe = async function (options) {
      current = make(options.applicationServerKey);
      return current;
    };
    PushManager.prototype.getSubscription = async function () {
      return current;
    };
  });
}

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(
  new Date(),
);
const daysAgo = (n) => {
  const d = new Date(today + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};
const now = new Date().toISOString();
const team = (id, name) => ({
  id,
  name,
  driver: 'Motorista ' + name,
  vehicle: 'ABC-1234',
  helpers: 'Ajudante',
  updated_at: now,
});
const job = (id, date, title, extra = {}) => ({
  id,
  team_id: 'pipa-1',
  service_date: date,
  sequence: 1,
  title,
  location: 'Rua das Flores, 100',
  neighborhood: 'Centro',
  target: 'Praça',
  notes: '',
  priority: 'normal',
  source_ref: '',
  maps_url: '',
  source_file: '',
  published: true,
  cancelled: false,
  author_id: 'admin-1',
  created_at: now,
  updated_at: now,
  return_of: null,
  ...extra,
});

export function completedVisit(jobId, date = today) {
  return {
    id: 'v-' + jobId,
    job_id: jobId,
    team_id: 'pipa-1',
    author_id: 'worker-1',
    updated_by: 'worker-1',
    mutation_id: 'm1',
    service_date: date,
    title: 'Lavagem da Praça Central',
    location: 'Rua das Flores, 100',
    neighborhood: 'Centro',
    target: 'Praça',
    driver: 'Motorista Pipa 1',
    vehicle: 'ABC-1234',
    helpers: 'Ajudante',
    responsible: 'Pipeiro',
    headcount: 3,
    status: 'completed',
    started_at: date + 'T11:00:00Z',
    finished_at: date + 'T12:00:00Z',
    water_liters: 8000,
    refills: 1,
    notes: '',
    photo_justification: 'Sem foto: teste automatizado.',
    photos_before: [],
    photos_after: [],
    latitude: null,
    longitude: null,
    accuracy_m: null,
    location_captured_at: null,
    created_at: now,
    updated_at: now,
  };
}

export function makeState({ admin = true } = {}) {
  const userId = admin ? 'admin-1' : 'worker-1';
  return {
    admin,
    user: {
      id: userId,
      email: admin ? 'admin@exemplo.test' : 'pipeiro@exemplo.test',
      aud: 'authenticated',
      role: 'authenticated',
      user_metadata: { name: admin ? 'Administração' : 'Pipeiro' },
      app_metadata: {},
    },
    snapshot: {
      user_id: userId,
      admin,
      teams: [team('pipa-1', 'Pipa 1'), team('pipa-2', 'Pipa 2')],
      members: admin ? [] : [{ user_id: userId, team_id: 'pipa-1' }],
      jobs: [
        job('j-today', today, 'Lavagem da Praça Central'),
        job('j-late', daysAgo(3), 'Lavagem do Terminal'),
      ],
      visits: [],
      returned: [],
    },
    saved: [],
    push: [],
    notify: [],
  };
}

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

export async function installFakeSupabase(page, state) {
  const session = () => ({
    access_token: 'fake-access-token',
    refresh_token: 'fake-refresh-token',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: state.user,
  });
  await page.route(SUPABASE_URL + '/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (request.method() === 'OPTIONS')
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': '*',
        },
      });
    if (path === '/auth/v1/settings') return json(route, { external: { google: false } });
    if (path === '/auth/v1/token') {
      const body = request.postDataJSON() || {};
      if (body.password && body.password !== 'senha-correta')
        return json(
          route,
          {
            code: 'invalid_credentials',
            error_code: 'invalid_credentials',
            msg: 'Invalid login credentials',
          },
          400,
        );
      return json(route, session());
    }
    if (path === '/auth/v1/user') return json(route, state.user);
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204 });
    if (path === '/rest/v1/members')
      return json(route, [
        { role: state.admin ? 'admin' : 'worker', display_name: state.user.user_metadata.name },
      ]);
    if (path === '/rest/v1/rpc/pipa_snapshot') return json(route, state.snapshot);
    if (path === '/rest/v1/rpc/pipa_accounts') return json(route, []);
    if (path === '/rest/v1/rpc/save_pipa_visit') {
      const { p_data } = request.postDataJSON();
      const visit = {
        ...p_data,
        author_id: state.user.id,
        updated_by: state.user.id,
        mutation_id: 'm',
        created_at: now,
        updated_at: new Date().toISOString(),
      };
      state.saved.push(visit);
      state.snapshot.visits = [...state.snapshot.visits.filter((v) => v.id !== visit.id), visit];
      return json(route, visit);
    }
    if (path.startsWith('/storage/v1/object/sign')) return json(route, []);
    if (path.startsWith('/storage/v1/object/')) return json(route, { Key: path });
    if (path === '/functions/v1/pipa-notify') {
      const { action } = request.postDataJSON();
      state.notify.push(action);
      if (action === 'public-key') return json(route, { publicKey: FAKE_VAPID_PUBLIC });
      if (action === 'test') return json(route, { sent: 1, failed: 0, removed: 0 });
    }
    if (path === '/rest/v1/rpc/pipa_push_subscribe') {
      state.push.push(request.postDataJSON());
      return route.fulfill({ status: 204 });
    }
    if (path === '/rest/v1/rpc/pipa_push_unsubscribe') {
      state.push = state.push.filter((p) => p.p_endpoint !== request.postDataJSON().p_endpoint);
      return route.fulfill({ status: 204 });
    }
    if (path.startsWith('/functions/v1/'))
      return json(route, { error: 'indisponível no teste' }, 503);
    return json(route, { message: 'rota não simulada: ' + path }, 404);
  });
}
