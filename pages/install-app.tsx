import React, { useEffect, useState } from 'react';
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};
export default function InstallApp() {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null),
    [installed, setInstalled] = useState(false),
    [help, setHelp] = useState(false),
    [offline, setOffline] = useState(!navigator.onLine),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const media = matchMedia('(display-mode: standalone)');
    const sync = () =>
      setInstalled(
        media.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone),
      );
    const offer = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallEvent);
    };
    const done = () => {
      setInstalled(true);
      setHelp(false);
      setPrompt(null);
    };
    const connection = () => setOffline(!navigator.onLine);
    sync();
    media.addEventListener('change', sync);
    window.addEventListener('beforeinstallprompt', offer);
    window.addEventListener('appinstalled', done);
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    return () => {
      media.removeEventListener('change', sync);
      window.removeEventListener('beforeinstallprompt', offer);
      window.removeEventListener('appinstalled', done);
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
    };
  }, []);
  async function install() {
    if (!prompt) {
      setHelp(!help);
      return;
    }
    setBusy(true);
    try {
      await prompt.prompt();
      await prompt.userChoice;
      setPrompt(null);
    } catch {
      setHelp(true);
    } finally {
      setBusy(false);
    }
  }
  // section, não aside: o CSS global fixa todo <aside> no rodapé do celular.
  return (
    <section className="install-area" aria-label="Aplicativo SUMA">
      {offline && (
        <p className="connection-note" role="status">
          Sem internet. Conecte-se para entrar, consultar e enviar registros e fotos. Aguarde a
          confirmação de envio antes de sair.
        </p>
      )}
      {!installed && (
        <>
          <button
            type="button"
            className="install-button"
            disabled={busy}
            onClick={install}
            aria-expanded={help}
          >
            {busy ? 'Aguarde…' : '↓ Instalar no celular'}
          </button>
          {help && (
            <div className="install-help">
              <strong>SUMA Operações no seu celular</strong>
              <p>
                <b>Android:</b> abra no Chrome, toque no menu ⋮ e em “Instalar app” ou “Adicionar à
                tela inicial”.
              </p>
              <p>
                <b>iPhone:</b> abra no Safari, toque em Compartilhar e em “Adicionar à Tela de
                Início”. Ative “Abrir como App”, se aparecer, e toque em Adicionar.
              </p>
              <p>
                Se abriu pelo WhatsApp, escolha abrir no navegador. Depois, use o ícone SUMA na tela
                inicial e entre com sua conta. Seus registros ficam na mesma conta da web.
              </p>
              <button type="button" onClick={() => setHelp(false)}>
                Entendi
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
