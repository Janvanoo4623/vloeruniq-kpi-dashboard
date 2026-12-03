// Overrides API — per-quotation manual corrections (feedback 2026-07-13):
// a per-line special purchase price and an offerte-level "no legservice" flag.
// Applied at read time (instant + retroactive). Session-gated by proxy.ts.
import { NextResponse } from 'next/server';
import {
  getOverrides,
  getExclusions,
  setOverrideFields,
  setOverridePrice,
  setOverrideNoLabor,
  setReviewed,
  addExclusion,
  removeExclusion,
  type ReviewScope,
} from '@/lib/db';
import type { QuotationFields } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const [overrides, exclusions] = await Promise.all([getOverrides(), getExclusions()]);
  return NextResponse.json({ overrides, exclusions: [...exclusions] });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const bad = (msg: string) => NextResponse.json({ ok: false, error: msg }, { status: 400 });

  const quotationId = String(body.quotationId ?? '').trim();
  if (!quotationId) return bad('Geen offerte-ID opgegeven.');

  try {
    switch (body.type) {
      case 'price': {
        const lineCode = String(body.lineCode ?? '').trim();
        if (!lineCode) return bad('Geen vloerregel opgegeven.');
        // price null/empty = clear the override for this line.
        if (body.price == null || body.price === '') {
          await setOverridePrice(quotationId, lineCode, null);
          break;
        }
        const price = Number(body.price);
        if (!Number.isFinite(price) || price < 0) return bad('Ongeldige inkoopprijs.');
        await setOverridePrice(quotationId, lineCode, price);
        break;
      }
      case 'fields': {
        // Handmatig overschreven velden op de offerte zelf (m², omzet, status,
        // datums, tarieven per regel). null wist ze allemaal.
        const fields = body.fields == null ? null : (body.fields as QuotationFields);
        // Toegevoegde vloerregels rekenen mee in elke KPI: alleen opslaan wat klopt.
        for (const a of fields?.addedLines ?? []) {
          const ok =
            typeof a?.code === 'string' &&
            a.code.trim().length > 0 &&
            a.code.length <= 120 &&
            Number.isFinite(a.m2) &&
            a.m2 > 0 &&
            a.m2 < 100000 &&
            Number.isFinite(a.revenue) &&
            a.revenue >= 0 &&
            ['click', 'glued', 'selfadhesive'].includes(a.installMode) &&
            typeof a.labor === 'boolean';
          if (!ok) return bad('Toegevoegde vloerregel onvolledig: product, m² en omzet zijn nodig.');
        }
        await setOverrideFields(quotationId, fields);
        break;
      }
      case 'no-labor': {
        const noLabor = Boolean(body.noLabor);
        await setOverrideNoLabor(quotationId, noLabor, (body.note as string) ?? null);
        break;
      }
      case 'reviewed': {
        const scope = (body.scope === 'unmatched' ? 'unmatched' : 'labor') as ReviewScope;
        await setReviewed(quotationId, Boolean(body.reviewed), scope);
        break;
      }
      case 'exclude': {
        // Volledig uit alle cijfers halen. Bewust hier en niet alleen in
        // Instellingen: je ziet op Controleren pas dát een offerte niet te
        // meten is, en dan wil je 'm daar ook kunnen afhandelen.
        if (body.excluded === false) await removeExclusion(quotationId);
        else await addExclusion(quotationId, (body.reason as string) || 'Uitgesloten via Controleren');
        break;
      }
      default:
        return bad('Onbekende actie.');
    }
    return NextResponse.json({ ok: true, overrides: await getOverrides() });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
