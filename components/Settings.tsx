'use client';

import { useState } from 'react';
import type { CurrentPrice, CurrentCost, Exclusion } from '@/lib/db';
import type { KpiSettings } from '@/lib/kpi-settings';
import KpiSettingsTab from './KpiSettingsTab';
import DataQualityTab from './DataQualityTab';
import type { QualityReport } from '@/lib/data-quality';
import { formatProduct } from '@/lib/format';
import { EXTRA_PRODUCTS, UNIT_LABEL, isExtraCode } from '@/lib/extras';
import { FLOOR_HEATING_CODE, FLOOR_HEATING_PRICE_CODES } from '@/lib/floor-heating';
import { LABOR_CATEGORIES, isLaborKey } from '@/lib/labor';

const TABS = [
  { key: 'prijzen' as const, label: 'Prijzen' },
  { key: 'kosten' as const, label: 'Kosten' },
  { key: 'uitsluitingen' as const, label: 'Uitsluitingen' },
  { key: 'definities' as const, label: 'KPI-definities' },
  { key: 'kwaliteit' as const, label: 'Datakwaliteit' },
];
type TabKey = (typeof TABS)[number]['key'];

const COST_LABELS: Record<string, string> = {
  labor: 'Arbeid',
  primer: 'Primer',
  glue: 'Lijm',
  leveling: 'Egaline',
  selfadhesive: 'Zelfklevend',
};

interface State {
  prices: CurrentPrice[];
  costs: CurrentCost[];
  exclusions: Exclusion[];
  kpi: KpiSettings;
  quality: QualityReport;
}

export default function Settings({ initial }: { initial: State }) {
  const [tab, setTab] = useState<TabKey>('prijzen');
  const [state, setState] = useState<State>(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function post(payload: Record<string, unknown>, okMessage?: string): Promise<boolean> {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setState({
          prices: data.prices,
          costs: data.costs,
          exclusions: data.exclusions,
          kpi: data.kpi ?? state.kpi,
          quality: state.quality,
        });
        setMessage(data.melding ?? okMessage ?? 'Opgeslagen.');
        return true;
      }
      setMessage(data.error || 'Opslaan mislukt.');
      return false;
    } catch {
      setMessage('Opslaan mislukt (netwerk).');
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    // De paginakop staat al in de bovenbalk; een tweede kop en een knop "terug
    // naar dashboard" stamden uit de tijd dat dit een losse pagina was.
    <div className="mx-auto w-full max-w-5xl">
      <div className="rounded-2xl bg-surface/70 px-5 py-3.5 text-xs leading-relaxed text-ink-mute">
        Bij elke prijs- of kostenwijziging kies je zelf vanaf wanneer hij geldt. <strong>Vanaf
        vandaag</strong> laat oude offertes met hun eigen prijs staan; <strong>met terugwerkende
        kracht</strong> rekent de hele historie opnieuw door. Het effect is meteen zichtbaar, een
        synchronisatie is er niet meer voor nodig.
      </div>

      <div className="mt-4 flex max-w-full overflow-x-auto rounded-full bg-sunk p-1 text-sm sm:w-fit">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 font-medium transition ${
              tab === t.key ? 'bg-night text-white shadow-sm' : 'text-ink-mute hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {message && (
        <div className="mt-3 rounded-lg border border-line bg-white px-4 py-2 text-sm text-ink-soft shadow-sm">
          {message}
        </div>
      )}

      <div className="mt-4">
        {tab === 'prijzen' && <PricesTab prices={state.prices} post={post} busy={busy} />}
        {tab === 'kosten' && <CostsTab costs={state.costs} post={post} busy={busy} />}
        {tab === 'uitsluitingen' && (
          <ExclusionsTab exclusions={state.exclusions} post={post} busy={busy} />
        )}
        {tab === 'definities' && (
          <Card>
            <KpiSettingsTab initial={state.kpi} />
          </Card>
        )}
        {tab === 'kwaliteit' && (
          <Card>
            <DataQualityTab report={state.quality} />
          </Card>
        )}
      </div>
    </div>
  );
}

