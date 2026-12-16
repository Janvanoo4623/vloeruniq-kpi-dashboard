// Planning-Sheet: offerteregels → de rijen die Jan in "Planning '26" overtypt.
// Elk voorbeeld is een echte offerte, met daarnaast wat Jan zelf in de Sheet
// typte (export 2026-11-19). Zie docs/PLANNING-SHEET.md.
//   npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFloorLine, laborRuleOf } from '../lib/teamleader/matching';
import { planningJob, planningTarget, sheetRows, linesFromQuotation, placeRows, placeJob, findJob, layoutForTab, tabKey, weekVan, type GridCell, type SheetTarget, type TabGrid } from '../lib/planning-sheet';

const regel = (description: string, quantity: number, amount: number) => ({ description, quantity, amount });

test('planning: zelfde vloer per verdieping blijft twee rijen, plint van €0 komt in M (Somhorst, offerte 1104)', () => {
  // Jan: 46 [BG] P530 Warm Beige ; 46 [1e] P530 Warm Beige | M: 90x12 RAL9010
  const job = planningJob({
    naam: 'Koen Somhorst',
    plaats: 'Haaksbergen',
    lines: [
      regel('PVC Stroken P530 Warm Beige | Incl. 10% snijverlies | Incl. egaliseren, lijmen en leggen', 46, 2242.97),
      regel('PVC Stroken P530 Warm Beige | Incl. 10% snijverlies | Incl. egaliseren, lijmen en leggen', 46, 2242.97),
      regel('MDF Plint 90x12 gelakt wit RAL9010 | Incl. zaagverlies | Incl. montage | Prijs per m1', 0, 0),
      regel('Regiokorting', 1, -353.72),
    ],
  });
  assert.deepEqual(job.floors, [
    { m2: 46, k: '', vloer: 'PVC Stroken P530 Warm Beige' },
    { m2: 46, k: '', vloer: 'PVC Stroken P530 Warm Beige' },
  ]);
  assert.equal(job.plintTrapMat, 'MDF Plint 90x12 gelakt wit RAL9010');
});

test('planning: plint met aantal plus dezelfde plint met €0 telt één keer (Evcimen)', () => {
  const job = planningJob({
    naam: 'Gul Evcimen',
    plaats: 'Bathmen',
    lines: [
      regel('PVC Visgraat VT Wonen Herringbone Warm Naturel | Incl. 10% snijverlies | Incl. egaliseren,lijmen en leggen', 102, 5647.93),
      regel('Sleuven dichtzetten (tbv vloerverwarming)', 148, 0),
      regel('MDF Plint 90x15  wit Ral 9010 | incl. zaagverlies | incl. montage', 83.3, 1511.1),
      regel('MDF Plint 90x15  wit Ral 9010 | incl. zaagverlies | incl. montage', 0, 0),
    ],
  });
  assert.equal(job.plintTrapMat, '83,3m1 MDF Plint 90x15 wit Ral 9010');
  assert.deepEqual(job.overigWerk, ['148 × Sleuven dichtzetten (tbv vloerverwarming)']);
});

test('planning: trap, plinten en mat in M; tapijttrap is geen vloer (Ripperda, offerte 1182)', () => {
  // Jan: Plint 90x12RAL9010 34m1 | Traprenovatie tapijt touch of cashmere 72 | plint 70x12 24m1 | Entreematten
  const job = planningJob({
    naam: 'J Ripperda',
    plaats: 'Wesepe',
    lines: [
      regel('PVC Visgraat Herringbone VT Wonen Warm Natural | Incl. 10% snijverlies | Incl. egaliseren,lijmen en leggen', 77, 4263.64),
      regel('Traprenovatie tapijt Touch of Cashmere 72 | incl. tapijt | Excl zijkanten trap bekleden', 1, 991.74),
      regel('MDF Plint 90x12 gelakt wit RAL9010 | Incl. zaagverlies | Incl. montage | Prijs per m1', 34, 560.58),
      regel('Entreemat Castell Classic | 85,- per m2 | Prijs op nacalculatie', 0, 0),
    ],
  });
  assert.equal(job.floors.length, 1);
  assert.equal(
    job.plintTrapMat,
    'Traprenovatie tapijt Touch of Cashmere 72 | 34m1 MDF Plint 90x12 gelakt wit RAL9010 | Entreemat Castell Classic',
  );
  assert.deepEqual(job.parts.map((p) => p.kind), ['trap', 'plint', 'mat']);
});

