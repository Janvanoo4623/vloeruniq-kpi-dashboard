// POST /api/planning/slot — één n8n-run tegelijk aan de planning-Sheet (lib/planning-slot.ts).
//   { actie: "pak", eigenaar: "<execution-id>" }  → wacht tot vrij (max 90 s), 200 of 423
//   { actie: "vrij", eigenaar: "<execution-id>" } → geeft vrij (alleen eigen slot)
// n8n pakt het slot vóór "Sheet lezen" en geeft het vrij na "In Sheet schrijven"
// (of meteen als er niets te schrijven is). Crasht een run ertussen, dan verloopt
// het slot na 60 s vanzelf.
import { NextResponse } from 'next/server';
import { authorized } from '@/lib/planning-token';
import { geefSlotVrij, pakSlot } from '@/lib/planning-slot';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function POST(request: Request) {
  if (!(await authorized(request))) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  let body: { actie?: string; eigenaar?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Body is geen JSON' }, { status: 400 });
  }
  const eigenaar = String(body.eigenaar ?? '').trim();
  if (!eigenaar) return NextResponse.json({ ok: false, error: 'eigenaar is verplicht' }, { status: 400 });

  try {
    if (body.actie === 'pak') {
      const r = await pakSlot(eigenaar);
      return NextResponse.json({ eigenaar, ...r }, { status: r.ok ? 200 : 423 });
    }
    if (body.actie === 'vrij') {
      return NextResponse.json({ ok: true, eigenaar, vrijgegeven: await geefSlotVrij(eigenaar) });
    }
    return NextResponse.json({ ok: false, error: 'actie moet "pak" of "vrij" zijn' }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
