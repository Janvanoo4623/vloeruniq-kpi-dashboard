# Data model & business logic

This is the faithful port of the Apps Script's computation. **When numbers must be verified,
they must match the Google Sheet `Overview` tab** (reference values at the bottom).

All terms are kept in the original Dutch where they are domain terms (`omzet` = revenue,
`vloer` = floor, `marge` = margin, `doorlooptijd` = run time, `leadbron` = lead source).

---

## Constants

```
LABOR_COST_PER_M2    = 17.00   # fixed labour cost per m²
PRIMER_COST_PER_M2   = 0.75    # primer for glued PVC
GLUE_COST_PER_M2     = 1.36    # Uzin KS2000 glue
LEVELING_COST_PER_M2 = 2.99    # Egaline C Cotap leveling cement
DAYS_LOOKBACK        = 90      # window for quotations + won deals
```

## Price map (the `Config` tab equivalent)

A list of `match → purchase price ex VAT per m²` entries, of two kinds:

- **P-numbers**: keys matching `^P\d{3}$` (e.g. `P620 → 11.85`). Matched against the regex
  `P\d{3}` found anywhere in a line-item description.
- **Name matches**: free-text keys (e.g. `VT Wonen Herringbone Klik → 24.98`). Matched
  case-insensitively as a substring. **Sorted longest-first** so the most specific name wins
  (`VT Wonen Herringbone Klik` before `VT Wonen Herringbone`).

The full default map is in `lib/teamleader/price-map.ts` (ported from `DEFAULT_PRICE_MAP`).
It is editable at runtime via the stored config (see `lib/store.ts` → `getConfig/setConfig`).

---

## Revenue & margin (per quotation)

Quotations are fetched for three statuses over the lookback window:

| Status | Date filter | Date used for "relevant date" |
| --- | --- | --- |
| `accepted` | `updated_at >= cutoff` | `updated_at` (date accepted) |
| `open` | `created_at >= cutoff` | `created_at` |
| `refused` | `updated_at >= cutoff` | `updated_at` (date refused) |

`cutoff = today − 90 days`. For each quotation we pull `quotations.info` and walk every
`grouped_lines[].line_items[]`.

### Which line items count as "floor" (`vloer`)

A line item is included in floor revenue/m² if:

```
description does NOT contain "trap"          # exclude stair renovation (traprenovatie)
AND NOT ( description matches /kitt/i         # exclude "kitten langs wand" finishing lines,
          AND description has NO P-number )   #   but never a priced floor line
AND ( description matches /P\d{3}/i           # has a P-number
      OR description starts with one of:      # ^(pvc|visgraat|stroken|tegels|hongaarse|
         pvc, visgraat, stroken, tegels,      #   weense|klik|vt wonen)
         hongaarse, weense, klik, vt wonen )
```

> The finishing-line exclusion (`FINISHING_RE = /kitt/i` in `matching.ts`) was added
> after feedback (2026-07-13): offerte 1003 billed 254 m² = 159 m² vloer
> ("PVC Stroken P410 … incl. 6% snijverlies … lijmen en leggen") + 95 m²
> ("PVC vloer snijden en kitten langs wand"). The finishing line starts with a floor
> type and so was wrongly counted as extra floor. **Match `kitten` only — never
> `snij`:** every real floor line carries "incl. X% snijverlies", so a `/snij/`
> match zeroed all floor (fixed 2026-07-15). The P-number guard guarantees a priced
> floor line is never dropped even if its text mentions kit.

For each matched line item:
- `totalM2 += quantity`
- `omzetVloer += line.total.tax_exclusive.amount`

### Price match (for cost)

For each matched floor line, find a purchase price:
1. **P-number first**: take the first `/P\d{3}/` in the (uppercased) description; if it exists in
   the price map's P-numbers, use that price.
2. **Else name match**: first name entry (longest-first) whose text is a substring of the
   lowercased description.

If a price is found, compute material cost per m². The **install mode** decides the
underlay surcharge — a line gets exactly one of the three, never two:

```
installMode = "selfadhesive" if description matches /zelfklev/i    # 5.92
              "glued"        elif description matches /lijm/i      # 0.75 + 1.36 + 2.99
              "click"        else                                  # 0 — underlay is in the plank

materialCostPerM2 = matchedPrice + underlaySurcharge(installMode)
totalCost   += materialCostPerM2 * quantity
m2WithMatch += quantity
hasMatch     = true
```

> **Match `zelfklev`, never `ondervloer`** (added 2026-08-20). The only self-adhesive
> line in production spells it wrong — "Incl. zelfklevende **onvervloer**, en leggen" —
> so an `ondervloer` rule misses it, while hitting the six klik-PVC lines that read
> "met geïntegreerde 10db ondervloer", where the underlay is part of the plank and must
> **not** be charged. Wrong in both directions. `zelfklev` occurs nowhere else in the
> 103 real line descriptions. Same discipline as the `/snij/` lesson above.

### Labour (legservice)

Labour is **per line**, not a flat rate over all matched m² — a floor sold without
installation carries none. The exclusion is tested **before** the word "leggen"
itself, because `"excl. leggen klik pvc"` contains "leggen":

```
laborRule = "excluded" if  /\b(excl\.?|exclusief|ex\.?|zonder)\s*(het\s+)?leg(gen|service)?\b
                           |\balleen\s+(leveren|levering)\b/i
            "included" elif /\bleg(gen|service)\b|\bgelegd\b|\bmont(age|eren)\b/i
            "unknown"  else
laborPerM2 = 0 if laborRule == "excluded" else LABOR_COST_PER_M2
laborCost += laborPerM2 * quantity
```

Derived from **all 28 distinct "leggen/leveren" phrasings** in the 315 stored line
descriptions — not from a guess at what the text might say. Result: **279 included,
11 excluded, 25 silent**. Median €/m² confirms the language: ~€51 installed vs ~€28
supply-only.

> Note the bare **"Ex legservice"** (no "cl"). A pattern built on `excl` alone read it
> as installed and quietly charged €17/m² over 51 m². It was found by diffing margins
> before and after the first backfill and chasing the one change the rules did not
> explain — which is why that diff is part of the procedure, not an optional check.

The silent ones keep their labour but set `laborRule: 'unknown'`, which raises
`needsReview` on the quotation so it surfaces for a human instead of being guessed.
Most price as supply-only; at least one does not (€48,76/m²) — which is exactly why
the rule flags rather than assumes.

### Per-quotation margin

```
if hasMatch and m2WithMatch > 0:
    finalCost  = totalCost + laborCost
    cost       = round2(finalCost)
    margin     = round2(omzetVloer - finalCost)         # margin is on FLOOR revenue only
    marginPct  = round1(margin / omzetVloer * 100)
    matchCoverage = round1(m2WithMatch / totalM2 * 100)
    verified   = (matchCoverage == 100 and margin present)
prijsPerM2 = omzetVloer / totalM2
```

> **Important:** margin is computed against `omzetVloer` (floor revenue), **not** the full
> quotation total. Skirting boards, assembly, etc. are excluded from both cost and the revenue
> margin is measured against.

### Per-quotation row (for the table)

`[ id, name, dealId, customerName, status, dateCreated, dateAccepted, month, quarter, year,
   revenueExVat, revenueInclVat, omzetVloer, totalM2, prijsPerM2, cost, margin, marginPct,
   matchCoverage, verified ]`