test('planning: vloer zonder legservice gaat naar K, niet naar J (telt niet mee in het maandtotaal)', () => {
  const job = planningJob({
    naam: 'X',
    plaats: 'Y',
    lines: [regel('Klik PVC P440 Natural Oak | Alleen leveren', 50, 1500)],
  });
  assert.deepEqual(job.floors, [{ m2: null, k: '50', vloer: 'Klik PVC P440 Natural Oak' }]);
});

test('planning: plaats in de Sheet volgt de datum uitvoering (maandtab van de week, weekblok, dagkolom)', () => {
  const dec = planningTarget('2026-12-08'); // dinsdag week 50
  assert.equal(dec.tab, "Dec '26");
  assert.equal(dec.block, 'Overig');
  assert.equal(dec.layout, 'maand');
  assert.equal(dec.week, 50);
  assert.equal(dec.dag, 'B');
  assert.equal(dec.datum, '2026-12-08');
  assert.deepEqual(dec.alternatieven?.map((a) => a.tab), ['Geen datum']);
  // Week 49 begint op 30 november maar staat bij Jan in december (de maand van de donderdag).
  assert.equal(planningTarget('2026-11-30').tab, "Dec '26");
  assert.equal(planningTarget('2026-09-28').tab, "Okt '26");
  assert.equal(planningTarget('2026-12-12').dag, null); // zaterdag: wel de week, geen dagkolom
  // 2027: eerst de maandtab, anders de tab "2027" (oude indeling, onder Overig).
  const jan27 = planningTarget('2027-01-05');
  assert.equal(jan27.tab, "Jan '27");
  assert.equal(jan27.week, 1);
  assert.deepEqual(jan27.alternatieven?.map((a) => [a.tab, a.layout, a.block]), [['2027', 'oud', 'Overig'], ['Geen datum', 'geenDatum', null]]);
  assert.deepEqual(planningTarget(''), { tab: 'Geen datum', tabKey: 'geendatum', block: null, layout: 'geenDatum', datum: null });
  assert.equal(planningTarget(null).tab, 'Geen datum');
  // De echte tab heet "Okt' 26" (apostrof verkeerd): de sleutel vindt hem toch.
  assert.equal(tabKey("Okt' 26"), planningTarget('2026-10-05').tabKey);
});

test('planning: ISO-week en maand van de donderdag', () => {
  assert.deepEqual(weekVan('2026-11-30'), { jaar: 2026, maand: 12, week: 49, dagIndex: 0 });
  assert.deepEqual(weekVan('2026-12-31'), { jaar: 2026, maand: 12, week: 53, dagIndex: 3 });
  assert.deepEqual(weekVan('2027-01-04'), { jaar: 2027, maand: 1, week: 1, dagIndex: 0 });
  assert.deepEqual(weekVan('2027-01-01'), { jaar: 2026, maand: 12, week: 53, dagIndex: 4 });
  assert.equal(weekVan('geen datum'), null);
});

// Een maandtab in het klein: kop, week, Overig met één klus, totaal.
const t = (v: string) => ({ formattedValue: v, userEnteredValue: { stringValue: v } });
const grid = (sumTot: number) => {
  const g: GridCell[][] = [];
  g[0] = [t(''), t('Di'), t('Wo'), t('Do'), t('Vrij'), t('Opmerkingen'), t('Naam')];
  g[1] = [t('Week 45')];
  g[2] = [{}, {}, {}, {}, {}, {}, t('Wilbers'), {}, {}, { formattedValue: '83', userEnteredValue: { numberValue: 83 } }];
  g[3] = [t('Afspraken')];
  g[4] = [t('Overig')];
  g[5] = [{}, {}, {}, {}, {}, {}, t('Agema')];
  g[6] = [];
  g[7] = [];
  g[8] = [{}, {}, {}, {}, {}, {}, {}, {}, {}, { userEnteredValue: { formulaValue: `=SUM(J3:J${sumTot})` } }];
  return g;
};
// Zonder week: het Overig-blok (zoals een klus waarvan de week nog geen blok heeft).
const doel: SheetTarget = { tab: "Nov '26", tabKey: 'nov26', block: 'Overig', layout: 'maand' };
const rijen: Record<string, string | number>[] = [{ G: 'Nieuw', J: 50, L: 'P420' }, { J: 20, L: 'P420' }];

