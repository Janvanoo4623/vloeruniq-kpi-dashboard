// Planning-Sheet: van een geaccepteerde offerte naar de rijen die Jan nu met de
// hand overtypt in "Planning '26" (kolommen G t/m M, zie docs/PLANNING-SHEET.md).
//
// Waarom hier en niet in n8n. De herkenning van vloer, legservice en overige
// producten is in deze repo getoetst op alle echte regelteksten (lib/extras.ts,
// lib/teamleader/matching.ts). n8n haalt de offerte met zijn eigen
// Teamleader-token op en vraagt hier de rijen kant-en-klaar op, zodat er geen
// tweede, ongetoetste versie van die regels ontstaat.
//
// Waarom de RUWE offerteregels en niet de opgeslagen offerte. Twee redenen,
// allebei gevonden door de uitkomst naast Jans echte Sheet te leggen (2026-11-19):
// - Plint staat vaak met €0 op de offerte ("op nacalculatie"). De sync bewaart
//   alleen regels met een bedrag, dus de plint ontbrak in kolom M.
// - De webhook komt binnen op het moment van akkoord; de sync draait pas later.
//   De opgeslagen offerte bestaat dan nog niet.
//
// Zuiver: geen database, geen Teamleader.
import { classifyExtra, type ExtraUnit } from './extras';
import { isFloorLine, laborRuleOf } from './teamleader/matching';

/** Eén regel zoals Teamleader hem geeft (quotations.info → grouped_lines[].line_items[]). */
export interface PlanningLineInput {
  description: string;
  quantity: number;
  /** Regelbedrag ex btw vóór korting (total.tax_exclusive.amount). */
  amount: number;
}

export interface PlanningInput {
  naam: string;
  plaats: string;
  lines: PlanningLineInput[];
}

export interface PlanningFloor {
  /** Kolom J: m² incl. snijverlies. Leeg (null) als de vloer zonder legservice is. */
  m2: number | null;
  /**
   * Kolom K. Jan zet hier de m² van een vloer zonder legservice, "zodat ze onderaan
   * niet met het totaal meegaan". Verdiepingen vult de planner zelf in.
   */
  k: string;
  /** Kolom L: de productnaam, het stuk vóór de eerste "|". */
  vloer: string;
}

export interface PlanningJob {
  naam: string;
  plaats: string;
  /** Eén rij per vloerregel; de eerste rij krijgt naam, telefoon en plaats. */
  floors: PlanningFloor[];
  /** Kolom M: plint, trap en mat in één cel, gescheiden door " | ". */
  plintTrapMat: string;
  /** Dezelfde onderdelen los, voor de oude indeling met drie kolommen. */
  parts: { kind: 'plint' | 'trap' | 'mat'; text: string }[];
  /**
   * Werk dat geen vloer, plint, trap of mat is maar wel gepland moet worden
   * (sleuven dichtzetten, vloerverwarming, kurkstuc). Jan zet dat nu in
   * Opmerkingen (F); die kolom is van de planner, dus n8n schrijft hem niet.
   */
  overigWerk: string[];
}

const head = (desc: string): string => desc.split('|')[0].replace(/\s+/g, ' ').trim();

const num = (n: number): string => (Math.round(n * 100) / 100).toLocaleString('nl-NL');

/** Codes die in kolom M horen. Tapijt is werk per m² en krijgt een eigen vloerrij. */
const IN_M = /^(plinten|traprenovatie|entreemat)/i;
const CARPET = /^tapijt/i;
/** Ander werk dat in de planning thuishoort (gemeten op de regelteksten, docs/DATA-MODEL.md). */
const OTHER_WORK = /^(sleuven|dichtzetten sleuven)|vloerverwarming|\bfrezen\b|kurkstuc|korqstuc|beton ?cir|^fermacell/i;

function extraText(desc: string, code: string, unit: ExtraUnit, q: number): string {
  const h = head(desc) || code;
  switch (unit) {
    case 'm1':
      return q > 0 ? `${num(q)}m1 ${h}` : h;
    case 'lengte':
      return q > 0 ? `${num(q)} lengtes ${h}` : h;
    case 'trede':
      return q > 0 ? `${h} (${num(q)} treden)` : h;
    case 'trap':
      return q > 1 ? `${num(q)}x ${h}` : h;
    case 'm2':
      return q > 0 ? `${num(q)}m² ${h}` : h;
    default:
      return q > 1 ? `${num(q)}x ${h}` : h;
  }
}

/**
 * De planningsrijen voor één offerte: één rij per vloerregel, in de volgorde van
 * de offerte. Bewust NIET samengevoegd: een offerte zet dezelfde vloer per
 * verdieping op een eigen regel (46 + 46 m² P530), en Jan maakt daar ook twee
 * rijen van met BG/1e in kolom K. Samenvoegen gaf in de vergelijking met de echte
 * Sheet vaker een verschil dan het oploste.
 */
