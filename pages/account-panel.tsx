import { useEffect, useState, useRef } from 'react';
import {
  AccountError,
  loadAccount,
  saveAccountName,
  saveAccountPassword,
  requestReauthentication,
} from './account-api';
export default function AccountPanel({
  onClose,
  recoveryMode = false,
}: {
  onClose: () => void;
  recoveryMode?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(''),
    [email, setEmail] = useState(''),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [password, setPassword] = useState(''),
    [repeat, setRepeat] = useState(''),
    [current, setCurrent] = useState(''),
    [nonce, setNonce] = useState(''),
    [needsCode, setNeedsCode] = useState(false);
  useEffect(() => {
    let active = true;
    const previous = document.activeElement as HTMLElement | null;
    const element = dialog.current;
    element?.showModal();
    loadAccount()
      .then((p) => {
        if (active) {
          setName(p.name);
          setEmail(p.email);
        }
      })
      .catch((e) => active && setError(e.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
      element?.close();
      previous?.focus();
    };
  }, []);
  async function changeName(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await saveAccountName(name);
      setMessage('Nome atualizado.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    if (password !== repeat) {
      setError('As senhas não coincidem.');
      return;
    }
    setBusy(true);
    try {
      await saveAccountPassword(password, current, nonce);
      setPassword('');
      setRepeat('');
      setCurrent('');
      setNonce('');
      setNeedsCode(false);
      setMessage('Senha do sistema atualizada.');
    } catch (e) {
      setError((e as Error).message);
      if (
        e instanceof AccountError &&
        ['reauthentication_needed', 'reauthentication_not_valid'].includes(e.code || '')
      )
        setNeedsCode(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="account-title"
      className="account-panel"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="account-panel-heading">
        <h2 id="account-title">{recoveryMode ? 'Definir nova senha' : 'Minha conta'}</h2>
        {/* Num diálogo modal, o foco inicial vai para o botão de fechar. */}
        {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
        <button autoFocus disabled={busy} onClick={onClose} aria-label="Voltar ao sistema">
          Voltar
        </button>
      </div>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="account-success" role="status">
          {message}
        </p>
      )}
      {loading ? (
        <p role="status">Carregando sua conta…</p>
      ) : (
        <>
          <label>
            E-mail
            <input type="email" value={email} readOnly />
          </label>
          {!recoveryMode && (
            <form onSubmit={changeName}>
              <label>
                Nome
                <input
                  required
                  maxLength={160}
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <button className="primary" disabled={busy}>
                Salvar nome
              </button>
            </form>
          )}
          <form className="password-form" onSubmit={changePassword}>
            <h3>{recoveryMode ? 'Escolha sua nova senha' : 'Senha do sistema'}</h3>
            <p className="hint">
              Esta senha é apenas do SUMA Operações. Se você usa Google, não informe sua senha do
              Google.
            </p>
            {!recoveryMode && (
              <label>
                Senha atual do sistema <span className="optional">se você já possui uma</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={current}
                  onChange={(e) => setCurrent(e.target.value)}
                />
              </label>
            )}
            <label>
              Nova senha
              <input
                required
                type="password"
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Pelo menos 8 caracteres"
              />
            </label>
            <label>
              Confirmar nova senha
              <input
                required
                type="password"
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
              />
            </label>
            {needsCode && (
              <div className="reauth-box">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setError('');
                    try {
                      await requestReauthentication();
                      setMessage('Confira o código no seu e-mail.');
                    } catch (e) {
                      setError((e as Error).message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Enviar código de confirmação
                </button>
                <label>
                  Código recebido
                  <input
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={nonce}
                    onChange={(e) => setNonce(e.target.value)}
                  />
                </label>
              </div>
            )}
            <button className="primary" disabled={busy}>
              {busy ? 'Salvando…' : 'Salvar nova senha'}
            </button>
          </form>
        </>
      )}
    </dialog>
  );
}
