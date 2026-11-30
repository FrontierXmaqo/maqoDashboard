import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closedSince, missingColumns, mapCiEvents, mapResi, mapResiSale, mapTarget } from '../lib/data/sales.ts';
import { financialYear, resiByPerson, resiEvents, resiSalesStats, salesSummary, yearPace } from '../lib/sales-model.ts';

const amy = [{ id: 'ou_a', name: 'Amy' }];
const ben = [{ id: 'ou_b', name: 'Ben' }];

test('resi rows from both yearly tables, cancelled kept out of kWp', () => {
  const now = mapResi({ record_id: 'r1', created_time: 1, fields: { 'PROJECT CODE': 'MR26-1', 'SALES PIC': amy, 'SYSTEM SIZE(KWP)': 6, 'PROJECT STATUS': 'PENDING' } }, 2026);
  const old = mapResi({ record_id: 'r2', fields: { 'Project Code': 'MR24-1', 'Sales Pic': amy, 'System Size (kWp)': 5, Status: 'Completed', 'Executed Date Installation': Date.UTC(2024, 5, 1) } }, null);
  const cancel = mapResi({ record_id: 'r3', fields: { 'SALES PIC': amy, 'SYSTEM SIZE(KWP)': 9, 'PROJECT STATUS': 'CANCEL BY CLIENT' } }, 2026);
  assert.equal(now.year, 2026);
  assert.equal(old.year, 2024);
  assert.equal(old.status, 'COMPLETED');
  const done = mapResi({ record_id: 'r4', fields: { Progress: { type: 2, value: [1] }, 'Stage No.': { type: 2, value: [11] } } }, 2026);
  assert.equal(done.status, 'COMPLETED');
  assert.equal(done.stage, 'Done');
  const cal = mapResi({ record_id: 'r7', fields: { 'SITE VISIT DATE': 1000, 'EXECUTED DATE INSTALLATION (DAY 2)': 2000, 'PIC SITE VISIT': amy } }, 2026);
  assert.deepEqual(cal.events, [{ kind: 'SITE VISIT 1', at: 1000 }, { kind: 'INSTALLATION DAY 2', at: 2000 }]);
  assert.equal(cal.team[0].openId, 'ou_a');
  assert.deepEqual(resiEvents([cal]).map((e) => e.kind), ['SITE VISIT 1', 'INSTALLATION DAY 2']);
  const ci = mapCiEvents({ record_id: 'c1', fields: { 'Client Name': 'Acme', 'Client Status': 'Hot Lead ', 'Site Visit Date': 3000, 'Sales PIC': amy } });
  assert.deepEqual(ci.map((e) => [e.kind, e.at, e.detail]), [['C&I SITE VISIT', 3000, 'Hot Lead']]);
  assert.deepEqual(mapCiEvents({ record_id: 'c2', fields: { 'Client Status': 'Lost Deal', 'Site Visit Date': 3000 } }), []);
  assert.equal(mapResi({ record_id: 'r6', fields: { 'Stage No.': { type: 2, value: [8] } } }, 2026).stage, 'Installation Date');
  assert.equal(mapResi({ record_id: 'r5', fields: { Progress: { type: 2, value: [0.5] } } }, 2026).status, 'IN PROGRESS');
  assert.deepEqual(resiByPerson([now, cancel]), [{ p: { openId: 'ou_a', name: 'Amy', avatarUrl: null }, projects: 2, kwp: 6, ongoing: 1, completed: 0, cancelled: 1 }]);
});

test('C&I Target rows read the lookup and formula shapes Lark returns', () => {
  const t = mapTarget({ record_id: 't1', fields: { SC: amy, 'Sales Target (RM)': 16000000, 'Sales Achivement': { type: 2, value: [3979390.18] }, 'Closes Sales (kWp)': { type: 2, value: [2709.2] }, 'Sales Pipeline (Hot Lead)': { type: 2, value: [1589189.1] } } });
  assert.equal(t.target, 16000000);
  assert.equal(t.achievement, 3979390.18);
  assert.equal(t.closedKwp, 2709.2);
  assert.equal(t.hotRm, 1589189.1);
  assert.equal(t.pipelineKwp, 0); // missing lookup reads as 0
});

