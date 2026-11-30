import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapOmTask } from '../lib/data/om.ts';
import { daysLeft, todayMYT } from '../lib/om.ts';

test('O&M task: reads the key Lark columns', () => {
  const t = mapOmTask({
    record_id: 'r1',
    fields: {
      Task: [{ type: 'text', text: 'Feature bug fixes' }],
      'Proj Name': 'Angenet Sdn Bhd',
      'Project Status (Handover)': 'Troubleshooting',
      'Task Status': 'Completed',
      Priority: 'Important',
      'Task Responsible': [{ id: 'ou_1', name: 'Fahmi' }],
      'Estimate Deadline': 1790985600000,
    },
  });
  assert.equal(t.title, 'Feature bug fixes');
  assert.equal(t.project, 'Angenet Sdn Bhd');
  assert.equal(t.handover, 'Troubleshooting');
  assert.equal(t.stage, 'done');
  assert.equal(t.priority, 'high');
  assert.deepEqual(t.people.map((p) => p.name), ['Fahmi']);
  assert.equal(t.deadline, 1790985600000);
});

test('O&M task: empty record is safe', () => {
  const t = mapOmTask({ record_id: 'r2', fields: {} });
  assert.equal(t.title, 'Untitled task');
  assert.equal(t.stage, 'notset');
  assert.equal(t.deadline, null);
  assert.deepEqual(t.people, []);
});

test('daysLeft counts Malaysia calendar days', () => {
  // 30 Nov 2026 23:30 MYT is still "today" on 30 Nov.
  const today = todayMYT(Date.UTC(2026, 10, 30, 15, 30));
  const myt = (d: number) => Date.UTC(2026, 10, d) - 8 * 3_600_000; // midnight MYT
  assert.equal(daysLeft(myt(30), today), 0);
  assert.equal(daysLeft(myt(29), today), -1);
  assert.equal(daysLeft(myt(7), today), -23);
  assert.equal(daysLeft(Date.UTC(2026, 11, 7) - 8 * 3_600_000, today), 7);
});