export function planningJob(input: PlanningInput): PlanningJob {
  const rows: PlanningFloor[] = [];
  const add = (vloer: string, m2: number, loose: boolean) =>
    rows.push(loose ? { m2: null, k: num(m2), vloer } : { m2: Math.round(m2 * 100) / 100, k: '', vloer });
  const m: { kind: 'plint' | 'trap' | 'mat'; text: string }[] = [];
  const overig: string[] = [];
  // Plint staat soms twee keer: met aantal en nog eens met €0 en aantal 0.
  const metAantal = new Set(
    input.lines.filter((l) => (l.quantity ?? 0) > 0).map((l) => head(l.description ?? '').toLowerCase()),
  );

  for (const l of input.lines) {
    const desc = (l.description ?? '').trim();
    const qty = l.quantity ?? 0;
    // Een negatieve regel is korting, nooit een product.
    if (!desc || l.amount < 0) continue;

    // Ook regels van €0: plint "op nacalculatie" moet wel gepland worden.
    const extra = classifyExtra(desc, qty, l.amount);
    if (extra) {
      const q = extra.quantity ?? qty;
      if (q === 0 && metAantal.has(head(desc).toLowerCase())) continue;
      if (IN_M.test(extra.code))
        m.push({
          kind: /^plint/i.test(extra.code) ? 'plint' : /^trap/i.test(extra.code) ? 'trap' : 'mat',
          text: extraText(desc, extra.code, extra.unit, q),
        });
      else if (CARPET.test(extra.code) && extra.unit === 'm2' && q > 0) add(head(desc), q, false);
      else if (/verwijder/i.test(extra.code)) overig.push(q > 1 ? `${num(q)} × ${head(desc)}` : head(desc));
      // Sinds 2026-11-19 overige producten; in de planning blijven ze overig werk,
      // net als toen OTHER_WORK ze ving. Vloerverwarming zonder aantal: de groepen
      // staan al in de tekst, en het aantal is soms het bedrag incl. btw.
      else if (/^vloerverwarming/i.test(extra.code)) overig.push(head(desc));
      else if (/^(kurkstuc|sleuven)/i.test(extra.code)) overig.push(qty > 1 ? `${num(qty)} × ${head(desc)}` : head(desc));
      // Fermacell en frezen (eigen categorie sinds 2026-12-04) blijven overig werk.
      else if (OTHER_WORK.test(desc) && (l.amount > 0 || qty > 0)) overig.push(qty > 1 ? `${num(qty)} × ${head(desc)}` : head(desc));
      continue;
    }
    if (isFloorLine(desc)) {
      if (qty > 0) add(head(desc), qty, laborRuleOf(desc) === 'excluded');
      continue;
    }
    if (OTHER_WORK.test(desc) && (l.amount > 0 || qty > 0)) overig.push(qty > 1 ? `${num(qty)} × ${head(desc)}` : head(desc));
  }

  return {
    naam: input.naam.trim(),
    plaats: input.plaats.trim(),
    floors: rows,
    plintTrapMat: m.map((x) => x.text).join(' | '),
    parts: m,
    overigWerk: overig,
  };
}

// ── Waar in de Sheet ────────────────────────────────────────────────────

/** Tabnamen zoals ze in "Planning '26" staan. Let op: "Sept", "Mrt", "Mei", "Okt". */
const MAANDEN = ['Jan', 'Feb', 'Mrt', 'Apr', 'Mei', 'Jun', 'Jul', 'Aug', 'Sept', 'Okt', 'Nov', 'Dec'];

/**
 * Drie kolomindelingen (docs/PLANNING-SHEET.md, "Echte indeling"):
 * - `maand`: Jul 26 t/m Dec 26. A–E dagen, F opmerkingen, G–M automatisch, M = plint/trap/mat samen.
 * - `oud`: Jan–Jun 26 en de tab 2027. Plint, trap en mat in drie kolommen.
 * - `geenDatum`: de tab "Geen datum", de oude indeling twee kolommen naar links.
 */
export type SheetLayout = 'maand' | 'oud' | 'geenDatum';

interface Columns {
  /** Opmerkingen van de planner; gaat mee als een klus naar een andere maand verhuist. */
  opm: string;
  naam: string;
  tel: string;
  plaats: string;
  m2: string;
  k: string;
  vloer: string;
  m?: string;
  plint?: string;
  trap?: string;
  mat?: string;
}

export const SHEET_COLUMNS: Record<SheetLayout, Columns> = {
  maand: { opm: 'F', naam: 'G', tel: 'H', plaats: 'I', m2: 'J', k: 'K', vloer: 'L', m: 'M' },
  oud: { opm: 'B', naam: 'D', tel: 'E', plaats: 'F', m2: 'G', k: 'H', vloer: 'I', plint: 'J', trap: 'K', mat: 'L' },
  geenDatum: { opm: 'A', naam: 'C', tel: 'D', plaats: 'E', m2: 'F', k: 'G', vloer: 'H', plint: 'I', trap: 'J', mat: 'K' },
};

export interface SheetTarget {
  tab: string;
  /**
   * De tabnaam zonder hoofdletters, spaties en leestekens ("nov26"). De echte tabs
   * heten `Nov '26` en zelfs `Okt' 26`; de Excel-export liet de apostrof weg. n8n
   * zoekt de tab op deze sleutel, zodat een typfout in de tabnaam niets uitmaakt.
   */
  tabKey: string;
  /**
   * Het blok waaronder de klus komt (tekst in kolom A), of null voor de eerste
   * lege rij onder de kop. "Overig" is waar Jan een klus zonder vaste week zet,
   * en waar hij terechtkomt als zijn week (nog) geen blok heeft.
   */
  block: string | null;
  layout: SheetLayout;
  /** De datum uitvoering (YYYY-MM-DD), of null. Komt in de notitie; alleen een andere datum verplaatst de klus. */
  datum?: string | null;
  /** ISO-weeknummer: de klus komt onder het blok "Week <n>". */
  week?: number;
  /** Dagkolom A–E (ma–vr) voor "Starten"; null in het weekend. */
  dag?: string | null;
  /** Andere tabs als deze tab niet bestaat, in volgorde (bv. "2027", dan "Geen datum"). */
  alternatieven?: SheetTarget[];
}

