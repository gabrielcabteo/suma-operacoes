import { useEffect, useState } from 'react';
import type { Account, Snapshot, Team } from './pipa-types';
import type { PipaClient } from './pipa-api';
function TeamCard({
  team,
  client,
  onSaved,
}: {
  team: Team;
  client: PipaClient;
  onSaved: () => void;
}) {
  const [form, setForm] = useState(team),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [ok, setOk] = useState('');
  return (
    <form
      className="pp-team-card"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        setOk('');
        try {
          await client.saveTeam(form);
          setOk('Dados da equipe salvos.');
          onSaved();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <fieldset className="fo-fieldset" disabled={busy}>
        <span className="fo-overline">{team.id === 'pipa-1' ? 'PIPA 1' : 'PIPA 2'}</span>
        <h3>{team.name}</h3>
        <label>
          Nome da equipe
          <input
            required
            maxLength={80}
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
        </label>
        <label>
          Motorista padrão
          <input
            maxLength={160}
            value={form.driver}
            onChange={(e) => setForm((f) => ({ ...f, driver: e.target.value }))}
          />
        </label>
        <label>
          Caminhão / placa ou prefixo
          <input
            maxLength={80}
            value={form.vehicle}
            onChange={(e) => setForm((f) => ({ ...f, vehicle: e.target.value }))}
          />
        </label>
        <label>
          Ajudantes padrão
          <input
            maxLength={300}
            value={form.helpers}
            onChange={(e) => setForm((f) => ({ ...f, helpers: e.target.value }))}
          />
        </label>
      </fieldset>
      {error && (
        <p className="fo-alert" role="alert">
          {error}
        </p>
      )}
      {ok && (
        <p className="fo-success" role="status">
          {ok}
        </p>
      )}
      <button className="fo-primary" disabled={busy}>
        {busy ? 'Salvando…' : 'Salvar equipe'}
      </button>
    </form>
  );
}
function AccountRow({
  account,
  teams,
  client,
  onSaved,
}: {
  account: Account;
  teams: Team[];
  client: PipaClient;
  onSaved: () => void;
}) {
  const [team, setTeam] = useState(account.team_id || ''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [ok, setOk] = useState('');
  return (
    <div className="pp-account-row">
      <div>
        <strong>{account.name || account.email}</strong>
        <span>{account.email}</span>
      </div>
      <label>
        <span className="fo-sr-only">Equipe de {account.email}</span>
        <select
          value={team}
          disabled={busy}
          onChange={(e) => {
            setTeam(e.target.value);
            setOk('');
          }}
        >
          <option value="">Sem acesso às equipes</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            await client.assign(account.user_id, team || null);
            setOk('Vínculo salvo');
            onSaved();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Salvando…' : 'Salvar vínculo'}
      </button>
      {error && <p className="fo-alert">{error}</p>}
      {ok && (
        <span className="pp-saved" role="status">
          {ok}
        </span>
      )}
    </div>
  );
}
export default function PipaAdmin({
  snapshot,
  client,
  onRefresh,
}: {
  snapshot: Snapshot;
  client: PipaClient;
  onRefresh: () => void;
}) {
  const [accounts, setAccounts] = useState<Account[]>([]),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    // Recarrega a lista de contas ao abrir e ao tocar em Atualizar contas.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    client
      .accounts()
      .then((r) => active && setAccounts(r))
      .catch((e) => active && setError(e.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [client, revision]);
  return (
    <>
      <section className="pp-admin-intro">
        <h2>Equipes e acessos do piloto</h2>
        <p>
          Preencha os dados dos dois pipas. Depois, vincule cada conta à equipe correta. Você
          continua como administrador das duas equipes.
        </p>
      </section>
      <div className="pp-team-grid">
        {snapshot.teams.map((t) => (
          <TeamCard key={t.id} team={t} client={client} onSaved={onRefresh} />
        ))}
      </div>
      <section className="fo-list-section">
        <div className="fo-list-heading">
          <h2>Contas dos pipeiros</h2>
          <button onClick={() => setRevision((v) => v + 1)}>Atualizar contas</button>
        </div>
        <div className="pp-modal-content">
          <p className="fo-muted">
            O colaborador cria a conta no site e confirma o acesso. Você escolhe a equipe aqui para
            liberar a programação. A função de administrador permanece com sua conta.
          </p>
          {error && <p className="fo-alert">{error}</p>}
          {loading ? (
            <p role="status">Consultando contas…</p>
          ) : accounts.filter((a) => a.role !== 'admin').length ? (
            accounts
              .filter((a) => a.role !== 'admin')
              .map((a) => (
                <AccountRow
                  key={a.user_id + '-' + revision}
                  account={a}
                  teams={snapshot.teams}
                  client={client}
                  onSaved={() => {
                    onRefresh();
                  }}
                />
              ))
          ) : (
            <p>
              Nenhuma conta de colaborador confirmada. Os pipeiros precisam criar ou acessar as
              próprias contas primeiro.
            </p>
          )}
        </div>
      </section>
    </>
  );
}
