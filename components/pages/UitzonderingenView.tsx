'use client';

import { useState } from 'react';
import { Ban, Pencil, TrendingDown, TrendingUp } from 'lucide-react';
import type { ExceptionsOverview } from '@/lib/exceptions';
import { formatEuro, formatPercent, formatProduct } from '@/lib/format';
import { STATUS_LABEL, STATUS_STYLE } from '@/components/QuotationModal';
import { Badge, Empty, Panel, cn } from '@/components/ui';
import HeroCard, { MiniStat } from '@/components/page/HeroCard';
import { DetailsLabel, InsightCard, type Insight } from '@/components/overview/cards';

/**
 * Elke handmatige ingreep op één plek, mét het effect dat hij op de marge heeft.
 * Zonder dit overzicht is een correctie onzichtbaar zodra de modal dicht is,
 * terwijl hij wél in elke KPI doorwerkt.
 */
export default function UitzonderingenView({ data }: { data: ExceptionsOverview }) {
  const { corrections, exclusions, totalEffect } = data;
  const noLaborCount = corrections.filter((c) => c.noLabor).length;
  const priceCount = corrections.filter((c) => c.prices.length > 0).length;

  const grootste = [...corrections].filter((c) => c.effect != null).sort((x, y) => Math.abs(y.effect ?? 0) - Math.abs(x.effect ?? 0))[0];
  const inzichten: Insight[] = [
    {
      Icon: Pencil,
      tone: 'neutral',
      text: `**${corrections.length}** offertes zijn met de hand bijgesteld${
        [priceCount > 0 && `${priceCount}× een eigen inkoopprijs`, noLaborCount > 0 && `${noLaborCount}× los verkocht zonder leggen`].filter(Boolean).length > 0
          ? ': ' + [priceCount > 0 && `${priceCount}× een eigen inkoopprijs`, noLaborCount > 0 && `${noLaborCount}× los verkocht zonder leggen`].filter(Boolean).join(', ')
          : ''
      }.`,
    },
  ];
  if (grootste) {
    inzichten.push({
      Icon: (grootste.effect ?? 0) >= 0 ? TrendingUp : TrendingDown,
      tone: 'neutral',
      text: `Grootste effect: **${grootste.customerName || grootste.name}**, ${formatEuro(grootste.effect)} op de marge.`,
    });
  }
  inzichten.push({
    Icon: Ban,
    tone: exclusions.length > 0 ? 'warn' : 'neutral',
    text: exclusions.length > 0 ? `**${exclusions.length}** offertes zijn uitgesloten en tellen nergens mee.` : 'Er zijn geen offertes uitgesloten.',
  });

  return (
    <div className="space-y-5">
      {/* 1. Kerngetal en duiding */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.2fr_1fr]">
        <HeroCard
          label="Effect van correcties op de marge"
          status={`${corrections.length + exclusions.length} ingrepen`}
          tone="neutral"
          value={totalEffect}
          format={(v) => formatEuro(v)}
          sub="Het verschil met hoe de marge zou zijn zonder handmatige correcties · ex btw"
        >
          <MiniStat label="Gecorrigeerde offertes" value={String(corrections.length)} sub={[priceCount > 0 && `${priceCount}× prijs`, noLaborCount > 0 && `${noLaborCount}× los verkocht`].filter(Boolean).join(' · ') || 'geen'} />
          <MiniStat label="Uitgesloten" value={String(exclusions.length)} sub="tellen nergens in mee" />
        </HeroCard>
        <InsightCard items={inzichten} footer={<p className="text-[12px] leading-relaxed text-ink-faint">Hoe minder ingrepen, hoe beter de bron klopt. Een correctie werkt direct en met terugwerkende kracht; een nieuwe sync overschrijft hem niet.</p>} />
      </div>

      <DetailsLabel>Alle ingrepen</DetailsLabel>

      <Panel
        title="Correcties per offerte"
        subtitle="Werken direct en met terugwerkende kracht — een re-sync overschrijft ze niet"
        bodyClassName="p-0"
      >
        {corrections.length === 0 ? (
          <Empty>Nog geen correcties. Die zet je in een offerte via het potloodje.</Empty>
        ) : (
          <ul className="divide-y divide-hair">
            {corrections.map((c) => (
              <li key={c.id} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13.5px] font-semibold text-ink">
                        {c.customerName || c.name || 'Offerte'}
                      </span>
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ring-inset',
                          STATUS_STYLE[c.status],
                        )}
                      >
                        {STATUS_LABEL[c.status]}
                      </span>
                      <span className="text-[11.5px] text-ink-faint">{c.date}</span>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {c.noLabor && (
                        <Badge tone="accent">
                          <Pencil size={9} strokeWidth={2.6} /> los verkocht — geen arbeid
                        </Badge>
                      )}
                      {c.prices.map((p) => (
                        <Badge key={p.code} tone="oak">
                          <Pencil size={9} strokeWidth={2.6} />
                          {formatProduct(p.code)}{' '}
                          {p.basePrice != null && (
                            <span className="opacity-70">{formatEuro(p.basePrice, true)} →</span>
                          )}
                          <strong>{formatEuro(p.price, true)}</strong>/m²
                        </Badge>
                      ))}
                    </div>

                    {c.note && <p className="mt-2 text-[12px] italic text-ink-mute">“{c.note}”</p>}
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="text-[10.5px] uppercase tracking-wide text-ink-faint">
                      Effect op de marge
                    </p>
                    <p
                      className={cn(
                        'flex items-center justify-end gap-1 text-[15px] font-bold tabular-nums',
                        (c.effect ?? 0) >= 0 ? 'text-good' : 'text-crit',
                      )}
                    >
                      {(c.effect ?? 0) >= 0 ? (
                        <TrendingUp size={13} strokeWidth={2.6} />
                      ) : (
                        <TrendingDown size={13} strokeWidth={2.6} />
                      )}
                      {formatEuro(c.effect)}
                    </p>
                    <p className="text-[11px] text-ink-faint">
                      {formatEuro(c.marginWithout)} → {formatEuro(c.margin)} (
                      {formatPercent(c.marginPct)})
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title="Uitgesloten offertes"
        subtitle="Volledig buiten alle cijfers gehouden — bijvoorbeeld een testofferte of een dubbeling"
        bodyClassName="p-0"
      >
        {exclusions.length === 0 ? (
          <Empty>Geen offertes uitgesloten.</Empty>
        ) : (
          <ul className="divide-y divide-hair">
            {exclusions.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-[13px] font-medium text-ink">
                    <Ban size={13} strokeWidth={2.2} className="shrink-0 text-warn" />
                    {e.quotation?.customerName || e.quotation?.name || e.id}
                  </p>
                  {e.reason && <p className="mt-0.5 pl-5 text-[12px] text-ink-mute">{e.reason}</p>}
                </div>
                <span className="ml-auto shrink-0 text-[12px] tabular-nums text-ink-faint">
                  {e.quotation ? formatEuro(e.quotation.revenueExVat) : '—'}
                </span>
                <TerugzettenKnop id={e.id} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

/** Uitsluiting ongedaan maken: de offerte telt daarna weer overal mee. */
function TerugzettenKnop({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const [fout, setFout] = useState(false);
  async function terug() {
    setBusy(true);
    setFout(false);
    try {
      const res = await fetch('/api/overrides', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quotationId: id, type: 'exclude', excluded: false }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error();
      window.location.reload();
    } catch {
      setFout(true);
      setBusy(false);
    }
  }
  return (
    <button
      type="button"
      onClick={terug}
      disabled={busy}
      className={cn(
        'shrink-0 rounded-full border border-line px-3 py-1 text-[12px] font-medium transition hover:text-ink disabled:opacity-40',
        fout ? 'text-crit' : 'text-ink-soft',
      )}
    >
      {busy ? '…' : fout ? 'Mislukt — opnieuw' : 'Terugzetten'}
    </button>
  );
}
