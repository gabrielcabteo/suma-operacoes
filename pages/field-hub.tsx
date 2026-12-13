import { useEffect, useState, type ReactNode } from 'react';
import {
  ClipboardList,
  Droplets,
  BarChart3,
  Plus,
  Download,
  Search,
  RefreshCw,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Truck,
  Leaf,
  MapPin,
} from 'lucide-react';
import type { Operation } from './operation-types';
import { fieldClient, type FieldClient } from './field-api';
import type { FieldEntry, Module } from './field-types';
import { statusLabels, moduleLabels, monthlyCsv, today } from './field-model.mjs';
import { download } from './archive-format';
import FieldEditor from './field-editor';
import './field.css';

type View = Module | 'reports';
const shortDate = (value: string) => value.slice(8, 10) + '/' + value.slice(5, 7);
const formatNumber = (value: number) => new Intl.NumberFormat('pt-BR').format(value);
export default function FieldHub({
  isAdmin,
  notice,
  onSweep,
  client = fieldClient,
}: {
  isAdmin: boolean;
  notice: ReactNode;
  onSweep: () => void;
  client?: FieldClient;
}) {
  const [view, setView] = useState<View>('demand'),
    [month, setMonth] = useState(today().slice(0, 7)),
    [entries, setEntries] = useState<FieldEntry[]>([]),
    [sweeps, setSweeps] = useState<Operation[]>([]),
    [loading, setLoading] = useState(true),
    [exporting, setExporting] = useState(false),
    [error, setError] = useState(''),
    [success, setSuccess] = useState(''),
    [search, setSearch] = useState(''),
    [status, setStatus] = useState(''),
    [revision, setRevision] = useState(0),
    [editor, setEditor] = useState<{ kind: Module; row: FieldEntry | null } | null>(null);
  useEffect(() => {
    let active = true;
    // Reinicia a consulta ao trocar de mês ou atualizar.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError('');
    setEntries([]);
    setSweeps([]);
    if (!month) {
      setLoading(false);
      return;
    }
    Promise.all([
      client.list(month),
      view === 'reports' ? client.sweeps(month) : Promise.resolve([]),
    ])
      .then(([a, b]) => {
        if (active) {
          setEntries(a);
          setSweeps(b);
        }
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [client, month, view, revision]);
  const selected = entries.filter((r) => view === 'reports' || r.service_type === view),
    completed = selected.filter((r) => r.status === 'completed'),
    pending = selected.filter(
      (r) => r.status === 'planned' || r.status === 'pending' || r.status === 'in_progress',
    ),
    water = completed.filter((r) => r.service_type === 'washing'),
    knownWater = water.filter((r) => r.water_liters !== null),
    waterTotal = knownWater.reduce((n, r) => n + (r.water_liters || 0), 0);
  const query = search.toLocaleLowerCase('pt-BR').trim();
  const visible = selected
    .filter(
      (r) =>
        (!status || r.status === status) &&
        (!query ||
          [
            r.title,
            r.location,
            r.neighborhood,
            r.responsible,
            r.team,
            r.driver,
            r.vehicle,
            r.protocol,
            r.notes,
            r.description,
            r.helpers,
            r.requester,
            r.segment,
            r.service,
          ]
            .join(' ')
            .toLocaleLowerCase('pt-BR')
            .includes(query)),
    )
    .sort(
      (a, b) =>
        b.service_date.localeCompare(a.service_date) || b.created_at.localeCompare(a.created_at),
    );
  const visibleSweeps =
    view === 'reports'
      ? sweeps.filter(
          (r) =>
            (!status || status === 'completed') &&
            (!query ||
              [r.street, r.neighborhood, r.name, r.team, r.segment, r.notes]
                .join(' ')
                .toLocaleLowerCase('pt-BR')
                .includes(query)),
        )
      : [];
  const monthTitle = month
    ? new Date(month + '-02T12:00:00Z').toLocaleDateString('pt-BR', {
        month: 'long',
        year: 'numeric',
        timeZone: 'America/Sao_Paulo',
      })
    : 'Escolha um mês';
  function changeView(v: View) {
    setView(v);
    setSearch('');
    setStatus('');
    setError('');
    setSuccess('');
  }
  async function exportMonth() {
    setExporting(true);
    setError('');
    setSuccess('');
    try {
      const [a, b] = await Promise.all([client.list(month), client.sweeps(month)]);
      download(
        new Blob([monthlyCsv(a, b)], { type: 'text/csv;charset=utf-8' }),
        'suma-operacoes-' + month + '.csv',
      );
      setSuccess(
        'CSV preparado com ' +
          (a.length + b.length) +
          ' lançamento(s) do mês. Confira o download no seu aparelho.',
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExporting(false);
    }
  }
  const title =
    view === 'demand'
      ? 'Demandas operacionais'
      : view === 'washing'
        ? 'Lavagem com os pipas'
        : 'Fechamento do mês';
  return (
    <div className="fo-app">
      <header className="fo-header">
        <div className="fo-brand">
          <img src={import.meta.env.BASE_URL + 'suma-brasil.png'} alt="SUMA Brasil" />
          <span>
            Operações<small>RIBEIRÃO PRETO</small>
          </span>
        </div>
        <span className="fo-access">
          <span />
          {isAdmin ? 'Visão administrativa' : 'Meus lançamentos'}
        </span>
      </header>
      <aside className="fo-sidebar">
        <div className="fo-workspace">
          <span className="fo-overline">CONTROLE OPERACIONAL</span>
          <strong>
            Da programação
            <br />
            ao fechamento.
          </strong>
          <span>SUMA Brasil · Ribeirão Preto</span>
        </div>
        <nav aria-label="Módulos operacionais">
          {(
            [
              { id: 'demand', label: 'Demandas', icon: ClipboardList },
              { id: 'washing', label: 'Lavagem · Pipas', icon: Droplets },
              { id: 'reports', label: 'Relatórios e CSV', icon: BarChart3 },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              className={view === item.id ? 'active' : ''}
              aria-current={view === item.id ? 'page' : undefined}
              onClick={() => changeView(item.id)}
            >
              <item.icon size={20} />
              <span>{item.label}</span>
            </button>
          ))}
          <button onClick={onSweep}>
            <Leaf size={20} />
            <span>Varrição</span>
            <ArrowUpRight size={15} />
          </button>
        </nav>
        <div className="fo-side-footer">
          <span className="fo-lime-line" />
          <strong>Um registro por atendimento.</strong>
          <p>Atualize a situação e mantenha o histórico do serviço.</p>
        </div>
      </aside>
      <main className="fo-main">
        {notice}
        <div className="fo-breadcrumb">
          OPERAÇÕES{' '}
          <span>
            / {view === 'reports' ? 'RELATÓRIOS' : moduleLabels[view].toLocaleUpperCase('pt-BR')}
          </span>
        </div>
        <div className="fo-title-row">
          <div>
            <h1>{title}</h1>
            <p>
              {view === 'demand'
                ? 'Organize os serviços, acompanhe retornos e registre as entregas.'
                : view === 'washing'
                  ? 'Praças, parques, feiras e vias. Cada atendimento no seu registro.'
                  : 'Demandas, lavagem e varrição em um único CSV mensal.'}
            </p>
          </div>
          {view !== 'reports' && (
            <button
              className="fo-primary"
              onClick={() => {
                setSuccess('');
                setEditor({ kind: view, row: null });
              }}
            >
              <Plus size={18} />
              Novo lançamento
            </button>
          )}
        </div>
        {success && (
          <div className="fo-success" role="status">
            <CheckCircle2 size={19} />
            {success}
          </div>
        )}
        {error && (
          <p className="fo-alert" role="alert">
            {error}
          </p>
        )}
        <section className="fo-period" aria-label="Período do relatório">
          <label>
            Mês do serviço
            <input
              type="month"
              required
              value={month}
              onChange={(e) => {
                setMonth(e.target.value);
                setSuccess('');
              }}
            />
          </label>
          <div>
            <strong>{monthTitle}</strong>
            <span>
              {isAdmin
                ? 'Todos os lançamentos acessíveis à administração'
                : 'Somente os lançamentos da sua conta'}
            </span>
          </div>
          <button
            aria-label="Atualizar registros"
            disabled={loading || !month}
            onClick={() => setRevision((v) => v + 1)}
          >
            <RefreshCw size={17} />
            Atualizar
          </button>
          <button className="fo-export" disabled={exporting || !month} onClick={exportMonth}>
            <Download size={17} />
            {exporting ? 'Preparando…' : 'CSV completo do mês'}
          </button>
        </section>
        <section className="fo-stats" aria-label="Resumo do mês">
          <div>
            <span>
              <ClipboardList size={17} />
              Lançamentos
            </span>
            <strong>
              {loading
                ? '—'
                : formatNumber(selected.length + (view === 'reports' ? sweeps.length : 0))}
            </strong>
            <small>{monthTitle}</small>
          </div>
          <div>
            <span>
              <CheckCircle2 size={17} />
              Concluídas
            </span>
            <strong>
              {loading
                ? '—'
                : formatNumber(completed.length + (view === 'reports' ? sweeps.length : 0))}
            </strong>
            <small>serviços finalizados</small>
          </div>
          <div>
            <span>
              <Clock3 size={17} />A acompanhar
            </span>
            <strong>{loading ? '—' : formatNumber(pending.length)}</strong>
            <small>programadas, em andamento e pendentes</small>
          </div>
          <div>
            <span>
              {view === 'demand' ? <Truck size={17} /> : <Droplets size={17} />}{' '}
              {view === 'demand' ? 'Equipes registradas' : 'Água informada'}
            </span>
            <strong>
              {loading
                ? '—'
                : view === 'demand'
                  ? new Set(selected.map((r) => r.team.trim().toLowerCase())).size
                  : formatNumber(waterTotal)}
              {view !== 'demand' && !loading && <em> L</em>}
            </strong>
            <small>
              {view === 'demand'
                ? 'no período selecionado'
                : knownWater.length + ' de ' + water.length + ' lavagens concluídas com volume'}
            </small>
          </div>
        </section>
        {view === 'reports' && (
          <section className="fo-report-note">
            <div className="fo-report-icon">
              <Download size={24} />
            </div>
            <div>
              <h2>Todos os dados do mês, em uma planilha.</h2>
              <p>
                O CSV reúne os três módulos e todas as situações, inclusive pendências e
                cancelamentos. O mês considera a <strong>data do serviço</strong>. A busca e o
                filtro abaixo alteram apenas a lista.
              </p>
              <p>
                Inclui responsáveis, equipes, locais, motoristas, caminhões, horários, água,
                observações e caminhos das fotos. As imagens ficam no sistema; o CSV abre no Excel.
              </p>
            </div>
          </section>
        )}
        <section className="fo-list-section">
          <div className="fo-list-heading">
            <h2>
              {view === 'reports' ? 'Registros do período' : 'Lançamentos do mês'}
              <span>{loading ? '…' : visible.length + visibleSweeps.length}</span>
            </h2>
            <div className="fo-list-tools">
              <label className="fo-search">
                <Search size={17} />
                <span className="fo-sr-only">Buscar nos registros</span>
                <input
                  type="search"
                  value={search}
                  placeholder="Local, equipe, responsável…"
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <label>
                <span className="fo-sr-only">Filtrar por situação</span>
                <select
                  aria-label="Situação dos registros"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="">Todas as situações</option>
                  {Object.entries(statusLabels).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          {loading ? (
            <div className="fo-empty" role="status">
              <RefreshCw size={28} />
              <h3>Carregando lançamentos…</h3>
            </div>
          ) : error ? (
            <div className="fo-empty">
              <h3>A consulta não pôde ser concluída.</h3>
              <p>Atualize para tentar novamente.</p>
            </div>
          ) : !visible.length && !visibleSweeps.length ? (
            <div className="fo-empty">
              <div className="fo-empty-icon">
                {view === 'washing' ? <Droplets size={28} /> : <ClipboardList size={28} />}
              </div>
              <h3>
                {search || status
                  ? 'Nenhum resultado para estes filtros.'
                  : 'Nenhum lançamento neste mês.'}
              </h3>
              <p>
                {search || status
                  ? 'Ajuste a busca ou a situação para ver outros registros.'
                  : 'Registre o primeiro atendimento para começar o acompanhamento.'}
              </p>
              {!search && !status && view !== 'reports' && (
                <button onClick={() => setEditor({ kind: view, row: null })}>
                  <Plus size={17} />
                  Adicionar lançamento
                </button>
              )}
            </div>
          ) : (
            <div className="fo-rows">
              {visible.map((r) => (
                <article className="fo-record" key={r.id}>
                  <div className={'fo-record-icon ' + r.service_type}>
                    {r.service_type === 'washing' ? (
                      <Droplets size={20} />
                    ) : (
                      <ClipboardList size={20} />
                    )}
                  </div>
                  <div className="fo-record-body">
                    <div className="fo-record-top">
                      <span>
                        {shortDate(r.service_date)} · {moduleLabels[r.service_type]}
                      </span>
                      {r.priority === 'urgent' && <span className="fo-urgent">Urgente</span>}
                    </div>
                    <h3>{r.title}</h3>
                    <p>
                      <MapPin size={13} />
                      {r.location}
                      {r.neighborhood ? ' · ' + r.neighborhood : ''}
                    </p>
                    <small>
                      {r.team} · {r.responsible}
                      {r.service_type === 'washing' ? ' · ' + r.driver + ' · ' + r.vehicle : ''}
                    </small>
                  </div>
                  <span className={'fo-status ' + r.status}>{statusLabels[r.status]}</span>
                  <button onClick={() => setEditor({ kind: r.service_type, row: r })}>
                    Abrir / editar
                    <ArrowUpRight size={15} />
                  </button>
                </article>
              ))}
              {visibleSweeps.map((r) => (
                <article className="fo-record" key={'sweep-' + r.id}>
                  <div className="fo-record-icon">
                    <Leaf size={20} />
                  </div>
                  <div className="fo-record-body">
                    <div className="fo-record-top">
                      <span>{shortDate(r.date)} · Varrição</span>
                    </div>
                    <h3>{r.street}</h3>
                    <p>
                      {r.neighborhood} · {r.segment}
                    </p>
                    <small>
                      {r.team} · {r.name}
                    </small>
                  </div>
                  <span className="fo-status completed">Concluída</span>
                  <button onClick={onSweep}>
                    Ver varrição
                    <ArrowUpRight size={15} />
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
        <p className="fo-bottom-note">
          Os dados são salvos na sua conta. Use “CSV completo do mês” para baixar o fechamento
          quando precisar.
        </p>
      </main>
      {editor && (
        <FieldEditor
          key={editor.row?.id || editor.kind}
          kind={editor.kind}
          original={editor.row}
          client={client}
          onClose={() => setEditor(null)}
          onSaved={(row) => {
            setEditor(null);
            setMonth(row.service_date.slice(0, 7));
            setRevision((v) => v + 1);
            setSuccess('Lançamento salvo. Você pode abrir o registro para atualizar a situação.');
          }}
        />
      )}
    </div>
  );
}
