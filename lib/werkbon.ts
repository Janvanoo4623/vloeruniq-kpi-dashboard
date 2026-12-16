// De werkbon voor de ploeg, uit dezelfde Teamleader-gegevens als de planning.
//
// Voorbeeld van Jan (2026-12-09, Jenny Nijenhuis): logo, "Werkbon", de week, de
// klant (naam, adres, postcode + plaats, land, telefoon), het project als één
// regel per offerteregel ("16m2 PVC Stroken P400 Beige", "24 treden
// Traprenovatie … | Incl. stootborden en zwarte neusprofielen") en onderaan twee
// invulvelden voor de ploeg: "Gemeten m2's" en "Entreemat afmeting".
//
// Zuiver: geen Teamleader, geen database. n8n haalt de gegevens op met zijn
// eigen token (zie app/api/werkbon/route.ts).
import { linesFromQuotation, weekVan } from './planning-sheet';

export interface WerkbonKlant {
  naam: string;
  /** Straat + huisnummer. */
  adres?: string;
  postcode?: string;
  plaats?: string;
  land?: string;
  telefoon?: string;
}

export interface WerkbonLineInput {
  description: string;
  quantity: number;
  /** Regelbedrag ex btw; negatief = korting, telt niet als werk. */
  amount: number;
}

/**
 * Wat de sync per geaccepteerde offerte bewaart (app_settings.werkbon), zodat het
 * dashboard een werkbon kan maken zonder Teamleader aan te roepen. Álle regels,
 * ook die van €0 en losse tekst ("Plakplint schuifpui"): de gewone offerterij
 * bewaart alleen vloeren en overige producten.
 */
export interface WerkbonEntry {
  dealId: string;
  adres: string;
  telefoon: string;
  lines: WerkbonLineInput[];
}
export interface WerkbonStore {
  offertes: Record<string, WerkbonEntry>;
}
export const EMPTY_WERKBON_STORE: WerkbonStore = { offertes: {} };

export function werkbonLinesFromDetail(detail: Parameters<typeof linesFromQuotation>[0]): WerkbonLineInput[] {
  return linesFromQuotation(detail).filter((l) => l.description.trim() !== '');
}

export interface Werkbon {
  /** ISO-week van de Datum uitvoering, of null zonder datum. */
  week: number | null;
  datum: string | null;
  klant: WerkbonKlant;
  regels: string[];
  offerteNaam: string;
}

// Delen achter een "|" die over de prijs of het standaardwerk gaan en die de
// ploeg niet nodig heeft. Gemeten op alle offerteregels (2026-12-09): snijverlies
// (966×), "egaliseren, lijmen en leggen" (863×), montage (274×), zaagverlies,
// "prijs per …". Wat afwijkt ("Alleen leveren", "Excl. leggen", stootborden,
// kleur) blijft juist staan.
const WEG = [
  /^incl\.?\s*[\d.,]*\s*%?\s*(snij|zaag)verlies\.?$/i,
  /^(prijs\s+)?per\s+(m1|m2|m²|trede|strekkende\s+meter|lengte|stuk)\.?$/i,
  /^incl\.?\s*(het\s+)?(egaliseren,?\s*)?(lijmen\s+en\s+)?leggen(\s+klik\s+pvc(\s+vloer)?)?\.?$/i,
  /^incl\.?\s*montage\.?$/i,
];

const KORTING_RE = /korting/i;
const TOTAAL_RE = /^\s*(afgesproken\s+)?totaal(bedrag|prijs)?\b/i;
const KOSTEN_RE = /^\s*(bezorg|voorrij|verzend)kosten\b|\btoeslag\b/i;

const VLOER_RE = /\b(pvc|vloer|laminaat|parket|visgraat|hongaarse|stroken|tegels|gietvloer|tapijt|marmoleum|linoleum|vinyl)\b/i;
const TRAP_RE = /\b(trap|treden|trede)\b/i;
const PLINT_RE = /plint/i;
/** Per strekkende meter: sleuven, band en bies. */
const METER_RE = /sleuv|\bband\b|\bbies\b/i;

