// Waar Jan op stuurt: marge per m², over de hele offerte (vloer + trappen,
// plinten enz.), ex btw. Antwoord van Jan 2026-12-11: "20,- per m2 ex btw is
// waar we op willen sturen, 14 is minimaal maar dan houden we weinig over."
//
// Gebruikt voor "hoeveel korting kan er nog": het verschil tussen de marge die de
// offerte nu heeft en de marge bij €20 (doel) of €14 (minimum) per m².

export const MARGE_DOEL_PER_M2 = 20;
export const MARGE_MIN_PER_M2 = 14;

export type MargeNiveau = 'boven-doel' | 'tussen' | 'onder-minimum';

export interface KortingsRuimte {
  /** Marge per m² nu (totale marge / m² vloer). */
  perM2: number;
  /** Korting in euro's ex btw tot de marge op €20/m² staat; negatief = al eronder. */
  totDoel: number;
  /** Korting in euro's ex btw tot de marge op €14/m² staat; negatief = al eronder. */
  totMinimum: number;
  niveau: MargeNiveau;
}

/**
 * Null als er geen marge is (prijs ontbreekt) of geen m² (alleen plinten, een
 * trap): dan zegt marge per m² niets.
 */
export function kortingsRuimte(q: { margin: number | null; totalM2: number }): KortingsRuimte | null {
  if (q.margin == null || !(q.totalM2 > 0)) return null;
  const perM2 = q.margin / q.totalM2;
  const r = (n: number) => Math.round(n * 100) / 100;
  return {
    perM2: r(perM2),
    totDoel: r(q.margin - MARGE_DOEL_PER_M2 * q.totalM2),
    totMinimum: r(q.margin - MARGE_MIN_PER_M2 * q.totalM2),
    niveau: perM2 >= MARGE_DOEL_PER_M2 ? 'boven-doel' : perM2 >= MARGE_MIN_PER_M2 ? 'tussen' : 'onder-minimum',
  };
}
