// Avisos push das pendências em aberto, por aparelho. O envio é feito pela função pipa-notify.
import { supabase } from './storage';

export type PushState = 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on';

const isIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

function client() {
  if (!supabase) throw Error('Entre novamente para continuar.');
  return supabase;
}
async function registration() {
  const reg = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
  if (!reg) throw Error('Recarregue a página e tente de novo.');
  return reg;
}
async function invoke(action: 'public-key' | 'test') {
  const { data, error } = await client().functions.invoke('pipa-notify', { body: { action } });
  if (error) {
    const response = (error as { context?: Response }).context;
    const body = await response?.json().catch(() => null);
    throw Error(body?.error || 'Os avisos não responderam. Confira a conexão e tente de novo.');
  }
  return data;
}
const keyBytes = (key: string) =>
  Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export async function pushState(): Promise<PushState> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window))
    return isIos() && !standalone() ? 'ios-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
  return (await reg?.pushManager.getSubscription()) && Notification.permission === 'granted'
    ? 'on'
    : 'off';
}

export async function enablePush() {
  if ((await Notification.requestPermission()) !== 'granted')
    throw Error(
      'Permissão negada. Libere as notificações deste site nas configurações do navegador.',
    );
  const reg = await registration();
  const { publicKey } = await invoke('public-key');
  let sub = await reg.pushManager.getSubscription();
  // Uma inscrição feita com outra chave não recebe os avisos: refaz.
  if (sub && sub.options.applicationServerKey) {
    const current = new Uint8Array(sub.options.applicationServerKey);
    const wanted = keyBytes(publicKey);
    if (current.length !== wanted.length || current.some((b, i) => b !== wanted[i])) {
      await sub.unsubscribe();
      sub = null;
    }
  }
  sub ||= await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyBytes(publicKey),
  });
  const json = sub.toJSON();
  const { error } = await client().rpc('pipa_push_subscribe', {
    p_endpoint: json.endpoint,
    p_p256dh: json.keys?.p256dh,
    p_auth: json.keys?.auth,
    p_agent: navigator.userAgent,
  });
  if (error) throw Error(error.message || 'Não foi possível salvar os avisos deste aparelho.');
}

export async function disablePush() {
  const sub = await (await registration()).pushManager.getSubscription();
  if (!sub) return;
  const { error } = await client().rpc('pipa_push_unsubscribe', { p_endpoint: sub.endpoint });
  if (error) throw Error('Não foi possível desativar agora. Confira a conexão e tente de novo.');
  await sub.unsubscribe();
}

export async function testPush() {
  await invoke('test');
}
