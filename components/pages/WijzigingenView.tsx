'use client';

import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { markeerGezien } from '@/components/layout/VersionLink';
import { ChevronDown, History, Layers, Sparkles, Wrench } from 'lucide-react';
import type { ChangelogCard, ChangelogVersion } from '@/lib/changelog';
import { SOORT_VOLGORDE } from '@/lib/changelog';
import { Badge, Empty, cn } from '@/components/ui';
import { BENTO, DetailsLabel, InsightCard, type Insight } from '@/components/overview/cards';

const MAAND = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];

function datumTekst(v: ChangelogVersion): string {
  const [j, m, d] = v.datum.split('-').map(Number);
  return v.archief ? `${MAAND[m - 1]} ${j}` : `${d} ${MAAND[m - 1]} ${j}`;
}

/** **vet** en `code` uit de markdown; de rest is platte tekst. */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**') ? (
          <strong key={i} className="font-semibold text-ink">{p.slice(2, -2)}</strong>
        ) : p.startsWith('`') && p.endsWith('`') ? (
          <code key={i} className="rounded bg-[#f1eee8] px-1 py-px text-[0.92em]">{p.slice(1, -1)}</code>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

const REPO = 'https://github.com/Janvanoo4623/vloeruniq-kpi-dashboard/commit/';

/** "b00320b, 9902fd0; 15 prijzen …" → de hashes als link naar de code, de rest als tekst. */
function CommitLinks({ text }: { text: string }) {
  const parts = text.split(/\b([0-9a-f]{7})\b/);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <a key={i} href={REPO + p} target="_blank" rel="noreferrer" className="font-mono underline decoration-line underline-offset-2 hover:text-ink">
            {p}
          </a>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

const SOORT_TONE: Record<string, 'accent' | 'good' | 'warn' | 'crit' | 'oak' | 'neutral'> = {
  Rekenregel: 'warn',
  Nieuw: 'good',
  Fix: 'crit',
};

/** De secties die Jan het eerst wil lezen, in deze volgorde; de rest daarna. */
const SECTIE_VOLGORDE = ['Korte samenvatting', 'Wat Jan merkt', 'Waarom', 'Bewust niet', 'Nakijken'];

function Kaart({ k }: { k: ChangelogCard }) {
  const [open, setOpen] = useState(false);
  const secties = [...k.secties].sort((a, b) => {
    const ia = SECTIE_VOLGORDE.findIndex((s) => a.kop.startsWith(s));
    const ib = SECTIE_VOLGORDE.findIndex((s) => b.kop.startsWith(s));
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  const commit = k.velden.Commit && !/zie git log/i.test(k.velden.Commit) ? k.velden.Commit : null;
  const effect = k.velden.Effect && !/^geen/i.test(k.velden.Effect) ? k.velden.Effect : null;
  return (
    <div className="rounded-[20px] bg-[#faf8f4] p-5">
      <div className="flex flex-wrap items-center gap-1.5">
        {k.soorten.map((s) => (
          <Badge key={s} tone={SOORT_TONE[s] ?? 'neutral'}>{s}</Badge>
        ))}
        {k.velden.Onderdeel && <span className="text-[12px] text-ink-faint">· {k.velden.Onderdeel}</span>}
      </div>
      <h4 className="mt-2.5 text-[15px] font-semibold leading-snug tracking-tight text-ink">{k.titel}</h4>
      {k.velden.Wijziging && (
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-soft">
          <Inline text={k.velden.Wijziging} />
        </p>
      )}
      {effect && (
        <p className="mt-2 text-[12.5px] leading-relaxed text-ink-mute">
          <span className="font-medium text-ink-soft">Effect op de cijfers: </span>
          <Inline text={effect} />
        </p>
      )}
      {(secties.length > 0 || commit || k.velden.Gecontroleerd) && (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="mt-3 inline-flex items-center gap-1 rounded-full text-[12.5px] font-medium text-ink-soft hover:text-ink"
          aria-expanded={open}
        >
          {open ? 'Minder' : 'Waarom en wat je merkt'}
          <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
        </button>
      )}
      {open && (
        <div className="mt-3 space-y-3 border-t border-line pt-3">
          {secties.map((s, i) => (
            <div key={i}>
              {s.kop && <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-faint">{s.kop}</p>}
              {s.regels.length === 1 ? (
                <p className="mt-1 text-[13px] leading-relaxed text-ink-soft"><Inline text={s.regels[0]} /></p>
              ) : (
                <ul className="mt-1 list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-ink-soft">
                  {s.regels.map((r, j) => <li key={j}><Inline text={r} /></li>)}
                </ul>
              )}
            </div>
          ))}
          {(k.velden.Gecontroleerd || commit) && (
            <p className="text-[12px] leading-relaxed text-ink-faint">
              {k.velden.Gecontroleerd && <>Gecontroleerd: {k.velden.Gecontroleerd}</>}
              {k.velden.Gecontroleerd && commit && ' · '}
              {commit && <>Commit <CommitLinks text={commit} /></>}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Versie({ v, children }: { v: ChangelogVersion; children: ReactNode }) {
  return (
    <section className={cn(BENTO, 'grid gap-4 p-6 md:grid-cols-[180px_1fr]')}>
      <div>
        <p className="font-mono text-[13px] font-semibold text-ink">v{v.versie}</p>
        <p className="mt-0.5 text-[12.5px] text-ink-mute first-letter:uppercase">{datumTekst(v)}</p>
        {v.archief && <p className="mt-2 text-[11.5px] leading-snug text-ink-faint">Achteraf samengevat uit de commits</p>}
        {v.thema && !/^\(/.test(v.thema) && <p className="mt-2 text-[12.5px] font-medium text-ink-soft first-letter:uppercase">{v.thema}</p>}
      </div>
      <div className="min-w-0 space-y-3">{children}</div>
    </section>
  );
}

export default function WijzigingenView({ versies }: { versies: ChangelogVersion[] }) {
  const [soort, setSoort] = useState<string | null>(null);
  useEffect(() => markeerGezien(), []);

  const kaartenTotaal = versies.reduce((n, v) => n + v.kaarten.length, 0);
  const soorten = useMemo(() => {
    const tel = new Map<string, number>();
    for (const v of versies) for (const k of v.kaarten) for (const s of k.soorten) tel.set(s, (tel.get(s) ?? 0) + 1);
    return [...tel.entries()].sort(
      (a, b) => (SOORT_VOLGORDE.indexOf(a[0]) + 1 || 99) - (SOORT_VOLGORDE.indexOf(b[0]) + 1 || 99),
    );
  }, [versies]);

  const laatste = versies.find((v) => !v.archief);
  const rekenregels = soorten.find(([s]) => s === 'Rekenregel')?.[1] ?? 0;
  const eerste = versies[versies.length - 1];
  const inzichten: Insight[] = [
    laatste && {
      Icon: Sparkles,
      tone: 'brand' as const,
      text: `Laatste versie **v${laatste.versie}** (${datumTekst(laatste)}): ${laatste.kaarten.map((k) => k.titel).join('; ') || 'kleine aanpassingen'}.`,
    },
    {
      Icon: Layers,
      tone: 'neutral' as const,
      text: `**${kaartenTotaal}** wijzigingen met uitleg sinds 18 november; daarvoor per maand samengevat${eerste ? `, terug tot ${datumTekst(eerste)}` : ''}.`,
    },
    rekenregels > 0 && {
      Icon: Wrench,
      tone: 'neutral' as const,
      text: `**${rekenregels}** keer veranderde een rekenregel. Bij elke kaart staat wat dat met de cijfers deed.`,
    },
  ].filter(Boolean) as Insight[];

  const zichtbaar = versies
    .map((v) => ({ v, kaarten: soort ? v.kaarten.filter((k) => k.soorten.includes(soort)) : v.kaarten }))
    .filter(({ v, kaarten }) => (soort ? kaarten.length > 0 : v.kaarten.length > 0 || v.notities.length > 0));

  return (
    <div className="space-y-5">
      <InsightCard title="Wat er veranderd is" items={inzichten} />

      <DetailsLabel>Alle versies</DetailsLabel>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter op soort wijziging">
        {[null, ...soorten.map(([s]) => s)].map((s) => (
          <button
            key={s ?? 'alles'}
            type="button"
            onClick={() => setSoort(s)}
            className={cn(
              'rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors',
              soort === s ? 'bg-night text-white' : 'bg-surface text-ink-soft hover:text-ink',
            )}
            aria-pressed={soort === s}
          >
            {s ?? 'Alles'}
            {s && <span className="ml-1 opacity-60">{soorten.find(([x]) => x === s)?.[1]}</span>}
          </button>
        ))}
      </div>

      {zichtbaar.length === 0 && <Empty>Geen wijzigingen van deze soort.</Empty>}

      <div className="space-y-4">
        {zichtbaar.map(({ v, kaarten }) => (
          <Versie key={v.versie} v={v}>
            {kaarten.map((k, i) => <Kaart key={i} k={k} />)}
            {!soort && v.notities.length > 0 && (
              <div className={cn(kaarten.length > 0 && 'pt-1')}>
                {kaarten.length > 0 && (
                  <p className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
                    <History className="h-3.5 w-3.5" /> Kleinere punten
                  </p>
                )}
                <ul className="list-disc space-y-1.5 pl-5 text-[13px] leading-relaxed text-ink-soft">
                  {v.notities.map((n, i) => <li key={i}><Inline text={n} /></li>)}
                </ul>
              </div>
            )}
          </Versie>
        ))}
      </div>
    </div>
  );
}
