# Werkbon

De werkbon voor de ploeg, automatisch uit Teamleader. Voorbeeld van Jan (2026-12-09): logo, "Werkbon",
week, klant (naam, adres, postcode + plaats, land, telefoon), het project als één regel per offerteregel,
en onderaan twee invulvelden voor de ploeg: "Gemeten m2's" en "Entreemat afmeting".

## Gebouwd (2026-12-09)

- `lib/werkbon.ts`: offerteregels → werkbonregels, en de werkbon als afdrukbare HTML (A4).
  - Vloer: `16m2 PVC Stroken P400 Beige`. Trap: `24 treden …`. Plint, sleuven, band en bies: `72 m1 …`.
    Staat het aantal al in de tekst ("2,5m2 Egaliseren …", "Vloerverwarming 5 groepen"), dan niet nog eens.
  - Weg achter een "|": snijverlies/zaagverlies, "prijs per …", standaard "egaliseren, lijmen en leggen",
    "incl. montage". Gemeten op alle offerteregels; wat afwijkt ("Alleen leveren", "Excl. leggen",
    stootborden, kleur ntb, ondervloer) blijft juist staan.
  - Niet op de bon: korting (negatief bedrag), totaalregels, toeslag, bezorg-/voorrijkosten.
- `POST /api/werkbon` (Bearer, zelfde sleutel als de planning): `{klant, quotation|lines, datumUitvoering,
  offerteNaam}` → `{werkbon, html}`. Roept Teamleader nooit zelf aan; n8n stuurt de gegevens mee.

## Afdrukken vanuit het dashboard (2026-12-09)

- Planning → "Komende drie weken": printericoon per klus → `/werkbon/<offerte-id>` (sessie, opent het
  printvenster). Zelfde bon via `werkbonHtml`.
- Gegevens zonder Teamleader-aanroep: de offerte (naam, postcode, plaats), de deal (Datum uitvoering) en
  `app_settings.werkbon` — per geaccepteerde offerte álle regels (ook €0 en tekst), adres (line_1) en
  telefoon (mobiel, anders het eerste). De sync vult dit voor zijn 90 dagen en voegt samen; de backfill vult
  alles. Adres en telefoon komen uit de klant die `deals.list` al meestuurt (geen extra aanroepen).
- Land staat vast op "Nederland" (de offerterij bewaart geen land).

## Open (gevraagd aan Jan)

- ~~Waar moet de werkbon komen?~~ **In een map in Google Drive** (Jan, 2026-12-11). Volgende stap: n8n
  maakt na de planning een Google Doc in die map (Drive-upload van `werkbonHtml` met conversie naar Doc).
  Nodig: een testmap, en de Google-koppeling in n8n met Drive-rechten (nu alleen Sheets).
- Wanneer: zodra de Datum uitvoering bekend is (aanname, zelfde moment als de planning).
- Vult de ploeg "Gemeten m2's" en "Entreemat afmeting" op papier in, of moet dat terug naar Teamleader?
