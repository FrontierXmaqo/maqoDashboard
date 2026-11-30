import { Kpi } from '../../../components/pages/SalesBits';
import { loadOm } from '../../../lib/data/om';

// Read from Lark on each request (server cache), never at build time.
export const dynamic = 'force-dynamic';

export default async function Page() {
  const { columns, rows, warning } = await loadOm();
  return (
    <>
      <div className="topbar">
        <div>
          <h1 className="title">O&amp;M</h1>
          <p className="muted">Live from the O&amp;M Lark table. Read-only.</p>
        </div>
      </div>
      {warning && <div className="banner warn" role="status">{warning}</div>}
      <div className="kpis k4">
        <Kpi big v={rows.length.toLocaleString()} l="Records" />
      </div>
      <section className="card" aria-labelledby="h-om">
        <h2 id="h-om">O&amp;M records</h2>
        <div className="tbl">
          <table>
            <thead><tr>{columns.map((c) => <th key={c} style={{ whiteSpace: 'nowrap' }}>{c}</th>)}</tr></thead>
            <tbody>
              {rows.length ? (
                rows.map((r) => <tr key={r.id}>{r.cells.map((c, i) => <td key={i} style={{ maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis' }}>{c}</td>)}</tr>)
              ) : (
                <tr><td colSpan={Math.max(1, columns.length)} className="empty">No records.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
