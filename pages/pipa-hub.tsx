import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  useEffectEvent,
  useLayoutEffect,
  type ReactNode,
} from 'react';
import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Download,
  Droplets,
  FileSpreadsheet,
  History,
  MapPin,
  Navigation,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Smartphone,
  Upload,
  WifiOff,
} from 'lucide-react';
import { pipaClient, PipaError, type PipaClient } from './pipa-api';
import { listDrafts, markDraftError, removeDraft } from './pipa-drafts';
import {
  canReprogram,
  localTime,
  openBacklog,
  scheduleRows,
  statusLabels,
  teamIndicators,
  today,
  washingCsv,
} from './pipa-model.mjs';
import type { Draft, Job, Row, Snapshot, Team, Visit } from './pipa-types';
import { HistoryDialog, JobDialog, ReprogramDialog } from './pipa-dialogs';
// Telas só do administrador: carregadas sob demanda para o celular do pipeiro abrir mais rápido.
const PipaAdmin = lazy(() => import('./pipa-admin'));
const ImportDialog = lazy(() => import('./pipa-import'));
import VisitDialog from './pipa-visit';
import PushCard from './pipa-push-card';
import { download } from './archive-format';
import './field.css';
import './pipa.css';
type Tab = 'schedule' | 'reports' | 'drafts' | 'admin';
type Editor = { job: Job | null; visit: Visit | null; draft: Draft | null; team: Team };
const number = new Intl.NumberFormat('pt-BR');
const percent = (v: number | null) =>
  v === null ? '—' : new Intl.NumberFormat('pt-BR', { style: 'percent' }).format(v);
