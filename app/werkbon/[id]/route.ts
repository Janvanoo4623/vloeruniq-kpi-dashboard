// GET /werkbon/<offerte-id> — de werkbon om af te drukken, vanuit het dashboard.
//
// Zelfde bon als /api/werkbon (lib/werkbon.ts), maar uit wat de sync al bewaart:
// de offerte (naam, postcode, plaats), de deal (Datum uitvoering) en
// app_settings.werkbon (alle regels, adres, telefoon). Nooit Teamleader zelf.
// Sessie-gated door proxy.ts, zoals elke dashboardpagina.
import { getAllDeals, getAllQuotations, getWerkbonStore } from '@/lib/db';
import { maakWerkbon, werkbonHtml } from '@/lib/werkbon';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const html = (body: string, status = 200) =>
  new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const [quotations, deals, store] = await Promise.all([getAllQuotations(), getAllDeals(), getWerkbonStore()]);
  const q = quotations.find((x) => x.id === id);
  if (!q) return html('<p>Offerte niet gevonden.</p>', 404);
  const entry = store.offertes[id];
  if (!entry) {
    return html(
      '<p style="font-family:Arial;padding:24px">Voor deze offerte zijn de werkbongegevens nog niet opgehaald. Ze komen mee met de volgende Vernieuwen.</p>',
      404,
    );
  }
  const deal = deals.find((d) => d.dealId === (entry.dealId || q.dealId));
  const w = maakWerkbon({
    klant: {
      naam: q.customerName,
      adres: entry.adres,
      postcode: q.postalCode,
      plaats: q.city,
      land: 'Nederland',
      telefoon: entry.telefoon,
    },
    lines: entry.lines,
    datumUitvoering: deal?.dateExecution || null,
    offerteNaam: q.name,
  });
  // Meteen het printvenster: de bon is om af te drukken.
  return html(werkbonHtml(w).replace('</body>', '<script>window.addEventListener("load",()=>setTimeout(()=>window.print(),300))</script></body>'));
}
