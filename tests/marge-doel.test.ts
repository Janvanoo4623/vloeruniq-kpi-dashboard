import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kortingsRuimte } from '../lib/marge-doel';

test('marge-doel: ruimte tot €20 en €14 per m² over de hele offerte', () => {
  const k = kortingsRuimte({ margin: 2500, totalM2: 100 });
  assert.deepEqual(k, { perM2: 25, totDoel: 500, totMinimum: 1100, niveau: 'boven-doel' });
  assert.equal(kortingsRuimte({ margin: 1600, totalM2: 100 })?.niveau, 'tussen');
  const onder = kortingsRuimte({ margin: 1000, totalM2: 100 });
  assert.equal(onder?.niveau, 'onder-minimum');
  assert.equal(onder?.totMinimum, -400);
});

test('marge-doel: zonder marge of zonder m² geen uitspraak', () => {
  assert.equal(kortingsRuimte({ margin: null, totalM2: 50 }), null);
  assert.equal(kortingsRuimte({ margin: 800, totalM2: 0 }), null);
});
