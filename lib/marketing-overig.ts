// Overige marketing: wat er naast Google en Meta aan marketing wordt uitgegeven,
// uit de grootboekrekening Verkoopkosten in Moneybird.
//
// Waarom per leverancier. Verkoopkosten is een verzamelpost (2026: €27.495);
// volgens Jan (2026-12-11) is maar een deel marketing: Sellabees, Jasper (het
// dashboard), SEO Agency (linkbuilding) en Mark Bongers, samen €7.752. De rest
// (o.a. Pijssep Management, Hamat, sponsoring Excelsior '31) niet. Moneybird
// rapporteert per grootboekrekening, dus de splitsing per leverancier komt uit de
// inkoopfacturen en bonnen zelf (`documents/purchase_invoices` en `receipts`,
// regels op de rekening Verkoopkosten). Gecontroleerd: de som over alle
// leveranciers is precies het W&V-bedrag van Verkoopkosten.
//
// Een factuur heeft een datum, geen looptijd. Per maand opgeteld en dan gelijk
// over de dagen van die maand verdeeld, zodat een periode van 30 dagen een eerlijk
// deel krijgt. De lopende maand telt alleen wat er al geboekt is.
//
// Google Ads staat in Moneybird op "Reclame- en advertentiekosten" en komt al
// rechtstreeks uit Google; die rekening doen we hier dus bewust niet.

export const MARKETING_OVERIG_KEY = 'marketing_overig';

/** Jans lijst van 2026-12-11. Vergeleken op naam, zonder hoofdletters en "B.V.". */
export const STANDAARD_CONTACTEN = ['Sellabees', 'Jasper', 'SEO Agency', 'Mark Bongers Academy'];

export interface MarketingOverigStore {
  /** Naam van de grootboekrekening waaruit dit komt. */
  rekening: string;
  /** 'YYYY-MM' → leverancier → bedrag ex btw. Alle leveranciers op de rekening. */
  maanden: Record<string, Record<string, number>>;
  updatedAt: string | null;
}

export const EMPTY_MARKETING_OVERIG: MarketingOverigStore = { rekening: 'Verkoopkosten', maanden: {}, updatedAt: null };

const sleutel = (naam: string) =>
  naam
    .toLowerCase()
    .replace(/\bb\.?\s?v\.?$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export function isMarketingContact(naam: string, contacten: string[] = STANDAARD_CONTACTEN): boolean {
  const k = sleutel(naam);
  return contacten.some((c) => sleutel(c) === k);
}

const DAG = 86400000;
const dagenInMaand = (maand: string) => {
  const [j, m] = maand.split('-').map(Number);
  return new Date(Date.UTC(j, m, 0)).getUTCDate();
};

/** Marketing per maand (alleen de marketingleveranciers). */
export function marketingPerMaand(store: MarketingOverigStore, contacten = STANDAARD_CONTACTEN): Map<string, number> {
  const out = new Map<string, number>();
  for (const [maand, per] of Object.entries(store.maanden)) {
    const som = Object.entries(per).reduce((t, [naam, v]) => t + (isMarketingContact(naam, contacten) ? v : 0), 0);
    if (som !== 0) out.set(maand, som);
  }
  return out;
}

/** Per dag in [from, to] het dagdeel van de maand. Alleen dagen met een bedrag. */
export function marketingPerDag(
  store: MarketingOverigStore,
  from: string,
  to: string,
  contacten = STANDAARD_CONTACTEN,
): { date: string; cost: number }[] {
  const perMaand = marketingPerMaand(store, contacten);
  const out: { date: string; cost: number }[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += DAG) {
    const date = new Date(t).toISOString().slice(0, 10);
    const maand = date.slice(0, 7);
    const bedrag = perMaand.get(maand);
    if (bedrag) out.push({ date, cost: bedrag / dagenInMaand(maand) });
  }
  return out;
}

export function marketingIn(store: MarketingOverigStore, from: string, to: string, contacten = STANDAARD_CONTACTEN): number {
  return Math.round(marketingPerDag(store, from, to, contacten).reduce((t, d) => t + d.cost, 0) * 100) / 100;
}

/** Per marketingleverancier het deel in de periode, groot naar klein. */
export function marketingPerContact(
  store: MarketingOverigStore,
  from: string,
  to: string,
  contacten = STANDAARD_CONTACTEN,
): { naam: string; bedrag: number }[] {
  const per = new Map<string, number>();
  for (let t = Date.parse(from); t <= Date.parse(to); t += DAG) {
    const date = new Date(t).toISOString().slice(0, 10);
    const maand = date.slice(0, 7);
    for (const [naam, v] of Object.entries(store.maanden[maand] ?? {})) {
      if (!isMarketingContact(naam, contacten)) continue;
      per.set(naam, (per.get(naam) ?? 0) + v / dagenInMaand(maand));
    }
  }
  return [...per.entries()]
    .map(([naam, bedrag]) => ({ naam, bedrag: Math.round(bedrag * 100) / 100 }))
    .filter((x) => x.bedrag > 0)
    .sort((a, b) => b.bedrag - a.bedrag);
}