const getal = (n: number): string => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100).replace('.', ','));

/** Eén offerteregel → één werkbonregel, of null als de ploeg er niets mee hoeft. */
export function werkbonRegel(line: WerkbonLineInput): string | null {
  const desc = (line.description ?? '').replace(/\s+/g, ' ').trim();
  if (!desc) return null;
  if (line.amount < 0 || KORTING_RE.test(desc) || TOTAAL_RE.test(desc) || KOSTEN_RE.test(desc)) return null;

  const [hoofd, ...rest] = desc.split('|').map((s) => s.trim()).filter(Boolean);
  const tekst = [hoofd, ...rest.filter((s) => !WEG.some((re) => re.test(s)))].join(' | ');

  const q = line.quantity ?? 0;
  // Staat het aantal al vooraan in de tekst ("2,5m2 Egaliseren …"), dan niet nog eens.
  if (!(q > 0) || /^\d/.test(tekst)) return tekst;
  // "Vloerverwarming 5 groepen" bij aantal 5: het aantal staat er al.
  if (new RegExp(`(^|\\D)${getal(q).replace(',', '[.,]')}(\\D|$)`).test(hoofd)) return tekst;
  const perStuk = /per\s+(m1|strekkende|lengte)/i.test(desc);
  if (TRAP_RE.test(hoofd)) return q === 1 && !/per\s+trede/i.test(desc) ? tekst : `${getal(q)} treden ${tekst}`;
  if (PLINT_RE.test(hoofd)) return perStuk || q > 1 ? `${getal(q)} m1 ${tekst}` : tekst;
  if (METER_RE.test(hoofd)) return `${getal(q)} m1 ${tekst}`;
  if (VLOER_RE.test(hoofd)) return `${getal(q)}m2 ${tekst}`;
  return q === 1 ? tekst : `${getal(q)}× ${tekst}`;
}

export function maakWerkbon(input: {
  klant: WerkbonKlant;
  lines: WerkbonLineInput[];
  datumUitvoering?: string | null;
  offerteNaam?: string;
}): Werkbon {
  const datum = input.datumUitvoering && /^\d{4}-\d{2}-\d{2}/.test(input.datumUitvoering) ? input.datumUitvoering.slice(0, 10) : null;
  return {
    week: datum ? weekVan(datum)?.week ?? null : null,
    datum,
    klant: input.klant,
    regels: input.lines.map(werkbonRegel).filter((r): r is string => !!r),
    offerteNaam: input.offerteNaam ?? '',
  };
}

/**
 * De weekmap in Drive (Jan, 2026-12-16: werkbonnen per week in een mapje).
 * ISO-jaar, zodat 29 december 2026 in "Week 53 – 2026" of "Week 01 – 2027"
 * komt zoals de week echt heet. Sorteert goed op naam dankzij de voorloopnul.
 */
