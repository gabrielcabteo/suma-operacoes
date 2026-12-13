import { useState } from 'react';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { PipaModal } from './pipa-dialogs';
import type { ImportMapping, ImportRow, JobInput, Snapshot } from './pipa-types';
import type { PipaClient } from './pipa-api';
import { deriveImportRows, guessMapping, jobKey, targets, validateJob } from './pipa-model.mjs';
const mappingLabels: Record<keyof ImportMapping, string> = {
  date: 'Data / dia *',
  location: 'Local / endereço *',
  title: 'Título do serviço',
  team: 'Equipe / pipa / motorista',
  neighborhood: 'Bairro',
  target: 'Tipo de local',
  sequence: 'Sequência',
  notes: 'Orientações',
  reference: 'ID / referência estável',
  maps: 'Link Google Maps',
};
export default function ImportDialog({
  month,
  snapshot,
  client,
  onClose,
  onSaved,
}: {
  month: string;
  snapshot: Snapshot;
  client: PipaClient;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [sheets, setSheets] = useState<{ sheet: string; data: unknown[][] }[]>([]),
    [sheet, setSheet] = useState(0),
    [header, setHeader] = useState(1),
    [mapping, setMapping] = useState<ImportMapping>(() => guessMapping([])),
    [defaultTeam, setDefaultTeam] = useState(''),
    [source, setSource] = useState(''),
    [rows, setRows] = useState<ImportRow[]>([]),
    [published, setPublished] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const data = sheets[sheet]?.data || [],
    headers = data[header - 1] || [];
  function selectHeader(sheetIndex: number, row: number, all = sheets) {
    setSheet(sheetIndex);
    setHeader(row);
    setMapping(guessMapping(all[sheetIndex]?.data[row - 1] || []));
    setRows([]);
  }
  const selected = rows.filter((r) => r.selected),
    keys = selected.map((r) => jobKey(r.values));
  function errors(r: ImportRow) {
    return [
      ...validateJob(r.values, month),
      ...(keys.filter((k) => k === jobKey(r.values)).length > 1
        ? ['Repetido nesta importação']
        : []),
    ];
  }
  const invalid = selected.filter((r) => errors(r).length).length;
  const existing = (j: JobInput) => snapshot.jobs.find((v) => jobKey(v) === jobKey(j));
  const protectedRow = (j: JobInput) => {
    const old = existing(j);
    return !!old && snapshot.visits.some((v) => v.job_id === old.id);
  };
  const protectedCount = selected.filter((r) => protectedRow(r.values)).length;
  const newCount = selected.filter((r) => !existing(r.values)).length;
  const close = () => {
    if (!busy && (!rows.length || window.confirm('Fechar a importação sem salvar esta prévia?')))
      onClose();
  };
  return (
    <PipaModal title="Importar programação do Excel" onClose={close} busy={busy}>
      <div className="pp-modal-content">
        <p>
          Programação de{' '}
          <strong>
            {month.slice(5, 7)}/{month.slice(0, 4)}
          </strong>
          . Confira a planilha e distribua os atendimentos antes de liberar.
        </p>
        {!rows.length ? (
          <>
            <label className="pp-excel-upload">
              <FileSpreadsheet size={30} />
              <strong>Selecionar arquivo Excel (.xlsx)</strong>
              <span>Até 5 MB. Você poderá escolher a aba e as colunas.</span>
              <input
                type="file"
                accept=".xlsx"
                disabled={busy}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setBusy(true);
                  setError('');
                  try {
                    if (!file.name.toLowerCase().endsWith('.xlsx'))
                      throw Error('Salve a planilha como .xlsx no Excel antes de importar.');
                    if (file.size > 5000000) throw Error('Use um arquivo de até 5 MB.');
                    const { default: readExcel } = await import('read-excel-file/browser');
                    const all = (await readExcel(file)) as { sheet: string; data: unknown[][] }[];
                    if (
                      !all.length ||
                      all.length > 30 ||
                      all.some((s) => s.data.length > 10000 || s.data.some((r) => r.length > 200))
                    )
                      throw Error(
                        'A planilha é grande demais para esta importação. Separe o mês em um arquivo menor.',
                      );
                    setSheets(all);
                    setSource(file.name);
                    const first = all[0].data;
                    let best = 1,
                      score = -1;
                    for (let i = 0; i < Math.min(30, first.length); i++) {
                      const n = Object.values(guessMapping(first[i])).filter((v) => v >= 0).length;
                      if (n > score) {
                        score = n;
                        best = i + 1;
                      }
                    }
                    selectHeader(0, best, all);
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                    e.target.value = '';
                  }
                }}
              />
            </label>
            {sheets.length > 0 && (
              <>
                <div className="fo-form-grid">
                  <label>
                    Aba da planilha
                    <select value={sheet} onChange={(e) => selectHeader(Number(e.target.value), 1)}>
                      {sheets.map((s, i) => (
                        <option key={i} value={i}>
                          {s.sheet}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Linha dos títulos das colunas
                    <input
                      type="number"
                      min={1}
                      max={data.length}
                      value={header}
                      onChange={(e) =>
                        selectHeader(
                          sheet,
                          Math.max(1, Math.min(data.length, Number(e.target.value))),
                        )
                      }
                    />
                  </label>
                </div>
                <div
                  className="pp-sheet-sample"
                  role="region"
                  tabIndex={0}
                  aria-label="Amostra da planilha"
                >
                  <table>
                    <tbody>
                      {data.slice(Math.max(0, header - 1), header + 2).map((r, i) => (
                        <tr key={i}>
                          {r.slice(0, 15).map((v, n) => (
                            <td key={n}>
                              {v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? '')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <h3>Quais colunas devemos usar?</h3>
                <div className="fo-form-grid">
                  {Object.entries(mappingLabels).map(([k, label]) => (
                    <label key={k}>
                      {label}
                      <select
                        value={mapping[k as keyof ImportMapping]}
                        onChange={(e) => setMapping((m) => ({ ...m, [k]: Number(e.target.value) }))}
                      >
                        <option value={-1}>Não existe na planilha</option>
                        {headers.map((v, i) => (
                          <option key={i} value={i}>
                            {i + 1} · {String(v ?? 'Coluna sem título')}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                  <label>
                    Equipe quando não estiver informada
                    <select value={defaultTeam} onChange={(e) => setDefaultTeam(e.target.value)}>
                      <option value="">Distribuir na prévia</option>
                      {snapshot.teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <p className="fo-muted">
                  Se o arquivo for um calendário com outra disposição, selecione as colunas
                  correspondentes ou prepare uma aba com um atendimento por linha.
                </p>
                <button
                  className="fo-primary"
                  disabled={busy || mapping.date < 0 || mapping.location < 0}
                  onClick={() => {
                    setError('');
                    const out = deriveImportRows(
                      data,
                      header,
                      mapping,
                      month,
                      defaultTeam,
                      snapshot.teams,
                    );
                    if (!out.length) {
                      setError('Nenhum atendimento encontrado depois dos títulos.');
                      return;
                    }
                    if (out.length > 1000) {
                      setError('Importe até 1.000 atendimentos por vez.');
                      return;
                    }
                    setRows(out);
                  }}
                >
                  <Upload size={18} />
                  Gerar prévia
                </button>
              </>
            )}
          </>
        ) : (
          <>
            <div className="pp-import-summary">
              <strong>{selected.length} selecionados</strong>
              <span>
                {newCount} novos · {selected.length - newCount - protectedCount} para atualizar ·{' '}
                {protectedCount} iniciados preservados
              </span>
              {invalid > 0 && (
                <span className="pp-import-error">
                  {invalid} linha(s) precisam de correção ou devem ser desmarcadas.
                </span>
              )}
            </div>
            <div className="pp-inline-actions">
              <button disabled={busy} onClick={() => setRows([])}>
                Voltar às colunas
              </button>
              <button
                disabled={busy}
                onClick={() => setRows((r) => r.map((v) => ({ ...v, selected: true })))}
              >
                Selecionar todas
              </button>
              <button
                disabled={busy}
                onClick={() => setRows((r) => r.map((v) => ({ ...v, selected: false })))}
              >
                Desmarcar todas
              </button>
            </div>
            <div className="pp-import-rows">
              {rows.map((r, index) => {
                const problems = r.selected ? errors(r) : [];
                const change = <K extends keyof JobInput>(k: K, v: JobInput[K]) =>
                  setRows((all) =>
                    all.map((x, i) =>
                      i === index ? { ...x, values: { ...x.values, [k]: v } } : x,
                    ),
                  );
                return (
                  <article key={index} className={problems.length ? 'has-error' : ''}>
                    <label className="fo-checkbox">
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={r.selected}
                        onChange={(e) =>
                          setRows((all) =>
                            all.map((v, i) =>
                              i === index ? { ...v, selected: e.target.checked } : v,
                            ),
                          )
                        }
                      />
                      <strong>Linha {r.line}</strong>
                      <span className="fo-muted">
                        {protectedRow(r.values)
                          ? 'Iniciado: será preservado'
                          : existing(r.values)
                            ? 'Atualizar programação'
                            : 'Novo atendimento'}
                      </span>
                    </label>
                    <fieldset className="fo-fieldset" disabled={busy || !r.selected}>
                      <div className="fo-form-grid">
                        <label>
                          Data
                          <input
                            type="date"
                            value={r.values.service_date}
                            onChange={(e) => change('service_date', e.target.value)}
                          />
                        </label>
                        <label>
                          Equipe
                          <select
                            value={r.values.team_id}
                            onChange={(e) => change('team_id', e.target.value)}
                          >
                            <option value="">Escolher equipe</option>
                            {snapshot.teams.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Local / endereço
                          <input
                            maxLength={200}
                            value={r.values.location}
                            onChange={(e) => {
                              const value = e.target.value;
                              setRows((all) =>
                                all.map((x, i) =>
                                  i === index
                                    ? {
                                        ...x,
                                        values: {
                                          ...x.values,
                                          location: value,
                                          ...(x.values.title === x.values.location
                                            ? { title: value.slice(0, 160) }
                                            : {}),
                                        },
                                      }
                                    : x,
                                ),
                              );
                            }}
                          />
                        </label>
                        <label>
                          Sequência
                          <input
                            type="number"
                            min={0}
                            max={10000}
                            value={r.values.sequence}
                            onChange={(e) => change('sequence', Number(e.target.value))}
                          />
                        </label>
                      </div>
                      <details>
                        <summary>Serviço, bairro, mapa e orientações</summary>
                        <div className="fo-form-grid">
                          <label>
                            Serviço
                            <input
                              maxLength={160}
                              value={r.values.title}
                              onChange={(e) => change('title', e.target.value)}
                            />
                          </label>
                          <label>
                            Bairro
                            <input
                              maxLength={120}
                              value={r.values.neighborhood}
                              onChange={(e) => change('neighborhood', e.target.value)}
                            />
                          </label>
                          <label>
                            Link Google Maps
                            <input
                              maxLength={2000}
                              type="url"
                              placeholder="https://maps.app.goo.gl/..."
                              value={r.values.maps_url}
                              onChange={(e) => change('maps_url', e.target.value)}
                            />
                          </label>
                          <label>
                            Tipo de local
                            <select
                              value={r.values.target}
                              onChange={(e) => change('target', e.target.value)}
                            >
                              {targets.map((t) => (
                                <option key={t}>{t}</option>
                              ))}
                            </select>
                          </label>
                        </div>
                        <label>
                          Orientações
                          <textarea
                            maxLength={2000}
                            value={r.values.notes}
                            onChange={(e) => change('notes', e.target.value)}
                          />
                        </label>
                      </details>
                    </fieldset>
                    {problems.length > 0 && (
                      <p className="pp-import-error">{problems.join(' · ')}</p>
                    )}
                  </article>
                );
              })}
            </div>
            <label className="fo-checkbox">
              <input
                type="checkbox"
                disabled={busy}
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
              />
              Liberar os atendimentos aos pipeiros após a importação
            </label>
            <p className="fo-muted">
              Mesmo dia, local e equipe atualizam o registro existente. Uma referência estável do
              Excel permite reconhecer revisões. Atendimentos iniciados são preservados; linhas que
              sumirem do arquivo não são apagadas.
            </p>
            <button
              className="fo-primary"
              disabled={busy || !selected.length || invalid > 0}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  const result = await client.importJobs(
                    selected.map((r) => r.values),
                    source,
                    published,
                  );
                  onSaved(
                    result.created +
                      ' novos, ' +
                      result.updated +
                      ' atualizados e ' +
                      result.protected +
                      ' iniciados preservados. ' +
                      (published
                        ? 'Programação liberada.'
                        : 'Confira e use Liberar programação quando estiver pronta.'),
                  );
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? 'Importando…' : 'Confirmar importação'}
            </button>
          </>
        )}
        {busy && <p role="status">Aguarde a preparação do arquivo ou o salvamento…</p>}
        {error && (
          <p className="fo-alert" role="alert">
            {error}
          </p>
        )}
      </div>
    </PipaModal>
  );
}
