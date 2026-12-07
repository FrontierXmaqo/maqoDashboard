// Residential and C&I sales loaders, reading from their own Lark Bases. Server-only, read-only, CEO-only.
// Never throws: a table that can't be read becomes a warning and an empty list.

import { READ_CACHE_SECONDS } from '../../config/app.ts';
import { searchAllRecords, type LarkRecord } from '../lark/records.ts';
import { CI_BASE, CI_SE_LARK_URL, financialYear, RESI_BASE, RESI_SALES_BASE, RESI_STAGES, type CiTarget, type SalesEvent, type ResiProject, type ResiSale, type SalesData } from '../sales-model.ts';
import { cached } from './cache.ts';
import { datetime, display, num, single, users } from './parse.ts';
import { fixturesEnabled } from './fixtures.ts';

const RESI_2026 = 'tblMhiNP4OO3h3oA';
const RESI_SALES = 'tblDTh0lmtTgrwH1'; // 🎉Sales Declaration_Resi New Case FYE26
const CI_TARGETS = 'tbliUv5oMV1AVWCS';
const CI_SE = 'tblpBSsofNilaC3G'; // SE 2026: meetings and site visits
const CI_SC = 'tblzXPsCnekj79AM'; // SC 2026: closed sales

const describe = (e: unknown) => (e instanceof Error ? e.message : String(e));
const yearOf = (ms: number | null) => (ms == null ? null : new Date(ms + 8 * 3600_000).getUTCFullYear());

function read(base: string, table: string): Promise<LarkRecord[]> {
  if (fixturesEnabled()) return Promise.resolve([]);
  return cached(`sales:${table}`, READ_CACHE_SECONDS, () => searchAllRecords(base, table, { automatic_fields: true }));
}

/** Field names differ in case between the yearly tables; first non-empty match wins. */
const pick = (f: Record<string, unknown>, ...names: string[]) => names.map((n) => f[n]).find((v) => v != null && v !== '');

/** Date columns the team's Project Task Calendar in Lark shows, and the label it gives each. */
const RESI_EVENT_FIELDS: [string, string][] = [
  ['SITE VISIT DATE', 'SITE VISIT 1'],
  ['SITE VISIT 2ND', 'SITE VISIT 2'],
  ['STATUS NEM', 'STATUS NEM'],
  ['EXECUTED DATE INSTALLATION ( DAY 1)', 'INSTALLATION DAY 1'],
  ['EXECUTED DATE INSTALLATION (DAY 2)', 'INSTALLATION DAY 2'],
];

export function mapResi(rec: LarkRecord, fixedYear: number | null): ResiProject {
  const f = rec.fields ?? {};
  const installedAt = datetime(pick(f, 'EXECUTED DATE INSTALLATION ( DAY 1)', 'Executed Date Installation'));
  const progress = num(f['Progress']);
  const stageNo = num(f['Stage No.']);
  return {
    id: rec.record_id,
    code: display(pick(f, 'PROJECT CODE', 'Project Code')),
    client: display(pick(f, 'APPLICATION NAME', 'Application Name')),
    sales: users(pick(f, 'SALES PIC', 'Sales Pic')),
    kwp: num(pick(f, 'SYSTEM SIZE(KWP)', 'System Size (kWp)')),
    // The 2026 table rarely fills PROJECT STATUS; its Progress formula (1 = all stages done) does the job.
    status: single(pick(f, 'PROJECT STATUS', 'Status'))?.toUpperCase() ?? (progress == null ? null : progress >= 1 ? 'COMPLETED' : 'IN PROGRESS'),
    // The Flow field does not come back from the API, so the Stage No. formula stands in for it.
    stage: display(pick(f, 'FLOW', 'Flow')) || (stageNo ? RESI_STAGES[stageNo - 1] ?? `Stage ${stageNo}` : ''),
    year: fixedYear ?? yearOf(installedAt),
    createdAt: rec.created_time ?? null,
    installedAt,
    events: RESI_EVENT_FIELDS.flatMap(([k, kind]) => {
      const at = datetime(f[k]);
      return at == null ? [] : [{ kind, at }];
    }),
    team: ['SALES PIC', 'LEADER', 'PIC SITE VISIT', 'PIC SUPERVISER'].flatMap((k) => users(f[k])),
  };
}

export function mapTarget(rec: LarkRecord): CiTarget {
  const f = rec.fields ?? {};
  return {
    sales: users(f['SC']),
    target: num(f['Sales Target (RM)']),
    achievement: num(f['Sales Achivement']) ?? 0,
    closedKwp: num(f['Closes Sales (kWp)']) ?? 0,
    hotRm: num(f['Sales Pipeline (Hot Lead)']) ?? 0,
    pipelineRm: num(f['Pipeline (exclude Close Case)']) ?? 0,
    pipelineKwp: num(f['Pipeline (kWp)']) ?? 0,
    closedN: 0,
  };
}

export function mapResiSale(rec: LarkRecord): ResiSale {
  const f = rec.fields ?? {};
  return {
    id: rec.record_id,
    sales: users(f['Sales PIC']),
    price: num(f['Selling Price']) ?? 0,
    kwp: num(f['System Size (kWp)']),
    // Deposit date is when the sale counts; fall back to when the case was declared.
    at: datetime(f['Deposit Payment Date']) ?? datetime(f['Date Created']) ?? rec.created_time ?? null,
  };
}