`customerName` comes from the **customer lookup**: `deals.list` (won/open/lost) with
`include: lead.customer`, building `dealId → contact "first last"` or `company name`.

---

### Margins are computed at READ time (2026-09-09)

`lib/resolve.ts` recomputes every quotation's margin on each render, from the
price list and cost settings **as they applied on the quotation's date**. What
the sync stores is what was *sold* — description, m², revenue, install mode,
whether installation was included — not what it cost.

Before this, `matching.ts` froze purchase price, underlay and labour into each
line at sync time. A price you changed afterwards did nothing except for the
quotations the 90-day window happened to refetch. Jan lowered the labour rate
from €17 to €11 on 2026-08-25 and it reached 53 of 18,060 priced m².

Consequences:

- A price or cost edit is visible **immediately**, no sync and no backfill.
- `effective_from` decides how far back it reaches: Instellingen offers *vanaf
  vandaag*, *met terugwerkende kracht* (2000-01-01) or a date you pick.
- Two rows with the same `effective_from`: the **last inserted** wins
  (`getPriceRows`/`getCostRows` order by effective_from, then id).
- The stored per-line components remain the floor: if no price row matches, the
  synced value still applies, so an empty price list can never silently zero
  every margin.

Verified against production on 2026-09-09: the resolver reproduced all 843
stored margins to the cent before the labour rate was backdated.

### Per-quotation manual corrections (overrides)

Feedback (2026-07-13) added two one-off, per-quotation corrections, stored in
`quotation_overrides` and applied at **read time** (now in `lib/resolve.ts`) so
they take effect **instantly and retroactively** — no re-sync, works on any
stored quotation regardless of age:

- **Special purchase price per floor line** (`prices[code] = €/m²`): overrides the
  matched purchase price for that one quotation only (e.g. the voetbalkantine
  800 m² special buy). Set per line code in the QuotationModal.
- **`no_labor` (los verkocht — geen legservice)**: drops the labour €/m² for a
  floor sold without installation.

Since 2026-09-09 a third kind exists: **free-field corrections** (`fields` jsonb
on the offerte-level row). Per quotation: revenue ex VAT, floor revenue, status,
created and decision date. Per floor line (keyed by position): product, m²,
revenue, underlay €/m², labour €/m². Empty means "take what Teamleader says".
Line corrections are ignored once the line count changes — the quotation was
revised in Teamleader and they no longer refer to the same rows.

Customer name, city and postcode are deliberately **not** editable: the customer
and region analyses key on them, and a hand-typed name would silently drift from
Teamleader.

Requires one manual migration: `alter table quotation_overrides add column if not
exists fields jsonb;`. Until it runs, everything keeps working and saving a field
correction returns a readable message instead of a database error.

## Run time (`doorlooptijd`)

From won deals (`deals.list` `status: won`, `updated_since: cutoff`), then `deals.info` each:

```
datumUitvoering = custom_field[CF_DATUM_UITVOERING]
doorlooptijd    = custom_field[CF_DOORLOOPTIJD]        # existing value, if any
leadbron[]      = custom_field[CF_LEADBRON]            # array, joined with ", "

skip if no datumUitvoering or no closed_at
runTimeDays = round((datumUitvoering − closed_at) / 1 day) + 1
skip if runTimeDays <= 0
```

Row: `[ dealId, title, dateAccepted(closed_at), dateExecution, runTimeDays, leadSource,
        month, quarter, year ]`

### Write-back to Teamleader

Mirroring the script, we `deals.update` the `doorlooptijd` (+ execution date + lead source)
back into Teamleader when:
- the deal is **new** to our tracking and `doorlooptijd` was empty, **or**
- the execution date **changed** since last sync (run time recomputed).

This keeps Teamleader's own reports consistent. Write-back is the only mutation this app makes.

---

## Weekly aggregation (the `Overview` tab)

Weeks use **ISO week** labels `YYYY-Www` (e.g. `2026-W25`), sorted **descending**.
The "relevant date" for a quotation is its accepted/refused date if set, else created date.

Per week, from accepted/open/refused quotations:
- `acceptedRevenue`, `openRevenue`, `refusedRevenue`
- `acceptedCount`, `openCount`, `refusedCount`
- `acceptedM2`
- `acceptedMargin`, `acceptedMarginRev` (only quotations that have a margin contribute)

Per week, from run-time rows (keyed by accepted date / `closed_at`):
- `totalDays`, `count`

Derived KPIs (per week and as grand totals):
```
conversionPct     = acceptedCount / (acceptedCount + refusedCount) * 100
avgRevenuePerDeal = acceptedRevenue / acceptedCount
avgMarginPct      = acceptedMargin / acceptedMarginRev * 100
avgRunTimeDays    = totalDays / count
```

### Revenue per lead source

Accepted quotations only. Join each quotation's `dealId` to the lead source captured in the
run-time data (`dealId → leadSource`); unknown → `Onbekend`. A deal can list multiple sources
(comma-separated); revenue is counted once **per listed source**. Sorted by revenue desc.

---

## Meta Ads — gekoppeld 2026-09-17

Zelfde tabel `ads_daily`, met kolom `platform` (`google` | `meta`); `ads_sync_meta` heeft een rij
per platform (id 1 google, id 2 meta). Migratie staat onderaan `supabase/schema.sql`. Tot die
gedraaid is valt de Google-verversing terug op de oude vorm (zonder kolom); Meta weigert dan met
een duidelijke melding, want Meta-rijen zonder platform zouden door de Google-cijfers lopen.

**Uitlezing** (`lib/meta-ads-sync.ts`): Graph API v21,
`GET act_<id>/insights?level=campaign&time_increment=1&fields=date_start,campaign_id,
campaign_name,impressions,clicks,spend,actions,action_values` over de laatste 90 dagen t/m
gisteren, plus `act_<id>/campaigns` voor status en doel. Paginering gevolgd. Koppeling in
`app_settings.ads_meta` (`{ token, accountId }`, systeemgebruiker-token met `ads_read`), of lokaal
`META_ACCESS_TOKEN` + `META_AD_ACCOUNT_ID`. `npm run ads:meta-token` test, slaat op en laadt.
Loopt mee in Vernieuwen en de cron, parallel aan Google, zonder Teamleader-lock.

**Conversies bij Meta.** Meta meldt hetzelfde contactmoment onder meerdere namen (`lead` én
`onsite_conversion.lead_grouped`); optellen telt dubbel. Per soort (leads, berichten, contact,
afspraak, aanvraag) telt de eerste naam die voorkomt — `CONVERSION_GROUPS`. Na de eerste echte
import controleren welke action-types er werkelijk in zitten; een eigen lijst kan in
`app_settings.ads_meta.conversionActions`. Gecontroleerd op de echte import (2026-09-17): kosten, klikken, vertoningen en conversies over
30 en 400 dagen cent-gelijk aan Meta's eigen accounttotalen; `lead` (23) is daar de som van
pixel-lead (19) en lead_grouped (4), dus de groepering telt niets dubbel. Eerder getest tegen een
nagebootst API-antwoord: 3 leads + 2
berichten = 5 (was 6 bij optellen), `act_`-voorvoegsel met of zonder ingevuld, verlopen token
geeft een leesbare fout.

**Omzet en marge uit Meta** = geaccepteerde offertes waarvan de deal leadbron **"Social media"**
heeft (ook facebook/instagram/meta in de naam). Die leadbron staat voor betaalde én
organische social (bevestigd door Jan, 2026-12-11).

