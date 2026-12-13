import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import * as webpush from 'jsr:@negrel/webpush@0.5.0';
import { notifyHandler } from './handler.mjs';

const service = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  {
    auth: { persistSession: false, autoRefreshToken: false },
  },
);
const rpc = async (name: string, args: Record<string, unknown> = {}) => {
  const { data, error } = await service.rpc(name, args);
  if (error) throw error;
  return data;
};
let server: { key: string; app: webpush.ApplicationServer } | null = null;
async function appServer(exported: webpush.ExportedVapidKeys) {
  const key = exported.publicKey.x + exported.publicKey.y;
  if (server?.key !== key) {
    const vapidKeys = await webpush.importVapidKeys(exported, { extractable: false });
    // Contato exigido pelo protocolo VAPID: o endereço público do app, sem e-mail pessoal.
    const app = await webpush.ApplicationServer.new({
      contactInformation: 'https://gabrielcabteo.github.io/suma-operacoes/',
      vapidKeys,
    });
    server = { key, app };
  }
  return server.app;
}

Deno.serve(
  notifyHandler({
    secrets: () => rpc('pipa_push_secrets'),
    storeVapid: (keys: string) => rpc('pipa_push_store_vapid', { p_keys: keys }),
    async generateKeys() {
      return webpush.exportVapidKeys(await webpush.generateVapidKeys({ extractable: true }));
    },
    async authenticate(token: string) {
      const { data, error } = await service.auth.getUser(token);
      return error || !data.user ? null : data.user.id;
    },
    digest: (user: string | null) => rpc('pipa_push_digest', { p_user: user }),
    result: (endpoint: string, ok: boolean, gone: boolean) =>
      rpc('pipa_push_result', { p_endpoint: endpoint, p_ok: ok, p_gone: gone }),
    async send(
      keys: webpush.ExportedVapidKeys,
      subscription: webpush.PushSubscription,
      message: unknown,
    ) {
      try {
        await (
          await appServer(keys)
        )
          .subscribe(subscription)
          .pushTextMessage(JSON.stringify(message), {
            ttl: 12 * 3600,
            urgency: webpush.Urgency.Normal,
          });
        return { ok: true, gone: false };
      } catch (e) {
        const status = e instanceof webpush.PushMessageError ? e.response.status : 0;
        return { ok: false, gone: status === 404 || status === 410 };
      }
    },
  }),
);
