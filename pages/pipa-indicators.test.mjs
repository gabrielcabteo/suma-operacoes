import assert from 'node:assert/strict';
import { teamIndicators } from './pipa-model.mjs';

const team = (id) => ({ id, name: id, driver: '', vehicle: '', helpers: '', updated_at: '' });
const job = (id, date, extra = {}) => ({
  id,
  team_id: 'pipa-1',
  service_date: date,
  published: true,
  cancelled: false,
  ...extra,
});
const visit = (id, jobId, date, status, extra = {}) => ({
  id,
  job_id: jobId,
  team_id: 'pipa-1',
  service_date: date,
  status,
  water_liters: null,
  refills: null,
  ...extra,
});
const snapshot = {
  teams: [team('pipa-1'), team('pipa-2')],
  returned: ['j-returned'],
  jobs: [
    job('j-ontime', '2026-11-03'),
    job('j-late-done', '2026-11-04'),
    job('j-overdue', '2026-11-05'),
    job('j-returned', '2026-11-06'),
    job('j-future', '2026-11-30'),
    job('j-cancelled', '2026-11-07', { cancelled: true }),
    job('j-draft', '2026-11-08', { published: false }),
    job('j-other-month', '2026-10-30'),
    job('j-team2', '2026-11-03', { team_id: 'pipa-2' }),
  ],
  visits: [
    visit('v1', 'j-ontime', '2026-11-03', 'completed', { water_liters: 8000, refills: 1 }),
    visit('v2', 'j-late-done', '2026-11-06', 'completed', { water_liters: 4000, refills: 0 }),
    visit('v3', null, '2026-11-10', 'completed', { water_liters: 2000, refills: 2 }),
    visit('v4', 'j-other-month', '2026-11-01', 'completed', { water_liters: 1000 }),
  ],
};
const [p1, p2] = teamIndicators(snapshot, '2026-11', '2026-11-20');
// Programados: liberados, não cancelados, do mês (rascunho, cancelado, outro mês e o original
// reprogramado ficam fora: a reprogramação conta uma vez, no retorno).
assert.equal(p1.scheduled, 4);
assert.equal(p1.completed, 2);
assert.equal(p1.completion, 2 / 4);
// Concluído depois da data programada não conta como no prazo.
assert.equal(p1.onTime, 1);
assert.equal(p1.onTimeRate, 0.5);
// Reprogramado (com retorno) sai dos atrasados; o futuro ainda não atrasou.
assert.equal(p1.overdue, 1);
// Serviço extra (sem programação) conta à parte. O do mês anterior executado agora não é extra.
assert.equal(p1.extras, 1);
// Água e reabastecimentos somam todos os concluídos executados no mês.
assert.equal(p1.water, 15000);
assert.equal(p1.refills, 3);
assert.deepEqual(
  {
    scheduled: p2.scheduled,
    completed: p2.completed,
    completion: p2.completion,
    onTimeRate: p2.onTimeRate,
    overdue: p2.overdue,
  },
  { scheduled: 1, completed: 0, completion: 0, onTimeRate: null, overdue: 1 },
);
assert.equal(teamIndicators({ ...snapshot, jobs: [], visits: [] }, '2026-11')[0].completion, null);
console.log(
  'Indicator checks passed: programados, conclusão, prazo, atrasos, extras, água e reabastecimentos.',
);
