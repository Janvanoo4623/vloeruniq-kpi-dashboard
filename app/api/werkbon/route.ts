// POST /api/werkbon — de werkbon voor de ploeg (lib/werkbon.ts), als data en als
// afdrukbare HTML. Aangeroepen door n8n, niet door de browser.
//
// Zuiver rekenen, net als /api/planning: n8n haalt offerte, deal en klant op met
// zijn EIGEN Teamleader-token en stuurt ze mee. Dit endpoint roept Teamleader
// nooit zelf aan (één eigenaar per refresh token, zie ARCHITECTURE.md).
// Zelfde sleutel als de planning (Bearer, lib/planning-token).
import { NextResponse } from 'next/server';
import { linesFromQuotation } from '@/lib/planning-sheet';
import { maakWerkbon, werkbonDocHtml, werkbonHtml, werkbonWeekmap, type WerkbonKlant, type WerkbonLineInput } from '@/lib/werkbon';
import { authorized } from '@/lib/planning-token';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface Body {
  klant?: WerkbonKlant;
  /** YYYY-MM-DD, het deal-veld "Datum uitvoering". */
  datumUitvoering?: string | null;
  offerteNaam?: string;
  /** Teamleader quotations.info (data), of… */
  quotation?: Parameters<typeof linesFromQuotation>[0];
  /** …de regels al plat. */
  lines?: WerkbonLineInput[];
}

export async function POST(request: Request) {
  if (!(await authorized(request))) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ ok: false, error: 'Body is geen JSON' }, { status: 400 });
  }
  const lines = body.lines ?? (body.quotation ? linesFromQuotation(body.quotation) : null);
  if (!body.klant?.naam || !Array.isArray(lines)) {
    return NextResponse.json({ ok: false, error: 'klant.naam en quotation (of lines) zijn verplicht' }, { status: 400 });
  }
  const werkbon = maakWerkbon({ klant: body.klant, lines, datumUitvoering: body.datumUitvoering, offerteNaam: body.offerteNaam });
  // docHtml: voor de Google Doc in Drive (n8n). Bestandsnaam erbij, zodat n8n
  // daar geen eigen regel voor hoeft te hebben.
  const naam = `Werkbon week ${werkbon.week ?? '–'} – ${body.klant.naam}${body.offerteNaam ? ` (${body.offerteNaam})` : ''}`;
  return NextResponse.json({ ok: true, werkbon, naam, weekmap: werkbonWeekmap(werkbon.datum), html: werkbonHtml(werkbon), docHtml: werkbonDocHtml(werkbon) });
}