// Indicadores do mês por equipe, para o administrador acompanhar conclusão e prazo.
function TeamIndicatorsTable({ rows }: { rows: ReturnType<typeof teamIndicators> }) {
  return (
    <section className="pp-indicators" aria-labelledby="pp-indicators-title">
      <h2 id="pp-indicators-title">Indicadores por equipe</h2>
      <div
        className="pp-indicators-scroll"
        role="region"
        tabIndex={0}
        aria-labelledby="pp-indicators-title"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Equipe</th>
              <th scope="col">Programados</th>
              <th scope="col">Concluídos</th>
              <th scope="col">No prazo</th>
              <th scope="col">Atrasados</th>
              <th scope="col" className="pp-extra-col">
                Serviços extras
              </th>
              <th scope="col">Água (L)</th>
              <th scope="col">Reabast.</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.team_id}>
                <th scope="row">{r.team}</th>
                <td>{r.scheduled}</td>
                <td>
                  {r.completed} <small>({percent(r.completion)})</small>
                </td>
                <td>{percent(r.onTimeRate)}</td>
                <td className={r.overdue ? 'pp-indicator-alert' : ''}>{r.overdue}</td>
                <td className="pp-extra-col">{r.extras}</td>
                <td>{number.format(r.water)}</td>
                <td>{r.refills}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="fo-muted">
        Programados: serviços liberados da programação do mês (cada reprogramação conta uma vez). No
        prazo: concluídos até a data programada. Serviços extras: pedidos fora da programação,
        contados à parte; não entram em Programados nem no percentual de concluídos. Água e
        reabastecimentos somam programação e extras concluídos no mês.
      </p>
    </section>
  );
}
export default function PipaHub({
  notice,
  name,
  client = pipaClient,
}: {
  notice: ReactNode;
  name: string;
  client?: PipaClient;
}) {
  const [tab, setTab] = useState<Tab>('schedule'),
    [month, setMonth] = useState(today().slice(0, 7)),
    [day, setDay] = useState(today()),
    [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [online, setOnline] = useState(navigator.onLine),
    [search, setSearch] = useState(''),
    [status, setStatus] = useState(''),
    [teamFilter, setTeamFilter] = useState(''),
    [exporting, setExporting] = useState(false),
    [exportingWord, setExportingWord] = useState(false),
    [publishing, setPublishing] = useState(false),
    [drafts, setDrafts] = useState<Draft[]>([]),
    [syncing, setSyncing] = useState(false),
    [editor, setEditor] = useState<Editor | null>(null),
    [jobEditor, setJobEditor] = useState<{ job: Job | null } | null>(null),
    [importOpen, setImportOpen] = useState(false),
    [history, setHistory] = useState<{ entity: string; id: string } | null>(null),
    [reprogram, setReprogram] = useState<Row | null>(null);
  // Valores mais recentes para a sincronização, que roda fora do ciclo de renderização.
  const current = useRef({ snapshot, editor, month });
  useLayoutEffect(() => {
    current.current = { snapshot, editor, month };
  });
  const syncLock = useRef(false),
    retryAfter = useRef(0);
  const load = useCallback(async () => {
    if (!/^\d{4}-\d{2}$/.test(month)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await client.snapshot(month);
      setSnapshot(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [client, month]);
  const loadDrafts = useCallback(async () => {
    const user = current.current.snapshot?.user_id;
    if (user)
      try {
        setDrafts(await listDrafts(user));
      } catch (e) {
        setError((e as Error).message);
      }
  }, []);
  async function sync(manual = false) {
    const user = current.current.snapshot?.user_id;
    if (
      !user ||
      !navigator.onLine ||
      syncLock.current ||
      current.current.editor ||
      (!manual && Date.now() < retryAfter.current)
    )
      return;
    syncLock.current = true;
    setSyncing(true);
    const drain = async () => {
      let sent = 0;
      for (const d of (await listDrafts(user)).filter((d) => d.state === 'pending')) {
        if (current.current.editor || !navigator.onLine) break;
        try {
          await client.saveVisit(d);
          await removeDraft(d.key, d.modified);
          sent++;
        } catch (e) {
          if ((e instanceof PipaError && e.retryable) || !navigator.onLine) {
            retryAfter.current = Date.now() + 30000;
            break;
          }
          await markDraftError(d.key, d.modified, (e as Error).message);
        }
      }
      if (sent) {
        setMessage(sent + ' atendimento(s) enviado(s) e confirmado(s) no sistema.');
        await load();
      }
    };
    try {
      if (navigator.locks)
        await navigator.locks.request(
          'suma-pipas-sync-' + user,
          { ifAvailable: true },
          async (lock) => {
            if (lock) await drain();
          },
        );
      else await drain();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      syncLock.current = false;
      setSyncing(false);
      await loadDrafts();
    }
  }
  useEffect(() => {
    // Busca a programação ao abrir e ao trocar de mês.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  const startSync = useEffectEvent(() => {
    void loadDrafts();
    void sync();
  });
  const reconnect = useEffectEvent(() => {
    setOnline(true);
    retryAfter.current = 0;
    void load();
    void sync(true);
  });
  const userId = snapshot?.user_id;
  useEffect(() => {
    // Envia rascunhos pendentes assim que a conta é conhecida.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (userId) startSync();
  }, [userId]);
  useEffect(() => {
    const connected = () => reconnect(),
      disconnected = () => setOnline(false);
    window.addEventListener('online', connected);
    window.addEventListener('offline', disconnected);
    return () => {
      window.removeEventListener('online', connected);
      window.removeEventListener('offline', disconnected);
    };
  }, []);
  // Programação do mês pela data programada; reprogramados só aparecem no filtro "Reprogramado".
  const rows = snapshot
      ? scheduleRows(snapshot, month, { rescheduled: status === 'rescheduled' })
      : [],
    scheduledInMonth = snapshot ? scheduleRows(snapshot, month).filter((r) => r.job).length : 0,
    query = search.trim().toLocaleLowerCase('pt-BR');
  const visible = rows.filter(
    (r) =>
      (tab === 'reports' || !day || r.date === day || r.visit?.service_date === day) &&
      (!teamFilter || (r.job?.team_id || r.visit?.team_id) === teamFilter) &&
      (!status || r.status === status) &&
      (!query ||
        [
          r.job?.title,
          r.job?.location,
          r.visit?.location,
          r.job?.neighborhood,
          r.visit?.driver,
          r.visit?.vehicle,
        ]
          .join(' ')
          .toLocaleLowerCase('pt-BR')
          .includes(query)),
  );
  const completed =
    snapshot?.visits.filter((v) => v.service_date.startsWith(month) && v.status === 'completed') ||
    [];
  const active = rows.filter((r) =>
    ['planned', 'overdue', 'in_progress', 'partial', 'pending'].includes(r.status),
  );
  const backlog = snapshot ? openBacklog(snapshot) : [],
    daysLate = (d: string) =>
      Math.round(
        (new Date(today() + 'T12:00:00Z').getTime() - new Date(d + 'T12:00:00Z').getTime()) /
          86400000,
      );
  const prepared =
    snapshot?.jobs.filter(
      (j) =>
        j.service_date.startsWith(month) &&
        !j.published &&
        !j.cancelled &&
        !snapshot.visits.some((v) => v.job_id === j.id),
    ) || [];
  const needsSetup =
      snapshot?.admin && snapshot.teams.some((t) => !t.driver.trim() || !t.vehicle.trim()),
    pendingCount = drafts.filter((d) => d.state === 'pending').length;
  function openMapRoute(r: Row) {
    const direct = (r.job?.maps_url || '').trim();
    if (
      direct &&
      /^https:\/\/(maps\.app\.goo\.gl\/|goo\.gl\/maps\/|(www\.)?google\.[a-z.]+\/maps\/)/i.test(
        direct,
      )
    ) {
      window.open(direct, '_blank', 'noopener,noreferrer');
      return;
    }
    const place = (r.visit?.location || r.job?.location || '').trim();
    const neighborhood = (r.visit?.neighborhood || r.job?.neighborhood || '').trim();
    const destination = [place, neighborhood, 'Ribeirão Preto', 'SP'].filter(Boolean).join(', ');
    if (!place) {
      setError('Este atendimento ainda não tem endereço cadastrado.');
      return;
    }
    const url =
      'https://www.google.com/maps/dir/?api=1&destination=' +
      encodeURIComponent(destination) +
      '&travelmode=driving';
    window.open(url, '_blank', 'noopener,noreferrer');
  }
  function openRow(r: Row) {
    if (!snapshot) return;
    const team = snapshot.teams.find((t) => t.id === (r.job?.team_id || r.visit?.team_id));
    if (!team) return;
    const savedDraft =
      drafts.find((d) => (d.form.job_id === r.job?.id && r.job) || d.id === r.visit?.id) || null;
    setEditor({ team, job: r.job, visit: r.visit, draft: savedDraft });
  }
  function openDraft(d: Draft) {
    if (!snapshot) return;
    const team = snapshot.teams.find((t) => t.id === d.form.team_id);
    if (!team) {
      setError(
        'O vínculo desta conta mudou. Peça ao administrador para conferir a equipe antes de reenviar.',
      );
      return;
    }
    setEditor({
      team,
      job: snapshot.jobs.find((j) => j.id === d.form.job_id) || null,
      visit: snapshot.visits.find((v) => v.id === d.id) || null,
      draft: d,
    });
  }
  async function exportMonth() {
    setExporting(true);
    setError('');
    try {
      const fresh = await client.snapshot(month);
      let people: Record<string, string> = {};
      try {
        people = Object.fromEntries(
          (await client.accounts()).map((a) => [a.user_id, a.name || a.email]),
        );
      } catch {
        /* sem nomes: o CSV mantém os identificadores */
      }
      download(
        new Blob([washingCsv(fresh, month, people)], { type: 'text/csv;charset=utf-8' }),
        'suma-lavagens-' + month + '.csv',
      );
      setMessage('CSV de lavagens preparado. Confira o download no aparelho.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExporting(false);
    }
  }
  async function exportWord() {
    setExportingWord(true);
    setError('');
    setMessage('');
    try {
      const { createWashingDocx, downloadWashingDocx, loadReportLogos } =
        await import('./washing-report');
      const fresh = await client.snapshot(month);
      const blob = await createWashingDocx(fresh, month, client, setMessage, {
        logos: await loadReportLogos(import.meta.env.BASE_URL),
      });
      downloadWashingDocx(blob, month);
      setMessage(
        'Relatório Word com as fotografias incorporadas foi gerado. Confira o download no aparelho.',
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExportingWord(false);
    }
  }
  const monthLabel = month
    ? new Date(month + '-02T12:00:00Z').toLocaleDateString('pt-BR', {
        month: 'long',
        year: 'numeric',
        timeZone: 'America/Sao_Paulo',
      })
    : 'Escolha o mês';
  return (
    <div className="fo-app pp-app">
      <header className="fo-header">
        <div className="fo-brand">
          <img src={import.meta.env.BASE_URL + 'suma-brasil.png'} alt="SUMA Brasil" />
          <span>
            Lavagens<small>PILOTO · DUAS EQUIPES</small>
          </span>
        </div>
        <span className="fo-access">
          <span />
          {snapshot?.admin ? 'Administração' : 'Minha equipe'}
        </span>
      </header>
      <aside className="fo-sidebar">
        <div className="fo-workspace">
          <span className="fo-overline">OPERAÇÃO PIPA</span>
          <strong>
            Programar.
            <br />
            Executar. Conferir.
          </strong>
          <span>Ribeirão Preto · SUMA Brasil</span>
        </div>
        <nav aria-label="Lavagens">
          <button className={tab === 'schedule' ? 'active' : ''} onClick={() => setTab('schedule')}>
            <CalendarDays size={21} />
            <span>{snapshot?.admin ? 'Programação' : 'Minha programação'}</span>
            {backlog.length > 0 && (
              <b
                className="pp-badge"
                title="Pendências em aberto (serviços vencidos não concluídos)"
              >
                {backlog.length}
                <span className="pp-visually-hidden"> pendências em aberto</span>
              </b>
            )}
          </button>
          {snapshot?.admin && (
            <button
              className={tab === 'reports' ? 'active' : ''}
              onClick={() => {
                setTab('reports');
                setDay('');
              }}
            >
              <BarChart3 size={21} />
              <span>Resumo e CSV</span>
            </button>
          )}
          <button
            className={tab === 'drafts' ? 'active' : ''}
            onClick={() => {
              setTab('drafts');
              void loadDrafts();
            }}
          >
            <Smartphone size={21} />
            <span>Rascunhos{drafts.length ? ' · ' + drafts.length : ''}</span>
          </button>
          {snapshot?.admin && (
            <button className={tab === 'admin' ? 'active' : ''} onClick={() => setTab('admin')}>
              <Settings2 size={21} />
              <span>Administração</span>
            </button>
          )}
        </nav>
        <div className="fo-side-footer">
          <span className="fo-lime-line" />
          <strong>Um atendimento por local.</strong>
          <p>Os serviços programados e os registros da execução ficam relacionados.</p>
        </div>
      </aside>
      <main className="fo-main">
        {notice}
        {!online && (
          <div className="pp-offline" role="status">
            <WifiOff size={18} />
            <span>
              Sem conexão. Os rascunhos ficam neste aparelho; envie quando a internet voltar.
            </span>
          </div>
        )}
        <div className="fo-breadcrumb">
          LAVAGENS{' '}
          <span>
            /{' '}
            {tab === 'admin'
              ? 'ADMINISTRAÇÃO'
              : tab === 'reports'
                ? 'FECHAMENTO'
                : tab === 'drafts'
                  ? 'RASCUNHOS'
                  : 'PROGRAMAÇÃO'}
          </span>
        </div>
        <div className="fo-title-row">
          <div>
            <h1>
              {tab === 'admin'
                ? 'Administração dos pipas'
                : tab === 'reports'
                  ? 'Resumo e fechamento mensal'
                  : tab === 'drafts'
                    ? 'Rascunhos deste aparelho'
                    : snapshot?.admin
                      ? 'Programação das lavagens'
                      : 'Minha programação'}
            </h1>
            <p>
              {tab === 'admin'
                ? 'Cadastre os dois pipas e vincule as contas dos colaboradores.'
                : tab === 'reports'
                  ? 'Confira o programado e o realizado. Exporte somente as lavagens.'
                  : tab === 'drafts'
                    ? 'Recupere o preenchimento e acompanhe os envios pendentes.'
                    : 'Os locais do dia, na sequência de cada equipe.'}
            </p>
          </div>
          {tab === 'schedule' && snapshot?.admin && (
            <div className="pp-top-actions">
              <button onClick={() => setImportOpen(true)} disabled={!online || syncing}>
                <FileSpreadsheet size={18} />
                Importar Excel
              </button>
              <button
                className="fo-primary"
                onClick={() => setJobEditor({ job: null })}
                disabled={!online || syncing}
              >
                <Plus size={18} />
                Programar serviço
              </button>
            </div>
          )}
        </div>
        {message && (
          <div className="fo-success" role="status">
            <CheckCircle2 size={18} />
            {message}
          </div>
        )}
        {error && (
          <p className="fo-alert" role="alert">
            {error}
          </p>
        )}
        {loading && !snapshot && (
          <div className="fo-empty" role="status">
            Carregando as lavagens…
          </div>
        )}
        {snapshot && (
          <>
            {tab === 'admin' ? (
              <Suspense fallback={<p role="status">Carregando…</p>}>
                <PipaAdmin
                  snapshot={snapshot}
                  client={client}
                  onRefresh={() => {
                    void load();
                  }}
                />
              </Suspense>
            ) : tab === 'drafts' ? (
              <>
                <div className="pp-draft-toolbar">
                  <p>
                    <strong>{pendingCount}</strong> aguardando envio ·{' '}
                    <strong>{drafts.filter((d) => d.state === 'draft').length}</strong> em
                    preenchimento ·{' '}
                    <strong>{drafts.filter((d) => d.state === 'error').length}</strong> para revisar
                  </p>
                  <button
                    className="fo-primary"
                    disabled={!online || syncing || !pendingCount}
                    onClick={() => {
                      void sync(true);
                    }}
                  >
                    <Upload size={17} />
                    {syncing ? 'Enviando…' : 'Enviar pendentes'}
                  </button>
                </div>
                {!drafts.length ? (
                  <div className="fo-empty">
                    <Smartphone size={32} />
                    <h3>Nenhum rascunho neste aparelho.</h3>
                    <p>Os preenchimentos e fotos são guardados aqui durante o atendimento.</p>
                  </div>
                ) : (
                  <div className="fo-list-section">
                    {drafts.map((d) => (
                      <article className="fo-record" key={d.key}>
                        <div className="fo-record-icon washing">
                          <Smartphone size={20} />
                        </div>
                        <div className="fo-record-body">
                          <h3>
                            {d.form.title || d.form.location || 'Atendimento em preenchimento'}
                          </h3>
                          <p>{d.form.location || 'Local ainda não informado'}</p>
                          <small>
                            {localTime(new Date(d.modified).toISOString())} · {d.photos.length}{' '}
                            foto(s) no aparelho
                          </small>
                          {d.error && <p className="pp-import-error">{d.error}</p>}
                        </div>
                        <span className={'fo-status ' + (d.state === 'pending' ? 'pending' : '')}>
                          {d.state === 'pending'
                            ? 'Aguardando envio'
                            : d.state === 'error'
                              ? 'Revisar envio'
                              : 'Rascunho'}
                        </span>
                        <button disabled={syncing} onClick={() => openDraft(d)}>
                          Abrir
                        </button>
                        <button
                          disabled={syncing}
                          onClick={async () => {
                            if (
                              window.confirm(
                                'Excluir apenas este rascunho e suas fotos deste aparelho? Registros já enviados permanecem no sistema.',
                              )
                            ) {
                              await removeDraft(d.key);
                              await loadDrafts();
                            }
                          }}
                        >
                          Excluir rascunho
                        </button>
                      </article>
                    ))}
                  </div>
                )}
                <p className="fo-bottom-note">
                  Rascunhos são associados à sua conta neste aparelho. A confirmação no sistema só
                  aparece após o envio. Para reabrir o site após fechar a página, use uma conexão
                  com internet.
                </p>
              </>
            ) : (
              <>
                {needsSetup && (
                  <div className="pp-setup-callout">
                    <Settings2 size={23} />
                    <div>
                      <strong>Complete os dados dos dois pipas.</strong>
                      <p>
                        Informe motorista e caminhão e vincule cada conta à equipe para preencher os
                        atendimentos automaticamente.
                      </p>
                    </div>
                    <button onClick={() => setTab('admin')}>Configurar equipes</button>
                  </div>
                )}
                {!snapshot.admin && !snapshot.teams.length ? (
                  <div className="fo-empty">
                    <Droplets size={35} />
                    <h3>Sua conta ainda não foi vinculada a um pipa.</h3>
                    <p>
                      Peça ao responsável para selecionar sua equipe na Administração. Depois, toque
                      em Atualizar.
                    </p>
                    <button
                      onClick={() => {
                        void load();
                      }}
                    >
                      Atualizar acesso
                    </button>
                  </div>
                ) : (
                  <>
                    <section className="fo-period">
                      <label>
                        Mês da programação
                        <input
                          type="month"
                          value={month}
                          onChange={(e) => {
                            setMonth(e.target.value);
                            setDay('');
                            setMessage('');
                          }}
                        />
                      </label>
                      <div>
                        <strong>{monthLabel}</strong>
                        <span>
                          {snapshot.admin ? 'As duas equipes de lavagem' : 'Somente sua equipe'}
                        </span>
                      </div>
                      <button
                        disabled={loading || !online}
                        onClick={() => {
                          void load();
                          void loadDrafts();
                        }}
                      >
                        <RefreshCw size={17} />
                        Atualizar
                      </button>
                      {snapshot.admin && (
                        <>
                          <button
                            className="fo-export"
                            disabled={exporting || !online || !month}
                            onClick={() => {
                              void exportMonth();
                            }}
                          >
                            <Download size={17} />
                            {exporting ? 'Preparando…' : 'CSV das lavagens'}
                          </button>
                          <button
                            className="fo-export"
                            disabled={exportingWord || !online || !month}
                            onClick={() => {
                              void exportWord();
                            }}
                          >
                            <Download size={17} />
                            {exportingWord ? 'Gerando Word…' : 'Relatório Word (.docx)'}
                          </button>
                        </>
                      )}
                    </section>
                    <section className="fo-stats">
                      <div>
                        <span>
                          <CalendarDays size={17} />
                          Programados no mês
                        </span>
                        <strong>{scheduledInMonth}</strong>
                        <small>
                          cada reprogramação conta uma vez; inclui rascunhos e cancelamentos
                        </small>
                      </div>
                      <div>
                        <span>
                          <CheckCircle2 size={17} />
                          Concluídos no mês
                        </span>
                        <strong>{completed.length}</strong>
                        <small>pela data da execução</small>
                      </div>
                      <div>
                        <span>
                          <ClipboardList size={17} />A acompanhar
                        </span>
                        <strong>{active.length}</strong>
                        <small>programados, em andamento e retornos</small>
                      </div>
                      <div>
                        <span>
                          <Droplets size={17} />
                          Água informada
                        </span>
                        <strong>
                          {new Intl.NumberFormat('pt-BR').format(
                            completed.reduce((n, v) => n + (v.water_liters || 0), 0),
                          )}
                          <em> L</em>
                        </strong>
                        <small>
                          {completed.filter((v) => v.water_liters !== null).length} de{' '}
                          {completed.length} concluídos com volume
                        </small>
                      </div>
                    </section>
                    {tab === 'reports' && snapshot.admin && (
                      <TeamIndicatorsTable rows={teamIndicators(snapshot, month)} />
                    )}
                    {tab === 'reports' && (
                      <div className="fo-report-note">
                        <Download size={25} />
                        <div>
                          <h2>Programação e execução no mesmo fechamento.</h2>
                          <p>
                            O CSV inclui os serviços previstos no mês e os atendimentos executados
                            no mês, com as duas datas identificadas. Pendências e cancelamentos são
                            mantidos. Fotos entram como caminhos privados, e a localização inclui
                            coordenadas e link para o mapa.
                          </p>
                        </div>
                      </div>
                    )}
                    {tab === 'schedule' && <PushCard />}
                    {tab === 'schedule' && backlog.length > 0 && (
                      <section className="pp-backlog" aria-label="Pendências em aberto">
                        <header>
                          <ClipboardList size={20} />
                          <strong>{backlog.length} pendência(s) em aberto</strong>
                          <p>
                            Serviços com data vencida que ainda não foram concluídos, de qualquer
                            mês.{' '}
                            {snapshot.admin
                              ? 'Reprograme o retorno ou acione a equipe.'
                              : 'Execute assim que possível ou registre a ocorrência.'}
                          </p>
                        </header>
                        <ul>
                          {backlog.slice(0, 30).map((r) => {
                            const team = snapshot.teams.find((t) => t.id === r.job!.team_id);
                            return (
                              <li key={r.id}>
                                <div>
                                  <b>
                                    {r.job!.title} · {r.job!.location}
                                  </b>
                                  <small>
                                    {r.date.split('-').reverse().join('/')} · {team?.name}
                                    {r.visit?.notes ? ' · ' + r.visit.notes.slice(0, 80) : ''}
                                  </small>
                                </div>
                                <span className="pp-days">{daysLate(r.date)} dia(s)</span>
                                <span className={'fo-status ' + r.status}>
                                  {statusLabels[r.status]}
                                </span>
                                {(!r.visit || r.visit.status === 'in_progress') && (
                                  <button disabled={syncing} onClick={() => openRow(r)}>
                                    {r.visit ? 'Continuar atendimento' : 'Iniciar serviço'}
                                  </button>
                                )}
                                {snapshot.admin && canReprogram(r) && (
                                  <button
                                    className="fo-primary"
                                    disabled={!online}
                                    onClick={() => setReprogram(r)}
                                  >
                                    Reprogramar retorno
                                  </button>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                        {backlog.length > 30 && (
                          <p>Mostrando as 30 mais antigas de {backlog.length}.</p>
                        )}
                      </section>
                    )}
                    {prepared.length > 0 && snapshot.admin && (
                      <div className="pp-publish">
                        <div>
                          <strong>{prepared.length} serviço(s) ainda não liberado(s)</strong>
                          <p>Confira os locais e as equipes antes de liberar para os pipeiros.</p>
                        </div>
                        <button
                          className="fo-primary"
                          disabled={publishing || !online}
                          onClick={async () => {
                            if (
                              !window.confirm(
                                'Liberar os ' +
                                  prepared.length +
                                  ' serviços ainda não publicados deste mês?',
                              )
                            )
                              return;
                            setPublishing(true);
                            try {
                              const released = await client.publishMonth(month);
                              setMessage(
                                released +
                                  ' serviço(s) liberado(s). O arquivo de origem de cada serviço foi mantido.',
                              );
                              await load();
                            } catch (e) {
                              setError((e as Error).message);
                            } finally {
                              setPublishing(false);
                            }
                          }}
                        >
                          {publishing ? 'Liberando…' : 'Liberar programação'}
                        </button>
                      </div>
                    )}
                    <section className="fo-list-section">
                      <div className="fo-list-heading">
                        <h2>
                          {tab === 'reports' ? 'Registros do período' : 'Atendimentos'}
                          <span>{visible.length}</span>
                        </h2>
                        <div className="pp-filter-row">
                          {tab !== 'reports' && (
                            <label>
                              Dia
                              <input
                                type="date"
                                value={day}
                                onChange={(e) => setDay(e.target.value)}
                              />
                            </label>
                          )}
                          {tab !== 'reports' && (
                            <button
                              onClick={() =>
                                setDay(
                                  day ? '' : today().startsWith(month) ? today() : month + '-01',
                                )
                              }
                            >
                              {day ? 'Ver mês inteiro' : 'Ver dia'}
                            </button>
                          )}
                          <label className="fo-search">
                            <Search size={17} />
                            <span className="fo-sr-only">Buscar local ou motorista</span>
                            <input
                              type="search"
                              placeholder="Local ou motorista"
                              value={search}
                              onChange={(e) => setSearch(e.target.value)}
                            />
                          </label>
                          <label>
                            <span className="fo-sr-only">Equipe</span>
                            <select
                              aria-label="Filtrar equipe"
                              value={teamFilter}
                              onChange={(e) => setTeamFilter(e.target.value)}
                            >
                              <option value="">Todas as equipes</option>
                              {snapshot.teams.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            <span className="fo-sr-only">Situação</span>
                            <select
                              aria-label="Filtrar situação"
                              value={status}
                              onChange={(e) => setStatus(e.target.value)}
                            >
                              <option value="">Todas as situações</option>
                              {Object.entries(statusLabels).map(([k, l]) => (
                                <option key={k} value={k}>
                                  {l}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                      </div>
                      {loading && (
                        <p className="pp-loading" role="status">
                          Atualizando registros…
                        </p>
                      )}
                      {!visible.length ? (
                        <div className="fo-empty">
                          <Droplets size={32} />
                          <h3>
                            {rows.length
                              ? 'Nenhum serviço para estes filtros.'
                              : snapshot.admin
                                ? 'A programação deste mês ainda não foi cadastrada.'
                                : 'Nenhum serviço liberado para este período.'}
                          </h3>
                          <p>
                            {snapshot.admin
                              ? 'Importe o Excel ou programe um local para começar.'
                              : 'O responsável poderá liberar os locais da programação mensal.'}
                          </p>
                        </div>
                      ) : (
                        visible.map((r) => {
                          const team = snapshot.teams.find(
                              (t) => t.id === (r.job?.team_id || r.visit?.team_id),
                            ),
                            isDraft = !!r.job && !r.job.published,
                            canOpen =
                              r.visit ||
                              (r.job?.published && !r.job.cancelled && r.status !== 'rescheduled');
                          return (
                            <article className="fo-record pp-job" key={r.id}>
                              <div className="fo-record-icon washing">
                                <Droplets size={21} />
                              </div>
                              <div className="fo-record-body">
                                <div className="fo-record-top">
                                  <span>
                                    {r.date.split('-').reverse().join('/')} · {team?.name}
                                    {r.job
                                      ? ' · ordem ' + r.job.sequence
                                      : ' · fora da programação'}
                                  </span>
                                  {r.job?.priority === 'urgent' && (
                                    <span className="fo-urgent">Urgente</span>
                                  )}
                                </div>
                                <h3>{r.visit?.title || r.job?.title}</h3>
                                {!r.job && !r.visit?.job_id && <strong>Serviço extra</strong>}
                                <p>
                                  <MapPin size={13} />
                                  {r.visit?.location || r.job?.location}
                                </p>
                                {r.job?.notes && <p className="pp-job-note">{r.job.notes}</p>}
                                {r.visit?.notes && (
                                  <p className="pp-job-note">
                                    <b>Ocorrência:</b> {r.visit.notes}
                                  </p>
                                )}
                                <small>
                                  {r.visit
                                    ? localTime(r.visit.started_at)
                                    : team?.driver || 'Motorista a definir'}
                                  {r.visit?.finished_at
                                    ? ' · término ' + localTime(r.visit.finished_at)
                                    : ''}
                                </small>
                              </div>
                              <span className={'fo-status ' + r.status}>
                                {statusLabels[r.status]}
                              </span>
                              <div className="pp-row-actions">
                                {canOpen && (
                                  <button
                                    disabled={syncing}
                                    className={!r.visit ? 'fo-primary' : ''}
                                    onClick={() => openRow(r)}
                                  >
                                    {r.visit
                                      ? r.visit.status === 'in_progress'
                                        ? 'Continuar atendimento'
                                        : 'Abrir atendimento'
                                      : 'Iniciar serviço'}
                                  </button>
                                )}
                                {(r.job?.location || r.visit?.location) && (
                                  <button className="pp-map-route" onClick={() => openMapRoute(r)}>
                                    <Navigation size={15} />
                                    Iniciar rota
                                  </button>
                                )}
                                {snapshot.admin && canReprogram(r) && (
                                  <button disabled={!online} onClick={() => setReprogram(r)}>
                                    Reprogramar retorno
                                  </button>
                                )}
                                {snapshot.admin &&
                                  r.job &&
                                  !r.visit &&
                                  r.status !== 'rescheduled' && (
                                    <button onClick={() => setJobEditor({ job: r.job })}>
                                      {isDraft ? 'Revisar / liberar' : 'Editar programação'}
                                    </button>
                                  )}
                                <button
                                  aria-label={'Histórico de ' + (r.visit?.title || r.job?.title)}
                                  onClick={() =>
                                    setHistory({
                                      entity: r.visit ? 'pipa_visits' : 'pipa_jobs',
                                      id: r.visit?.id || r.job!.id,
                                    })
                                  }
                                >
                                  <History size={15} />
                                  Histórico
                                </button>
                              </div>
                            </article>
                          );
                        })
                      )}
                    </section>
                    {tab === 'schedule' && (
                      <div className="pp-adhoc">
                        <p>
                          Recebeu um pedido de serviço fora da programação? Registre como serviço
                          extra.
                        </p>
                        {snapshot.teams.map((t) => (
                          <button
                            key={t.id}
                            disabled={syncing}
                            onClick={() =>
                              setEditor({ team: t, job: null, visit: null, draft: null })
                            }
                          >
                            <Plus size={17} />
                            Serviço extra · {t.name}
                          </button>
                        ))}
                      </div>
                    )}
                    {pendingCount > 0 && (
                      <div className="pp-info">
                        <strong>
                          {pendingCount} atendimento(s) aguardando envio neste aparelho.
                        </strong>
                        <button
                          onClick={() => {
                            setTab('drafts');
                            void loadDrafts();
                          }}
                        >
                          Conferir envios
                        </button>
                      </div>
                    )}
                    <p className="fo-bottom-note">
                      Use Iniciar e Finalizar para registrar a execução. Água e reabastecimentos são
                      opcionais no piloto.
                    </p>
                  </>
                )}
              </>
            )}
          </>
        )}
      </main>
      {snapshot && editor && (
        <VisitDialog
          key={editor.draft?.id || editor.visit?.id || editor.job?.id || 'new-' + editor.team.id}
          {...editor}
          snapshot={snapshot}
          name={name}
          client={client}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            setMessage('Atendimento salvo e confirmado no sistema.');
            void load();
            void loadDrafts();
          }}
          onDraftChanged={() => {
            void loadDrafts();
          }}
          onQueued={() => {
            setEditor(null);
            setMessage(
              'Preenchimento guardado neste aparelho, aguardando envio. Abra Rascunhos para acompanhar.',
            );
            void loadDrafts();
          }}
        />
      )}
      {snapshot?.admin && jobEditor && (
        <JobDialog
          job={jobEditor.job}
          teams={snapshot.teams}
          month={month}
          client={client}
          onClose={() => setJobEditor(null)}
          onSaved={() => {
            setJobEditor(null);
            setMessage('Programação salva.');
            void load();
          }}
        />
      )}
      {snapshot?.admin && importOpen && (
        <Suspense fallback={null}>
          <ImportDialog
            month={month}
            snapshot={snapshot}
            client={client}
            onClose={() => setImportOpen(false)}
            onSaved={(message) => {
              setImportOpen(false);
              setMessage(message);
              void load();
            }}
          />
        </Suspense>
      )}
      {history && <HistoryDialog {...history} client={client} onClose={() => setHistory(null)} />}
      {reprogram?.job && snapshot && (
        <ReprogramDialog
          job={reprogram.job}
          visit={reprogram.visit}
          teams={snapshot.teams}
          client={client}
          onClose={() => setReprogram(null)}
          onSaved={(m) => {
            setReprogram(null);
            setMessage(m);
            void load();
          }}
        />
      )}
    </div>
  );
}
