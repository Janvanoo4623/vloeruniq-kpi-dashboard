import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maakWerkbon, werkbonHtml, werkbonRegel, werkbonWeekmap } from '../lib/werkbon';

const r = (description: string, quantity: number, amount = 100) => werkbonRegel({ description, quantity, amount });

test('werkbon: vloer in m2, zonder snijverlies en standaard legwerk; afwijkingen blijven staan', () => {
  assert.equal(r('PVC Stroken P400 Beige | Incl. 10% snijverlies | Incl. egaliseren, lijmen en leggen', 16), '16m2 PVC Stroken P400 Beige');
  assert.equal(r('PVC Stroken P530 Warm Beige| Incl 6.% snijverlies | Incl. zelfklevende ondervloer en leggen', 28), '28m2 PVC Stroken P530 Warm Beige | Incl. zelfklevende ondervloer en leggen');
  assert.equal(r('Klik PVC P425 | excl. leggen klik pvc', 80), '80m2 Klik PVC P425 | excl. leggen klik pvc');
  assert.equal(r('PVC Visgraat P590 | Alleen leveren', 12.5), '12,5m2 PVC Visgraat P590 | Alleen leveren');
});

test('werkbon: trap in treden, plint en sleuven in m1, aantal niet dubbel', () => {
  assert.equal(
    r('Traprenovatie PVC dichte trap P400 Beige | Incl. stootborden en zwarte neusprofielen | Prijs per trede', 24),
    '24 treden Traprenovatie PVC dichte trap P400 Beige | Incl. stootborden en zwarte neusprofielen',
  );
  assert.equal(r('MDF Renovatieplint 90x18 gelakt wit RAL9010 | Incl. zaagverlies | Incl. montage', 72), '72 m1 MDF Renovatieplint 90x18 gelakt wit RAL9010');
  assert.equal(r('Sleuven dichtzetten', 100), '100 m1 Sleuven dichtzetten');
  assert.equal(r('Vloerverwarming 5 groepen | incl. plaatsen verdeler', 5), 'Vloerverwarming 5 groepen | incl. plaatsen verdeler');
  assert.equal(r('2,5m2 Egaliseren, lijmen en leggen van PVC vloer Bodiax. (PVC vloer is op locatie)', 2.5), '2,5m2 Egaliseren, lijmen en leggen van PVC vloer Bodiax. (PVC vloer is op locatie)');
  assert.equal(r('Plakplint schuifpui', 1), 'Plakplint schuifpui');
});

test('werkbon: korting, totaal, toeslag en bezorgkosten horen niet op de bon', () => {
  assert.equal(r('Regio korting', 1, -250), null);
  assert.equal(r('Totaalbedrag', 1), null);
  assert.equal(r('15% toeslag onder de 30m2', 1), null);
  assert.equal(r('Bezorgkosten', 1), null);
});

test('werkbon: week uit de datum uitvoering, klant en invulvelden in de HTML', () => {
  const w = maakWerkbon({
    klant: { naam: 'Test Klant', adres: 'Dorpsstraat 1', postcode: '1234AB', plaats: 'Deventer', land: 'Nederland', telefoon: '+31 6 00000000' },
    lines: [{ description: 'PVC Stroken P400 Beige | Incl. 10% snijverlies', quantity: 16, amount: 800 }],
    datumUitvoering: '2026-12-17',
    offerteNaam: 'Offerte 1',
  });
  assert.equal(w.week, 51);
  assert.deepEqual(w.regels, ['16m2 PVC Stroken P400 Beige']);
  const html = werkbonHtml(w);
  assert.match(html, /Week: 51/);
  assert.match(html, /1234AB Deventer/);
  assert.match(html, /Gemeten m2's/);
  assert.match(html, /Entreemat afmeting/);
  assert.equal(maakWerkbon({ klant: { naam: 'x' }, lines: [], datumUitvoering: null }).week, null);
  assert.match(werkbonHtml(maakWerkbon({ klant: { naam: '<b>' }, lines: [] })), /&lt;b&gt;/);
});

test('werkbon: Doc-versie heeft alles inline en invulvelden als underscores', async () => {
  const { maakWerkbon, werkbonDocHtml } = await import('../lib/werkbon');
  const w = maakWerkbon({ klant: { naam: 'A & B', plaats: 'Hengelo' }, lines: [{ description: 'PVC Stroken P400', quantity: 16, amount: 800 }], datumUitvoering: '2026-12-14' });
  const html = werkbonDocHtml(w);
  assert.ok(!html.includes('<style'));
  assert.ok(html.includes('Week: 51'));
  assert.ok(html.includes('A &amp; B'));
  assert.ok(html.includes('16m2 PVC Stroken P400'));
  assert.ok(html.includes("Gemeten m2's: ___"));
});

test('werkbon: weekmap op ISO-week en ISO-jaar, met voorloopnul', () => {
  assert.equal(werkbonWeekmap('2027-01-18'), 'Week 03 – 2027');
  assert.equal(werkbonWeekmap('2026-12-16'), 'Week 51 – 2026');
  assert.equal(werkbonWeekmap('2027-01-01'), 'Week 53 – 2026'); // vrijdag 1 jan 2027 hoort bij week 53 van 2026
  assert.equal(werkbonWeekmap(null), 'Zonder datum');
});
