import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creditedInvoiceIds } from '../lib/credit';

test('creditnota: koppelt aan de factuur op dezelfde deal met hetzelfde bedrag', () => {
  const ids = creditedInvoiceIds([
    { id: 'f1', dealId: 'd1', totalExcl: 1000, invoiceDate: '2026-03-01' },
    { id: 'c1', dealId: 'd1', totalExcl: -1000, invoiceDate: '2026-03-05' },
    { id: 'f2', dealId: 'd1', totalExcl: 1000, invoiceDate: '2026-03-06' }, // de nieuwe factuur blijft
    { id: 'f3', dealId: 'd2', totalExcl: 500, invoiceDate: '2026-03-01' },
    { id: 'c2', dealId: 'd2', totalExcl: -200, invoiceDate: '2026-03-02' }, // gedeeltelijk: niets
    { id: 'c3', dealId: '', totalExcl: -500, invoiceDate: '2026-03-02' }, // zonder deal: niets
  ]);
  assert.deepEqual([...ids], ['f1']);
});