/** "Okt' 26" → "okt26". */
export const tabKey = (title: string): string => title.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Wat n8n in de dagkolom zet. Jan begint een klus zo ("Starten Gleddis en Endri") en vult de ploeg aan. */
export const START_TEKST = 'Starten';
const DAG_KOLOMMEN = ['A', 'B', 'C', 'D', 'E'];

/**
 * Week en maandtab van een datum. Jan zet een week in de maand van zijn
 * donderdag (ISO): week 49 (ma 30 nov – vr 4 dec) staat in Dec, week 40
 * (ma 28 sep) in Okt. Dat is ook hoe het ISO-weeknummer werkt.
 */
export function weekVan(datum: string): { jaar: number; maand: number; week: number; dagIndex: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(datum);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(d.getTime())) return null;
  const dagIndex = (d.getUTCDay() + 6) % 7; // 0 = maandag
  const donderdag = new Date(d.getTime() + (3 - dagIndex) * 86_400_000);
  const jaar = donderdag.getUTCFullYear();
  const dagVanJaar = Math.floor((donderdag.getTime() - Date.UTC(jaar, 0, 1)) / 86_400_000);
  return { jaar, maand: donderdag.getUTCMonth() + 1, week: Math.floor(dagVanJaar / 7) + 1, dagIndex };
}

/**
 * Waar een klus komt.
 * - Datum uitvoering bekend → de maandtab van zijn week ("Dec '26"), onder het
 *   blok van die week, met "Starten" in de dagkolom (besluit 2026-12-07: zoals
 *   Jan het in het origineel doet). Bestaat de maandtab niet: de jaartab
 *   ("2027", oude indeling, onder Overig), anders "Geen datum".
 * - Geen datum → tab "Geen datum".
 */
export function planningTarget(datumUitvoering: string | null | undefined): SheetTarget {
  const t = (tab: string, block: string | null, layout: SheetLayout): SheetTarget => ({ tab, tabKey: tabKey(tab), block, layout });
  const geen = { ...t('Geen datum', null, 'geenDatum'), datum: null };
  const w = weekVan(datumUitvoering ?? '');
  if (!w || w.jaar < 2026) return geen;
  const datum = datumUitvoering!.slice(0, 10);
  const tab = `${MAANDEN[w.maand - 1]} '${String(w.jaar % 100).padStart(2, '0')}`;
  const layout = layoutForTab(tab);
  const alternatieven = [...(w.jaar > 2026 ? [t(String(w.jaar), 'Overig', 'oud')] : []), t('Geen datum', null, 'geenDatum')];
  return {
    ...t(tab, 'Overig', layout),
    datum,
    ...(layout === 'maand' ? { week: w.week, dag: DAG_KOLOMMEN[w.dagIndex] ?? null } : {}),
    alternatieven,
  };
}

/**
 * De cellen per rij, als { kolomletter: waarde }. De eerste rij krijgt naam,
 * telefoon, plaats en plint/trap/mat; de volgende rijen alleen m², K en vloer,
 * zoals Jan nu doet. Een klus zonder vloer krijgt één rij zonder m².
 */
export function sheetRows(job: PlanningJob, telefoon: string, layout: SheetLayout): Record<string, string | number>[] {
  const c = SHEET_COLUMNS[layout];
  const floors = job.floors.length ? job.floors : [{ m2: null, k: '', vloer: '' }];
  return floors.map((f, i) => {
    const row: Record<string, string | number> = {};
    if (i === 0) {
      row[c.naam] = job.naam;
      if (telefoon) row[c.tel] = `Tel: ${telefoon}`;
      row[c.plaats] = job.plaats;
      if (c.m) {
        if (job.plintTrapMat) row[c.m] = job.plintTrapMat;
      } else {
        for (const kind of ['plint', 'trap', 'mat'] as const) {
          const t = job.parts.filter((p) => p.kind === kind).map((p) => p.text).join(' | ');
          if (t) row[c[kind]!] = t;
        }
      }
    }
    if (f.m2 != null) row[c.m2] = f.m2;
    if (f.k) row[c.k] = f.k;
    if (f.vloer) row[c.vloer] = f.vloer;
    return row;
  });
}

/** Teamleader quotations.info → de regels die planningJob verwacht. */
export function linesFromQuotation(detail: {
  grouped_lines?: { line_items?: { description?: string; quantity?: number; total?: { tax_exclusive?: { amount?: number } } }[] }[];
}): PlanningLineInput[] {
  return (detail.grouped_lines ?? []).flatMap((g) =>
    (g.line_items ?? []).map((it) => ({
      description: it.description ?? '',
      quantity: it.quantity ?? 0,
      amount: it.total?.tax_exclusive?.amount ?? 0,
    })),
  );
}

// ── Invoegen in de Sheet ────────────────────────────────────────────────

/**
 * De notitie op de naamcel is het geheugen van n8n in de Sheet: welke offerte en
 * deal, en hoeveel rijen erbij horen. Zonder die notitie raakt n8n een rij nooit aan.
 */