test('overview summary uses the latest year, skips cancelled projects and C&I rows with no SC', () => {
  const r = (year: number, kwp: number, status: string | null) => mapResi({ record_id: String(Math.random()), fields: { 'SYSTEM SIZE(KWP)': kwp, 'PROJECT STATUS': status } }, year);
  const t = (sc: unknown[], target: number, ach: number) => mapTarget({ record_id: String(Math.random()), fields: { SC: sc, 'Sales Target (RM)': target, 'Sales Achivement': { type: 2, value: [ach] }, 'Sales Pipeline (Hot Lead)': { type: 2, value: [40] } } });
  const s = salesSummary([r(2026, 5, 'COMPLETED'), r(2026, 9, 'CANCEL BY CLIENT'), r(2025, 7, null)], [], [t(amy, 1000, 100), t([], 5000, 999)], [], Date.UTC(2026, 9, 12));
  assert.equal(s.resi?.kwp, 5);
  assert.equal(s.resi?.projects, 1);
  // Department target is the fixed RM 30M, not the sum of consultant targets.
  assert.deepEqual(s.ci, { closedRm: 100, closedKwp: 0, closedN: 0, target: 30_000_000, hotRm: 40, pipelineRm: 0 });
  assert.deepEqual(s.alerts.map((x) => x.href), ['/residential', '/ci']); // no resi sales yet, behind pace
  assert.equal(s.people.length, 1);
  assert.equal(s.people[0].dept, 'C&I');
});

test('residential sales: financial year from September, this month, and RM 10M a year target', () => {
  const now = Date.UTC(2026, 9, 12); // 12 Oct 2026
  assert.equal(financialYear(now).label, 'FYE 2026/27');
  assert.equal(financialYear(Date.UTC(2026, 7, 31)).label, 'FYE 2025/26');
  const sale = (y: number, m: number, price: number, kw: number) => mapResiSale({ record_id: String(Math.random()), fields: { 'Sales PIC': amy, 'Selling Price': price, 'System Size (kWp)': { type: 2, value: [kw] }, 'Deposit Payment Date': Date.UTC(y, m, 10) } });
  const st = resiSalesStats([sale(2026, 8, 265476, 10), sale(2026, 9, 88800, 4), sale(2026, 5, 50000, 2)], now);
  assert.equal(st.monthRm, 88800);
  assert.equal(st.fyRm, 354276); // Sep + Oct, June is last financial year
  assert.equal(st.fyCases, 2);
  assert.equal(st.fyTarget, 10_000_000);
  assert.equal(st.byMonth.at(-1)?.rm, 88800);
  assert.equal(st.byPerson[0].kwp, 14);
});

test('year pace runs Sep to Aug for both Residential and C&I', () => {
  const kl = (y: number, m: number, d: number) => Date.UTC(y, m, d) - 8 * 3600_000; // midnight Malaysia time
  assert.equal(yearPace(kl(2026, 8, 1)), 0); // 1 Sep 2026: start of FYE 2026/27
  assert.ok(Math.abs(yearPace(kl(2027, 2, 1)) - 0.496) < 0.01); // 1 Mar 2027: about halfway
  assert.ok(yearPace(kl(2027, 7, 31)) > 0.99); // 31 Aug 2027: year almost done
  assert.equal(yearPace(kl(2027, 8, 1)), 0); // 1 Sep 2027: next year starts
});