const vandaag = () => new Date().toISOString().split('T')[0];

type Post = (payload: Record<string, unknown>, okMessage?: string) => Promise<boolean>;

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-[28px] bg-surface p-6 shadow-[0_1px_2px_rgba(19,19,19,0.04),0_18px_44px_-28px_rgba(19,19,19,0.28)]">{children}</div>;
}

// ── Vanaf wanneer geldt een wijziging ────────────────────────────────────
/**
 * Eén keuze per scherm in plaats van per regel: je verandert zelden de ene prijs
 * met terugwerkende kracht en de volgende niet. De keuze staat boven de tabel,
 * zodat je hem ziet vóór je opslaat en niet erna.
 *
 * 'terugwerkend' zet de ingangsdatum op 2000-01-01, ver vóór de oudste offerte
 * (november 2024). Dat is dezelfde datum die de snelinvoer op Controleren
 * gebruikt: een inkoopprijs die ontbrak was er altijd al, alleen niet vastgelegd.
 */
type Ingang = 'terugwerkend' | 'vandaag' | 'datum';

const BEGIN_DER_TIJDEN = '2000-01-01';

function ingangsdatum(keuze: Ingang, datum: string): string | undefined {
  if (keuze === 'terugwerkend') return BEGIN_DER_TIJDEN;
  if (keuze === 'datum') return datum || undefined;
  return undefined; // de server vult vandaag in
}

function ingangTekst(keuze: Ingang, datum: string): string {
  if (keuze === 'terugwerkend') return 'Opgeslagen met terugwerkende kracht. Alle marges zijn opnieuw berekend.';
  if (keuze === 'datum') return `Opgeslagen. Geldt voor offertes vanaf ${datum}.`;
  return 'Opgeslagen. Geldt vanaf vandaag; oudere offertes houden hun eigen prijs.';
}

