import { useEffect, useRef, useState } from 'react';
import type { Operation } from './operation-types';
import { supabase } from './storage';
import { download, makeZip, monthRange, photoName, reportFiles } from './archive-format';
export default function ArchivePanel({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [month, setMonth] = useState(
      new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 7),
    ),
    [rows, setRows] = useState<Operation[] | null>(null),
    [usage, setUsage] = useState<{ bytes: number; files: number } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [progress, setProgress] = useState(''),
    [sent, setSent] = useState<number[]>([]),
    [checked, setChecked] = useState(false);
  const cancel = useRef(false);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const element = dialog.current;
    element?.showModal();
    return () => {
      cancel.current = true;
      element?.close();
      previous?.focus();
    };
  }, []);
  const paths = [...new Set((rows || []).flatMap((r) => r.photos))].sort(),
    batches = Array.from({ length: Math.ceil(paths.length / 50) }, (_, i) =>
      paths.slice(i * 50, (i + 1) * 50),
    );
  async function load() {
    setBusy(true);
    setError('');
    setRows(null);
    setSent([]);
    setChecked(false);
    try {
      if (!supabase) throw Error('Entre novamente.');
      const { data: stats, error: se } = await supabase.rpc('operation_storage_usage');
      if (se)
        throw Error('Não foi possível consultar o espaço. Verifique seu acesso de administrador.');
      setUsage(stats);
      const [start, end] = monthRange(month);
      const result: Operation[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase
          .from('operations')
          .select('*')
          .gte('date', start)
          .lte('date', end)
          .order('id')
          .range(offset, offset + 999);
        if (error) throw Error('Não foi possível carregar todos os registros.');
        result.push(...data);
        if (data.length < 1000) break;
      }
      setRows(result);
      setProgress(
        'Consulta concluída. O relatório representa os registros existentes neste momento.',
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function photos(index: number) {
    setBusy(true);
    setError('');
    cancel.current = false;
    try {
      if (!supabase) throw Error('Entre novamente.');
      const files = [];
      for (const [i, path] of batches[index].entries()) {
        if (cancel.current) throw Error('Download interrompido. Você pode repetir esta parte.');
        setProgress(`Preparando parte ${index + 1}: foto ${i + 1} de ${batches[index].length}…`);
        const { data, error } = await supabase.storage.from('evidencias').download(path);
        if (error || !data)
          throw Error(
            `Falha ao baixar uma foto. A parte ${index + 1} não foi gerada. Tente novamente.`,
          );
        if (data.size > 1200000)
          throw Error('Foto acima do limite esperado. Contate o responsável.');
        const bytes = new Uint8Array(await data.arrayBuffer());
        const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
        files.push({ name: photoName(path), data: bytes, sha });
      }
      files.push({
        name: `conferencia-parte-${index + 1}.json`,
        data: new TextEncoder().encode(
          JSON.stringify(
            files.map((f) => ({ arquivo: f.name, bytes: f.data.length, sha256: f.sha })),
            null,
            2,
          ),
        ),
        sha: '',
      });
      download(makeZip(files), `suma-${month}-fotos-${index + 1}-de-${batches.length}.zip`);
      setSent((s) => [...new Set([...s, index])]);
      setProgress(`Parte ${index + 1} preparada. Confira se o navegador concluiu o download.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="account-panel archive-panel"
      aria-labelledby="archive-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="account-panel-heading">
        <h2 id="archive-title">Fechamento mensal</h2>
        {/* Num diálogo modal, o foco inicial vai para o botão de fechar. */}
        {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
        <button autoFocus disabled={busy} onClick={onClose}>
          Voltar
        </button>
      </div>
      <p>
        Baixe os dados e as fotos para guardar fora do sistema. Prefira um computador com conexão
        estável.
      </p>
      <label>
        Mês do serviço
        <input
          type="month"
          value={month}
          disabled={busy}
          onChange={(e) => {
            setMonth(e.target.value);
            setRows(null);
            setSent([]);
            setChecked(false);
          }}
        />
      </label>
      <button className="primary" disabled={busy || !month} onClick={load}>
        Consultar mês e espaço
      </button>
      {usage && (
        <div className="archive-usage">
          <strong>
            {(usage.bytes / 1e6).toFixed(1)} MB em fotos · {usage.files} arquivos
          </strong>
          <progress max={1e9} value={usage.bytes} />
          <p>
            Referência do plano gratuito: 1 GB. Este medidor considera o bucket de evidências,
            inclusive envios incompletos; não mede tráfego nem outros buckets.
          </p>
          {usage.bytes >= 7e8 && (
            <p role="alert">
              Espaço próximo do limite. Arquivar uma cópia não libera espaço automaticamente.
            </p>
          )}
        </div>
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <p role="status" aria-live="polite">
        {progress}
      </p>
      {busy && (
        <button
          onClick={() => {
            cancel.current = true;
          }}
        >
          Interromper preparação das fotos
        </button>
      )}
      {rows && (
        <>
          <h3>
            {rows.length} operações · {paths.length} fotos
          </h3>
          <p>1. Baixe o relatório com os dados.</p>
          <button
            disabled={busy || !rows.length}
            onClick={() =>
              download(
                makeZip([
                  ...reportFiles(rows, month),
                  {
                    name: 'LEIA-ME.txt',
                    data: new TextEncoder().encode(
                      'Extraia este ZIP e todos os ZIPs de fotos na mesma pasta. Abra relatorio.html. Confira quantidade e abertura das imagens. Guarde duas cópias independentes. Esta exportação não inclui usuários, senhas ou configurações; não é backup completo do Supabase. Nenhuma foto foi excluída. Novos registros posteriores à consulta não estão incluídos.',
                    ),
                  },
                ]),
                `suma-${month}-relatorio.zip`,
              )
            }
          >
            Baixar relatório, CSV e dados
          </button>
          <p>
            2. Baixe todas as partes das fotos. Cada parte tem até 50 imagens para evitar travar o
            celular.
          </p>
          <div className="archive-parts">
            {batches.map((batch, i) => (
              <button key={i} disabled={busy} onClick={() => photos(i)}>
                Parte {i + 1}/{batches.length} · {batch.length} fotos{' '}
                {sent.includes(i) ? '· preparada ✓' : ''}
              </button>
            ))}
          </div>
          {!paths.length && <p>Não há fotos no período.</p>}
          <p>
            3. Extraia os arquivos na mesma pasta, abra o relatório e confira as fotos. Guarde duas
            cópias em locais diferentes.
          </p>
          <label className="archive-check">
            <input
              type="checkbox"
              checked={checked}
              disabled={busy || sent.length !== batches.length || !rows.length}
              onChange={(e) => setChecked(e.target.checked)}
            />
            Conferi os arquivos e guardei duas cópias.
          </label>
          {checked && (
            <p className="account-success">
              Conferência marcada neste dispositivo. Nenhuma imagem foi apagada. A liberação de
              espaço precisa de uma etapa administrativa separada.
            </p>
          )}
        </>
      )}
      <p className="hint">
        O download consome a franquia de transferência do Supabase. O plano gratuito continua
        insuficiente para guardar um mês inteiro da operação de 200 pessoas. Esta ferramenta não
        contrata armazenamento adicional e não faz backup automático.
      </p>
    </dialog>
  );
}