test('C&I closed sales: per Sales PIC, only from 1 Sep 2026, whatever the status spacing', () => {
  const since = Date.UTC(2026, 8, 1) - 8 * 3600_000; // 1 Sep 2026, Malaysia time
  const c = (status: string, closed: number | null, rm: number, pic = amy, added?: number) =>
    ({ record_id: String(Math.random()), created_time: added, fields: { 'Client Status': status, 'Sales PIC': pic, 'Closed Date': closed ?? undefined, 'Total Project Value': rm, 'System Size (kWp)': 10 } });
  const { by, undated } = closedSince([
    c('Closed Sales', Date.UTC(2026, 9, 5), 100_000),
    c('Closed Sales ', Date.UTC(2026, 8, 1), 50_000), // 1 Sep counts
    c('Closed Sales', Date.UTC(2026, 7, 20), 999_999), // Aug 2026: last year, left out
    c('Hot Lead', Date.UTC(2026, 9, 5), 999_999),
    c('Closed Sales', null, 999_999, amy, Date.UTC(2026, 6, 1)), // no Closed Date, added July: left out
    c('Closed Sales', null, 30_000, amy, Date.UTC(2026, 9, 20)), // no Closed Date, added Oct: counts
    c('Closed Sales', Date.UTC(2026, 10, 1), 70_000, ben),
  ], since);
  assert.deepEqual(by.get('ou_a'), { rm: 180_000, kwp: 30, n: 3 });
  assert.deepEqual(by.get('ou_b'), { rm: 70_000, kwp: 10, n: 1 });
  assert.equal(undated, 2);
});

test('C&I closed sales: column names match whatever the case or spacing', () => {
  const r = { record_id: 'y', created_time: Date.UTC(2026, 9, 1), fields: { 'Client status ': 'Closed Sales', 'sales  PIC': amy, 'Total project value': 5000 } };
  assert.deepEqual(closedSince([r], 0).by.get('ou_a'), { rm: 5000, kwp: 0, n: 1 });
  assert.deepEqual(missingColumns([r]).missing, []);
});

test('C&I closed sales: names the columns SC 2026 is missing', () => {
  const r = { record_id: 'x', fields: { 'Client Status': 'Closed Sales', 'Sales PIC': amy, 'Close Date': 1 } };
  assert.deepEqual(missingColumns([r]), { missing: ['Total Project Value'], seen: ['Client Status', 'Close Date', 'Sales PIC'] });
});

