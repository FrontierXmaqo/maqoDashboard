// O&M loader: reads the O&M Lark table and shows every column as-is. Server-only, read-only.
// Never throws: a table that cannot be read becomes a warning on the page.

import { READ_CACHE_SECONDS } from '../../config/app.ts';
import { listFields, type LarkField } from '../lark/bitable.ts';
import { searchAllRecords, type LarkRecord } from '../lark/records.ts';
import { cached } from './cache.ts';
import { datetime, display, users } from './parse.ts';

export const OM_TABLE = 'tbl4SnFNnWXEi6jj';

export type OmData = { columns: string[]; rows: { id: string; cells: string[] }[]; warning: string | null };

const dateFmt = new Intl.DateTimeFormat('en-MY', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });
const DATE_TYPES = new Set([5, 1001, 1002]); // Date, Created time, Modified time
const PERSON_TYPES = new Set([11, 1003, 1004]); // Person, Created by, Modified by

export function cell(type: number, v: unknown): string {
  if (DATE_TYPES.has(type)) { const ms = datetime(v); return ms == null ? '' : dateFmt.format(new Date(ms)); }
  if (PERSON_TYPES.has(type)) return users(v).map((u) => u.name).join(', ');
  if (type === 17 && Array.isArray(v)) return v.length ? `${v.length} file(s)` : '';
  return display(v);
}

/** Key columns, in display order. Matched by name prefix ("Estimated" covers the due-date column). */
export const OM_COLUMNS = ['Task', 'PROJECT NAME (handover)', 'Project Status (Handover)', 'Task Status', 'Priority', 'Task Responsible', 'Start date', 'Estimated'];

/** Key columns only, rows as display text. Falls back to every column if none match. Pure, so it is testable without Lark. */
export function buildOm(all: LarkField[], records: LarkRecord[]): Omit<OmData, 'warning'> {
  const picked = OM_COLUMNS.map((k) => all.find((f) => f.field_name === k) ?? all.find((f) => f.field_name.toLowerCase().startsWith(k.toLowerCase()))).filter((f): f is LarkField => !!f);
  const fields = picked.length ? picked : all;
  return {
    columns: fields.map((f) => f.field_name),
    rows: records.map((r) => ({ id: r.record_id, cells: fields.map((f) => cell(f.type, r.fields?.[f.field_name])) })),
  };
}

export async function loadOm(): Promise<OmData> {
  // Base tokens are not secrets (they appear in every shared URL). Env var wins if set.
  const base = process.env.LARK_OM_BASE_TOKEN?.trim() || 'RWH1bCxpda3SfSswCYzlWmc5gsb';
  try {
    const [fields, records] = await cached('om:table', READ_CACHE_SECONDS, () =>
      Promise.all([listFields(base, OM_TABLE), searchAllRecords(base, OM_TABLE)]),
    );
    return { ...buildOm(fields, records), warning: null };
  } catch (e) {
    return { columns: [], rows: [], warning: `Could not read the O&M table (${e instanceof Error ? e.message : String(e)}).` };
  }
}
