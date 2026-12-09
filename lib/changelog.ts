// De changelog (docs/changelog/*.md) als data voor de pagina Wijzigingen.
//
// Zuiver: krijgt bestandsnaam + tekst, geeft versies terug. Het lezen van de
// bestanden gebeurt in de pagina (fs), zodat dit los te testen is.
//
// Versies volgen de kalender (CalVer): een dagbestand 2026-12-07.md is versie
// 2026.12.07; het archief van juni t/m 17 november levert per maand één versie
// (2026.06 … 2026.11) zonder losse kaarten. Nieuwste eerst.

export interface ChangelogCard {
  titel: string;
  /** Velden uit het codeblok: Wijziging, Onderdeel, Soort, Commit, Effect, Gecontroleerd. */
  velden: Record<string, string>;
  /** "Soort" opgesplitst ("Rekenregel + Data" → ["Rekenregel", "Data"]). */
  soorten: string[];
  /** Vrije secties: Waarom, Wat Jan merkt, Bewust niet, Nakijken, Korte samenvatting … */
  secties: { kop: string; regels: string[] }[];
}

export interface ChangelogVersion {
  /** "2026.12.07" of "2026.06". */
  versie: string;
  /** ISO-datum van de dag, of de eerste van de maand bij het archief. */
  datum: string;
  /** Archiefmaand: geen kaarten, alleen punten. */
  archief: boolean;
  /** Kop van de archiefmaand ("start", "marketing"); leeg bij een dag. */
  thema: string;
  kaarten: ChangelogCard[];
  /** "Notities zonder kaart", of de punten van een archiefmaand. */
  notities: string[];
}

const MAANDEN: Record<string, number> = {
  januari: 1, februari: 2, maart: 3, april: 4, mei: 5, juni: 6,
  juli: 7, augustus: 8, september: 9, oktober: 10, november: 11, december: 12,
};

/** Losse markdown-punten ("- …", met vervolgregels) samenvoegen tot één tekst per punt. */
function punten(lines: string[]): string[] {
  const out: string[] = [];
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) continue;
    const m = line.match(/^\s*[-*]\s+(.*)$/);
    if (m) out.push(m[1]);
    else if (out.length) out[out.length - 1] += ' ' + line.trim();
    else out.push(line.trim());
  }
  return out;
}

/** Tekst onder een kaart in secties: "**Waarom.** …" begint een nieuwe sectie. */
function secties(lines: string[]): ChangelogCard['secties'] {
  const out: ChangelogCard['secties'] = [];
  let cur: { kop: string; lines: string[] } | null = null;
  const flush = () => {
    if (cur) out.push({ kop: cur.kop, regels: punten(cur.lines) });
  };
  for (const line of lines) {
    const m = line.match(/^\*\*([^*]+?)\.?\*\*\s*(.*)$/);
    if (m) {
      flush();
      cur = { kop: m[1].replace(/\.$/, ''), lines: m[2] ? [m[2]] : [] };
    } else if (cur) {
      cur.lines.push(line);
    } else if (line.trim()) {
      cur = { kop: '', lines: [line] };
    }
  }
  flush();
  return out.filter((s) => s.regels.length > 0);
}

function kaart(titel: string, body: string[]): ChangelogCard {
  const velden: Record<string, string> = {};
  const rest: string[] = [];
  let inCode = false;
  for (const line of body) {
    if (line.trim().startsWith('```')) {
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      const m = line.match(/^([A-Za-zÀ-ÿ ]+?):\s+(.*)$/);
      if (m) velden[m[1].trim()] = m[2].trim();
      else if (line.trim()) {
        const keys = Object.keys(velden);
        if (keys.length) velden[keys[keys.length - 1]] += ' ' + line.trim();
      }
    } else if (line.trim() !== '---') {
      rest.push(line);
    }
  }
  const soorten = (velden.Soort ?? '')
    .split(/\s*[+|,/]\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  return { titel, velden, soorten, secties: secties(rest) };
}

/** Eén dagbestand (YYYY-MM-DD.md). */
export function parseDay(datum: string, text: string): ChangelogVersion {
  const kaarten: ChangelogCard[] = [];
  const notities: string[] = [];
  let mode: 'voor' | 'kaart' | 'notities' | 'anders' = 'voor';
  let titel = '';
  let body: string[] = [];
  const flush = () => {
    if (mode === 'kaart') kaarten.push(kaart(titel, body));
    body = [];
  };
  for (const line of text.split('\n')) {
    const h = line.match(/^##\s+(.*)$/);
    if (h) {
      flush();
      const kop = h[1].trim();
      if (/^notities/i.test(kop)) {
        mode = 'notities';
      } else {
        mode = 'kaart';
        titel = kop.replace(/^Kaart\s+\d+\s*[—–-]\s*/i, '');
      }
      continue;
    }
    if (mode === 'kaart') body.push(line);
    else if (mode === 'notities') notities.push(line);
  }
  flush();
  return {
    versie: datum.replace(/-/g, '.'),
    datum,
    archief: false,
    thema: '',
    kaarten,
    notities: punten(notities),
  };
}

/** Het archief: "## Juni 2026 — start" per maand, daaronder punten. */
export function parseArchive(text: string): ChangelogVersion[] {
  const out: ChangelogVersion[] = [];
  let cur: { jaar: number; maand: number; thema: string; lines: string[] } | null = null;
  const flush = () => {
    if (!cur) return;
    const mm = String(cur.maand).padStart(2, '0');
    out.push({
      versie: `${cur.jaar}.${mm}`,
      datum: `${cur.jaar}-${mm}-01`,
      archief: true,
      thema: cur.thema,
      kaarten: [],
      notities: punten(cur.lines),
    });
  };
  for (const line of text.split('\n')) {
    const h = line.match(/^##\s+([A-Za-z]+)\s+(\d{4})\s*(.*)$/);
    if (h && MAANDEN[h[1].toLowerCase()]) {
      flush();
      const thema = h[3].replace(/^[—–-]\s*/, '').trim();
      cur = { jaar: Number(h[2]), maand: MAANDEN[h[1].toLowerCase()], thema, lines: [] };
      continue;
    }
    if (cur && !line.startsWith('#')) cur.lines.push(line);
  }
  flush();
  return out;
}

/** Alle bestanden → versies, nieuwste eerst. README en onbekende namen tellen niet mee. */
export function buildChangelog(files: { name: string; text: string }[]): ChangelogVersion[] {
  const versies: ChangelogVersion[] = [];
  for (const f of files) {
    const dag = f.name.match(/^(\d{4}-\d{2}-\d{2})\.md$/);
    if (dag) versies.push(parseDay(dag[1], f.text));
    else if (/archief\.md$/.test(f.name)) versies.push(...parseArchive(f.text));
  }
  return versies.sort((a, b) => (a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : 0));
}

/** "Rekenregel" e.d. → een vaste volgorde voor de filter. */
export const SOORT_VOLGORDE = ['Rekenregel', 'Nieuw', 'Verbetering', 'Gedrag', 'Fix', 'Koppeling', 'Data'];