**Tabblad Marketing** bovenaan altijd over alle kanalen: marge na marketing = totale marge −
alle advertentiekosten, balk per kanaal, rendement per kanaal. Daaronder de keuze Alle kanalen
(kanalen naast elkaar, week totaal, budget per kanaal, alle campagnes) of één kanaal (trechter,
week, budget, campagnes). Budgetten per kanaal: `app_settings.ads_budgets` (Google) en
`ads_budgets_meta`. **Overzicht**: kaarten Marketingkosten en Marge na marketing verschijnen zodra
er advertentiedata is, met pijltje tegenover de periode ervoor.

---

## Vergelijking, KPI-grafiek en openstaande stapel — sinds 2026-09-17

**Pijltjes op Overzicht.** De zes kaarten bovenaan vergelijken altijd met de even lange periode
direct ervoor (30 dagen tegenover de 30 dagen daarvoor; een eigen periode tegenover een even
lange periode ervoor), ongeacht of 'vergelijken' aanstaat. Kies je 'vorig jaar', dan wint die
keuze. Andere tabbladen tonen alleen een verschil als je vergelijken aanzet. `PeriodData.previous`.

**Verloop-grafiek op Overzicht** (`lib/kpi-series.ts`, `KpiTrendChart`): één grafiek, KPI's
aan/uit te zetten, per week of per maand. Elke eenheid krijgt een eigen as (€ links; aantallen,
procenten en dagen rechts) zodat CPC naast conversies kan. Kleur volgt de KPI, niet de rang.
Google Ads-KPI's verschijnen alleen als er Ads-data in de periode zit.

**Openstaande stapel** (Trends, `lib/open-stock.ts`): per weekeinde in de periode het aantal en
bedrag van offertes die op dat moment open stonden, plus hun gemiddelde leeftijd en hoeveel er
ouder dan 60 dagen waren. Gereconstrueerd uit aanmaakdatum en beslisdatum (geaccepteerd,
geweigerd óf verlopen): open op t = gemaakt ≤ t en geen beslissing ≤ t. Ook offertes van vóór
de periode tellen mee; uitgesloten offertes niet. Kanttekening: bij 'verlopen' is de beslisdatum
de vervaldatum uit Teamleader, niet het moment waarop de klant afhaakte.

---

## Marketing (Google Ads) — sinds 2026-09-16

Drie bronnen, bewust uit elkaar gehouden:

| Wat | Bron | Waar |
| --- | --- | --- |
| Kosten, klikken, vertoningen, **alle conversies** (`metrics.all_conversions`, op verzoek van Jan 2026-09-16: niet de hoofdkolom 'Conversies' maar alle conversieacties, ~5× zoveel) | Google Ads, per dag per campagne | tabel `ads_daily` (kolom `conversions`) |
| Omzet en marge "uit Google" | Teamleader: geaccepteerde offertes waarvan de deal leadbron **Google** heeft | `snapshot.quotations` + `runTimeRows`, `lib/ads.ts` `googleLeadStats` |
| Maandbudget | handmatig, tabblad Marketing | `app_settings.ads_budgets` (`{ default, 'YYYY-MM' }`) |

**Hoe de cijfers binnenkomen.** `lib/ads-sync.ts` haalt een GAQL-rapport op bij **GAQL.app**
(TrueClicks) en upsert dat in `ads_daily`. `GAQL_TOKEN` is óf de volledige URL van hun gehoste
MCP (`https://mcp.gaql.app/mcp/google-ads/<token>`, JSON-RPC over streamable HTTP — dit is wat
Jasper heeft, via het Loavies-account met het Vloeruniq-klantnummer) óf een los gptToken voor de
REST-API (`api.gaql.app`, wat hun npm-pakket onder water doet). De koppeling staat in
`app_settings.ads_gaql` (via `npm run ads:token`, dat hem eerst test) omdat Jasper geen rechten
heeft op de productie-omgevingsvariabelen van Vercel; de env-variabele gaat vóór als hij er is.
Dezelfde keuze als voor het Teamleader-token: server-side opslag, nooit naar de browser. Het
rapport wordt geüpsert (`FROM campaign`, per `segments.date`, alleen
rijen met vertoningen). Dat gebeurt bij **Vernieuwen** (`/api/refresh`) en bij de **cron**
(`/api/sync`), parallel aan de Teamleader-sync: eigen bron, eigen tabel, géén Teamleader-lock.
Een Ads-fout staat in `ads_sync_meta.error` en in het antwoord, maar houdt Teamleader niet tegen.
Standaard de laatste 90 dagen t/m gisteren, want Google corrigeert achteraf (ongeldige klikken,
late conversies); rijen in het venster die de run niet opnieuw aanleverde worden verwijderd.
`npm run sync:ads` doet hetzelfde met de hand, verder terug (`--days`) of uit een opgeslagen
rapport (`--from-json`); zo is de historie vanaf 2024-11-01 geladen. Let op: het token geeft
toegang tot álle Google Ads-accounts van die TrueClicks-gebruiker; de app vraagt alleen
`GOOGLE_ADS_CUSTOMER_ID` op.

**Kosten** = `cost_micros / 1e6`, onafgerond opgeslagen; afronden gebeurt bij het optellen.
Gecontroleerd op 2026-09-16: de maandtotalen uit `ads_daily` zijn cent-gelijk aan het
klantniveau-rapport van Google voor alle 23 maanden.

**Kengetallen.** CTR = klikken / vertoningen; CPC = kosten / klikken; kosten per conversie =
kosten / alle conversies (`metrics.cost_per_all_conversions` in Google).

**Wat het oplevert.** Dezelfde koppeling als de leadbron-tabel: offerte → deal → leadbron.
Een deal met "Google, Mond op mond reclame" telt mee. Marge = som van de offertemarges (alleen
offertes mét marge; het aantal zonder inkoopprijs staat ernaast). Kosten per gewonnen deal =
Ads-kosten / gewonnen Google-offertes. **Rendement Google Ads** = marge uit Google-leads − kosten.

**Marge na marketing** = totale marge van de periode − Google Ads-kosten van dezelfde periode.
Google telt een conversie op de dag van het contact, Teamleader een gewonnen offerte op de
beslisdatum; die vallen zelden in dezelfde periode, dus over korte periodes is dit een indicatie.

**Budget.** Per maand, met een standaard voor maanden zonder eigen bedrag. Voor de lopende
maand wordt het tempo doorgetrokken (uitgegeven / dagen verstreken × dagen in de maand);
signaal: >110% van budget = boven budget, >100% = net erboven, anders binnen budget.

---

## Reference values (must match — from the current Sheet `Overview`)

Use these to validate `npm run sync` output. (They reflect a 90-day window as of mid-June 2026
and will change as data changes — treat the **method** as the contract, these as a snapshot.)

| KPI | Value |
| --- | --- |
| Revenue Accepted (total) | € 298 931,82 |
| Revenue Open (total) | € 105 253,39 |
| # Quotations Accepted | 68 |
| # Quotations Open | 22 |
| # Quotations Refused | 0 |
| Conversion Rate | 100,0 % |
| Avg Revenue per Deal | € 4 396,06 |
| M² Sold | 5 166 |
| Total Margin | € 55 922,26 |
| Avg Margin | 28,4 % |
| Avg Run Time | 66,8 days |
| # Deals Tracked | 43 |

