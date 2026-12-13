import assert from 'node:assert/strict';
import { countedJobs, scheduleRows, teamIndicators } from './pipa-model.mjs';

// Casos reais de dez/2026: serviços de novembro executados em dezembro e reprogramações em cadeia.
const team = (id) => ({ id, name: id, driver: '', vehicle: '', helpers: '', updated_at: '' });
const job = (id, date, extra = {}) => ({
  id,
  team_id: 'pipa-1',
  service_date: date,
  sequence: 1,
  title: id,
  published: true,
  cancelled: false,
  return_of: null,
  ...extra,
});
const visit = (id, jobId, date, status, extra = {}) => ({
  id,
  job_id: jobId,
  team_id: 'pipa-1',
  service_date: date,
  status,
  water_liters: 1000,
  refills: 0,
  ...extra,
});
const s = {
  teams: [team('pipa-1')],
  jobs: [
    job('nov-25', '2026-11-25'), // executado em 03/12
    job('nov-30', '2026-11-30'), // registro cancelado em 04/12
    job('elza-04', '2026-12-04'), // reprogramado para 07/12
    job('elza-07', '2026-12-07', { return_of: 'elza-04' }), // reprogramado para 10/12
    job('elza-10', '2026-12-10', { return_of: 'elza-07' }), // concluído
    job('normal', '2026-12-12'),
  ],
  visits: [
    visit('v-nov-25', 'nov-25', '2026-12-03', 'completed'),
    visit('v-nov-30', 'nov-30', '2026-12-04', 'cancelled'),
    visit('v-elza', 'elza-10', '2026-12-10', 'completed'),
    visit('v-extra', null, '2026-12-05', 'completed'),
  ],
  returned: ['elza-04', 'elza-07'],
};
const ids = (rows) => rows.map((r) => r.job?.id || r.visit.id);

// Dezembro: sem os serviços de novembro e com a reprogramação uma vez só (a data mais recente).
assert.deepEqual(ids(scheduleRows(s, '2026-12', { now: '2026-12-13' })), [
  'v-extra',
  'elza-10',
  'normal',
]);
// Novembro mostra os seus, mesmo executados ou cancelados em dezembro.
assert.deepEqual(ids(scheduleRows(s, '2026-11', { now: '2026-12-13' })), ['nov-25', 'nov-30']);
// O filtro "Reprogramado" ainda encontra os originais substituídos.
assert.deepEqual(
  ids(
    scheduleRows(s, '2026-12', { rescheduled: true, now: '2026-12-13' }).filter(
      (r) => r.status === 'rescheduled',
    ),
  ),
  ['elza-04', 'elza-07'],
);
// Contagens: cada reprogramação conta uma vez.
assert.deepEqual(
  countedJobs(s, '2026-12', '2026-12-13').map((j) => j.id),
  ['elza-10', 'normal'],
);
const [dec] = teamIndicators(s, '2026-12', '2026-12-13');
assert.equal(dec.scheduled, 2);
assert.equal(dec.completed, 1);
assert.equal(dec.completion, 0.5);
assert.equal(dec.extras, 1);
console.log('Schedule checks passed: mês pela data programada, reprogramação contada uma vez.');