test('planning: nieuwe klus komt onder de laatste klus in Overig, als ingevoegde rijen', () => {
  const r = placeRows({ grid: grid(8), sheetId: 7, target: doel, rows: rijen, quotationId: 'q1', offerteNaam: 'Offerte 1' });
  assert.equal(r.alAanwezig, false);
  assert.equal(r.rij, 7); // onder Agema (rij 6)
  assert.deepEqual((r.requests[0] as any).insertDimension.range, { sheetId: 7, dimension: 'ROWS', startIndex: 6, endIndex: 8 });
  assert.equal((r.requests[0] as any).insertDimension.inheritFromBefore, true); // onder Agema, niet onder het label
  const naam = r.requests.find((q: any) => q.updateCells?.start.columnIndex === 6) as any;
  assert.match(naam.updateCells.rows[0].values[0].note, /teamleader:q1/);
  assert.deepEqual(r.waarschuwingen, []);
});

test('planning: totaal stopt vóór de vrije plek → toch binnen het SUM-bereik (zoals in augustus)', () => {
  const r = placeRows({ grid: grid(6), sheetId: 7, target: doel, rows: rijen, quotationId: 'q1', offerteNaam: 'Offerte 1' });
  assert.equal(r.rij, 6); // SUM loopt t/m rij 6: invoegen op 6 schuift de grens mee
  assert.equal(r.waarschuwingen.length, 1);
});

test('planning: direct onder het bloklabel neemt de rij de opmaak van ónder over', () => {
  const g = grid(8);
  g[5] = [];
  const r = placeRows({ grid: g, sheetId: 7, target: doel, rows: rijen, quotationId: 'q2', offerteNaam: 'Offerte 2' });
  assert.equal(r.rij, 6);
  assert.equal((r.requests[0] as any).insertDimension.inheritFromBefore, false);
});

test('planning: dezelfde offerte nooit twee keer', () => {
  const g = grid(8);
  g[5][6] = { ...t('Agema'), note: 'Automatisch uit Teamleader (n8n): Offerte 9\nteamleader:q1' };
  const r = placeRows({ grid: g, sheetId: 7, target: doel, rows: rijen, quotationId: 'q1', offerteNaam: 'Offerte 1' });
  assert.equal(r.alAanwezig, true);
  assert.equal(r.rij, 6);
  assert.deepEqual(r.requests, []);
});

test('planning: cellen per indeling — eerste rij met klantgegevens, vervolgrij alleen vloer', () => {
  const job = planningJob({
    naam: 'Markerink',
    plaats: 'Gelselaar',
    lines: linesFromQuotation({
      grouped_lines: [
        {
          line_items: [
            { description: 'PVC Tegels P360 Grey | Incl. 6% snijverlies | Incl. egaliseren, lijmen en leggen', quantity: 53, total: { tax_exclusive: { amount: 2715.7 } } },
            { description: 'PVC Tegels P360 Grey | Incl. 6% snijverlies | Incl. egaliseren, lijmen en leggen', quantity: 32, total: { tax_exclusive: { amount: 1639.67 } } },
            { description: 'Traprenovatie PVC dichte trap P360 Grey | Incl. montage | Prijs per trede', quantity: 13, total: { tax_exclusive: { amount: 1235.54 } } },
            { description: 'MDF Plint 90x12 gelakt zwart RAL9005 | Incl. zaagverlies | Incl. montage', quantity: 0, total: { tax_exclusive: { amount: 0 } } },
          ],
        },
      ],
    }),
  });
  assert.deepEqual(sheetRows(job, '0652427326', 'maand'), [
    {
      G: 'Markerink',
      H: 'Tel: 0652427326',
      I: 'Gelselaar',
      J: 53,
      L: 'PVC Tegels P360 Grey',
      M: 'Traprenovatie PVC dichte trap P360 Grey (13 treden) | MDF Plint 90x12 gelakt zwart RAL9005',
    },
    { J: 32, L: 'PVC Tegels P360 Grey' },
  ]);
  // Tab 2027 (oude indeling): plint en trap in eigen kolommen.
  const oud = sheetRows(job, '', 'oud')[0];
  assert.equal(oud.K, 'Traprenovatie PVC dichte trap P360 Grey (13 treden)');
  assert.equal(oud.J, 'MDF Plint 90x12 gelakt zwart RAL9005');
  assert.equal(oud.E, undefined);
});

