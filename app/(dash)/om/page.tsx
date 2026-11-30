import OmBoard from '../../../components/pages/OmBoard';
import { loadOm } from '../../../lib/data/om';

// Read from the O&M Lark table on each request (server cache), never at build time.
export const dynamic = 'force-dynamic';

export default async function Page() {
  return <OmBoard data={await loadOm()} />;
}
