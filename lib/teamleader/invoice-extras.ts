// Factuurregels voor de nacalculatie (overige producten op facturen). Server-only:
// staat los van invoices.ts omdat dat bestand ook in clientcomponenten belandt.
import { apiCall, mapLimit } from './client';
import { FETCH_CONCURRENCY } from './constants';
import { round } from './dates';
import { classifyExtra } from '../extras';
import { discountFactors } from './matching';
import * as db from '../db';
import type { InvoiceExtraLine, InvoiceRow } from '../types';

interface TLInvoiceDetail {
  total?: { tax_exclusive?: { amount?: number } };
  grouped_lines?: { line_items?: { description?: string; quantity?: number; total?: { tax_exclusive?: { amount?: number } } }[] }[];
}

/**
 * De overige producten op één factuur, opgeteld per code, ná korting: een
 * negatieve regel is korting en gaat naar rato van alles af, net als op de offerte (zie
 * discountFactors in matching.ts).
 */
export function extrasFromInvoice(detail: TLInvoiceDetail | null): InvoiceExtraLine[] {
  const perCode = new Map<string, InvoiceExtraLine>();
  const factor = discountFactors(detail, detail?.total?.tax_exclusive?.amount ?? 0).other;
  for (const g of detail?.grouped_lines ?? []) {
    for (const item of g.line_items ?? []) {
      const bruto = item.total?.tax_exclusive?.amount ?? 0;
      if (bruto <= 0) continue;
      const m = classifyExtra(item.description ?? '', item.quantity ?? 0, bruto);
      if (!m) continue;
      const revenue = round(bruto * factor, 2);
      const e = perCode.get(m.code) ?? { code: m.code, unit: m.unit, qty: 0, revenue: 0 };
      e.qty = round(e.qty + (m.quantity ?? item.quantity ?? 0), 2);
      e.revenue = round(e.revenue + revenue, 2);
      perCode.set(m.code, e);
    }
  }
  return [...perCode.values()];
}

/**
 * Factuurregels ophalen voor facturen die we nog niet hebben, voor de
 * nacalculatie (lib/resolve.ts, addInvoiceExtras). invoices.list geeft geen
 * regels, dus dit is één invoices.info per factuur — daarom alleen nieuwe, en
 * per sync hooguit `limit` stuks zodat de cron binnen zijn tijd blijft. Een
 * geboekte factuur verandert in Teamleader niet meer; een concept slaan we over.
 *
 * Gooit nooit: een fout hier mag de sync niet tegenhouden.
 */
export async function syncInvoiceExtras(invoices: InvoiceRow[], limit = Infinity): Promise<{ fetched: number; remaining: number }> {
  try {
    const store = await db.getInvoiceExtras();
    const todo = invoices
      // versie 3 (2026-12-04): korting naar rato over alles + de categorieën van 3/12.
      // Moet gelijk lopen met de offertes, anders lijkt een kortingsverschil nacalculatie.
      // Oudere ingangen worden één keer opnieuw opgehaald.
      .filter((i) => i.status !== 'draft' && i.totalExcl > 0 && store.invoices[i.id]?.versie !== 3)
      .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
    const batch = todo.slice(0, limit);
    if (batch.length === 0) return { fetched: 0, remaining: 0 };
    const details = await mapLimit(batch, FETCH_CONCURRENCY, async (inv) => {
      try {
        const r = await apiCall<{ data?: TLInvoiceDetail }>('/invoices.info', { id: inv.id });
        return r.data ?? null;
      } catch {
        return undefined; // volgende keer opnieuw
      }
    });
    batch.forEach((inv, i) => {
      const d = details[i];
      if (d === undefined) return;
      store.invoices[inv.id] = { dealId: inv.dealId, lines: extrasFromInvoice(d), net: true, versie: 3 };
    });
    await db.setInvoiceExtras(store);
    return { fetched: batch.length, remaining: todo.length - batch.length };
  } catch (err) {
    console.warn('[sync] factuurregels niet opgehaald:', err instanceof Error ? err.message : err);
    return { fetched: 0, remaining: -1 };
  }
}
