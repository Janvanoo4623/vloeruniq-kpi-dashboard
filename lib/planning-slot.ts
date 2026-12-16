// Eén n8n-run tegelijk aan de planning-Sheet.
//
// Waarom (2026-12-16, Wolter Westendorp): Teamleader stuurt bij "deal gewonnen"
// twee webhooks binnen 0,1 s (deal.won én deal.updated). Beide runs lazen de
// Sheet tegelijk, zagen allebei de oude rij en stuurden allebei "rij invoegen +
// oude rij weghalen". Resultaat: de klus dubbel, en de tweede delete raakte de
// rij die eronder was geschoven (een andere klant). Dat geldt niet alleen voor
// dezelfde deal: elke run rekent rijnummers uit een momentopname, dus twee runs
// op verschillende deals kunnen elkaar net zo goed verschuiven. Het slot is
// daarom voor de hele Sheet.
//
// Werking: een rij `planning_slot` in app_settings. Pakken = insert (de primary
// key maakt dat atomair: van twee gelijktijdige inserts lukt er één). Wie hem
// niet krijgt, wacht en probeert opnieuw. Een slot ouder dan SLOT_TTL_MS geldt
// als achtergelaten (run gecrasht vóór het vrijgeven) en wordt opgeruimd.
import { supabase } from './supabase';

export const SLOT_KEY = 'planning_slot';
/** Een run doet Sheet lezen → plek bepalen → schrijven in ~5 s; ruim genomen. */
export const SLOT_TTL_MS = 60_000;

export interface SlotResultaat {
  ok: boolean;
  /** Hoe lang er gewacht is, in ms. */
  gewacht: number;
  /** Wie het slot had als het niet lukte. */
  houder?: string;
}

async function probeer(eigenaar: string): Promise<boolean> {
  const db = supabase();
  // Achtergelaten slot opruimen. Alleen als het nog steeds oud is, zodat we nooit
  // het slot weghalen dat een ander net vers pakte.
  const grens = new Date(Date.now() - SLOT_TTL_MS).toISOString();
  await db.from('app_settings').delete().eq('key', SLOT_KEY).lt('updated_at', grens);

  const { error } = await db
    .from('app_settings')
    .insert({ key: SLOT_KEY, value: { eigenaar, sinds: new Date().toISOString() }, updated_at: new Date().toISOString() });
  if (!error) return true;
  if (error.code === '23505') return false; // bezet
  throw new Error(`planning-slot: ${error.message}`);
}

/** Wacht tot het slot vrij is (max `maxWachtMs`) en pak het. */
export async function pakSlot(eigenaar: string, maxWachtMs = 90_000, stapMs = 750): Promise<SlotResultaat> {
  const start = Date.now();
  for (;;) {
    if (await probeer(eigenaar)) return { ok: true, gewacht: Date.now() - start };
    if (Date.now() - start + stapMs > maxWachtMs) {
      const { data } = await supabase().from('app_settings').select('value').eq('key', SLOT_KEY).maybeSingle();
      const houder = (data?.value as { eigenaar?: string } | undefined)?.eigenaar;
      return { ok: false, gewacht: Date.now() - start, houder };
    }
    // Een beetje spreiding, zodat wachtende runs niet steeds tegelijk proberen.
    await new Promise((r) => setTimeout(r, stapMs + Math.floor(Math.random() * 250)));
  }
}

/** Geef het slot vrij, maar alleen als het van deze eigenaar is. */
export async function geefSlotVrij(eigenaar: string): Promise<boolean> {
  const { data, error } = await supabase()
    .from('app_settings')
    .delete()
    .eq('key', SLOT_KEY)
    .eq('value->>eigenaar', eigenaar)
    .select('key');
  if (error) throw new Error(`planning-slot: ${error.message}`);
  return (data?.length ?? 0) > 0;
}
