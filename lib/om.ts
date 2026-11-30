// O&M types and date helpers. Safe for the browser: no Lark imports here (see lib/data/om.ts).

import type { PersonRef, Priority, Stage } from './types.ts';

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