export function werkbonWeekmap(datum: string | null): string {
  const w = datum ? weekVan(datum) : null;
  return w ? `Week ${String(w.week).padStart(2, '0')} – ${w.jaar}` : 'Zonder datum';
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * De werkbon als zelfstandige HTML-pagina (A4, afdrukbaar), in de vorm van Jans
 * voorbeeld. Bruikbaar als mail-body én als bron voor een PDF of Google Doc.
 */
export function werkbonHtml(w: Werkbon): string {
  const k = w.klant;
  const klantRegels = [k.naam, k.adres, [k.postcode, k.plaats].filter(Boolean).join(' '), k.land, k.telefoon].filter(
    (r): r is string => !!r && r.trim() !== '',
  );
  return `<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Werkbon ${esc(k.naam)}</title>
<style>
  @page { size: A4; margin: 22mm 20mm; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111; background: #fff; margin: 0; padding: 24px; }
  .bon { max-width: 720px; margin: 0 auto; }
  .logo { text-align: right; font-size: 30px; font-weight: 700; letter-spacing: -0.5px; }
  .logo span { color: #22cb63; }
  h1 { text-align: center; font-size: 24px; margin: 40px 0 32px; }
  p, li { font-size: 16px; line-height: 1.45; font-weight: 700; margin: 0; }
  .blok { margin-top: 22px; }
  .kop { margin-bottom: 12px; }
  ul { list-style: none; padding: 0; margin: 0; }
  .invul { margin-top: 44px; font-weight: 400; }
  .invul p { font-weight: 400; margin-bottom: 22px; }
  .invul .lijn { display: inline-block; min-width: 260px; border-bottom: 1px solid #999; }
  .bron { margin-top: 40px; font-size: 11px; color: #888; font-weight: 400; }
</style>
</head>
<body>
<div class="bon">
  <div class="logo">Vloeruni<span>q</span>.nl</div>
  <h1>Werkbon</h1>
  <p>Week: ${w.week ?? 'nog niet bekend'}</p>
  <div class="blok">
    <p class="kop">Gegevens klant:</p>
    ${klantRegels.map((r) => `<p>${esc(r)}</p>`).join('\n    ')}
  </div>
  <div class="blok">
    <p class="kop">Gegevens project:</p>
    <ul>
      ${w.regels.map((r) => `<li>${esc(r)}</li>`).join('\n      ')}
    </ul>
  </div>
  <div class="invul">
    <p>Gemeten m2's: <span class="lijn">&nbsp;</span></p>
    <p>Entreemat afmeting: <span class="lijn">&nbsp;</span></p>
  </div>
  ${w.offerteNaam ? `<p class="bron">${esc(w.offerteNaam)}${w.datum ? ` · uitvoering ${esc(w.datum)}` : ''}</p>` : ''}
</div>
</body>
</html>`;
}

/**
 * Dezelfde werkbon voor een Google Doc (n8n uploadt hem naar Drive met conversie).
 * Docs negeert een <style>-blok grotendeels, dus alles inline en zonder lijnen:
 * de invulvelden zijn underscores, zoals op papier.
 */
export function werkbonDocHtml(w: Werkbon): string {
  const k = w.klant;
  const klantRegels = [k.naam, k.adres, [k.postcode, k.plaats].filter(Boolean).join(' '), k.land, k.telefoon].filter(
    (r): r is string => !!r && r.trim() !== '',
  );
  const p = (tekst: string, extra = '') =>
    `<p style="font-family:Arial;font-size:12pt;font-weight:bold;margin:0;${extra}">${tekst}</p>`;
  const leeg = '<p style="margin:0">&nbsp;</p>';
  return `<!doctype html>
<html lang="nl"><head><meta charset="utf-8"><title>Werkbon ${esc(k.naam)}</title></head>
<body>
<p style="font-family:Arial;font-size:22pt;font-weight:bold;text-align:right;margin:0">Vloeruni<span style="color:#22cb63">q</span>.nl</p>
${leeg}
<p style="font-family:Arial;font-size:18pt;font-weight:bold;text-align:center;margin:0">Werkbon</p>
${leeg}
${p(`Week: ${w.week ?? 'nog niet bekend'}`)}
${leeg}
${p('Gegevens klant:')}
${leeg}
${klantRegels.map((r) => p(esc(r))).join('\n')}
${leeg}
${p('Gegevens project:')}
${leeg}
${w.regels.map((r) => p(esc(r))).join('\n')}
${leeg}${leeg}
<p style="font-family:Arial;font-size:12pt;margin:0">Gemeten m2's: ______________________________</p>
${leeg}
<p style="font-family:Arial;font-size:12pt;margin:0">Entreemat afmeting: __________________________</p>
${w.offerteNaam ? `${leeg}${leeg}<p style="font-family:Arial;font-size:8pt;color:#888888;margin:0">${esc(w.offerteNaam)}${w.datum ? ` · uitvoering ${esc(w.datum)}` : ''}</p>` : ''}
</body></html>`;
}
