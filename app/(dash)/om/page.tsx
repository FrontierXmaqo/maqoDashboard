import DeptTasks from '../../../components/pages/DeptTasks';
import { loadOm } from '../../../lib/data/om';

// The table is read from Lark on each request (server cache), never at build time.
export const dynamic = 'force-dynamic';

export default async function Page() {
  const { columns, rows, warning } = await loadOm();
  const table = (
    <section className="card" aria-labelledby="h-dt">
      <h2 id="h-dt">O&amp;M records</h2>
      {warning && <div className="banner warn" role="status">{warning}</div>}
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
  );
  return <DeptTasks dept="O&M" table={table} />;
}