test('licensing: resi ATAP rows and C&I per-authority rows, summary and stale flag', async () => {
  const { mapResiLicence, mapCiLicence } = await import('../lib/data/licensing.ts');
  const { licensingSummary, isStale } = await import('../lib/licensing-model.ts');
  const day = 86_400_000;
  const now = 100 * day;
  const r = mapResiLicence({ record_id: 'l1', fields: { 'Client Name': [{ type: 'text', text: 'Tan' }], 'Documents Status': 'Pending Documents', 'ATAP Application Status': 'ATAP Approved', 'eATAP Payment': 112.5, 'Sales PIC': { type: 11, value: amy }, 'Submit Declaration Link': { type: 1, value: [{ type: 'text', text: 'https://x.test' }] }, 'Signed Declaration Form': { type: 17, value: [{ name: 's.pdf' }] }, 'ATAP Cert': [{ name: 'c.pdf' }], 'ATAP Submission Date': 5 } });
  // Lookups (Sales PIC, Signed Declaration Form) and the link formula are unwrapped.
  assert.deepEqual([r.client, r.declarationLink, r.cert, r.signedForm, r.sales[0].openId, r.submittedAt, r.done], ['Tan', 'https://x.test', 1, 1, 'ou_a', 5, true]);
  const { licenceIssues } = await import('../lib/licensing-model.ts');
  assert.deepEqual(licenceIssues(r), ['ATAP approved but Documents Status is still pending']);
  const early = mapResiLicence({ record_id: 'l3', fields: { 'Client Name': 'Lee', 'ATAP Application Status': 'Pending ATAP Application', 'ATAP Submission Date': 5 } });
  const late = mapResiLicence({ record_id: 'l4', fields: { 'Client Name': 'Ng', 'ATAP Application Status': 'Pending SEDA Approval' } });
  assert.equal(licenceIssues(early).length, 1);
  assert.equal(licenceIssues(late)[0], 'Status is past submission but ATAP Submission Date is empty');
  // MGTC not needed, all three approved -> done. Truncated field names are found by prefix.
  const a = mapCiLicence({ record_id: 'c1', fields: { 'CLIENT NAME 1': 'UV Sdn Bhd', 'MGTC NEEDED ??': 'NO', 'CAS WORFLOW': 'Done', 'SEDA STATUS': 'APPROVED', 'ST STATUS': 'APPROVED', 'TNB STATUS': 'APPROVED', 'ST DATE OF UPDATE': 90 * day, KWP: [{ type: 'text', text: '997.050' }], 'Link Whatssapp Group': { link: 'https://chat.whatsapp.com/x', text: 'x' } } });
  assert.equal(a.chatLink, 'https://chat.whatsapp.com/x');
  // MGTC needed and in progress, last update 30 days ago -> stale.
  const b = mapCiLicence({ record_id: 'c2', fields: { 'CLIENT NAME 1': 'Acme', 'MGTC NEEDED ??': 'YES', 'SEDA STATUS': 'APPROVED', 'MGTC STATUS': 'IN PROGRESS', 'DATE OF MGTC UPDATE': 70 * day, 'CAS DATE OF UPDATE': 60 * day } });
  assert.deepEqual(a.authorities.map((x) => x.name), ['CAS', 'SEDA', 'ST', 'TNB']);
  assert.equal(a.done, true);
  assert.equal(b.done, false);
  assert.equal(b.lastUpdate, 70 * day);
  assert.deepEqual([isStale(a, now), isStale(b, now)], [false, true]);
  const s = licensingSummary([r, a, b], now);
  assert.deepEqual([s.total, s.done, s.inProgress, s.pendingDocs, s.stale, s.kwp], [3, 2, 1, 1, 1, 997.05]);
  assert.equal(mapCiLicence({ record_id: 'c3', fields: { 'CLIENT NAME 1': 'X' } }).authorities.length, 5); // blank MGTC NEEDED counts as needed
  const route = (client: string, kwp: string, category?: string) => mapCiLicence({ record_id: 'r', fields: { 'CLIENT NAME 1': client, KWP: kwp, CATEGORY: category } }).authorities.map((x) => x.name).join('>');
  assert.deepEqual([route('A - SELCO', '500'), route('A', '7.2'), route('A - SELCO', '5')], ['CAS>TNB>ST>MGTC', 'SEDA>TNB', 'TNB']);
  assert.equal(mapCiLicence({ record_id: 'r', fields: { 'CLIENT NAME 1': 'A' } }).size, 'none');
  assert.equal(mapCiLicence({ record_id: 'r', fields: { 'CLIENT NAME 1': 'A', 'TYPE OF APPLICATION': 'SELCO', KWP: '5' } }).authorities.length, 1); // SELCO from type column
  assert.equal(mapCiLicence({ record_id: 'r', fields: { 'CLIENT NAME 1': 'A', KWP: '500', 'CAS  Workflow ': 'Done' } }).authorities[0].status, 'Done'); // odd spacing or spelling still found
  assert.equal(route('A', '500', '<72KWP'), 'SEDA>TNB'); // Lark category wins over kWp
  const { statusRank } = await import('../lib/licensing-model.ts');
  assert.deepEqual(['APPROVED', 'REJECTED', 'WAITING FOR VERIFICATION', 'SUBMITTED', ''].sort((x, y) => statusRank(x) - statusRank(y)), ['', 'SUBMITTED', 'WAITING FOR VERIFICATION', 'REJECTED', 'APPROVED']);
  const { licensingOverview } = await import('../lib/licensing-model.ts');
  const ov = licensingOverview([r, a, b], now);
  assert.equal(ov.resi.find((x) => x.stage === 'ATAP Approved')?.n, 1);
  // buckets: not started, submitted, in progress / waiting, approved, rejected
  assert.deepEqual(ov.ci.find((x) => x.name === 'MGTC'), { name: 'MGTC', total: 1, buckets: [0, 0, 1, 0, 0] });
  assert.deepEqual(ov.ci.find((x) => x.name === 'ST')?.buckets, [1, 0, 0, 1, 0]);
  assert.deepEqual([ov.stale, ov.issues], [1, 1]);
  assert.deepEqual(s.authorities.find((x) => x.name === 'MGTC')?.statuses, [{ status: 'IN PROGRESS', n: 1 }]);
  assert.deepEqual(s.authorities.find((x) => x.name === 'ST')?.statuses, [{ status: 'Not started', n: 1 }, { status: 'APPROVED', n: 1 }]);
});