Revenue per lead source:

| Lead source | Revenue (ex VAT) | # Deals |
| --- | --- | --- |
| Onbekend | € 136 144,28 | 26 |
| Google | € 87 195,28 | 21 |
| Mond op mond reclame | € 60 944,40 | 16 |
| Netwerk | € 17 981,73 | 5 |
| Social media | € 5 963,64 | 1 |


---

## Marge op facturen — 2026-10-01

`lib/invoiced-margin.ts`. Dezelfde marge als op de offerte, maar geteld op de **factuurdatum**.
Een factuur vindt zijn offerte via `invoices.deal_id` (Teamleader geeft `deal.id` mee in
`invoices.list`; een creditnota erft de deal van de factuur die hij crediteert). De factuur krijgt
`factuurbedrag / offerte-omzet × offertemarge`: een aanbetaling van 40% draagt 40% van de marge.
Staat geen offerte van de deal op geaccepteerd (gefactureerd terwijl de offerte op verlopen staat),
dan de versie waarvan het bedrag het dichtst bij het gefactureerde ligt.

Drie soorten, nooit bij elkaar opgeteld: marge bekend / offerte zonder inkoopprijs / zonder offerte
(geen deal: losse verkoop). Het percentage gaat alleen over de eerste.
Gemeten 2026-10-01 over alle 822 geboekte facturen: EUR 865k exact via geaccepteerde offerte,
EUR 268k via een offerte op 'verlopen' (73 offertes — eigenlijk gewonnen), EUR 462k zonder
inkoopprijs, EUR 628k zonder deal. Over de hele historie 41,8% marge op facturen vs 42,4% op offertes.

Vereist de kolom `invoices.deal_id` (zie `supabase/schema.sql`); zonder die kolom slaat de sync
hem over en toont de Marge-pagina dat de koppeling ontbreekt.

---

## Resultaat (Moneybird) — 2026-10-15

`lib/moneybird.ts` + `lib/resultaat.ts`, pagina `/resultaat`.

- **Bron kosten:** Moneybird `reports/profit_loss?granularity=month` (max. 12 maanden per aanroep),
  bedragen per grootboekrekening, gegroepeerd in directe kosten, bedrijfskosten en overige
  baten/lasten. Bevat ook bankboekingen zonder factuur.
