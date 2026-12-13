import type {
  Job,
  JobInput,
  Team,
  Visit,
  VisitForm,
  Snapshot,
  Row,
  ImportMapping,
  ImportRow,
  GeoResult,
} from './pipa-types';
export const statusLabels: Record<string, string>;
export const targets: string[];
export function normalize(value: unknown): string;
export function today(): string;
export function localTime(value: string | null): string;
export function nearbyAddress(visits: Visit[], lat: number, lon: number): GeoResult | null;
export function parseDate(value: unknown, month: string): string;
export function jobKey(value: JobInput): string;
export function validateJob(value: JobInput, month: string): string[];
export function guessMapping(headers: unknown[]): ImportMapping;
export function deriveImportRows(
  data: unknown[][],
  headerRow: number,
  mapping: ImportMapping,
  month: string,
  defaultTeam: string,
  teams: Team[],
): ImportRow[];
export function blankVisit(job: Job | null, team: Team, name: string): VisitForm;
export function validateVisit(value: VisitForm, beforeCount?: number, afterCount?: number): void;
export function rowStatus(
  job: Job | null,
  visit: Visit | null,
  returned?: Set<string>,
  now?: string,
): string;
export function snapshotRows(value: Snapshot, month: string, now?: string): Row[];
export function scheduleRows(
  value: Snapshot,
  month: string,
  options?: { rescheduled?: boolean; now?: string },
): Row[];
export function isExtra(visit: Visit): boolean;
export function extraVisits(value: Snapshot, month: string): Visit[];
export function countedJobs(value: Snapshot, month: string, now?: string): Job[];
export function openBacklog(value: Snapshot, now?: string): Row[];
export type TeamIndicators = {
  team_id: string;
  team: string;
  scheduled: number;
  completed: number;
  completion: number | null;
  onTime: number;
  onTimeRate: number | null;
  overdue: number;
  extras: number;
  water: number;
  refills: number;
};
export function teamIndicators(value: Snapshot, month: string, now?: string): TeamIndicators[];
export function canReprogram(row: Row): boolean;
export function brasilia(value: string | null | undefined): string;
export const csvHeaders: string[];
export function washingCsv(value: Snapshot, month: string, people?: Record<string, string>): string;
export function manualTimes(
  date: string,
  start: string,
  end: string,
): { started_at: string | null; finished_at: string | null };
