import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMarketingContact, marketingIn, marketingPerContact, marketingPerMaand, type MarketingOverigStore } from '../lib/marketing-overig';

// Verkoopkosten 2026 zoals Moneybird ze gaf (2026-12-11), ingekort.
const store: MarketingOverigStore = {
  rekening: 'Verkoopkosten',
  updatedAt: null,
  maanden: {
    '2026-08': { 'Sellabees B.V.': 895, Jasper: 750, 'SEO Agency B.V.': 100, 'Mark Bongers Academy B.V.': 27, 'Pijssep Management en Advies B.V.': 5778 },
    '2026-09': { 'Sellabees B.V.': 895, 'SEO Agency B.V.': 100, 'De Vloerkitkoning': 450 },
  },
};

test('marketing-overig: alleen Jans leveranciers tellen, Pijssep en de kitkoning niet', () => {
  assert.equal(isMarketingContact('Sellabees B.V.'), true);
  assert.equal(isMarketingContact('SEO Agency BV'), true);
  assert.equal(isMarketingContact('Pijssep Management en Advies B.V.'), false);
  assert.deepEqual([...marketingPerMaand(store).entries()], [['2026-08', 1772], ['2026-09', 995]]);
});

test('marketing-overig: een hele maand telt helemaal, een halve maand naar rato van de dagen', () => {
  assert.equal(marketingIn(store, '2026-08-01', '2026-09-30'), 2767);
  assert.equal(marketingIn(store, '2026-09-01', '2026-09-15'), 497.5);
  assert.equal(marketingIn(store, '2026-10-01', '2026-10-31'), 0);
  const per = marketingPerContact(store, '2026-08-01', '2026-08-31');
  assert.deepEqual(per.map((p) => p.naam), ['Sellabees B.V.', 'Jasper', 'SEO Agency B.V.', 'Mark Bongers Academy B.V.']);
  assert.equal(Math.round(per.reduce((t, p) => t + p.bedrag, 0)), 1772);
});
