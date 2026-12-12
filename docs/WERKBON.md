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

- ~~Waar moet de werkbon komen?~~ **In een map in Google Drive** (Jan, 2026-12-11). Gebouwd, zie hieronder.
- Wanneer: zodra de Datum uitvoering bekend is (aanname, zelfde moment als de planning).
- Vult de ploeg "Gemeten m2's" en "Entreemat afmeting" op papier in, of moet dat terug naar Teamleader?

## Werkbon in Google Drive (n8n, TEST) — 2026-12-12

In workflow `buYLH9yMcyY3mZNn`, tak na *Plek bepalen (dashboard)*:
- **Werkbon?** (switch op `actie` van de planning): `nieuw`, `verplaatst`, `dag aangepast`, `al goed` →
  maken of bijwerken; `verwijderd` (deal verloren) → naar de prullenbak (30 dagen terug te halen).
- **Werkbon (dashboard)** → `/api/werkbon` geeft `naam` ("Werkbon week 51 – Naam (Offerte 1273)") en
  `docHtml` (inline opmaak, want Docs negeert een `<style>`-blok; invulvelden als underscores).
  Klantgegevens uit *Gegevens samenvoegen* (`werkbonKlant`: straat, postcode, plaats, mobiel).
- Map **"Werkbonnen (TEST)"** in de Drive van het Google-account van de koppeling; n8n maakt hem zelf aan
  als hij er niet is. Scope **`drive.file`**: n8n ziet en wijzigt alleen bestanden die het zelf maakte,
  niet de rest van de Drive.
- Eén Google Doc per offerte: Drive-upload (multipart, HTML → `application/vnd.google-apps.document`)
  met `appProperties.quotationId`. Volgende keer wordt hetzelfde Doc gevonden en bijgewerkt (nieuwe
  inhoud en naam; Drive bewaart de vorige versie), dus geen dubbele werkbonnen.

**Aanzetten** (eenmalig, Jasper):
1. Google Cloud, project *Vloeruniq n8n* (jaspervdheide@gmail.com): **Google Drive API → Enable**
   (https://console.cloud.google.com/apis/library/drive.googleapis.com).
2. n8n → Credentials → **Google - OAuth API** → Scope:
   `https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file`
   (met een spatie ertussen) → Save → **Reconnect** → inloggen → Geavanceerd → Ga naar Vloeruniq n8n →
   Toestaan.
3. Daarna: verbinding *Plek bepalen (dashboard)* → *Werkbon?* toevoegen en publiceren.

**Stand 2026-12-12: aan.** Scope toegevoegd en opnieuw gekoppeld (let op: bij het inloggen het vinkje
voor Drive aanzetten; zonder dat gaf Google "insufficient authentication scopes", run 233). Getest op
Zolare (offerte 1280): run 236 maakte de map en het Doc, run 237 werkte hetzelfde Doc bij. De prullenbak
bij een verloren deal is nog niet live getest.

**Bij livegang**: zelfde stappen voor de credential op info@vloeruniq.nl; de map verschijnt dan in die
Drive (naam zonder "(TEST)" maken), en die map deelt Jan met wie de werkbonnen moet zien.
