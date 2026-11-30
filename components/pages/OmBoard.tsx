'use client';

import { useState } from 'react';
import { useData } from '../DataProvider';
import { Avatar, Bar, NotSet, PrioTag, StagePill } from '../ui';
import { personInDept } from '../../lib/model';
import { daysLeft, type OmData, type OmTask } from '../../lib/data/om';
import type { PersonRef } from '../../lib/types';
import { Kpi } from './SalesBits';

type Tab = 'all' | 'open' | 'overdue' | 'done';
const TABS: [Tab, string][] = [['all', 'All'], ['open', 'Open'], ['overdue', 'Overdue'], ['done', 'Done']];

const dateFmt = new Intl.DateTimeFormat('en-MY', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });

/** O&M page: KPIs, a filterable task list and workload, all from the O&M Lark table. */
export default function OmBoard({ data }: { data: OmData }) {
  const { M } = useData();
  const [tab, setTab] = useState<Tab>('all');
  const [person, setPerson] = useState<string | null>(null);

  const rows = data.tasks.map((t) => {
    const done = t.stage === 'done';
    const days = t.deadline == null ? null : daysLeft(t.deadline, data.today);
    return { t, done, days, late: !done && days != null && days < 0, soon: !done && days != null && days >= 0 && days <= 7 };
  });
  type Row = (typeof rows)[number];
  const test: Record<Tab, (r: Row) => boolean> = { all: () => true, open: (r) => !r.done, overdue: (r) => r.late, done: (r) => r.done };

  const mine = person ? rows.filter((r) => r.t.people.some((p) => p.openId === person)) : rows;
  const shown = mine
    .filter(test[tab])
    .sort((a, b) => Number(a.done) - Number(b.done) || Number(b.late) - Number(a.late) || (a.t.deadline ?? Infinity) - (b.t.deadline ?? Infinity));

  // Everyone in O&M, plus anyone responsible for a task here.
  const team = new Map<string, PersonRef>();
  for (const p of M.sPeople.filter((p) => personInDept(p, 'O&M'))) team.set(p.openId, p);
  for (const r of rows) for (const p of r.t.people) if (!team.has(p.openId)) team.set(p.openId, p);
  const openOf = (id: string) => rows.filter((r) => !r.done && r.t.people.some((p) => p.openId === id)).length;
  const people = [...team.values()].map((p) => ({ p, n: openOf(p.openId) })).sort((a, b) => b.n - a.n || a.p.name.localeCompare(b.p.name));
  const max = Math.max(1, ...people.map((x) => x.n));

  const count = (f: (r: Row) => boolean) => rows.filter(f).length;

  return (
    <>
      <div className="topbar">
        <div>
          <h1 className="title">O&amp;M</h1>
          <p className="muted">Every O&amp;M task from Lark: what is open, what is late, who has it.</p>
        </div>
      </div>
      {data.warning && <div className="banner warn" role="status">{data.warning}</div>}
      <div className="kpis k4">
        <Kpi big v={count(test.open)} l="Open tasks" />
        <Kpi v={count(test.overdue)} l={<span className="row" style={{ gap: 6 }}><span className="dot d-r" />Overdue</span>} />
        <Kpi v={count((r) => r.soon)} l={<span className="row" style={{ gap: 6 }}><span className="dot d-a" />Due in 7 days</span>} />
        <Kpi v={count(test.done)} l={<span className="row" style={{ gap: 6 }}><span className="dot d-g" />Completed</span>} />
      </div>
      <div className="row" style={{ alignItems: 'flex-start', gap: 16 }}>
        <section className="card" aria-labelledby="h-om" style={{ flex: '999 1 560px', minWidth: 0 }}>
          <div className="spread">
            <h2 id="h-om">Tasks <span className="muted" style={{ fontWeight: 400 }}>{shown.length}{person ? ` · ${team.get(person)?.name ?? ''}` : ''}</span></h2>
            <div className="seg" role="group" aria-label="Filter tasks">
              {TABS.map(([k, l]) => (
                <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>
                  {l} <span style={{ opacity: 0.7 }}>{mine.filter(test[k]).length}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="tbl">
            <table>
              <thead><tr><th>Task</th><th>Responsible</th><th>Priority</th><th>Deadline</th><th>Status</th></tr></thead>
              <tbody>
                {shown.length ? shown.map(({ t, done, days, late, soon }) => (
                  <tr key={t.id}>
                    <td style={{ verticalAlign: 'top' }}>
                      <b style={{ fontWeight: 600 }}>{t.title}</b>
                      <div className="row muted" style={{ gap: 6, marginTop: 2 }}>
                        <span>{t.project || 'No project'}</span>
                        {t.handover && <span className="tag t-n">{t.handover}</span>}
                      </div>
                    </td>
                    <td style={{ verticalAlign: 'top' }}>
                      {t.people.length ? (
                        <span className="stack" style={{ gap: 4 }}>
                          {t.people.map((p) => <span key={p.openId} className="who" style={{ gap: 8 }}><Avatar p={p} sm />{p.name}</span>)}
                        </span>
                      ) : <NotSet>No one</NotSet>}
                    </td>
                    <td style={{ verticalAlign: 'top' }}><PrioTag p={t.priority} /></td>
                    <td style={{ verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                      {t.deadline == null ? <NotSet>No deadline</NotSet> : <div className="num">{dateFmt.format(new Date(t.deadline))}</div>}
                      {days != null && (
                        <div className={late ? 'c-r' : soon ? 'c-a' : 'muted'} style={{ fontSize: 12 }}>
                          {done ? 'Done' : late ? `${-days} day${days === -1 ? '' : 's'} late` : days === 0 ? 'Due today' : `in ${days} day${days === 1 ? '' : 's'}`}
                        </div>
                      )}
                    </td>
                    <td style={{ verticalAlign: 'top' }}><StagePill t={t as OmTask} /></td>
                  </tr>
                )) : <tr><td colSpan={5} className="empty">No tasks here.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        <section className="card" aria-labelledby="h-load" style={{ flex: '1 1 280px', minWidth: 260 }}>
          <h2 id="h-load">Workload</h2>
          <p className="muted">Open tasks per person. Click to filter.</p>
          {people.length ? people.map(({ p, n }) => {
            const on = person === p.openId;
            return (
              <button
                key={p.openId}
                type="button"
                aria-pressed={on}
                onClick={() => setPerson(on ? null : p.openId)}
                className="row"
                style={{ flexWrap: 'nowrap', width: '100%', minHeight: 52, padding: '8px 10px', textAlign: 'left', borderRadius: 10, border: `1px solid ${on ? 'var(--brand)' : 'var(--line2)'}`, background: on ? 'var(--brand-tint)' : 'var(--surface)' }}
              >
                <Avatar p={p} />
                <span className="stack" style={{ flex: 1, gap: 5, minWidth: 0 }}>
                  <span className="spread" style={{ flexWrap: 'nowrap' }}><b style={{ fontWeight: 600 }}>{p.name}</b><span className="muted">{n ? `${n} open` : 'Free'}</span></span>
                  <Bar pct={(n / max) * 100} tone="g" />
                </span>
              </button>
            );
          }) : <p className="empty">No one in O&amp;M yet.</p>}
        </section>
      </div>
    </>
  );
}