// ── Verplaatsen bij een gewijzigde datum uitvoering ──────────────────────

/** Nov met een klus die n8n schreef (2 rijen) + opmerking; Dec leeg onder Overig. */
const tabs = (): TabGrid[] => {
  const nov = grid(8);
  nov[5] = [{}, {}, {}, {}, {}, t('eerst egaliseren'), { ...t('Zonnebelt'), note: 'Automatisch uit Teamleader (n8n): Offerte 1151\nteamleader:q1\ndeal:d1\nrijen:2' }];
  nov[6] = [{}, {}, {}, {}, {}, {}, {}, {}, {}, { formattedValue: '20', userEnteredValue: { numberValue: 20 } }];
  nov[7] = [{}, {}, {}, {}, {}, {}, t('Agema')]; // een andere klus direct eronder
  const dec = grid(8);
  dec[5] = [];
  return [
    { sheetId: 11, title: "Nov '26", grid: nov },
    { sheetId: 12, title: "Dec '26", grid: dec },
  ];
};
const zonnebelt: Record<string, string | number>[] = [{ G: 'Zonnebelt', J: 48.5, L: 'Visgraat' }, { J: 20, L: 'Stroken' }];

test('planning: klus wordt gevonden op de notitie, met precies zijn eigen rijen', () => {
  const f = findJob(tabs(), 'q1');
  assert.equal(f?.tab.title, "Nov '26");
  assert.equal(f?.start, 5);
  assert.equal(f?.count, 2); // Agema eronder hoort er niet bij
  assert.equal(findJob(tabs(), 'onbekend', 'd1')?.start, 5); // ook via de deal
  assert.equal(findJob(tabs(), 'onbekend'), null);
});

