// O&M loader: reads the O&M Lark table as tasks. Server-only, read-only.
// Never throws: a table that cannot be read becomes a warning on the page.

import { READ_CACHE_SECONDS } from '../../config/app.ts';
import { searchAllRecords, type LarkRecord } from '../lark/records.ts';
import { cached } from './cache.ts';
import { datetime, display, single, users } from './parse.ts';
import { priorityOf, stageOf } from './mapTask.ts';
import type { PersonRef, Priority, Stage } from '../types.ts';

export const OM_TABLE = 'tbl4SnFNnWXEi6jj';

export type OmTask = {
  id: string;
  title: string;
  project: string;
  handover: string;
  statusRaw: string | null;
  stage: Stage;
  omStage: boolean;
  priority: Priority;
  people: PersonRef[];
  deadline: number | null;
};

export type OmData = { tasks: OmTask[]; today: number; warning: string | null };

const DAY = 86_400_000;
const MYT = 8 * 3_600_000;

/** Start of today in Malaysia time, as ms. */
export const todayMYT = (now = Date.now()) => Math.floor((now + MYT) / DAY) * DAY - MYT;

/** Whole days from today to the deadline: negative = late. */
export const daysLeft = (deadline: number, today: number) => Math.floor((deadline + MYT) / DAY) - Math.floor((today + MYT) / DAY);

export function mapOmTask(rec: LarkRecord): OmTask {
  const f = rec.fields ?? {};
  const statusRaw = single(f['Task Status']);
  return {
    id: rec.record_id,
    title: display(f['Task']) || 'Untitled task',
    project: display(f['PROJECT NAME (handover)']) || display(f['Proj Name']),
    handover: display(f['Project Status (Handover)']),
    statusRaw,
    ...stageOf(statusRaw),
    priority: priorityOf(single(f['Priority'])),
    people: users(f['Task Responsible']),
    deadline: datetime(f['Estimate Deadline']),
  };
}

export async function loadOm(): Promise<OmData> {
  // Base tokens are not secrets (they appear in every shared URL). Env var wins if set.
  const base = process.env.LARK_OM_BASE_TOKEN?.trim() || 'RWH1bCxpda3SfSswCYzlWmc5gsb';
  const today = todayMYT();
  try {
    const records = await cached('om:table', READ_CACHE_SECONDS, () => searchAllRecords(base, OM_TABLE));
    return { tasks: records.map(mapOmTask), today, warning: null };
  } catch (e) {
    return { tasks: [], today, warning: `Could not read the O&M table (${e instanceof Error ? e.message : String(e)}).` };
  }
}