function IngangKiezer({
  keuze,
  setKeuze,
  datum,
  setDatum,
}: {
  keuze: Ingang;
  setKeuze: (k: Ingang) => void;
  datum: string;
  setDatum: (d: string) => void;
}) {
  const opties: { key: Ingang; label: string; titel: string }[] = [
    { key: 'terugwerkend', label: 'Met terugwerkende kracht', titel: 'Geldt voor alle offertes, ook de oudste' },
    { key: 'vandaag', label: 'Vanaf vandaag', titel: 'Alleen offertes van vandaag en later' },
    { key: 'datum', label: 'Vanaf datum', titel: 'Zelf een ingangsdatum kiezen' },
  ];
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-hair bg-sunk/50 px-3 py-2">
      <span className="text-xs font-medium text-ink-soft">Wijziging geldt</span>
      <div className="flex rounded-full bg-sunk p-1">
        {opties.map((o) => (
          <button
            key={o.key}
            type="button"
            title={o.titel}
            onClick={() => setKeuze(o.key)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              keuze === o.key ? 'bg-night text-white shadow-sm' : 'text-ink-mute hover:text-ink'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {keuze === 'datum' && (
        <input
          type="date"
          value={datum}
          onChange={(e) => setDatum(e.target.value)}
          className="rounded border border-line px-2 py-1 text-xs tabular-nums outline-none focus:border-accent"
        />
      )}
    </div>
  );
}

// ── Prijzen ──────────────────────────────────────────────────────────────
function PricesTab({ prices, post, busy }: { prices: CurrentPrice[]; post: Post; busy: boolean }) {
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [query, setQuery] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [keuze, setKeuze] = useState<Ingang>('vandaag');
  const [datum, setDatum] = useState(vandaag);

  // Overige producten hebben hun eigen lijst hieronder, met eenheid.
  const filtered = prices.filter(
    (p) => !isExtraCode(p.code) && p.code.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <Card>
      <IngangKiezer keuze={keuze} setKeuze={setKeuze} datum={datum} setDatum={setDatum} />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Zoek P-nummer / product…"
          className="w-56 rounded-lg border border-line px-3 py-1.5 text-xs outline-none focus:border-accent"
        />
        <span className="text-xs text-ink-faint">{filtered.length} producten</span>
      </div>

      <div className="max-h-[440px] overflow-auto rounded-xl border border-line">
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 bg-sunk text-xs text-ink-mute">
            <tr className="border-b border-line">
              <th className="px-3 py-2 text-left font-medium">Product</th>
              <th className="px-3 py-2 text-left font-medium">Inkoopprijs / m² (ex btw)</th>
              <th className="px-3 py-2 text-left font-medium">Geldig sinds</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-hair">
            {filtered.map((p) => {
              const val = edits[p.code] ?? String(p.price);
              // Ook hetzelfde bedrag met een andere ingangsdatum is een wijziging:
              // Jan wilde lavasteen terugzetten naar maart en kon dat niet (2026-11-05).
              const nieuweDatum = keuze !== 'vandaag' && (ingangsdatum(keuze, datum) ?? '') !== p.effectiveFrom;
              const changed = val.trim() !== '' && (Number(val) !== p.price || nieuweDatum);
              return (
                <tr key={p.code} className="hover:bg-sunk">
                  <td className="px-3 py-2">
                    <span className="rounded bg-sunk px-1.5 py-0.5 text-xs font-medium text-ink-soft">
                      {formatProduct(p.code)}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1">
                      <span className="text-ink-faint">€</span>
                      <input
                        type="number"
                        step="0.01"
                        value={val}
                        onChange={(e) => setEdits((s) => ({ ...s, [p.code]: e.target.value }))}
                        className="w-24 rounded border border-line px-2 py-1 text-sm tabular-nums outline-none focus:border-accent"
                      />
                    </div>
                  </td>
                  <td className="px-3 py-2 text-xs text-ink-faint tabular-nums">{p.effectiveFrom <= '2000-01-01' ? 'altijd' : p.effectiveFrom}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      disabled={busy || !changed}
                      onClick={async () => {
                        const ok = await post(
                          {
                            type: 'price',
                            code: p.code,
                            price: Number(val),
                            effectiveFrom: ingangsdatum(keuze, datum),
                          },
                          ingangTekst(keuze, datum),
                        );
                        if (ok) setEdits((s) => ({ ...s, [p.code]: '' }));
                      }}
                      className={`rounded-full bg-accent px-3 py-1 text-xs font-medium text-white transition hover:bg-accent/90 disabled:opacity-40 ${changed ? 'animate-fade-in' : 'invisible'}`}
                    >
                      Opslaan
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ExtraPrices prices={prices} post={post} busy={busy} keuze={keuze} datum={datum} />

      <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-hair pt-4">
        <div>
          <label className="block text-xs text-ink-mute">Nieuw product (P-nummer of naam)</label>
          <input
            value={newCode}
            onChange={(e) => setNewCode(e.target.value)}
            placeholder="bv. P620"
            className="mt-1 w-48 rounded-lg border border-line px-3 py-1.5 text-sm outline-none focus:border-accent"
          />
        </div>
        <div>
          <label className="block text-xs text-ink-mute">Prijs / m² (ex btw)</label>
          <input
            type="number"
            step="0.01"
            value={newPrice}
            onChange={(e) => setNewPrice(e.target.value)}
            placeholder="0,00"
            className="mt-1 w-28 rounded-lg border border-line px-3 py-1.5 text-sm outline-none focus:border-accent"
          />
        </div>
        <button
          disabled={busy || !newCode.trim() || !newPrice.trim()}
          onClick={async () => {
            const ok = await post(
              {
                type: 'price',
                code: newCode,
                price: Number(newPrice),
                effectiveFrom: ingangsdatum(keuze, datum),
              },
              ingangTekst(keuze, datum),
            );
            if (ok) {
              setNewCode('');
              setNewPrice('');
            }
          }}
          className="rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-white transition hover:bg-accent/90 disabled:opacity-40"
        >
          Toevoegen
        </button>
      </div>
    </Card>
  );
}

/**
 * Overige producten (lib/extras.ts): een vaste lijst, want de app herkent alleen
 * deze codes op offertes en facturen. Eén kostprijs per eenheid, montage
 * inbegrepen — geen ondervloer of legtarief erbij.
 */
function ExtraPrices({
  prices,
  post,
  busy,
  keuze,
  datum,
}: {
  prices: CurrentPrice[];
  post: Post;
  busy: boolean;
  keuze: Ingang;
  datum: string;
}) {
  const [edits, setEdits] = useState<Record<string, string>>({});
  const huidig = new Map(prices.map((p) => [p.code.toLowerCase(), p]));
  const rowProps = { huidig, edits, setEdits, post, busy, keuze, datum };

  return (
    <div className="mt-6">
      <p className="text-sm font-medium text-ink">Overige producten</p>
      <p className="mb-2 mt-0.5 text-xs text-ink-mute">
        Trappen, plinten, tapijt, entreematten, kurkstuc, sleuven en verwijderen.
        Vul de <strong>materiaalprijs</strong> per eenheid in, zonder montage: de arbeid komt erbij
        per categorie (Instellingen → Kosten). Ze tellen niet mee in de verkochte m².
      </p>
      <PriceRows rows={EXTRA_ROWS} {...rowProps} />
      <p className="mt-5 text-sm font-medium text-ink">Vloerverwarming (installateur)</p>
      <p className="mb-2 mt-0.5 text-xs text-ink-mute">
        Inkoop per klus, op aantal groepen (staffel van de installateur). De meerprijs per groep komt
        erbij als de offerte frezen door een tegel- of betonvloer noemt.
      </p>
      <PriceRows rows={FLOOR_HEATING_PRICE_CODES} header="Inkoop incl. aanleg (ex btw)" {...rowProps} />
    </div>
  );
}

const EXTRA_ROWS = EXTRA_PRODUCTS.filter((x) => x.code !== FLOOR_HEATING_CODE && !x.zonderPrijs).map((x) => ({
  code: x.code,
  label: UNIT_LABEL[x.unit] + (x.inclArbeid ? ', incl. arbeid' : ''),
}));

function PriceRows({
  rows,
  header = 'Materiaal (ex btw)',
  huidig,
  edits,
  setEdits,
  post,
  busy,
  keuze,
  datum,
}: {
  rows: { code: string; label: string }[];
  header?: string;
  huidig: Map<string, CurrentPrice>;
  edits: Record<string, string>;
  setEdits: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  post: Post;
  busy: boolean;
  keuze: Ingang;
  datum: string;
}) {
  return (
      <div className="overflow-auto rounded-xl border border-line">
        <table className="w-full border-collapse text-sm">
          <thead className="bg-sunk text-xs text-ink-mute">
            <tr className="border-b border-line">
              <th className="px-3 py-2 text-left font-medium">Product</th>
              <th className="px-3 py-2 text-left font-medium">{header}</th>
              <th className="px-3 py-2 text-left font-medium">Geldig sinds</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-hair">
            {rows.map((x) => {
              const p = huidig.get(x.code.toLowerCase());
              const val = edits[x.code] ?? (p ? String(p.price) : '');
              const nieuweDatum = !!p && keuze !== 'vandaag' && (ingangsdatum(keuze, datum) ?? '') !== p.effectiveFrom;
              const changed = val.trim() !== '' && (Number(val) !== p?.price || nieuweDatum);
              return (
                <tr key={x.code} className="hover:bg-sunk">
                  <td className="px-3 py-2">
                    <span className="rounded bg-sunk px-1.5 py-0.5 text-xs font-medium text-ink-soft">{x.code}</span>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1">
                      <span className="text-ink-faint">€</span>
                      <input
                        type="number"
                        step="0.01"
                        value={val}
                        placeholder="—"
                        onChange={(e) => setEdits((s) => ({ ...s, [x.code]: e.target.value }))}
                        className="w-24 rounded border border-line px-2 py-1 text-sm tabular-nums outline-none focus:border-accent"
                      />
                      <span className="text-xs text-ink-faint">{x.label}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-xs text-ink-faint tabular-nums">
                    {!p ? 'nog niet ingevuld' : p.effectiveFrom <= '2000-01-01' ? 'altijd' : p.effectiveFrom}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      disabled={busy || !changed}
                      onClick={async () => {
                        const ok = await post(
                          { type: 'price', code: x.code, price: Number(val), effectiveFrom: ingangsdatum(keuze, datum) },
                          ingangTekst(keuze, datum),
                        );
                        if (ok)
                          setEdits((s) => {
                            const n = { ...s };
                            delete n[x.code];
                            return n;
                          });
                      }}
                      className={`rounded-full bg-accent px-3 py-1 text-xs font-medium text-white transition hover:bg-accent/90 disabled:opacity-40 ${changed ? 'animate-fade-in' : 'invisible'}`}
                    >
                      Opslaan
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
  );
}

// ── Kosten ───────────────────────────────────────────────────────────────
const BUILTIN_COSTS = ['labor', 'primer', 'glue', 'leveling', 'selfadhesive'];
const GLUED_COSTS = new Set(['primer', 'glue', 'leveling']);
const SELF_ADHESIVE_COSTS = new Set(['selfadhesive']);

function costLabel(key: string): string {
  return COST_LABELS[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
}

function CostsTab({ costs, post, busy }: { costs: CurrentCost[]; post: Post; busy: boolean }) {
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [newName, setNewName] = useState('');
  const [newValue, setNewValue] = useState('');
  const [keuze, setKeuze] = useState<Ingang>('vandaag');
  const [datum, setDatum] = useState(vandaag);

  const byKey = new Map(costs.map((c) => [c.key, c]));
  const extraKeys = costs
    .map((c) => c.key)
    .filter((k) => !BUILTIN_COSTS.includes(k) && !isLaborKey(k))
    .sort();
  const orderedKeys = [...BUILTIN_COSTS.filter((k) => byKey.has(k)), ...extraKeys];

  return (
    <Card>
      <IngangKiezer keuze={keuze} setKeuze={setKeuze} datum={datum} setDatum={setDatum} />

      <p className="mb-3 text-sm text-ink-mute">
        Kosten per m², ex btw. <strong>Arbeid</strong> en <strong>extra kosten</strong> gelden voor élke
        gelegde vloer — behalve waar de offerte het leggen uitsluit.
        <strong>Primer/lijm/egaline</strong> gelden alleen bij gelijmd PVC en{' '}
        <strong>zelfklevend</strong> alleen bij een zelfklevende ondervloer; die twee sluiten
        elkaar uit, een vloer krijgt er nooit allebei.
      </p>

      <div className="space-y-2">
        {orderedKeys.map((key) => {
          const c = byKey.get(key);
          const cur = c?.value ?? 0;
          const val = edits[key] ?? String(cur);
          const changed = Number(val) !== cur && val.trim() !== '';
          const scope = GLUED_COSTS.has(key)
            ? 'gelijmd PVC'
            : SELF_ADHESIVE_COSTS.has(key)
              ? 'zelfklevend'
              : 'per m²';
          return (
            <div key={key} className="flex items-center gap-3 rounded-lg border border-hair px-3 py-2">
              <span className="w-28 shrink-0 text-sm font-medium text-ink-soft">{costLabel(key)}</span>
              <span className="text-ink-faint">€</span>
              <input
                type="number"
                step="0.01"
                value={val}
                onChange={(e) => setEdits((s) => ({ ...s, [key]: e.target.value }))}
                className="w-28 rounded border border-line px-2 py-1 text-sm tabular-nums outline-none focus:border-accent"
              />
              <span className="hidden text-xs text-ink-faint sm:inline">
                {scope} · {!c?.effectiveFrom ? 'sinds —' : c.effectiveFrom <= '2000-01-01' ? 'altijd' : `sinds ${c.effectiveFrom}`}
              </span>
              <button
                disabled={busy || !changed}
                onClick={async () => {
                  const ok = await post(
                    { type: 'cost', key, value: Number(val), effectiveFrom: ingangsdatum(keuze, datum) },
                    ingangTekst(keuze, datum),
                  );
                  if (ok) setEdits((s) => ({ ...s, [key]: '' }));
                }}
                className={`ml-auto rounded-full bg-accent px-3 py-1 text-xs font-medium text-white transition hover:bg-accent/90 disabled:opacity-40 ${changed ? 'animate-fade-in' : 'invisible'}`}
              >
                Opslaan
              </button>
            </div>
          );
        })}
      </div>

      <LaborRates costs={byKey} post={post} busy={busy} keuze={keuze} datum={datum} />

      <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-hair pt-4">
        <div>
          <label className="block text-xs text-ink-mute">Nieuwe kostenpost (naam)</label>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="bv. transport"
            className="mt-1 w-48 rounded-lg border border-line px-3 py-1.5 text-sm outline-none focus:border-accent"
          />
        </div>
        <div>
          <label className="block text-xs text-ink-mute">Bedrag / m² (ex btw)</label>
          <input
            type="number"
            step="0.01"
            value={newValue}
            onChange={(e) => setNewValue(e.target.value)}
            placeholder="0,00"
            className="mt-1 w-28 rounded-lg border border-line px-3 py-1.5 text-sm outline-none focus:border-accent"
          />
        </div>
        <button
          disabled={busy || !newName.trim() || !newValue.trim() || isLaborKey(newName.trim().toLowerCase())}
          onClick={async () => {
            const ok = await post(
              {
                type: 'cost',
                key: newName.trim().toLowerCase(),
                value: Number(newValue),
                effectiveFrom: ingangsdatum(keuze, datum),
              },
              ingangTekst(keuze, datum),
            );
            if (ok) {
              setNewName('');
              setNewValue('');
            }
          }}
          className="rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-white transition hover:bg-accent/90 disabled:opacity-40"
        >
          Toevoegen
        </button>
        <p className="w-full text-xs text-ink-faint">
          Extra kosten gelden per m² op <strong>alle</strong> gematchte vloer, vanaf de ingangsdatum die
          je hierboven kiest. Niet gebruiken voor materiaal van plinten, trappen en dergelijke: dat is
          een prijs per product onder Prijzen → Overige producten.
        </p>
      </div>
    </Card>
  );
}

// Arbeid per categorie (lib/labor.ts). Zonder opgeslagen rij geldt Jans tarief van
// 2026-11-18; opslaan maakt een gewone kostenrij met sleutel "arbeid:…".
function LaborRates({
  costs,
  post,
  busy,
  keuze,
  datum,
}: {
  costs: Map<string, CurrentCost>;
  post: Post;
  busy: boolean;
  keuze: Ingang;
  datum: string;
}) {
  const [edits, setEdits] = useState<Record<string, string>>({});
  return (
    <div className="mt-6 border-t border-hair pt-4">
      <p className="text-sm font-medium text-ink">Arbeid per categorie</p>
      <p className="mb-2 mt-0.5 text-xs text-ink-mute">
        Komt bovenop de materiaalprijs van overige producten. Bij lavasteen en microcement vervangt het
        tarief het legtarief per m².
      </p>
      <div className="space-y-2">
        {LABOR_CATEGORIES.map((c) => {
          const row = costs.get(c.key);
          const cur = row?.value ?? c.fallback;
          const val = edits[c.key] ?? String(cur);
          const changed = val.trim() !== '' && Number(val) !== cur;
          return (
            <div key={c.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-hair px-3 py-2">
              <span className="w-48 shrink-0 text-sm font-medium text-ink-soft">{c.label}</span>
              <span className="text-ink-faint">€</span>
              <input
                type="number"
                step="0.01"
                value={val}
                onChange={(e) => setEdits((s) => ({ ...s, [c.key]: e.target.value }))}
                className="w-24 rounded border border-line px-2 py-1 text-sm tabular-nums outline-none focus:border-accent"
              />
              <span className="text-xs text-ink-faint">
                {c.unit}
                {c.note ? ` · ${c.note}` : ''}
                {row && row.effectiveFrom > '2000-01-01' ? ` · sinds ${row.effectiveFrom}` : ''}
              </span>
              <button
                disabled={busy || !changed}
                onClick={async () => {
                  const ok = await post(
                    { type: 'cost', key: c.key, value: Number(val), effectiveFrom: ingangsdatum(keuze, datum) },
                    ingangTekst(keuze, datum),
                  );
                  if (ok)
                    setEdits((s) => {
                      const n = { ...s };
                      delete n[c.key];
                      return n;
                    });
                }}
                className={`ml-auto rounded-full bg-accent px-3 py-1 text-xs font-medium text-white transition hover:bg-accent/90 disabled:opacity-40 ${changed ? 'animate-fade-in' : 'invisible'}`}
              >
                Opslaan
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Uitsluitingen ─────────────────────────────────────────────────────────
function ExclusionsTab({
  exclusions,
  post,
  busy,
}: {
  exclusions: Exclusion[];
  post: Post;
  busy: boolean;
}) {
  const [id, setId] = useState('');
  const [reason, setReason] = useState('');

  return (
    <Card>
      <p className="mb-3 text-sm text-ink-mute">
        Uitgesloten offertes tellen niet mee in de KPI&apos;s. Plak de <strong>Quotation ID</strong> (uit de
        offertetabel).
      </p>

      <div className="flex flex-wrap items-end gap-2 border-b border-hair pb-4">
        <div>
          <label className="block text-xs text-ink-mute">Offerte-ID</label>
          <input
            value={id}
            onChange={(e) => setId(e.target.value)}
            placeholder="quotation id…"
            className="mt-1 w-72 rounded-lg border border-line px-3 py-1.5 text-sm outline-none focus:border-accent"
          />
        </div>
        <div>
          <label className="block text-xs text-ink-mute">Reden (optioneel)</label>
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="bv. testofferte"
            className="mt-1 w-48 rounded-lg border border-line px-3 py-1.5 text-sm outline-none focus:border-accent"
          />
        </div>
        <button
          disabled={busy || !id.trim()}
          onClick={async () => {
            const ok = await post({ type: 'exclusion-add', id, reason });
            if (ok) {
              setId('');
              setReason('');
            }
          }}
          className="rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-white transition hover:bg-accent/90 disabled:opacity-40"
        >
          Uitsluiten
        </button>
      </div>

      <ul className="mt-3 space-y-1.5">
        {exclusions.length === 0 && (
          <li className="py-6 text-center text-sm text-ink-faint">Geen uitsluitingen.</li>
        )}
        {exclusions.map((e) => (
          <li
            key={e.id}
            className="flex items-center gap-3 rounded-lg border border-hair px-3 py-2 text-sm"
          >
            <code className="truncate text-xs text-ink-soft">{e.id}</code>
            {e.reason && <span className="text-xs text-ink-faint">· {e.reason}</span>}
            <button
              disabled={busy}
              onClick={() => post({ type: 'exclusion-remove', id: e.id })}
              className="ml-auto rounded-md border border-line px-2 py-1 text-xs text-ink-mute transition hover:text-crit disabled:opacity-40"
            >
              Verwijderen
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
