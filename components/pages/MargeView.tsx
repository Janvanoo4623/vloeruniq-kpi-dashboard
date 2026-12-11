'use client';

import { formatEuro, formatNumber, formatPercent } from '@/lib/format';
import { useDashboard } from '@/components/layout/DashboardProvider';
import ChartCard from '@/components/ChartCard';
import ProductsTable from '@/components/ProductsTable';
import AttentionTable from '@/components/AttentionTable';
import EmptyState from '@/components/pages/EmptyState';
import InstallMixPanel from '@/components/pages/InstallMixPanel';
import { perM2Stats } from '@/lib/insights';
import { MARGE_DOEL_PER_M2, MARGE_MIN_PER_M2, kortingsRuimte } from '@/lib/marge-doel';
import type { InstallMixPoint, InstallModeStat, ProductSpread } from '@/lib/insights';
import ProductSpreadPanel from '@/components/pages/ProductSpreadPanel';
import InvoicedMarginPanel from '@/components/pages/InvoicedMarginPanel';
import PriceSensitivityPanel from '@/components/pages/PriceSensitivityPanel';
import type { PriceSensitivity } from '@/lib/price-sensitivity';
import { AlertTriangle, Factory, Layers, Receipt, Ruler, TrendingUp } from 'lucide-react';
import HeroCard, { MiniStat } from '@/components/page/HeroCard';
import HighlightChart, { kortEuro } from '@/components/page/HighlightChart';
import { DetailsLabel, InsightCard, StatTile, type Insight } from '@/components/overview/cards';