export async function loadResi(): Promise<SalesData<{ projects: ResiProject[]; sales: ResiSale[] }>> {
  // Projects: 2026 only, by the CEO Office's choice. Sales and prices: the Sales Declaration table.
  const warnings: string[] = [];
  const [projects, sales] = await Promise.all([
    read(RESI_BASE, RESI_2026).catch((e) => (warnings.push(`Could not read "PROJECT RESIDENTIAL 2026": ${describe(e)}`), [])),
    read(RESI_SALES_BASE, RESI_SALES).catch((e) => (warnings.push(`Could not read "Sales Declaration_Resi": ${describe(e)}`), [])),
  ]);
  return { generatedAt: Date.now(), rows: { projects: projects.map((r) => mapResi(r, 2026)), sales: sales.map(mapResiSale) }, warnings };
}

/**
 * C&I closed sales per Sales PIC open_id, counted the way the Target table does (Client Status = Closed Sales,
 * Total Project Value), but only deals dated on or after `since`. The date is Closed Date, or when it is empty
 * the date the row was added in Lark; those are counted in `undated` so the page can say so.
 */
/** Column name as the team may have typed it: ignores case and extra spaces ("Client status ", "client  Status"). */
const key = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
const col = (f: Record<string, unknown>, name: string) => {
  const k = Object.keys(f).find((x) => key(x) === key(name));
  return k == null ? undefined : f[k];
};

export function closedSince(recs: LarkRecord[], since: number) {
  const by = new Map<string, { rm: number; kwp: number; n: number }>();
  let undated = 0;
  for (const r of recs) {
    const f = r.fields ?? {};
    if (!(single(col(f, 'Client Status')) ?? '').trim().toLowerCase().startsWith('closed')) continue;
    const closed = datetime(col(f, 'Closed Date'));
    if (closed == null) undated++;
    const at = closed ?? r.created_time ?? null;
    const id = users(col(f, 'Sales PIC'))[0]?.openId;
    if (at == null || at < since || !id) continue;
    const row = by.get(id) ?? { rm: 0, kwp: 0, n: 0 };
    row.rm += num(col(f, 'Total Project Value') ?? col(f, 'Total (RM)')) ?? 0; // SC 2026 names it "Total (RM)"
    row.kwp += num(col(f, 'System Size (kWp)')) ?? 0;
    row.n++;
    by.set(id, row);
  }
  return { by, undated };
}

/** Columns closedSince reads that no row in the table has. Lark leaves empty cells out, so "missing" = never filled or misnamed. */
export function missingColumns(recs: LarkRecord[]): { missing: string[]; seen: string[] } {
  const seen = new Set(recs.flatMap((r) => Object.keys(r.fields ?? {})));
  const keys = new Set([...seen].map(key));
  // Closed Date is optional (the row's added date stands in), so only the columns the count cannot do without.
  const need = ['Client Status', 'Sales PIC'].filter((c) => !keys.has(key(c)));
  if (!keys.has(key('Total Project Value')) && !keys.has(key('Total (RM)'))) need.push('Total Project Value');
  return { missing: need, seen: [...seen].sort() };
}

export async function loadCi(): Promise<SalesData<CiTarget[]>> {
  // Consultants, their targets and pipeline from the Target table; closed sales this financial year from SC 2026.
  const warnings: string[] = [];
  const [targets, cases] = await Promise.all([
    read(CI_BASE, CI_TARGETS).catch((e) => (warnings.push(`Could not read the C&I "Target" table: ${describe(e)}`), [])),
    read(CI_BASE, CI_SC).catch((e) => (warnings.push(`Could not read closed sales from "SC 2026": ${describe(e)}`), null)),
  ]);
  const rows = cases ?? [];
  const { start, label } = financialYear(Date.now());
  const { by, undated } = closedSince(rows, start);
  const { missing, seen } = missingColumns(rows);
  if (cases && missing.length) warnings.push(`"SC 2026" has no ${missing.map((c) => `"${c}"`).join(', ')} column (or it is empty in every row). Columns found: ${seen.join(', ') || 'none'}.`);
  else if (undated) warnings.push(`${undated} Closed Sales ${undated === 1 ? 'row has' : 'rows have'} no Closed Date in "SC 2026", so the date ${undated === 1 ? 'it was' : 'they were'} added to Lark decides whether ${undated === 1 ? 'it counts' : 'they count'} for ${label}. Fill in Closed Date for exact figures.`);
  return {
    generatedAt: Date.now(),
    rows: targets.map(mapTarget).map((t) => {
      const c = by.get(t.sales[0]?.openId ?? '');
      return { ...t, achievement: c?.rm ?? 0, closedKwp: c?.kwp ?? 0, closedN: c?.n ?? 0 };
    }),
    warnings,
  };
}

/** C&I first meetings and site visits from SE 2026. Lost deals are left out. */
export function mapCiEvents(rec: LarkRecord): SalesEvent[] {
  const f = rec.fields ?? {};
  const status = (single(f['Client Status']) ?? '').trim();
  if (status.toLowerCase().startsWith('lost')) return [];
  const kwp = num(f['System Size (kWp)']);
  const base = {
    dept: 'C&I' as const,
    client: display(f['Client Name']),
    detail: [status, kwp != null ? `${kwp} kWp` : ''].filter(Boolean).join(' · '),
    team: ['Sales PIC', 'SE', 'Maqo Attendess', 'Site Visit By', 'Support'].flatMap((k) => users(f[k])),
    link: CI_SE_LARK_URL,
  };
  const dates: [string, string][] = [['First Appointment Date & Start Time', 'C&I MEETING'], ['Site Visit Date', 'C&I SITE VISIT']];
  return dates.flatMap(([k, kind], i) => {
    const at = datetime(f[k]);
    return at == null ? [] : [{ ...base, key: `${rec.record_id}-${i}`, kind, at }];
  });
}

export async function loadCiEvents(): Promise<SalesEvent[]> {
  return (await read(CI_BASE, CI_SE).catch(() => [])).flatMap(mapCiEvents);
}
