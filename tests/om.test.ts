import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildOm } from '../lib/data/om.ts';

test('O&M table: every column in order, values as display text', () => {
  const fields = [
    { field_id: 'a', field_name: 'Site', type: 1 },
    { field_id: 'b', field_name: 'Visit date', type: 5 },
    { field_id: 'c', field_name: 'Technician', type: 11 },
    { field_id: 'd', field_name: 'kWp', type: 2 },
  ];
  const records = [
    { record_id: 'r1', fields: { Site: [{ type: 'text', text: 'Kulim plant' }], 'Visit date': Date.UTC(2026, 10, 3), Technician: [{ id: 'ou_1', name: 'Ben' }], kWp: 12.5 } },
    { record_id: 'r2', fields: {} },
  ];
  const out = buildOm(fields, records);
  assert.deepEqual(out.columns, ['Site', 'Visit date', 'Technician', 'kWp']);
  assert.deepEqual(out.rows[0].cells, ['Kulim plant', '03 Nov 2026', 'Ben', '12.5']);
  assert.deepEqual(out.rows[1].cells, ['', '', '', '']);
});