- **Bron omzet:** Teamleader-facturen (ex btw, creditnota's eraf, NV Vloeren eruit). Moneybird kent
  omzet pas vanaf juli 2026 (Combidesk). Waar ze overlappen kwamen ze binnen 1–5% overeen; de
  pagina toont die controle.
- **Resultaat** = omzet − directe kosten − bedrijfskosten + overige baten/lasten, per hele maand
  (de periodekiezer pakt de maanden die de periode raakt).
- **Compleet vanaf** (`app_settings.moneybird_start`, standaard 2026-06): de boekhouding is in 2026
  opgebouwd (inkoop feb 0,2k → mei 44k → jun 113k). Eerdere maanden staan lichter in de grafiek en
  tellen niet mee. Instelbaar onderaan de pagina.
- **Signalen:** reclamekosten in Moneybird vs Google+Meta-uitgaven, ontbrekende loonkosten,
  omzetverschil Moneybird ↔ Teamleader.
- Token: `MONEYBIRD_TOKEN` (env) gaat vóór `app_settings.moneybird` (productie). Persoonlijk token
  per administratie, aangemaakt in Moneybird → Instellingen → Koppelingen → Externe applicaties →
  API token aanmaken; rechten verkoopfacturen, documenten, bank, instellingen.


---

## Premiumronde — 2026-10-16

**Overzicht** (`app/(dashboard)/page.tsx`): briefing in zinnen (`lib/briefing.ts`, vaste regels met
drempels, geen AI) + belijst, maanddoel als hoofdgetal (`components/overview/MonthGoal.tsx`, doelen in
`app_settings.goals`), vier tegels met weeksparklines, rest in stroken. Pijltjes kleuren pas bij
≥15% verschil én ≥20 offertes in beide periodes (`lib/signal.ts`); daaronder grijs.

**Belijst** (`lib/today.ts` `computeCallList`): open offertes ≥5 dagen, gesorteerd op bedrag × kans.
Kans voor een offerte van leeftijd *a* = (geaccepteerd ná dag *a*) / (beslist − geaccepteerd vóór dag *a*).
Alleen de acceptatiedatum is betrouwbaar: bij verlopen offertes is de beslisdatum in de helft van de
gevallen de aanmaakdag (mediaan 0 d over 456 offertes, gemeten 2026-10-16). Verloren offertes tellen
daarom als "stond nog open". Eerste versie gebruikte die beslisdatum en gaf iedereen ~69% kans.

**Break-even** (`computeBreakEven`): gemiddelde bedrijfskosten (− overige baten) ÷ brutomarge over de
laatste ≤6 complete Moneybird-maanden vanaf de startmaand. Loonkosten staan (nog) niet in Moneybird.

**Cashprognose** (`lib/cash-forecast.ts`, Cashflow-pagina): banksaldo (Moneybird `reports/bank_balance`)
+ open facturen op vervaldatum + gepland werk (uitvoerdatum + 7 d + mediane betaaltermijn) − open
inkoopfacturen (Moneybird, state open|late) − geschatte inkoop voor gepland werk, alleen voor zover
groter dan wat al als inkoopfactuur openstaat − gemiddelde vaste lasten. Niet meegeteld: facturen
>60 d over vervaldatum, inkoopfacturen >30 d 'te laat' (niet afgeletterd sinds de bankkoppeling van
14-09-2026). Btw-afdracht en aanbetalingen zitten er niet in.

**Capaciteit** (Planning): `app_settings.capacity.m2PerWeek`; bezetting per maand = m² / (m²/week × 52/12).

**Prijsgevoeligheid** (`lib/price-sensitivity.ts`, Marge): extra marge = verkochte m² (12 mnd) × stap;
naast de winkans van besliste offertes onder/boven de mediane prijs per m².

**Markt** (`lib/market.ts`, Trends): CBS 83693NED (consumentenvertrouwen, "gunstige tijd voor grote
aankopen") en 85770NED invoerprijzen (A044077) voor kunststof vloerbedekking (A014429),
parketpanelen (A013436) en lijm (A014159), index 2021=100.

**Merk**: logo en sfeerfoto van vloeruniq.nl in `public/brand/`, favicon van hun site. Huisgroen
#22CB63 bewust níet als accent: groen betekent in het dashboard "goed".

---

## Twee correcties bij het lezen — 2026-10-20

**Gefactureerd = gewonnen** (`applyInvoiceWins` in `lib/resolve.ts`). Een deal met facturen en zonder
geaccepteerde offerte krijgt één gewonnen versie: die waarvan het bedrag het dichtst bij het
gefactureerde ligt. Beslisdatum: closed_at van de deal, anders de eigen beslisdatum. Een handmatige
statuscorrectie gaat vóór. Vlag `wonByInvoice` + `sourceStatus`; in de UI "gewonnen volgens factuur".
Gemeten: 73 offertes (allemaal 'expired'), €269.502; conversie over de historie 45,7% → 54,2%.
`getResolveInput()` levert daarvoor `invoicedPerDeal` en `dealWonAt`.

**Marge naar rato bij onvolledige dekking** (`recompute` in `lib/resolve.ts`). Was: vloeromzet − kosten
van alleen de beprijsde regels (onbeprijsde regels = pure winst; Pieter Boot 76% bij 40% dekking).
Nu: (beprijsde omzet − kosten) / beprijsde omzet × vloeromzet. Bij 100% dekking identiek.
Diff 2026-10-20 over alle 889 offertes: 44 gewijzigd, alle 44 met dekking < 100%; 845 op de cent gelijk.
Totale marge geaccepteerd €499.902 → €470.025 (−6,0%). Wijkt hiermee bewust af van de oude Sheet.

## Overige producten en nacalculatie — 2026-11-05

Vraag van Jan: traprenovaties, plinten, tapijt, entreematten en het verwijderen van vloeren
tellen niet mee. De app sloeg elke regel met "trap" over en negeerde alles wat niet met een
vloertype begon. Gemeten op alle geaccepteerde en open offertes: 206 regels, ±€170k omzet
zonder kostprijs.

**Herkenning** (`lib/extras.ts`, `classifyExtra`). Een regel krijgt één code uit een vaste lijst
(`EXTRA_PRODUCTS`), elk met een eigen eenheid: trede, trap, m1, lengte, m², stuk. Getoetst op de
echte tekst van 432 offertes en 382 facturen (Teamleader-dump van 2026-11-05). Volgorde:
verwijderen → trap → plint → entreemat → tapijt → pas daarna vloer.
- "PVC vloer verwijderen en afvoeren" begon met "PVC" en telde als vloer-m² met legkosten. Nu is
  het "Vloer verwijderen". Effect: 2 offertes, samen 95 m² minder vloer.
- Een hele trap die zijn treden noemt ("dichte trap 20 treden", aantal 1) telt als 20 treden.
- Losse trapmaterialen (profielsets, "Traptreden set"), kit, snijden of kitten langs een plint en
  radiatoren zijn géén overig product en blijven, net als vroeger, buiten beschouwing.

**Rekenen** (`lib/resolve.ts`). Kostprijs per eenheid × aantal; die prijs is inclusief montage
(keuze 2026-11-05: één bedrag in plaats van inkoop en montage apart). Geen ondervloer, geen
legtarief, `m2 = 0` zodat de regel nooit in "m² verkocht" of €/m² terechtkomt. De prijs wordt
alleen op exact de code gezocht. Omgekeerd slaat de vloermatching deze codes over, zodat een
vloer met "incl. verwijderen tapijt" in de tekst nooit de prijs van Tapijt krijgt.
Marge = vloermarge (naar rato, ongewijzigd) + omzet − kosten van de overige producten mét
kostprijs. Overige producten zonder kostprijs tellen niet mee, ook niet in de noemer van het
percentage. Een offerte met alleen een traprenovatie krijgt zo ook een marge.

**Nacalculatie** (`addInvoiceExtras`). Plinten en entreematten staan vaak met €0 op de offerte
("prijs op nacalculatie") en pas met het echte aantal op de eindfactuur. De sync haalt per nieuwe
factuur één keer de regels op (`lib/teamleader/invoice-extras.ts`, max. 60 per run; de backfill
haalt alles op) en bewaart de overige producten per factuur in `app_settings.invoice_extras`.
Concepten worden overgeslagen. Bij het lezen: per deal en per code wat er méér gefactureerd is
dan er op de geaccepteerde offerte stond, komt er als regel (`source: 'factuur'`) bij, inclusief
omzet. Stond het al met bedrag op de offerte, dan is het verschil nul en telt niets dubbel.
Minder gefactureerd (aanbetaling, restantfactuur zonder regels) voegt niets toe.

**Gecrediteerde facturen tellen niet mee (2026-12-09, `lib/credit.ts`).** Een factuur die met een
creditnota volledig is teruggedraaid, levert geen nacalculatie meer. Teamleader zegt niet welke factuur
een creditnota crediteert; koppeling: zelfde deal, zelfde bedrag (op €1), de laatste factuur van vóór de
creditnota. Een gedeeltelijke creditnota of een zonder deal koppelt nergens aan. Gemeten 9/12: 17 van de
29 creditnota's koppelen; 7 geaccepteerde offertes anders, omzet geaccepteerd €2.075.456 → €2.070.471,
marge €660.397 → €659.261 (Van Duijn −€2.040 omzet, Umaco Laren, Marga Rexwinkel, Janco Bakker, Akca,
Sjoerd Oosterik, Alfred Berendijk). De 12 creditnota's zonder deal raken de nacalculatie niet.

## Korting naar rato — 2026-11-18

Vraag van Jan: "rekent het systeem met het hele offertebedrag of per regel? Per regel wordt de korting
niet meegenomen." Klopte: de app rekende met de regelbedragen vóór korting. Vloeruniq zet korting als
**negatieve regel** ("Regio korting", "Korting Rijssen", "korting plint", "gratis entreemat"); het veld
`discounts` van Teamleader is leeg (gecontroleerd op offertes 1178, 1201, 1219). Gemeten vóór de fix:
bij 237 van de 421 geaccepteerde offertes lag de som van vloer- en overige regels boven het
offertetotaal, samen EUR 88.800. Vier kortingsregels telden zelfs als product (Plinten/Entreemat met
een negatief bedrag).

**Regel** (`discountFactor` in `lib/teamleader/matching.ts`): factor = offertetotaal ex btw ÷ som van
alle positieve regels, nooit boven 1, en 1 als er geen totaal of geen positieve regel is. Elke
vloer- en overige regel krijgt `revenue = bruto × factor` en bewaart `revenueBeforeDiscount`. De korting
gaat dus ook naar rato over regels die de app niet herkent (stucwerk), zodat de vloer niet de
korting van een ander onderdeel draagt. Een negatieve regel is altijd korting, nooit een product.

- Herkenning (`classifyExtra`) en de hint "waarschijnlijk los verkocht" (grens €35/m²) gebruiken het
  bedrag **vóór** korting: die grenzen zijn op lijstprijzen gemeten.
- Facturen (nacalculatie, `extrasFromInvoice`) krijgen dezelfde factor met het factuurtotaal. Ingangen
  in `app_settings.invoice_extras` zonder `net: true` worden opnieuw opgehaald; anders zou een factuur
  vóór korting naast een offerte ná korting het verschil als nacalculatie tellen.
- Wordt bij de **sync** toegepast, niet bij het lezen: oude offertes krijgen het pas na een backfill.

### Korting over de vloer — 2026-11-20 (vervangt de verdeling over alle regels)

Jan: "In principe is de korting niet over de plinten maar over de vloer." Regel nu
(`discountFactors` in `matching.ts`): korting = som positieve regels − offertetotaal, in zijn geheel
van de **vloerregels** af; overige producten houden hun bedrag. Geen vloer, of korting ≥ vloerbedrag:
naar rato over alles zoals hierboven. Facturen idem (`extrasFromInvoice` gebruikt de factor voor
overige producten); ingangen in `invoice_extras` zonder `versie: 2` worden één keer opnieuw opgehaald.

- Kortingsteksten in de dump zijn vrijwel allemaal algemeen (Regiokorting 176×, Korting 168×, Korting
  in de regio, Kenniskorting, Korting >100m2 …); "korting plint" kwam niet voor.
- De data bevestigt het rekenkundig niet: van 279 offertes met korting, vloer én overig product is de
  korting 27× een rond percentage van de vloer en 34× van het totaal (bv. precies 10,00%). Jan rekent
  soms over het totaal, maar bedoelt de korting voor de vloer. Het gaat om toerekening, niet om geld:
  per offerte veranderen omzet en marge niet (bij volledig beprijsde offertes).
- Schatting op geaccepteerde offertes (dump): vloeromzet −€19k (€44,68 → €44,04 per m²), plinten +€5k.
- Ook vóór korting verkoopt Vloeruniq plinten meestal onder Jans €16,48 ex btw (€19,95 incl.): mediaan
  €14,83/m, 53% van de meters tussen €12 en €15. Plinten blijven dus dicht bij de kostprijs als ze
  worden uitbesteed (€10/m). Eigen mensen doen ±50 m in 2–2,5 uur met z'n tweeën à €45/u (≈ €4/m),
  maar dat is volgens Jan de uitzondering: het tarief blijft €10/m.

## Arbeid per categorie — input 2026-11-18, gebouwd 2026-11-19

Besluit (gesprek Jan, 2026-11-18): bij overige producten **arbeid apart van materiaal**. Arbeid krijgt
één tarief per categorie, materiaal een prijs per product. Dit draait de keuze "één bedrag incl.
montage" van 2026-11-05 terug. **De bestaande prijzen van Jan voor overige producten zijn dus incl.
montage**: zodra er een arbeidstarief bij komt moet de materiaalprijs omlaag, anders telt de arbeid
dubbel.

### Arbeidstarieven van Jan (mail 2026-11-18, ex btw, letterlijk)

| Categorie | Arbeid | Eenheid Jan | Eenheid in de app nu | Aansluiting |
|---|---|---|---|---|
| Plinten (vaak uitbesteed) | €10 | m1 | m1 / lengte | sluit aan; "per lengte" moet naar meters; "alleen leveren" = geen arbeid; "alleen montage" = alleen arbeid |
| Traprenovatie PVC overzettreden | €720 | **trap** | trede | **eenheid botst** (zie open vragen) |
| Traprenovatie PVC standaard | €360 | **trap** | trede / trap | **eenheid botst** bij de per-trede-codes |
| Trap met tapijt | €360 | trap | trap | sluit aan |
| Sleuven dichtzetten | €1,25 (+ materiaal €3,56) | m² | — (nieuw) | nieuw; verkocht rond €8,30/m² |
| Entreematten | €7,50 | m1 | m² / m1 | botst bij "Entreemat" (m²) |
| Tapijt / vinyl leggen | €24 | **m1** | m² / stuk | m1 of m²? Vinyl is nu een vloer met het algemene legtarief |
| Beton ciré / kurkstuc aanbrengen | €26 | m² | — (nieuw) | kurkstuc wordt nu bewust overgeslagen (`matching.ts` r. 47); beton ciré = microcement-gietvloer? |
| Lavasteen gietvloer aanbrengen | €15 | m² | vloer, legtarief €17 | **geen overig product**: een vloer met een eigen legtarief i.p.v. `LABOR_COST_PER_M2` |

Niet genoemd door Jan: **vloerverwarming** (zie hieronder), vloer verwijderen, tapijt met vast bedrag.

### Wat de regelteksten laten zien (dump 2026-11-18, 5.053 regels uit offertes en facturen)

- **Stucen** = alleen kurkstuc/KorqStuc op wanden en plafonds, 7 regels, €8,6k, per m². Geen gewoon
  stucwerk. Valkuil: "PVC Amtico **Stucco** Flax" is een vloer, dus niet matchen op `/stuc/`.
- **Sleuven dichtzetten**: ±190 regels, €26k op geaccepteerde offertes, altijd per m² (mediaan
  €8,30). Varianten: "(tbv vloerverwarming)", "met reparatiemortel", "2 verdiepingen",
  "sleuvendichtzetten", "Dichtzetten sleuven …". **Niet** meetellen: "Naden dichtzetten",
  "Dichtzetten houten vloer", "Meerwerk dichtzetten gaten" (andere klus).
- **Vloerverwarming** is de grootste post zonder kostprijs: €44k op geaccepteerde offertes, ±€170k
  in alle offertes en facturen. Verkocht **per groep** maar met aantal 1 ("Vloerverwarming 6 groepen
  | incl. plaatsen verdeler …"), dus het aantal groepen moet uit de tekst komen, zoals de treden
  bij een hele trap. Daarnaast losse freesregels met een vast bedrag ("Frezen door tegelvloer",
  "Meerwerk frezen"). Twee regels hebben het bedrag incl. btw als aantal (2645 bij €2.185, 1885
  bij €1.558): niet als groepen of m² lezen.

### Instellingen: let op het veld "Nieuwe kostenpost"

Jan schreef: "De materialen kan ik gewoon op de plek hieronder invullen", met een schermafbeelding
van **Instellingen → Nieuwe kostenpost (naam) / Bedrag per m²**. Dat veld is een kostenpost **per m²
op alle gematchte vloer** (`cost_settings`), geen materiaalprijs voor één product. Daar materiaal
van plinten of trappen invullen zou elke vloer-m² duurder maken. Materiaalprijzen van overige
producten horen onder **Prijzen → Overige producten**. Jan hierop wijzen voordat hij gaat invullen.

### Besluiten uit de data (2026-11-18) — zelf beslist, niet aan Jan gevraagd

1. **Trap: arbeid per trap, aantal trappen afgeleid uit de treden.** Treden per offerte vallen in
   duidelijke groepen: 12–16 (één trap, 56 offertes), 26–32 (twee trappen), 39 en 50 (drie of meer).
   Regel: `trappen = max(1, round(treden / 14))`, tenzij de tekst "2x trap" noemt. Hele trap en
   trap met tapijt staan al per trap.
2. **Plinten per lengte = 2,4 m.** Staat letterlijk in de teksten ("67 lengtes a 2,4m", "240cm per
   lengte"). Arbeid €10 × 2,4 per lengte. "Alleen leveren" geen arbeid, "alleen montage" alleen arbeid.
3. **Entreemat €7,50 per m1 → ook €7,50 per m².** Matten zijn meestal 1–2 m² en ±1 m breed; het
   gaat om €1,5k omzet, het verschil is verwaarloosbaar.
4. **Gietvloeren: legtarief per type.** Lavasteen (alle regels "Lavasteen …") €15/m², microcement/
   Concrada (= beton ciré) €26/m², in plaats van `LABOR_COST_PER_M2` (€17).
5. **Kurkstuc** wordt een overig product per m² met arbeid €26/m² (wanden; telt niet in m² vloer).
6. **Sleuven dichtzetten** wordt een overig product per m²: arbeid €1,25 + materiaal €3,56.
7. **Vloerverwarming** wordt herkend als overig product **per groep** (aantal uit de tekst), zonder
   prijs. Het verschijnt dan in de lijst "zonder kostprijs"; Jan vult een prijs per groep in als hij
   wil. Losse freesregels (vast bedrag) blijven buiten beschouwing.
8. **Overgang zonder dubbeltelling:** arbeid wordt alleen opgeteld bij een overig product waarvan de
   prijs is opgeslagen als **materiaal excl. montage** (met ingangsdatum). Bestaande prijzen (incl.
   montage) blijven werken zoals nu tot Jan ze omzet.

### Gebouwd (2026-11-19)

- `lib/labor.ts`: tarieven per categorie (`LABOR_CATEGORIES`, sleutel `arbeid:…` in `cost_settings`,
  met ingangsdatum; zonder rij geldt Jans tarief), `laborForExtra(code, aantal, tekst, tarieven)`,
  `stairsFromSteps`, `pouredFloorLaborKey`.
- `lib/pricing.ts` `costsForDate`: `arbeid:`-sleutels tellen **niet** in `alwaysPerM2` (anders werd elk
  tarief een kostenpost op alle vloer); geeft `laborPerM2` (alleen 'labor') en `laborRates` terug.
- `lib/resolve.ts`: overig product = materiaal × aantal + arbeid (`laborCost` op de regel). Zonder
  materiaalprijs geen marge, behalve "Plinten (alleen montage)" (alleen arbeid). Gietvloer: legtarief
  'labor' vervangen door het lavasteen- of microcementtarief; eigen kostenposten per m² blijven.
- Besluit 8 (alleen arbeid bij prijzen "excl. montage") is **vervallen**: er stond maar één prijs voor
  een overig product, Plinten €4,36/m, en dat is materiaal. Dus: elke prijs onder Overige producten
  is materiaal.
- `lib/extras.ts`: nieuwe codes **Kurkstuc** (m²), **Sleuven dichtzetten** (m²), **Vloerverwarming**
  (groep, aantal uit "N groepen"). Getoetst op de dump (5.053 regels): alleen regels die eerst nergens
  onder vielen veranderen — 188 sleuven (€92k, €26k geaccepteerd), 81 vloerverwarming (€147k, €43k
  geaccepteerd), 7 kurkstuc (€8,6k). Regels van €0, vaste bedragen ("Sleuven dichten, egaliseren,
  lijmen en leggen 2250,-"), "Vloerverwarming frezen" en "Eventueel meerprijs" blijven erbuiten. Deze
  herkenning gebeurt bij de sync: werkt pas na een **backfill**. Zonder materiaalprijs verschijnen ze
  alleen in "zonder kostprijs"; de marge verandert er niet door. In de planning blijven ze "overig werk".
- Instellingen → Kosten: blok "Arbeid per categorie"; "Nieuwe kostenpost" weigert `arbeid:`-namen en
  waarschuwt dat het niet voor materiaal is. Prijzen → Overige producten heet nu "Materiaal".

**Diff op alle 931 offertes (oude tegen nieuwe resolver, zelfde database, 2026-11-19):** 236 offertes
een andere marge, elke wijziging zit in een plint- of lavasteenregel. Marge geaccepteerd
**€557.285 → €463.319 (−€93.967)**:
- Plinten: 276 regels, −€93.309 geaccepteerd. 9.331 m plint op geaccepteerde offertes, €125k omzet,
  mediaan **€13,58/m** na korting; kostprijs €4,36 + €10 arbeid = €14,36/m. Plinten waren met 67%
  marge te rooskleurig en zitten volgens Jans eigen tarieven rond kostprijs. **Bij Jan bevestigen**
  dat €10/m klopt (wat hij de plintenlegger betaalt) en €4,36/m alleen inkoop is.
- Lavasteen: 7 regels, −€896 geaccepteerd (legtarief €15 i.p.v. €11).
- "Plinten (alleen montage)": 1 regel krijgt nu een marge (alleen arbeid), +€238.
- Trappen en entreematten: nog geen verschil, er staat geen materiaalprijs.

### Nog aan Jan gevraagd

Beantwoord 2026-11-20:
- **Tapijt**: €24 per strekkende meter van een rol van 4 m = **€6/m²** (`arbeid:tapijt`). Tapijt per
  strekkende meter (tekst "strekkende meter", of €80+ per eenheid zonder "per m2") wordt in
  `classifyExtra` omgerekend naar m²: meters × rolbreedte ("400cm"/"500cm", anders 4 m). Zo rekenen
  materiaal en arbeid allebei per m². Gecontroleerd op de dump: rollen komen uit op €21–35/m²,
  tapijttegels en ondertapijt blijven ongemoeid. Werkt na een backfill.
- **Plinten**: €10/m (uitbesteed) en €4,36/m inkoop kloppen; verkoop €19,95/m incl. btw; korting
  hoort bij de vloer (zie "Korting over de vloer").

- **Verwerkingskosten** (rollers, lijmkammen, mesjes) — beantwoord 2026-11-21: staan al in
  Moneybird, dus zitten in **Resultaat**. Bewust NIET in de marge per offerte of als kostenpost per
  m² — dan tellen ze dubbel. De marge per offerte blijft een brutomarge (materiaal + arbeid).

## Vloerverwarming: staffel van de installateur — 2026-11-21

Jan stuurde de inkooplijst "Installateurs Fresen 2026" (Vloerverwarming Oost-Nederland). Die is een
**staffel per aantal groepen**, geen prijs per groep: 1 groep €1.180 … 5 groepen €1.640, 6 groepen
€1.760 … 13 groepen €2.795, plus **€200 per groep door tegels** en **€400 per groep door beton**
(ex btw). Radiator afkoppelen, optimizer en by-pass komen in de offerteteksten niet voor.

- `lib/floor-heating.ts`: elke staffel is een eigen prijscode in `product_prices`
  ("Vloerverwarming 5 groepen", "Vloerverwarming meerprijs tegelvloer"), dus met ingangsdatum en te
  wijzigen in Instellingen → Prijzen (eigen blok onder Overige producten). De codes tellen als
  `isExtraCode`, zodat ze nooit op een vloerregel matchen.
- `lib/resolve.ts` `costForExtra`: voor "Vloerverwarming" is de inkoop staffel(groepen) + meerprijs
  × groepen (tegel/beton uit de regeltekst; alleen Wim Muller 2026-08-10 noemt tegels). Een
  factuurregel met extra groepen bovenop de offerte kost het verschil tussen de staffels
  (`baseQty`).
- **Ingangsdatum 2026-01-01, niet met terugwerkende kracht** (besluit Jasper 2026-11-21): in 2024–2025
  verkochten ze 5 groepen vaak voor €1.558 en 6 voor €1.690, onder deze inkoop — die lijst was dus
  lager. Bij Jan opgevraagd; tot dan geen vloerverwarmingsmarge vóór 2026.
- Diff (gesimuleerd vóór het invoeren): 23 offertes veranderen, alle met vloerverwarming uit 2026.
  Marge geaccepteerd €526.084 → €529.068, offertes zonder marge 57 → 56. Omhoog omdat de
  vloerverwarmingsomzet eerder naar rato de marge van de vloer kreeg; nu €50–410 per klus. Godec
  (2026-09-18, 6 groepen voor €1.723) zakt onder de inkoop (−€37).

## "Click PVC" en "Zelf leggen" — 2026-11-19

Gevonden bij de vergelijking met Jans planning-Sheet. Twee gaten in de vloerherkenning
(`lib/teamleader/matching.ts`, nu als `isFloorLine` / `laborRuleOf` ook gebruikt door de planning):
- **"Click PVC …"** zonder P-nummer werd niet als vloer herkend (`FLOOR_TYPE_RE` kende alleen "klik").
- **"Zelf leggen"** bevat "leggen" en telde als mét legservice; **"Exclusive installation"** werd niet
  als zonder legservice herkend.

Diff op alle 5.053 echte regels (offertes + facturen), oude tegen nieuwe code: **34 regels veranderen,
allemaal met Click/Zelf leggen in de tekst, niets anders.** Op geaccepteerde offertes: 9 regels
(±410 m², ±€12k omzet) tellen nu als vloer (5 zonder legservice-info → Controleren), en 42 m² "Klik
PVC | Zelf leggen" verliest €714 legkosten. Werkt pas na een **backfill** (regels worden bij de sync
opgeslagen); de Click-vloeren hebben daarna nog een inkoopprijs nodig (afgeleide naam, bv. "Click
PVC Mist").

## Alles op de offerte telt mee — 2026-11-24

Aanleiding: Jan (Luuc Markvoort) — Fermacell leggen en egaliseren stonden op de offerte maar niet in
het dashboard. Dump van alle regelteksten van de 497 gewonnen offertes (alleen lezen, met de lock):
102 positieve regels, **€113.597** telden nergens mee (niet als vloer, niet als overig product).

| Groep | Omzet | Regels | Aanpak |
|---|---|---|---|
| Vloer niet herkend (merknaam vooraan, visgraat/klik pvc/SPC midden in de tekst) | €44.767 | 17 | **gebouwd**, behalve Wessels ("Ruimte 1.18 …:", product alleen in de uitgebreide omschrijving) → Jan: *Vloer toevoegen* |
| Totaalbedrag (vloeren op €0, prijs op één regel) | €30.488 | 8 | **gebouwd** waar m² bekend zijn; Peelen, Buena Vista (geen m²), A Scholten en Pim Glaser (totaal hoort bij vloerverwarming, die op €0 staat) niet |
| Egaliseren, egaline, lijm, primer, schuren | €9.544 | 24 | categorie, prijs van Jan |
| Band en bies | €6.813 | 15 | categorie, prijs van Jan |
| Fermacell | €6.273 | 3 | categorie, prijs van Jan |
| Vloerverwarming frezen, cv-ketel, gasgroepen | €5.425 | 5 | categorie, prijs van Jan |
| Overig (radiatoren, traptreden, profielen, reparatie) | €4.524 | 11 | per stuk, Jan |
| Snijden en kitten langs plint | €2.206 | 9 | arbeid per meter, Jan |
| Coating | €1.662 | 3 | Jan |
| Losse ondervloer | €1.112 | 2 | bestaande ondervloerprijs |
| Toeslag < 30 m², bezorgkosten | €782 | 5 | geen kosten |

Gebouwd (sync, `lib/teamleader/matching.ts`; werkt pas na een backfill):
- `isFloorLine`: ook `FLOOR_BRAND_RE` (vinyl, siena, tété, pure, griante, castell vooraan) en
  `FLOOR_WORD_RE` (visgraat, klik/click pvc, spc ergens in de tekst), niet bij plint/band/bies of een
  toelichting die met leggen/egaliseren/een getal begint ("Leggen visgraat pvc a €19,50 per m2").
- `totalOnFloor`: zijn álle vloerregels €0 en is er een regel "Totaalbedrag/Totaalprijs/Afgesproken
  totaalbedrag", dan gaat dat bedrag naar de vloeren, naar m² (m² uit het aantal, uit de tekst
  "77m2 …", of bij één vloer uit de totaalregel "per m2"). Zonder m² niets.
- `lib/extras.ts`: "Vloerbedekking" = tapijt.
- Simulatie op de dump: 15 offertes, +784 m², +€35.781 vloeromzet. Koopman −€2.126 → omzet €5.785
  op de vloer.
- Bewust niet: "Egaliseren, lijmen en leggen" als losse regel naast "alleen leveren" (Jurian
  Boksebeld, Hazelhoff, €3,4k): hoort bij de vloer, volgt met de categorieën.

## Besluiten 2026-12-03: korting, lege marge en nieuwe categorieën

- **Korting naar rato over álle posten** (`discountFactors` in `matching.ts`). Vervangt "korting over de
  vloer" van 2026-11-20. Sync-time: werkt na een backfill. Factuurregels volgen dezelfde regel
  (`invoice-extras.ts`, versie 3); lopen die uiteen, dan lijkt een kortingsverschil nacalculatie.
- **Marge leeg** bij een offerte met vloer-m² waarvan geen enkele vloer een inkoopprijs heeft (`resolve.ts`).
- **Nieuwe overige producten** (`lib/extras.ts`): Fermacell, Band en bies, Egaliseren, Schuren, Snijden en
  kitten, Coating, Vloerverwarming frezen, Cv-ketel, en los verkochte egaline, lijm en primer. Eén kostprijs
  **inclusief arbeid** (geen eigen tarief in `labor.ts`), leeg tot Jan hem invult.
- Zonder prijsveld: **Toeslag en bezorgkosten** (kostprijs 0) en **Ondervloer los** (kostprijs = zelfklevende
  ondervloer uit de kosteninstellingen).
- Getoetst op 1.477 regels van 464 gewonnen en open offertes (2026-12-04): 43 regels kregen een categorie,
  allemaal eerder onherkend; geen vloer of bestaand product veranderde. Regels met aantal 1 en een vast
  bedrag, "Totaalbedrag" en "Egaliseren, lijmen en leggen" blijven bewust onherkend.


## Antwoorden Jan 2026-12-11: minimale marge, overige marketing, plinten

**Minimale marge** (`lib/marge-doel.ts`). Jan stuurt op **€20 marge per m²** ex btw over de hele offerte
(vloer + trappen, plinten enz.); **€14/m²** is het minimum. Marge per m² = totale marge van de offerte
(`QuotationRow.margin`, incl. overige producten) / m² vloer. Het offertevenster toont de marge per m² en de
ruimte voor korting tot €20 en tot €14 (in euro's ex btw); Marge → "In het kort" telt hoeveel geaccepteerde
offertes het doel halen en hoeveel onder het minimum zitten. Zonder marge of zonder m² geen uitspraak.
Stand 2026-12-11, geaccepteerd en aangemaakt in 2026: 99 boven €20, 63 tussen €14 en €20, 28 onder €14
(19 zonder uitspraak); mediaan €20,18/m².

**Overige marketing** (`lib/marketing-overig.ts`). Moneybird-rekening **Verkoopkosten** (€27.495 in 2026)
is grotendeels geen marketing. Volgens Jan wel: Sellabees, Jasper, SEO Agency (linkbuilding) en Mark
Bongers, samen **€7.752** in 2026 (precies wat de inkoopfacturen geven). Niet: Pijssep Management (€14.839),
Hamat, sponsoring Excelsior '31, De Vloerkitkoning enz. De sync van Moneybird haalt de inkoopfacturen en
bonnen op, telt de regels op Verkoopkosten per leverancier per maand (`app_settings.marketing_overig`), en
alleen Jans leveranciers tellen als marketing. Per maand gelijk over de dagen verdeeld. Telt mee in **marge
na marketing** (Overzicht, Marketing, Trends, export), niet in CPC of kosten per conversie. Een nieuwe
marketingleverancier: toevoegen aan `STANDAARD_CONTACTEN`. "Reclame- en advertentiekosten" blijft erbuiten:
dat is Google Ads, dat al rechtstreeks uit Google komt.

**Plinten (alleen montage)**: de €8 in Prijzen is **per meter** (Jan). De eenheid was al m1, dus geen
verschil in de cijfers. Let op: die code telt ook €10/m arbeid; als de €8 zelf al het montagetarief is,
telt de arbeid dubbel (1 offerteregel, zie de diff van 2026-11-19).