test('planning: datum naar december → nieuwe rijen in Dec onder Overig, oude rijen in Nov weg, opmerking mee', () => {
  const r = placeJob({ tabs: tabs(), target: planningTarget('2026-12-07'), rows: zonnebelt, quotationId: 'q1', dealId: 'd1', offerteNaam: 'Offerte 1151', mode: 'wijziging' });
  assert.equal(r.actie, 'verplaatst');
  assert.equal(r.van, "Nov '26");
  assert.equal(r.tab, "Dec '26");
  const ins = r.requests[0] as any;
  assert.equal(ins.insertDimension.range.sheetId, 12);
  const del = r.requests.at(-1) as any;
  assert.deepEqual(del.deleteDimension.range, { sheetId: 11, dimension: 'ROWS', startIndex: 5, endIndex: 7 });
  const opm = r.requests.find((q: any) => q.updateCells?.start.columnIndex === 5) as any;
  assert.equal(opm.updateCells.rows[0].values[0].userEnteredValue.stringValue, 'eerst egaliseren');
  const naam = r.requests.find((q: any) => q.updateCells?.start.columnIndex === 6) as any;
  assert.match(naam.updateCells.rows[0].values[0].note, /Verplaatst van Nov '26/);
  assert.match(naam.updateCells.rows[0].values[0].note, /rijen:2/);
});

test('planning: zelfde datum → niets, ook als de planner de rij verschoof; Jans eigen klus → niets', () => {
  const ts = tabs();
  ts[0].grid[5][6] = { ...t('Zonnebelt'), note: 'Automatisch uit Teamleader (n8n): Offerte 1151\nteamleader:q1\ndeal:d1\nrijen:2\ndatum:2026-12-08' };
  // De klus staat (met de hand) in november, Teamleader zegt nog steeds 8 december: blijven staan.
  const zelfde = placeJob({ tabs: ts, target: planningTarget('2026-12-08'), rows: zonnebelt, quotationId: 'q1', offerteNaam: 'x', mode: 'wijziging' });
  assert.equal(zelfde.actie, 'al goed');
  assert.deepEqual(zelfde.requests, []);
  const handwerk = placeJob({ tabs: tabs(), target: planningTarget('2026-12-07'), rows: zonnebelt, quotationId: 'jan-typte-dit', offerteNaam: 'x', mode: 'wijziging' });
  assert.equal(handwerk.actie, 'niet gevonden');
  const geen = placeJob({ tabs: tabs(), target: planningTarget(null), rows: zonnebelt, quotationId: 'q1', offerteNaam: 'x', mode: 'wijziging' });
  assert.equal(geen.actie, 'tab ontbreekt'); // in deze test bestaat "Geen datum" niet
  assert.deepEqual(geen.requests, []);
});

// ── Weekblokken en dagkolommen (besluit 2026-12-07) ──────────────────────

/** Dec '26 zoals bij Jan: Week 49, Afspraken, Week 50 met een klus van n8n, Week 51 op de klusrij zelf, Overig, totaal. */
const decTab = (note = 'Automatisch uit Teamleader (n8n): Offerte 1151\nteamleader:q1\ndeal:d1\nrijen:1\ndatum:2026-12-08'): TabGrid => {
  const g: GridCell[][] = [];
  g[0] = [t(''), t('Di'), t('Wo'), t('Do'), t('Vrij'), t('Opmerkingen'), t('Naam')];
  g[1] = [t('Week 49')];
  g[2] = [{}, {}, {}, {}, {}, {}, t('Karayilan'), {}, {}, { formattedValue: '44', userEnteredValue: { numberValue: 44 } }];
  g[3] = [t('Afspraken')];
  g[4] = [t('Week 50')];
  g[5] = [{}, t('Starten'), {}, {}, {}, t('let op trap'), { ...t('Zonnebelt'), note }, {}, {}, { formattedValue: '44', userEnteredValue: { numberValue: 44 } }];
  g[6] = [{}, {}, {}, {}, {}, {}, t('Brown')];
  g[7] = [t('Afspraken')];
  g[8] = [t('Week 51'), {}, {}, {}, {}, {}, t('Lotte')];
  g[9] = [{}, {}, {}, {}, {}, {}, t('Evcimen')];
  g[10] = [t('Afspraken')];
  g[11] = [t('Overig')];
  g[12] = [];
  g[13] = [{}, {}, {}, {}, {}, {}, {}, {}, {}, { userEnteredValue: { formulaValue: '=SUM(J2:J13)' } }];
  return { sheetId: 12, title: "Dec '26", grid: g };
};
const cel = (reqs: unknown[], kolom: string, rij?: number) =>
  reqs.find((q: any) => q.updateCells?.start.columnIndex === kolom.charCodeAt(0) - 65 && (rij == null || q.updateCells.start.rowIndex === rij)) as any;

test('planning: nieuwe klus komt onder zijn week, met "Starten" in de dagkolom en de datum in de notitie', () => {
  const r = placeJob({ tabs: [decTab()], target: planningTarget('2026-12-17'), rows: [{ G: 'Nieuw', J: 50 }], quotationId: 'q9', offerteNaam: 'Offerte 9', mode: 'nieuw' });
  assert.equal(r.actie, 'nieuw');
  assert.equal(r.blok, 'Week 51');
  assert.equal(r.rij, 11); // onder Evcimen (rij 10), vóór Afspraken
  assert.equal(cel(r.requests, 'D').updateCells.rows[0].values[0].userEnteredValue.stringValue, 'Starten'); // donderdag
  assert.match(cel(r.requests, 'G').updateCells.rows[0].values[0].note, /datum:2026-12-17/);
  assert.deepEqual(r.waarschuwingen, []);
});

test('planning: week zonder eigen blok → het blok ervoor (week 52 onder Week 51, zoals Jan doet)', () => {
  const r = placeJob({ tabs: [decTab()], target: planningTarget('2026-12-21'), rows: [{ G: 'Nieuw' }], quotationId: 'q9', offerteNaam: 'x', mode: 'nieuw' });
  assert.equal(r.blok, 'Week 51');
  assert.deepEqual(r.waarschuwingen, []);
  // Twee weken of meer verder: wel een melding.
  const ver = placeJob({ tabs: [decTab()], target: planningTarget('2026-12-29'), rows: [{ G: 'Nieuw' }], quotationId: 'q9', offerteNaam: 'x', mode: 'nieuw' });
  assert.equal(ver.blok, 'Week 51');
  assert.equal(ver.waarschuwingen.length, 1);
});

test('planning: week zonder eigen kop staat bij Jan ná de Afspraken van de week ervoor (Nov: week 47 onder Week 46)', () => {
  const g: GridCell[][] = [];
  g[0] = [t('')];
  g[1] = [t('Week 46')];
  g[2] = [{}, {}, {}, {}, {}, {}, t('Bos')];
  g[3] = [t('Afspraken'), t('kijken')];
  g[4] = [];
  g[5] = [{}, {}, {}, {}, {}, {}, t('Jansen Eupe')];
  g[6] = [{}, {}, {}, {}, {}, {}, t('Donker')];
  g[7] = [t('Afspraken')];
  g[8] = [t('Week 48')];
  g[9] = [{}, {}, {}, {}, {}, {}, { ...t('Zwerink'), note: 'teamleader:q1\nrijen:1\ndatum:2026-11-24' }];
  g[10] = [t('Afspraken')];
  const nov: TabGrid = { sheetId: 11, title: "Nov '26", grid: g };
  const w46 = placeJob({ tabs: [nov], target: planningTarget('2026-11-11'), rows: [{ G: 'A' }], quotationId: 'q9', offerteNaam: 'x', mode: 'nieuw' });
  assert.equal(w46.rij, 4); // onder Bos, vóór de eerste Afspraken
  const w47 = placeJob({ tabs: [nov], target: planningTarget('2026-11-18'), rows: [{ G: 'A' }], quotationId: 'q9', offerteNaam: 'x', mode: 'nieuw' });
  assert.equal(w47.rij, 8); // onder Donker, vóór de tweede Afspraken
  assert.equal(w47.blok, 'Week 46');
  // Zwerink van week 48 naar week 47: verhuist naar het week-47-deel, herkomst "Week 48".
  const terug = placeJob({ tabs: [nov], target: planningTarget('2026-11-19'), rows: [{ G: 'Zwerink' }], quotationId: 'q1', offerteNaam: 'x', mode: 'wijziging' });
  assert.equal(terug.actie, 'verplaatst');
  assert.equal(terug.rij, 8);
  assert.match(cel(terug.requests, 'G').updateCells.rows[0].values[0].note, /Verplaatst van Nov '26, Week 48/);
});

test('planning: andere dag in dezelfde week → alleen "Starten" verhuist en de notitie krijgt de nieuwe datum', () => {
  const r = placeJob({ tabs: [decTab()], target: planningTarget('2026-12-10'), rows: zonnebelt, quotationId: 'q1', offerteNaam: 'x', mode: 'wijziging' });
  assert.equal(r.actie, 'dag aangepast');
  assert.equal(r.rij, 6);
  assert.deepEqual(cel(r.requests, 'B', 5).updateCells.rows[0].values[0], {}); // dinsdag leeg
  assert.equal(cel(r.requests, 'D', 5).updateCells.rows[0].values[0].userEnteredValue.stringValue, 'Starten');
  assert.match(cel(r.requests, 'G', 5).updateCells.rows[0].values[0].note, /\ndatum:2026-12-10$/);
  assert.equal(r.requests.some((q: any) => q.insertDimension || q.deleteDimension), false);
  // Heeft de planner de dag al ingevuld, dan blijft die staan.
  const tab = decTab();
  tab.grid[5][1] = t('Starten Gleddis en Endri');
  const r2 = placeJob({ tabs: [tab], target: planningTarget('2026-12-10'), rows: zonnebelt, quotationId: 'q1', offerteNaam: 'x', mode: 'wijziging' });
  assert.equal(cel(r2.requests, 'B', 5), undefined);
});

test('planning: andere week in dezelfde tab → verhuizen; het verwijderen houdt rekening met de ingevoegde rijen', () => {
  // Naar week 51 (onder de oude plek): eerst invoegen op rij 11, dan rij 6 weg; de klus eindigt op rij 10.
  const later = placeJob({ tabs: [decTab()], target: planningTarget('2026-12-16'), rows: zonnebelt, quotationId: 'q1', offerteNaam: 'x', mode: 'wijziging' });
  assert.equal(later.actie, 'verplaatst');
  assert.equal(later.blok, 'Week 51');
  assert.equal((later.requests[0] as any).insertDimension.range.startIndex, 10);
  assert.deepEqual((later.requests.at(-1) as any).deleteDimension.range, { sheetId: 12, dimension: 'ROWS', startIndex: 5, endIndex: 6 });
  assert.equal(later.rij, 10);
  assert.equal(cel(later.requests, 'F').updateCells.rows[0].values[0].userEnteredValue.stringValue, 'let op trap');
  assert.match(cel(later.requests, 'G').updateCells.rows[0].values[0].note, /Verplaatst van Dec '26, Week 50/);
  // Naar week 49 (boven de oude plek): 2 rijen ingevoegd op rij 4, dus de oude klus staat dan op rij 8.
  const eerder = placeJob({ tabs: [decTab()], target: planningTarget('2026-12-01'), rows: zonnebelt, quotationId: 'q1', offerteNaam: 'x', mode: 'wijziging' });
  assert.equal((eerder.requests[0] as any).insertDimension.range.startIndex, 3);
  assert.deepEqual((eerder.requests.at(-1) as any).deleteDimension.range, { sheetId: 12, dimension: 'ROWS', startIndex: 7, endIndex: 8 });
  assert.equal(eerder.rij, 4);
  assert.equal(cel(eerder.requests, 'B').updateCells.rows[0].values[0].userEnteredValue.stringValue, 'Starten');
});

test('planning: oude notitie zonder datum → de eerstvolgende wijziging zet hem goed', () => {
  const tab = decTab('Automatisch uit Teamleader (n8n): Offerte 1151\nteamleader:q1\nrijen:1');
  const r = placeJob({ tabs: [tab], target: planningTarget('2026-12-08'), rows: zonnebelt, quotationId: 'q1', offerteNaam: 'x', mode: 'wijziging' });
  assert.equal(r.actie, 'dag aangepast');
  assert.match(cel(r.requests, 'G', 5).updateCells.rows[0].values[0].note, /rijen:1\ndatum:2026-12-08$/);
});

test('planning: 2027 zonder maandtab → tab "2027" met de rijen van de oude indeling, en een melding', () => {
  const t2027: TabGrid = { sheetId: 30, title: '2027', grid: [[t('Planning')], [t('Overig')], []] };
  const r = placeJob({
    tabs: [decTab(), t2027],
    target: planningTarget('2027-02-03'),
    rows: [{ G: 'Nieuw', J: 50 }],
    rowsByLayout: { oud: [{ D: 'Nieuw', G: 50 }] },
    quotationId: 'q9',
    offerteNaam: 'x',
    mode: 'nieuw',
  });
  assert.equal(r.tab, '2027');
  assert.equal(cel(r.requests, 'D').updateCells.rows[0].values[0].userEnteredValue.stringValue, 'Nieuw');
  assert.equal(cel(r.requests, 'A'), undefined); // kolom A is daar vrije tekst, geen dag
  assert.match(r.waarschuwingen.join(' '), /Tab "Feb '27" bestaat niet/);
});

test('planning: kolomindeling volgt de tabnaam', () => {
  assert.equal(layoutForTab("Okt' 26"), 'maand');
  assert.equal(layoutForTab("Jun '26"), 'oud');
  assert.equal(layoutForTab('2027'), 'oud');
  assert.equal(layoutForTab('Geen datum'), 'geenDatum');
  assert.equal(layoutForTab("Jan '27"), 'maand');
});

// ── Vloerherkenning (gedeeld met de sync) ───────────────────────────────

test('vloer: "Click PVC" zonder P-nummer is een vloer; "Zelf leggen" en "Exclusive installation" zijn zonder legservice', () => {
  assert.equal(isFloorLine('Click PVC Mist | Incl. 6% snijverlies'), true);
  assert.equal(isFloorLine('Click PVC Tegels VT Wonen Basic Natural | Incl. leggen click pvc'), true);
  assert.equal(laborRuleOf('Klik PVC | Kleur ntb | Zelf leggen'), 'excluded');
  assert.equal(laborRuleOf('Click PVC with integrated underlay | Exclusive installation click PVC'), 'excluded');
  // Ongewijzigd: gewoon "incl. leggen" blijft mét legservice.
  assert.equal(laborRuleOf('Klik PVC P440 | Incl. leggen'), 'included');
});

test('planning: deal verloren → rijen van n8n weg, met een mail wat er stond; niet gevonden → niets', () => {
  const tab = decTab();
  const start = tab.grid.findIndex((row) => (row ?? []).some((c) => c?.note?.includes('teamleader:q1')));
  const r = placeJob({ tabs: [tab], target: planningTarget(null), rows: [], dealId: 'd1', quotationId: 'q-andere', offerteNaam: 'x', mode: 'verloren' });
  assert.equal(r.actie, 'verwijderd');
  assert.equal(r.rij, start + 1);
  assert.deepEqual(r.requests, [
    { deleteDimension: { range: { sheetId: tab.sheetId, dimension: 'ROWS', startIndex: start, endIndex: start + 1 } } },
  ]);
  assert.match(r.waarschuwingen[0], /Deal verloren/);
  assert.match(r.waarschuwingen[0], /Week 50/);
  const niets = placeJob({ tabs: [decTab()], target: planningTarget(null), rows: [], quotationId: 'q9', dealId: 'd9', offerteNaam: 'x', mode: 'verloren' });
  assert.equal(niets.actie, 'niet gevonden');
  assert.equal(niets.requests.length, 0);
});

test('planning: verhuizen neemt de hele rij mee (opmaak, K, dagen); de tekst van de oude startdag gaat naar de nieuwe', () => {
  const tab = decTab();
  tab.grid[5][1] = t('Starten Gleddis en Endri'); // dinsdag 8 dec
  tab.grid[5][10] = t('alleen leveren');
  // Naar donderdag 17 dec (week 51): invoegen op rij 11, kopie van rij 6, dinsdag leeg, donderdag de ploeg.
  const r = placeJob({ tabs: [tab], target: planningTarget('2026-12-17'), rows: zonnebelt, quotationId: 'q1', offerteNaam: 'x', mode: 'wijziging' });
  assert.equal(r.actie, 'verplaatst');
  const kopie = r.requests.find((q: any) => q.copyPaste) as any;
  assert.deepEqual(kopie.copyPaste.source, { sheetId: 12, startRowIndex: 5, endRowIndex: 6 });
  assert.deepEqual(kopie.copyPaste.destination, { sheetId: 12, startRowIndex: 10, endRowIndex: 11 });
  // Kopie vóór de cellen uit Teamleader, en het verwijderen als laatste.
  const i = (f: (q: any) => boolean) => r.requests.findIndex(f);
  assert.ok(i((q) => q.copyPaste) < i((q) => q.updateCells?.start.columnIndex === 6));
  assert.ok(r.requests.at(-1) && (r.requests.at(-1) as any).deleteDimension);
  assert.deepEqual(cel(r.requests, 'B', 10).updateCells.rows[0].values[0], {});
  assert.equal(cel(r.requests, 'D', 10).updateCells.rows[0].values[0].userEnteredValue.stringValue, 'Starten Gleddis en Endri');
  // Naar een eerdere week (boven de oude plek): de bron schuift mee met de ingevoegde rijen.
  const eerder = placeJob({ tabs: [decTab()], target: planningTarget('2026-12-01'), rows: zonnebelt, quotationId: 'q1', offerteNaam: 'x', mode: 'wijziging' });
  const k2 = eerder.requests.find((q: any) => q.copyPaste) as any;
  assert.deepEqual(k2.copyPaste.source, { sheetId: 12, startRowIndex: 7, endRowIndex: 8 });
  assert.deepEqual(k2.copyPaste.destination, { sheetId: 12, startRowIndex: 3, endRowIndex: 4 });
});

test('planning: naar een tab met een andere indeling → geen kopie (kolommen staan elders)', () => {
  const jaar: TabGrid = { sheetId: 20, title: '2027', grid: grid(6) };
  const r = placeJob({ tabs: [decTab(), jaar], target: { ...planningTarget('2027-03-01'), tabKey: '2027', tab: '2027', layout: 'oud', block: null }, rows: zonnebelt, quotationId: 'q1', offerteNaam: 'x', mode: 'wijziging' });
  assert.equal(r.actie, 'verplaatst');
  assert.equal(r.requests.some((q: any) => q.copyPaste), false);
});