/** Alles over marge op één plek: de curve, per product, en waar het misgaat. */
export default function MargeView({
  installTotals,
  installByQuarter,
  spread,
  sensitivity,
}: {
  installTotals: InstallModeStat[];
  installByQuarter: InstallMixPoint[];
  spread: ProductSpread[];
  sensitivity: PriceSensitivity;
}) {
  const { snap, pricedCodes, invoicedMargin, today } = useDashboard();
  const totals = snap?.revenue.totals;
  if (!snap || !totals) return <EmptyState />;

  // Alles per m² komt uit de vloerregels van de gekozen periode, niet uit de
  // snapshot-totalen: die deelden de héle offerte-omzet door alleen vloer-m².
  const perM2 = perM2Stats(snap.quotations);
  const dekking = perM2.m2Total > 0 ? (perM2.m2Priced / perM2.m2Total) * 100 : null;

  // Inzichten voor "In het kort": een prijsstap, de beste legwijze, en hoeveel
  // vloer nog zonder inkoopprijs is.
  const extraPerEuro = sensitivity.m2Total;
  const { cheaper, pricier } = sensitivity.winRate;
  const modi = installTotals.filter((t) => t.marginPct != null && t.m2 > 200).sort((a, b) => (b.marginPct ?? 0) - (a.marginPct ?? 0));
  const besteModus = modi[0];
  const slechtsteModus = modi[modi.length - 1];
  const zonder = perM2.m2Total - perM2.m2Priced;
  // Jans grens per offerte (2026-12-11): doel €20/m², minimum €14/m², hele offerte.
  const ruimtes = snap.quotations
    .filter((q) => q.status === 'accepted')
    .map(kortingsRuimte)
    .filter((k) => k != null);
  const onderMin = ruimtes.filter((k) => k.niveau === 'onder-minimum');
  const bovenDoel = ruimtes.filter((k) => k.niveau === 'boven-doel').length;
  const inzichten: Insight[] = [
    {
      Icon: TrendingUp,
      tone: 'brand',
      text: `**+€ 1 per m²** had de afgelopen twaalf maanden **${formatEuro(extraPerEuro)}** extra marge opgeleverd${
        cheaper != null && pricier != null
          ? pricier >= cheaper
            ? ` — en duurdere offertes worden niet minder vaak gewonnen (${formatPercent(pricier)} tegen ${formatPercent(cheaper)}).`
            : pricier >= cheaper - 3
            ? ` — en duurdere offertes worden nauwelijks minder vaak gewonnen (${formatPercent(pricier)} tegen ${formatPercent(cheaper)}).`
            : `, maar duurdere offertes worden minder vaak gewonnen (${formatPercent(pricier)} tegen ${formatPercent(cheaper)}).`
          : '.'
      }`,
    },
    ...(ruimtes.length >= 5
      ? [
          {
            Icon: Ruler,
            tone: onderMin.length > 0 ? ('warn' as const) : ('neutral' as const),
            text: `**${bovenDoel} van de ${ruimtes.length}** geaccepteerde offertes halen het doel van €${MARGE_DOEL_PER_M2} marge per m²${
              onderMin.length > 0
                ? `; **${onderMin.length}** zitten onder het minimum van €${MARGE_MIN_PER_M2} (samen ${formatEuro(-onderMin.reduce((n, k) => n + k.totMinimum, 0))} te weinig).`
                : ` en geen enkele zit onder het minimum van €${MARGE_MIN_PER_M2}.`
            } Per offerte staat de ruimte voor korting in het offertevenster.`,
          },
        ]
      : []),
    ...(besteModus && slechtsteModus && besteModus !== slechtsteModus
      ? [
          {
            Icon: Layers,
            tone: 'neutral' as const,
            text: `${besteModus.label} levert **${formatPercent(besteModus.marginPct)}** marge op, ${slechtsteModus.label.toLowerCase()} **${formatPercent(slechtsteModus.marginPct)}**.`,
          },
        ]
      : []),
    ...(zonder > 0
      ? [
          {
            Icon: AlertTriangle,
            tone: 'warn' as const,
            text: `**${formatNumber(zonder)} m²** in deze periode heeft nog geen inkoopprijs en telt niet mee. Vul die aan op Controleren.`,
          },
        ]
      : []),
  ];
  const weken = today.bars.weeks;

  return (
    <div className="space-y-5">
      {/* 1. Kerngetal en duiding */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.2fr_1fr]">
        <HeroCard
          label="Marge per verkochte m²"
          status={dekking != null ? `${formatPercent(dekking)} van de m² beprijsd` : undefined}
          tone={dekking != null && dekking < 80 ? 'warn' : 'neutral'}
          value={perM2.marginPerM2 ?? 0}
          format={(v) => formatEuro(v, true)}
          sub={
            <>
              {formatEuro(perM2.revenuePerM2, true)} omzet − {formatEuro(perM2.costPerM2, true)} kostprijs per m² · vloerregels, ex btw
            </>
          }
          href="/controleren"
          hrefLabel="Ontbrekende inkoopprijzen aanvullen"
        >
          <MiniStat label="Totale marge" value={formatEuro(totals.totalMargin)} sub={`${formatPercent(totals.avgMarginPct)} van de omzet`} />
          <MiniStat label="Marge op de vloer" value={formatPercent(perM2.marginPct)} sub="van de vloeromzet" bar={perM2.marginPct != null ? perM2.marginPct / 100 : null} />
          <MiniStat
            label="Marge per m² zonder korting"
            value={formatEuro(perM2.marginBeforeDiscountPerM2, true)}
            sub={`${formatPercent(perM2.marginBeforeDiscountPct)} · korting kost ${formatEuro(perM2.discountPerM2, true)} per m²`}
          />
          <MiniStat
            label="Per m², hele offerte met plinten, trappen enz."
            value={formatEuro(perM2.wholeMarginPerM2, true)}
            sub={`${formatPercent(perM2.wholeMarginPct)} van ${formatEuro(perM2.wholeRevenuePerM2, true)} omzet per m²`}
          />
        </HeroCard>
        <InsightCard items={inzichten} />
      </div>

      {/* 2. Tegels */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile Icon={Receipt} label="Omzet per m²" value={formatEuro(perM2.revenuePerM2, true)} sub={perM2.discountPerM2 ? `na ${formatEuro(perM2.discountPerM2, true)} korting · ${formatEuro(perM2.revenueBeforeDiscountPerM2, true)} op de offerte` : 'wat de vloer opbrengt'} />
        <StatTile
          Icon={Factory}
          label="Kostprijs per m²"
          value={formatEuro(perM2.costPerM2, true)}
          sub={`${formatEuro(perM2.purchasePerM2, true)} inkoop + ${formatEuro(perM2.underlayPerM2, true)} ondervloer + ${formatEuro(perM2.laborPerM2, true)} arbeid`}
        />
        <StatTile Icon={Ruler} label="Verkochte m²" value={formatNumber(perM2.m2Total)} sub={`${formatNumber(perM2.m2Priced)} met inkoopprijs`} bars={weken.filter((w) => !w.current).map((w) => w.m2)} />
        <StatTile
          Icon={AlertTriangle}
          label="Zonder inkoopprijs"
          href="/controleren"
          value={`${formatNumber(zonder)} m²`}
          sub={zonder > 0 ? 'telt niet mee in de marge — aanvullen op Controleren' : 'alles beprijsd'}
        />
      </div>

      {/* 3. Hoofdgrafiek */}
      <HighlightChart
        series={[
          {
            key: 'marge',
            label: 'Marge €',
            title: 'Marge per week · laatste 12 weken',
            fmt: (v) => formatEuro(v),
            axisFmt: kortEuro,
            points: weken.map((w) => ({ label: w.label, value: w.margin, current: w.current })),
          },
          {
            key: 'pct',
            label: 'Marge %',
            title: 'Marge % per week',
            fmt: (v) => formatPercent(v),
            axisFmt: (v) => `${Math.round(v)}%`,
            total: (() => {
              const r = weken.filter((w) => !w.current).reduce((t, w) => t + w.revenue, 0);
              const m = weken.filter((w) => !w.current).reduce((t, w) => t + w.margin, 0);
              return r > 0 ? Math.round((m / r) * 1000) / 10 : 0;
            })(),
            sub: 'gemiddeld over de volle weken',
            points: weken.map((w) => ({ label: w.label, value: w.revenue > 0 ? Math.round((w.margin / w.revenue) * 1000) / 10 : 0, current: w.current })),
          },
        ]}
        footnote="De lopende week staat lichter: die is nog niet af"
      />

      {/* 4. Verdieping */}
      <DetailsLabel />

      <InvoicedMarginPanel data={invoicedMargin} quotationMargin={totals.totalMargin} pricedCodes={pricedCodes} />

      <InstallMixPanel totals={installTotals} byQuarter={installByQuarter} />

      <ChartCard title="Per vloerproduct" subtitle="Omzet, m² en marge per product">
        <ProductsTable rows={snap.topProducts} />
      </ChartCard>

      <ProductSpreadPanel products={spread} />

      <PriceSensitivityPanel data={sensitivity} />

      <ChartCard
        title="Aandachtspunten"
        subtitle="Waar je te weinig verdient, en waar de prijsdekking onvolledig is — ontbrekende inkoopprijzen staan op Controleren"
      >
        <AttentionTable rows={snap.quotations} pricedCodes={pricedCodes} />
      </ChartCard>
    </div>
  );
}
