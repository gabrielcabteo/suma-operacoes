import { useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { disablePush, enablePush, pushState, testPush, type PushState } from './pipa-push';

// Ativa ou desativa, neste aparelho, o resumo diário das pendências em aberto.
export default function PushCard() {
  const [state, setState] = useState<PushState | null>(null),
    [busy, setBusy] = useState(false),
    [note, setNote] = useState(''),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    pushState()
      .then((s) => active && setState(s))
      .catch(() => active && setState('unsupported'));
    return () => {
      active = false;
    };
  }, []);
  async function run(action: () => Promise<void>, done: string) {
    setBusy(true);
    setError('');
    setNote('');
    try {
      await action();
      setState(await pushState());
      setNote(done);
    } catch (e) {
      setError((e as Error).message);
      setState(await pushState().catch(() => 'unsupported' as const));
    } finally {
      setBusy(false);
    }
  }
  if (!state || state === 'unsupported') return null;
  return (
    <section className="pp-push" aria-labelledby="pp-push-title">
      <div>
        <h2 id="pp-push-title">
          {state === 'on' ? (
            <Bell size={17} aria-hidden="true" />
          ) : (
            <BellOff size={17} aria-hidden="true" />
          )}
          Avisos de pendências
        </h2>
        <p>
          {state === 'on'
            ? 'Ativados neste aparelho. Todo dia às 7h chega um resumo se houver serviços vencidos sem conclusão.'
            : state === 'denied'
              ? 'As notificações deste site estão bloqueadas. Libere nas configurações do navegador para ativar.'
              : state === 'ios-install'
                ? 'No iPhone, instale o app na tela inicial (Compartilhar → Adicionar à Tela de Início) para receber avisos.'
                : 'Receba neste aparelho, todo dia às 7h, um resumo dos serviços vencidos sem conclusão.'}
        </p>
        {note && <p role="status">{note}</p>}
        {error && <p className="fo-alert">{error}</p>}
      </div>
      {state === 'off' && (
        <button
          className="fo-primary"
          disabled={busy}
          onClick={() => void run(enablePush, 'Avisos ativados neste aparelho.')}
        >
          {busy ? 'Ativando…' : 'Ativar avisos'}
        </button>
      )}
      {state === 'on' && (
        <div className="pp-push-actions">
          <button
            disabled={busy}
            onClick={() =>
              void run(testPush, 'Aviso de teste enviado. Confira as notificações do aparelho.')
            }
          >
            Enviar teste
          </button>
          <button
            disabled={busy}
            onClick={() => void run(disablePush, 'Avisos desativados neste aparelho.')}
          >
            Desativar
          </button>
        </div>
      )}
    </section>
  );
}
