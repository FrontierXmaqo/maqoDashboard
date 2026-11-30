import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildOm } from '../lib/data/om.ts';

const f = (field_name: string, type = 1) => ({ field_id: field_name, field_name, type });

test('O&M table: key columns only, in set order, values as display text', () => {
  const fields = [f('Progress notes'), f('Start date', 5), f('Task'), f('Task Responsible', 11), f('Estimated end date', 5), f('Department')];
  const records = [
    { record_id: 'r1', fields: { Task: [{ type: 'text', text: 'Feature bug fixes' }], 'Start date': Date.UTC(2026, 7, 1), 'Task Responsible': [{ id: 'ou_1', name: 'Fahmi' }], 'Estimated end date': Date.UTC(2026, 9, 3), 'Progress notes': 'long text' } },
    { record_id: 'r2', fields: {} },
  ];
  const out = buildOm(fields, records);
  assert.deepEqual(out.columns, ['Task', 'Task Responsible', 'Start date', 'Estimated end date']);
  assert.deepEqual(out.rows[0].cells, ['Feature bug fixes', 'Fahmi', '01 Aug 2026', '03 Oct 2026']);
  assert.deepEqual(out.rows[1].cells, ['', '', '', '']);
});

test('O&M table: shows every column when none of the key columns exist', () => {
  assert.deepEqual(buildOm([f('A'), f('B')], []).columns, ['A', 'B']);
});