function noteText(a: { offerteNaam: string; quotationId: string; dealId?: string; rijen: number; herkomst?: string; datum?: string | null }): string {
  return [
    `Automatisch uit Teamleader (n8n): ${a.offerteNaam}`,
    a.herkomst,
    `teamleader:${a.quotationId}`,
    a.dealId ? `deal:${a.dealId}` : '',
    `rijen:${a.rijen}`,
    // De datum waarop de plek gebaseerd is. Alleen als Teamleader een ANDERE datum
    // stuurt, verplaatst n8n de klus; wat de planner met de hand schoof, blijft staan.
    `datum:${a.datum || 'geen'}`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** Een cel zoals de Sheets API hem geeft (spreadsheets.get met includeGridData). */
export interface GridCell {
  formattedValue?: string;
  userEnteredValue?: { stringValue?: string; numberValue?: number; formulaValue?: string; boolValue?: boolean };
  note?: string;
}

const col = (letter: string): number => letter.charCodeAt(0) - 65; // A → 0; alle kolommen hier zijn één letter
const cellText = (c: GridCell | undefined): string =>
  (c?.formattedValue ?? c?.userEnteredValue?.stringValue ?? '').toString().trim();
const BLOCK_RE = /^(week\b|afspraken$|overig$)/i;
const WEEK_RE = /^week\s*(\d{1,2})\b/i;

/** Het =SUM-totaal in de m²-kolom: de rij ervan en de laatste rij die meetelt (0-gebaseerd). */
function sumRange(grid: GridCell[][], m2: string): { sumRow: number; sumEnd: number } {
  for (let r = 0; r < grid.length; r++) {
    const f = grid[r]?.[col(m2)]?.userEnteredValue?.formulaValue ?? '';
    const m = /^=SUM\(\s*[A-Z]+(\d+)\s*:\s*[A-Z]+(\d+)\s*\)/i.exec(f);
    if (m) return { sumRow: r, sumEnd: Number(m[2]) - 1 };
  }
  return { sumRow: -1, sumEnd: -1 };
}

/**
 * Onder welk blok de klus komt: de rij met het label in kolom A, of null
 * (tab zonder blokken, of het blok ontbreekt → onderaan).
 *
 * Met een week: het blok "Week <n>". Jan maakt niet voor elke week een eigen
 * blok (Nov: 45, 46, 48 — week 47 staat onder 46; Dec: 51 loopt door tot 53),
 * dus het blok met het hoogste nummer t/m de gezochte week. Soms staat
 * "Week 51" op de eerste klusrij zelf; dat telt ook als label.
 * Geen passend weekblok → het Overig-blok, met een melding.
 */
export function kiesBlok(grid: GridCell[][], target: SheetTarget): { label: number | null; naam: string; waarschuwingen: string[]; eigenWeek?: boolean } {
  const waarschuwingen: string[] = [];
  if (target.week) {
    let beste: { r: number; week: number } | null = null;
    for (let r = 0; r < grid.length; r++) {
      const m = WEEK_RE.exec(cellText(grid[r]?.[0]));
      if (!m) continue;
      const week = Number(m[1]);
      if (week <= target.week && (!beste || week > beste.week)) beste = { r, week };
    }
    if (beste) {
      if (target.week - beste.week >= 2)
        waarschuwingen.push(`Week ${target.week} heeft geen eigen blok in ${target.tab}; klus onder Week ${beste.week} gezet.`);
      return { label: beste.r, naam: `Week ${beste.week}`, waarschuwingen, eigenWeek: beste.week === target.week };
    }
    waarschuwingen.push(`Week ${target.week} heeft geen blok in ${target.tab}; klus onder ${target.block ?? 'de laatste klus'} gezet.`);
  }
  if (!target.block) return { label: null, naam: '', waarschuwingen };
  const idx = grid.findIndex((row, r) => r > 0 && cellText(row?.[0]).toLowerCase() === target.block!.toLowerCase());
  if (idx >= 0) return { label: idx, naam: target.block, waarschuwingen };
  waarschuwingen.push(`Blok "${target.block}" niet gevonden in ${target.tab}; onderaan de tab gezet.`);
  return { label: null, naam: '', waarschuwingen: [...waarschuwingen] };
}

/** De week (of Overig) waar een rij onder staat: de dichtstbijzijnde kop erboven, Afspraken overgeslagen. */
function blokVanRij(grid: GridCell[][], rij: number): number | null {
  for (let r = rij; r > 0; r--) if (/^(week\b|overig$)/i.test(cellText(grid[r]?.[0]))) return r;
  return null;
}

export interface PlaceResult {
  /** Het 1-gebaseerde rijnummer waar de klus begint, of waar hij al stond. */
  rij: number;
  /** Al eerder geschreven (zelfde offerte-id in een notitie): niets doen. */
  alAanwezig: boolean;
  /** Body voor POST spreadsheets/{id}:batchUpdate; leeg als alAanwezig. */
  requests: unknown[];
  waarschuwingen: string[];
  /** Het label van het blok waar de klus kwam ("Week 50", "Overig"), of leeg. */
  blok?: string;
}

/**
 * De rij (0-gebaseerd) waar nieuwe rijen worden ingevoegd: onder de laatste klus
 * van het blok, en altijd binnen het =SUM-bereik van de m²-kolom.
 *
 * Het einde van een blok: bij een week met een eigen kop het eerste volgende
 * label (meestal "Afspraken"). Valt de week onder een eerdere kop, dan tot de
 * volgende weekkop: Jan zet week 47 in Nov '26 onder "Week 46", maar NA de
 * Afspraken van week 46 (rij 35–49), zonder eigen kop.
 */
export function plek(grid: GridCell[][], target: SheetTarget): { at: number; label: number; naam: string; waarschuwingen: string[] } {
  const c = SHEET_COLUMNS[target.layout];
  const waarschuwingen: string[] = [];
  const { sumRow, sumEnd } = sumRange(grid, c.m2);
  const blok = kiesBlok(grid, target);
  waarschuwingen.push(...blok.waarschuwingen);
  const label = blok.label ?? 0; // zonder blok: rij 1 (index 0) is de kop
  let einde = sumRow >= 0 ? sumRow : grid.length;
  if (blok.label != null) {
    const eindRe = blok.eigenWeek === false ? /^(week\b|overig$)/i : BLOCK_RE;
    for (let r = label + 1; r < einde; r++) {
      if (eindRe.test(cellText(grid[r]?.[0]))) {
        einde = r;
        break;
      }
    }
  }
  const vanaf = label + 1;
  let laatste = -1;
  for (let r = vanaf; r < einde; r++) {
    const row = grid[r] ?? [];
    if ([c.naam, c.m2, c.vloer].some((l) => cellText(row[col(l)]) !== '')) laatste = r;
  }
  if (blok.label == null && target.block && laatste < 0) laatste = einde - 1; // blok ontbreekt: onderaan
  let at = laatste >= 0 ? laatste + 1 : vanaf;
  if (sumEnd >= 0 && at > sumEnd) {
    waarschuwingen.push(`Totaal loopt t/m rij ${sumEnd + 1}; klus op rij ${sumEnd + 1} gezet zodat hij meetelt.`);
    at = sumEnd;
  }
  return { at, label, naam: blok.naam, waarschuwingen };
}

/**
 * Bepaalt waar de rijen in een tab komen en bouwt de batchUpdate-aanvraag.
 *
 * - Plek: onder de laatste klus in het blok (bv. "Overig"), vóór het volgende
 *   blok of het totaal. Zonder blok (tab "Geen datum"): onder de laatste klus.
 * - Rijen worden INGEVOEGD, niet in lege rijen geschreven, en altijd binnen het
 *   =SUM-bereik van de m²-kolom, zodat het maandtotaal en de tab "Totalen"
 *   meetellen. In augustus loopt dat bereik niet door tot onder Overig.
 * - Nooit dubbel: de naamcel krijgt een notitie met `teamleader:<offerte-id>`;
 *   staat die al in de tab, dan gebeurt er niets.
 * - Nieuwe rijen krijgen een witte achtergrond, zodat ze niet de kleur (status)
 *   van de rij erboven overnemen. Alleen kolommen A t/m M.
 */
export function placeRows(args: {
  grid: GridCell[][];
  sheetId: number;
  target: SheetTarget;
  rows: Record<string, string | number>[];
  quotationId: string;
  offerteNaam: string;
  dealId?: string;
  /** Extra regel in de notitie, bv. "Verplaatst van Nov '26". */
  herkomst?: string;
  /** De klus staat al in deze tab en verhuist binnen de tab: niet als dubbel zien. */
  verplaatsing?: boolean;
}): PlaceResult {
  const { grid, sheetId, target, quotationId, offerteNaam, dealId, herkomst } = args;
  const c = SHEET_COLUMNS[target.layout];
  const marker = `teamleader:${quotationId}`;
  const waarschuwingen: string[] = [];

  // 1. Al aanwezig? (Niet bij verplaatsen binnen dezelfde tab: dan staat hij er nog.)
  if (!args.verplaatsing) {
    for (let r = 0; r < grid.length; r++) {
      if ((grid[r] ?? []).some((cell) => cell?.note?.includes(marker))) {
        return { rij: r + 1, alAanwezig: true, requests: [], waarschuwingen };
      }
    }
  }

  // 2. De plek.
  const p = plek(grid, target);
  waarschuwingen.push(...p.waarschuwingen);
  const { at, label } = p;

  // 4. Aanvraag. "Starten" in de dagkolom van de eerste rij (alleen maandtabs; daar zijn A–E de dagen).
  const rows = args.rows.map((r) => ({ ...r }));
  if (target.layout === 'maand' && target.dag && rows[0] && rows[0][target.dag] == null) rows[0][target.dag] = START_TEKST;
  const n = rows.length;
  const requests: unknown[] = [
    // Opmaak van de rij erboven, behalve als dat het bloklabel is ("Overig" is cursief en groter).
    { insertDimension: { range: { sheetId, dimension: 'ROWS', startIndex: at, endIndex: at + n }, inheritFromBefore: at - 1 !== label } },
    {
      repeatCell: {
        range: { sheetId, startRowIndex: at, endRowIndex: at + n, startColumnIndex: 0, endColumnIndex: 13 },
        cell: { userEnteredFormat: { backgroundColor: { red: 1, green: 1, blue: 1 } } },
        fields: 'userEnteredFormat.backgroundColor',
      },
    },
  ];
  rows.forEach((row, i) => {
    for (const [letter, value] of Object.entries(row)) {
      const isNaam = i === 0 && letter === c.naam;
      requests.push({
        updateCells: {
          start: { sheetId, rowIndex: at + i, columnIndex: col(letter) },
          rows: [
            {
              values: [
                {
                  userEnteredValue: typeof value === 'number' ? { numberValue: value } : { stringValue: value },
                  ...(isNaam ? { note: noteText({ offerteNaam, quotationId, dealId, rijen: n, herkomst, datum: target.datum }) } : {}),
                },
              ],
            },
          ],
          fields: isNaam ? 'userEnteredValue,note' : 'userEnteredValue',
        },
      });
    }
  });
  return { rij: at + 1, alAanwezig: false, requests, waarschuwingen, blok: p.naam };
}

// ── Klus zoeken en verplaatsen ──────────────────────────────────────────

export interface TabGrid {
  sheetId: number;
  title: string;
  grid: GridCell[][];
}

/** Welke kolomindeling een tab heeft, afgeleid van zijn naam. */
export function layoutForTab(title: string): SheetLayout {
  const k = tabKey(title);
  if (k === 'geendatum') return 'geenDatum';
  if (/^\d{4}$/.test(k)) return 'oud';
  // Alleen Jan–Jun 2026 hebben nog de oude indeling; latere maandtabs (ook "Jan '27") de nieuwe.
  const m = MAANDEN.findIndex((naam) => k.startsWith(naam.toLowerCase()));
  const jaar = /(\d{2})$/.exec(k)?.[1];
  return m >= 0 && m < 6 && (jaar == null || jaar === '26') ? 'oud' : 'maand';
}

export interface FoundJob {
  tab: TabGrid;
  /** 0-gebaseerde eerste rij (die met de notitie). */
  start: number;
  count: number;
  /** De notitie op de naamcel (met teamleader:, rijen:, datum:). */
  note: string;
}

/**
 * Zoekt de rijen die n8n voor deze offerte (of deze deal) schreef, in alle tabs.
 * Alleen op de notitie: een klus die Jan zelf typte, wordt nooit gevonden en dus
 * nooit verplaatst of verwijderd. Vervolgrijen tellen alleen mee zolang hun
 * naamcel leeg is en ze geen bloklabel zijn; zet de planner er een eigen rij
 * tussen, dan stopt het daar.
 */
export function findJob(tabs: TabGrid[], quotationId: string, dealId?: string): FoundJob | null {
  const markers = [`teamleader:${quotationId}`, ...(dealId ? [`deal:${dealId}`] : [])];
  for (const tab of tabs) {
    const c = SHEET_COLUMNS[layoutForTab(tab.title)];
    for (let r = 0; r < tab.grid.length; r++) {
      const note = (tab.grid[r] ?? []).map((cell) => cell?.note ?? '').find((n) => markers.some((m) => n.includes(m)));
      if (!note) continue;
      const opgegeven = Number(/rijen:(\d+)/.exec(note)?.[1] ?? 0);
      let count = 1;
      const max = opgegeven || 50;
      while (count < max) {
        const row = tab.grid[r + count] ?? [];
        if (cellText(row[col(c.naam)]) !== '' || BLOCK_RE.test(cellText(row[0]))) break;
        // Zonder opgegeven aantal (oude notitie): alleen rijen met m² of vloer.
        if (!opgegeven && cellText(row[col(c.m2)]) === '' && cellText(row[col(c.vloer)]) === '') break;
        count++;
      }
      return { tab, start: r, count, note };
    }
  }
  return null;
}

export type JobActie = 'nieuw' | 'verplaatst' | 'dag aangepast' | 'verwijderd' | 'al goed' | 'niet gevonden' | 'tab ontbreekt';

export interface JobResult {
  actie: JobActie;
  tab?: string;
  rij?: number;
  /** Het blok waar de klus nu staat ("Week 50", "Overig"). */
  blok?: string;
  van?: string;
  requests: unknown[];
  waarschuwingen: string[];
}

const datumUitNotitie = (note: string): string | undefined => /(?:^|\n)datum:(\S+)/.exec(note)?.[1];

/**
 * Eén beslissing voor beide gebeurtenissen (docs/PLANNING-SHEET.md, besluit 2026-12-07):
 *
 * - **Teamleader beslist over de datum, de planner over de rest.** De notitie
 *   onthoudt op welke datum de plek gebaseerd is. Stuurt Teamleader dezelfde
 *   datum (een deal wordt om andere redenen gewijzigd), dan gebeurt er niets,
 *   ook als de planner de rij met de hand naar een andere week schoof.
 * - Andere datum, zelfde weekblok → alleen "Starten" naar de nieuwe dagkolom
 *   (de oude alleen weg als daar nog precies "Starten" staat).
 * - Andere datum, ander blok of andere tab → verhuizen: nieuwe rijen in het
 *   juiste weekblok, oude rijen weg. De hele rij gaat mee, met opmaak (Jan
 *   2026-12-16, was eerst alleen G–M + Opmerkingen); G–M komen daarna vers uit
 *   Teamleader en wat op de oude startdag stond, schuift naar de nieuwe.
 * - Nergens gevonden → bij akkoord (`nieuw`) aanmaken, bij een gewijzigde deal
 *   (`wijziging`) niets: dan is het een klus die Jan zelf typte.
 * - Deal verloren (`verloren`, besluit Jasper 2026-12-09) → de rijen van n8n
 *   gaan eruit, met een mail waarin staat wat er stond en waar. Een klus die
 *   Jan zelf typte heeft geen notitie en blijft dus altijd staan.
 */
export function placeJob(args: {
  tabs: TabGrid[];
  target: SheetTarget;
  rows: Record<string, string | number>[];
  /** Dezelfde rijen per kolomindeling, voor als de klus in een tab met een andere indeling belandt. */
  rowsByLayout?: Partial<Record<SheetLayout, Record<string, string | number>[]>>;
  quotationId: string;
  dealId?: string;
  offerteNaam: string;
  mode: 'nieuw' | 'wijziging' | 'verloren';
}): JobResult {
  const { tabs, quotationId, dealId, offerteNaam, mode } = args;
  const gevonden = findJob(tabs, quotationId, dealId);
  if (mode === 'verloren') return verwijderen(gevonden);
  const nieuweDatum = args.target.datum || 'geen';

  if (gevonden && datumUitNotitie(gevonden.note) === nieuweDatum) {
    return { actie: 'al goed', tab: gevonden.tab.title, rij: gevonden.start + 1, requests: [], waarschuwingen: [] };
  }
  if (!gevonden && mode === 'wijziging') return { actie: 'niet gevonden', requests: [], waarschuwingen: [] };

  // De tab: de maandtab, anders de alternatieven (jaartab, "Geen datum").
  const waarschuwingen: string[] = [];
  let target: SheetTarget | undefined;
  let doel: TabGrid | undefined;
  for (const kandidaat of [args.target, ...(args.target.alternatieven ?? [])]) {
    doel = tabs.find((t) => tabKey(t.title) === kandidaat.tabKey);
    if (doel) {
      target = { ...kandidaat, datum: args.target.datum, layout: layoutForTab(doel.title) };
      if (target.layout !== 'maand') delete target.week;
      if (kandidaat !== args.target) waarschuwingen.push(`Tab "${args.target.tab}" bestaat niet; klus in "${doel.title}" gezet.`);
      break;
    }
  }
  if (!doel || !target) {
    return {
      actie: 'tab ontbreekt',
      requests: [],
      waarschuwingen: [`Tab "${args.target.tab}" bestaat niet in de planning. Maak de maandtab aan; de klus wordt bij de volgende wijziging alsnog gezet.`],
    };
  }
  let rows = args.rowsByLayout?.[target.layout] ?? args.rows;
  if (!args.rowsByLayout?.[target.layout] && target.layout !== args.target.layout) {
    waarschuwingen.push(`"${doel.title}" heeft een andere kolomindeling; controleer de kolommen van deze klus.`);
  }
  rows = rows.map((r) => ({ ...r }));

  // Zelfde tab en zelfde blok (of een tab zonder blokken, zoals "Geen datum"):
  // niet verhuizen, alleen de dag en de notitie bijwerken.
  // "Zelfde blok" = tussen de oude klus en de plek waar hij nu zou komen staat geen label.
  if (gevonden && gevonden.tab.sheetId === doel.sheetId) {
    const p = plek(doel.grid, target);
    const [van, tot] = p.at > gevonden.start ? [gevonden.start + 1, p.at] : [p.at, gevonden.start];
    let label = false;
    for (let r = van; r < tot; r++) if (BLOCK_RE.test(cellText(doel.grid[r]?.[0]))) label = true;
    if (!label) return { ...dagBijwerken(gevonden, target, offerteNaam), blok: p.naam };
  }

  let herkomst: string | undefined;
  if (gevonden) {
    const bronLayout = layoutForTab(gevonden.tab.title);
    const bron = SHEET_COLUMNS[bronLayout];
    const bronOpm = [bron.opm, ...(bronLayout === 'oud' ? ['C'] : [])];
    const opm = gevonden.tab.grid
      .slice(gevonden.start, gevonden.start + gevonden.count)
      .flatMap((row) => bronOpm.map((l) => cellText(row?.[col(l)])))
      .filter((v) => v && v !== START_TEKST)
      .join(' | ');
    if (opm && rows[0]) rows[0][SHEET_COLUMNS[target.layout].opm] = opm;
    const bronBlok = blokVanRij(gevonden.tab.grid, gevonden.start);
    const bronBlokNaam = bronBlok != null ? cellText(gevonden.tab.grid[bronBlok]?.[0]).split('|')[0].trim() : '';
    herkomst = `Verplaatst van ${gevonden.tab.title}${bronBlokNaam ? `, ${bronBlokNaam}` : ''}`;
  }

  // De hele rij gaat mee (Jan, 2026-12-16): wat de planner in de dagkolommen,
  // K of de opmaak zette, blijft bij de klus. Alleen bij maand → maand, want
  // dan staan de kolommen op dezelfde plek. Wat er op de oude startdag stond
  // ("Starten Gleddis en Endri") komt op de nieuwe startdag.
  const heleRij = !!gevonden && layoutForTab(gevonden.tab.title) === 'maand' && target.layout === 'maand';
  let oudeStartDag: string | undefined;
  let oudeStartTekst = '';
  if (gevonden && heleRij) {
    const oud = datumUitNotitie(gevonden.note);
    oudeStartDag = oud && oud !== 'geen' ? DAG_KOLOMMEN[weekVan(oud)?.dagIndex ?? 9] : undefined;
    oudeStartTekst = oudeStartDag ? cellText(gevonden.tab.grid[gevonden.start]?.[col(oudeStartDag)]) : '';
    if (target.dag && oudeStartTekst && rows[0] && rows[0][target.dag] == null) rows[0][target.dag] = oudeStartTekst;
  }

  const zelfdeTab = gevonden?.tab.sheetId === doel.sheetId;
  const ins = placeRows({
    grid: doel.grid,
    sheetId: doel.sheetId,
    target,
    rows,
    quotationId,
    offerteNaam,
    dealId,
    herkomst,
    verplaatsing: zelfdeTab,
  });
  if (ins.alAanwezig) {
    // Komt alleen voor als de notitie wel in de tab staat maar findJob hem niet als klus zag.
    return { actie: 'al goed', tab: doel.title, rij: ins.rij, requests: [], waarschuwingen: ins.waarschuwingen };
  }
  const requests = [...ins.requests];
  if (gevonden && heleRij) {
    const at = ins.rij - 1;
    const n = Math.min(gevonden.count, rows.length);
    // Ingevoegd boven de oude klus in dezelfde tab: die staat dan n rijen lager.
    const bron = gevonden.start + (zelfdeTab && at <= gevonden.start ? rows.length : 0);
    const extra: unknown[] = [
      {
        copyPaste: {
          source: { sheetId: gevonden.tab.sheetId, startRowIndex: bron, endRowIndex: bron + n },
          destination: { sheetId: doel.sheetId, startRowIndex: at, endRowIndex: at + n },
          pasteType: 'PASTE_NORMAL',
        },
      },
    ];
    // De oude startdag leeg, als die tekst naar de nieuwe startdag ging.
    if (oudeStartDag && oudeStartTekst && target.dag && target.dag !== oudeStartDag) {
      extra.push({
        updateCells: { start: { sheetId: doel.sheetId, rowIndex: at, columnIndex: col(oudeStartDag) }, rows: [{ values: [{}] }], fields: 'userEnteredValue' },
      });
    }
    // Na invoegen + wit maken (de eerste twee), vóór de cellen uit Teamleader: die winnen.
    requests.splice(2, 0, ...extra);
  }
  if (gevonden) {
    // Rijen die boven de oude klus in dezelfde tab zijn ingevoegd, schuiven hem omlaag.
    const shift = zelfdeTab && ins.rij - 1 <= gevonden.start ? rows.length : 0;
    requests.push({
      deleteDimension: {
        range: {
          sheetId: gevonden.tab.sheetId,
          dimension: 'ROWS',
          startIndex: gevonden.start + shift,
          endIndex: gevonden.start + gevonden.count + shift,
        },
      },
    });
  }
  // Het rijnummer na het verwijderen (stond de oude klus erboven, dan schuift de nieuwe op).
  const rij = zelfdeTab && gevonden && gevonden.start < ins.rij - 1 ? ins.rij - gevonden.count : ins.rij;
  return {
    actie: gevonden ? 'verplaatst' : 'nieuw',
    tab: doel.title,
    rij,
    blok: ins.blok,
    ...(gevonden ? { van: gevonden.tab.title } : {}),
    requests,
    waarschuwingen: [...waarschuwingen, ...ins.waarschuwingen],
  };
}

/** Deal verloren: de rijen van de klus weg, en in de mail wat er stond. */
function verwijderen(gevonden: FoundJob | null): JobResult {
  if (!gevonden) return { actie: 'niet gevonden', requests: [], waarschuwingen: [] };
  const { tab, start, count } = gevonden;
  const c = SHEET_COLUMNS[layoutForTab(tab.title)];
  const blok = blokVanRij(tab.grid, start);
  const blokNaam = blok != null ? cellText(tab.grid[blok]?.[0]).split('|')[0].trim() : '';
  const rijen = tab.grid
    .slice(start, start + count)
    .map((row) => [c.naam, c.plaats, c.m2, c.vloer, c.opm].map((l) => cellText(row?.[col(l)])).filter(Boolean).join(' · '))
    .filter(Boolean);
  return {
    actie: 'verwijderd',
    tab: tab.title,
    rij: start + 1,
    ...(blokNaam ? { blok: blokNaam } : {}),
    requests: [
      { deleteDimension: { range: { sheetId: tab.sheetId, dimension: 'ROWS', startIndex: start, endIndex: start + count } } },
    ],
    waarschuwingen: [
      `Deal verloren: klus weggehaald uit "${tab.title}"${blokNaam ? `, ${blokNaam}` : ''}, rij ${start + 1}. Er stond: ${rijen.join(' / ')}. Terugzetten kan via Bestand → Versiegeschiedenis.`,
    ],
  };
}

/**
 * Nieuwe datum in dezelfde week: "Starten" verhuist van de oude naar de nieuwe
 * dagkolom en de notitie krijgt de nieuwe datum. Heeft de planner de oude
 * dagcel al aangepast ("Starten Gleddis en Endri"), dan blijft die staan; een
 * gevulde nieuwe dagcel wordt nooit overschreven.
 */
function dagBijwerken(gevonden: FoundJob, target: SheetTarget, offerteNaam: string): JobResult {
  const { tab, start } = gevonden;
  const c = SHEET_COLUMNS[layoutForTab(tab.title)];
  const row = tab.grid[start] ?? [];
  const requests: unknown[] = [];
  const cell = (letter: string, value: GridCell, fields: string) =>
    requests.push({
      updateCells: { start: { sheetId: tab.sheetId, rowIndex: start, columnIndex: col(letter) }, rows: [{ values: [value] }], fields },
    });

  const oud = datumUitNotitie(gevonden.note);
  const oudeDag = oud && oud !== 'geen' ? DAG_KOLOMMEN[weekVan(oud)?.dagIndex ?? 9] : undefined;
  const nieuweDag = target.layout === 'maand' ? target.dag ?? undefined : undefined;
  if (oudeDag && oudeDag !== nieuweDag && cellText(row[col(oudeDag)]) === START_TEKST) cell(oudeDag, {}, 'userEnteredValue');
  if (nieuweDag && cellText(row[col(nieuweDag)]) === '') cell(nieuweDag, { userEnteredValue: { stringValue: START_TEKST } }, 'userEnteredValue');

  const regel = `datum:${target.datum || 'geen'}`;
  const note = /(?:^|\n)datum:\S+/.test(gevonden.note)
    ? gevonden.note.replace(/(^|\n)datum:\S+/, `$1${regel}`)
    : `${gevonden.note || `Automatisch uit Teamleader (n8n): ${offerteNaam}`}\n${regel}`;
  cell(c.naam, { note }, 'note');
  return { actie: 'dag aangepast', tab: tab.title, rij: start + 1, requests, waarschuwingen: [] };
}
