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

## Open (gevraagd aan Jan)

- Waar moet de werkbon komen (map in Google Drive, mail aan Jan, iets anders) en wanneer (zodra de
  Datum uitvoering bekend is?). Daarna: n8n-flow die na de planning de werkbon maakt.
- Vult de ploeg "Gemeten m2's" en "Entreemat afmeting" op papier in, of moet dat terug naar Teamleader?
