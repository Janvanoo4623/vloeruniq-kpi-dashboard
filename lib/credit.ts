// Gecrediteerde facturen herkennen (zuiver, zie tests/credit.test.ts).

/**
 * Facturen die met een creditnota volledig zijn teruggedraaid (besluit 2026-12-09).
 * Een creditnota erft de deal van de factuur die hij crediteert, maar Teamleader
 * geeft niet mee wélke factuur; daarom: op dezelfde deal, hetzelfde bedrag (op €1),
 * en bij meerdere kandidaten de laatste factuur van vóór de creditnota. Een
 * gedeeltelijke creditnota koppelt nergens aan en verandert dus niets.
 */
export function creditedInvoiceIds(
  invoices: { id: string; dealId: string; totalExcl: number; invoiceDate: string }[],
): Set<string> {
  const out = new Set<string>();
  const credits = invoices.filter((i) => i.dealId && i.totalExcl < 0).sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate));
  for (const c of credits) {
    const kandidaten = invoices
      .filter((i) => i.dealId === c.dealId && i.totalExcl > 0 && !out.has(i.id) && Math.abs(i.totalExcl + c.totalExcl) < 1)
      .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
    const k = kandidaten.find((i) => i.invoiceDate <= c.invoiceDate) ?? kandidaten[0];
    if (k) out.add(k.id);
  }
  return out;
}
