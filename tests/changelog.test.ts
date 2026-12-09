import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildChangelog, parseArchive, parseDay } from '../lib/changelog';

const DAG = `# 2026-12-07

## Kaart 1 — Planning in het weekblok

\`\`\`
Datum:          2026-12-07
Wijziging:      n8n zet een klus onder zijn week
Onderdeel:      Planning-Sheet
Soort:          Rekenregel + Data
Commit:         0dac46d
Effect:         geen
\`\`\`

**Waarom.** Besluit Jasper.

**Wat Jan merkt.** In de testkopie:
- Een klus staat onder zijn week.
- Met de hand verschuiven
  blijft staan.

---

## Notities zonder kaart
- Een kleine fix.
`;

test('dagbestand: kaart met velden, soorten en secties; notities apart', () => {
  const v = parseDay('2026-12-07', DAG);
  assert.equal(v.versie, '2026.12.07');
  assert.equal(v.kaarten.length, 1);
  const k = v.kaarten[0];
  assert.equal(k.titel, 'Planning in het weekblok');
  assert.equal(k.velden.Commit, '0dac46d');
  assert.deepEqual(k.soorten, ['Rekenregel', 'Data']);
  assert.deepEqual(k.secties.map((s) => s.kop), ['Waarom', 'Wat Jan merkt']);
  assert.deepEqual(k.secties[1].regels, ['In de testkopie:', 'Een klus staat onder zijn week.', 'Met de hand verschuiven blijft staan.']);
  assert.deepEqual(v.notities, ['Een kleine fix.']);
});

test('archief: één versie per maand met de punten', () => {
  const a = parseArchive(`# Archief\n\nIntro.\n\n## Juni 2026 — start\n- Eerste versie.\n\n## November 2026 (1–17)\n- Fix A.\n- Fix B,\n  vervolg.\n`);
  assert.deepEqual(a.map((v) => v.versie), ['2026.06', '2026.11']);
  assert.equal(a[0].thema, 'start');
  assert.deepEqual(a[1].notities, ['Fix A.', 'Fix B, vervolg.']);
});

test('buildChangelog: nieuwste eerst, README telt niet mee', () => {
  const v = buildChangelog([
    { name: 'README.md', text: '## Kaart\n```\nSoort: X\n```' },
    { name: '2026-06-tot-11-archief.md', text: '## Juli 2026 — fundament\n- Iets.' },
    { name: '2026-12-07.md', text: DAG },
    { name: '2026-11-18.md', text: '## Kaart 1 — Oud\n' },
  ]);
  assert.deepEqual(v.map((x) => x.versie), ['2026.12.07', '2026.11.18', '2026.07']);
});
