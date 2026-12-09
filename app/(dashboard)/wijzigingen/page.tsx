import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { buildChangelog } from '@/lib/changelog';
import WijzigingenView from '@/components/pages/WijzigingenView';

/**
 * Wat er aan het dashboard veranderd is, per versie. Bron: docs/changelog/*.md
 * — dezelfde bestanden die we bij elke push bijwerken, dus de pagina loopt nooit
 * achter op het logboek. next.config.ts neemt de map mee in de serverbundel.
 */
export const dynamic = 'force-dynamic';

export default async function WijzigingenPage() {
  const dir = path.join(process.cwd(), 'docs', 'changelog');
  const names = (await readdir(dir)).filter((n) => n.endsWith('.md'));
  const files = await Promise.all(names.map(async (name) => ({ name, text: await readFile(path.join(dir, name), 'utf8') })));
  return <WijzigingenView versies={buildChangelog(files)} />;
}
