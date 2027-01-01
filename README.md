# Schaken in het Maximapark

[![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![React](https://img.shields.io/badge/React-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)](https://supabase.com/)

Een eenvoudige webapp voor schakers die elkaar in het **Máximapark** willen treffen. De app helpt deelnemers om aankomende speelmomenten te vinden, zich aan of af te melden en te zien wie er komt.

## Waarvoor dient deze app?

Schaken buiten organiseren kan lastig zijn als niet bekend is wie aanwezig gaat zijn of of er genoeg schaakstukken zijn. Schaken Máximapark maakt dit overzichtelijk:

- bekijk de komende speelmomenten;
- meld je aan of af voor een zondagse speelsessie;
- geef aan of je zelf een schaakstukken-set meeneemt;
- geef aan of je een schaakklok meeneemt;
- zie deelnemers gegroepeerd op speelniveau;
- gebruik tijdens het betreffende speelmoment een chat met vaste meldingen;
- controleer of er voldoende schaakmaterialen beschikbaar zijn voor alle aanwezigen.

## Functionaliteiten

- Google-login via Supabase Auth
- Persoonlijk profiel met bijnaam (maximaal 16 tekens) en niveau (`Beginner`, `Gevorderd` of `Expert`)
- Wijzigen van bijnaam beperkt tot maximaal 3 keer per 24 uur
- Accountgegevens aanpassen of account verwijderen en daarbij gegevens anonimiseren
- Overzicht van de komende speelmomenten en de vorige zondag
- Live updates van aanmeldingen, deelnemersinformatie en chat
- Aanmelden en afmelden; bij gewone speelmomenten sluit de inschrijving bij aanvang. Bij een lopend toernooi blijft inschrijven mogelijk, maar uitschrijven niet.
- De eigenaar of een beheerder kan een speelmoment wijzigen, inclusief duur, tag en vindbaarheid. Na de start van een toernooi blijft de tag vaststaan.
- Countdown tot het eerstvolgende speelmoment
- Deelnemers gegroepeerd op niveau, met overzicht bij aanklikken of hover
- Aangeven of je schaakstukken en/of een schaakklok meebrengt
- Chat voor ingeschreven deelnemers rond het starttijdstip (vanaf 2 uur vooraf tot 30 minuten na aanvang)
- Chat met vaste meldingen, waaronder aankomst, vertraging en afmelding; berichten hebben een cooldown van 10 minuten
- Uitloggen en accountbeheer in het accountmenu
- Automatische waarschuwing als er waarschijnlijk te weinig schaaksets zijn
- Responsieve, donkere gebruikersinterface
- Toernooien bij speelmomenten met het label `Toernooi` (zie hieronder)

## Toernooien

- Elk toernooi heeft een eigen pagina op volle breedte (`/toernooi/<event-id>`). Deelnemers van een lopend toernooi worden daar bij het openen van de app automatisch naartoe gestuurd.
- Formats: **Halve competitie** (iedereen 1×), **Hele competitie** (iedereen 2×, direct wit en zwart) en **Zwitsers** met een aantal rondes dat automatisch wordt opgeslagen.
- Bij Zwitsers volgt automatisch een indeling op basis van de punten zodra alle uitslagen van de ronde bevestigd zijn. De indeling geeft per speler voorrang aan tegenstanders die hij nog niet trof; dit is geen officiële FIDE-indeling. Een vrije ronde levert 1 punt op en late instromers beginnen op 0 punten. Een eerdere ronde kan na de volgende indeling niet meer worden gewijzigd.
- Per toernooi kiest de organisator een standaardtijd (Bullet, Blitz of Rapid) of een eigen tijd van 1–15 minuten per speler met 0–15 seconden increment per zet. Nieuwe toernooien beginnen op 10 min. De geschatte duur gaat uit van 40 zetten per speler, bordwissels en bij vier of meer rondes een pauze.
- Het toernooi wordt geopend zodra de maker van het speelmoment of een beheerder de toernooipagina bezoekt.
- Check-in met een code; organisatoren kunnen spelers ook handmatig op aanwezig zetten, gasten zonder account toevoegen (ook tijdens het toernooi) en ingeschreven spelers als mede-organisator aanwijzen.
- Wie zich tijdens het toernooi inschrijft, kan door de organisator aan een volgende ronde worden toegevoegd. Bij Zwitsers kan dit niet meer als de laatste ronde al is begonnen.
- Plattegrond van de borden, die bij elke nieuwe ronde automatisch openklapt.
- 7 parkborden (`parks.base_boards`) plus meegebrachte borden (aan te geven op de evenementkaart); bij te weinig borden ontstaan extra shifts.
- Beide spelers vullen op hun persoonlijke wedstrijdkaart hun eigen resultaat in; bij een verschil kiest een organisator de uitslag. Ook een organiserende speler bevestigt zijn eigen partij als speler. Gasten kunnen door een organisator worden geholpen.
- De stand toont standaard de live stand en na de laatste gespeelde ronde de eindstand. Afgeronde rondes zijn terug te kijken met positieverschillen ten opzichte van de vorige ronde; de stand is ook te delen via WhatsApp. Een organisator kan het toernooi pas afronden als alle conflicten zijn opgelost.
- Na afloop wordt een verborgen Glicko-2-rating bijgewerkt voor spelers met een account.
- Deelnemers, rondes en stand zijn alleen zichtbaar voor ingelogde gebruikers.

De toernooimodule vereist de migraties [`20261229_tournament_system.sql`](supabase/migrations/20261229_tournament_system.sql), [`20270101_swiss_time_control.sql`](supabase/migrations/20270101_swiss_time_control.sql), [`20270101_z_swiss_public_visibility.sql`](supabase/migrations/20270101_z_swiss_public_visibility.sql), [`20270101_zz_time_presets.sql`](supabase/migrations/20270101_zz_time_presets.sql), [`20270101_zzz_result_confirmation.sql`](supabase/migrations/20270101_zzz_result_confirmation.sql), [`20270101_zzzz_tournament_registration_statuses.sql`](supabase/migrations/20270101_zzzz_tournament_registration_statuses.sql), [`20270102_tournament_registration_and_event_edit.sql`](supabase/migrations/20270102_tournament_registration_and_event_edit.sql) en [`20270103_guard_started_tournament_tag.sql`](supabase/migrations/20270103_guard_started_tournament_tag.sql).

## Weersverwachting

- Het weer voor het Máximapark komt van Open-Meteo (KNMI-model), 15 dagen vooruit en 7 dagen terug.
- De verwachting staat in de eigen tabel `weather_forecast_cache`. Pas als die ouder is dan 1 uur haalt de Edge Function `refresh-weather` haar opnieuw op.
- De app berekent per speelmoment het weer voor de gekozen start- en eindtijd, ook al tijdens het aanmaken of wijzigen.
- Rond de start wordt de dan beschikbare verwachting per speelmoment blijvend opgeslagen in `event_weather_snapshots`, inclusief ophaal- en opslagtijd. Dit is een verwachting, geen meting van het werkelijke weer. Bij een gewijzigde starttijd of duur blijft de eerdere momentopname bewaard, maar hoort de nieuwe tijd bij een nieuwe opname.
- Een databaseplanning controleert elke minuut of een gestart speelmoment nog een opname nodig heeft, ook zonder websitebezoekers. Bij fouten wordt tot één uur na de start opnieuw geprobeerd. Oudere evenementen worden niet achteraf ingevuld.
- Vanaf windkracht 6 of windstoten van 50 km/u verschijnt op de speelmomentkaart een waarschuwing; in het aanmaak-/wijzigformulier kleurt alleen het windicoon.
- Vereist de migraties [`20270105_weather_forecast_cache.sql`](supabase/migrations/20270105_weather_forecast_cache.sql), [`20270106_drop_weather_cache.sql`](supabase/migrations/20270106_drop_weather_cache.sql), [`20270109_event_weather_snapshots.sql`](supabase/migrations/20270109_event_weather_snapshots.sql) en [`20270110_event_weather_service_access.sql`](supabase/migrations/20270110_event_weather_service_access.sql), plus de uitgerolde functie (`supabase functions deploy refresh-weather`).

Voor de automatische opslag moeten `pg_cron`, `pg_net` en Supabase Vault beschikbaar zijn. Maak eenmalig in Vault de secrets `weather_project_url` (de project-URL) en `weather_anon_key` (de **legacy anon JWT-key**, niet de service-role-key) aan. Bijvoorbeeld via de Supabase SQL-editor:

```sql
select vault.create_secret('<project-url>', 'weather_project_url');
select vault.create_secret('<legacy-anon-key>', 'weather_anon_key');
```

De migratie plant de taak `capture-event-weather`. Controleer bij problemen de taakgeschiedenis in `cron.job_run_details`, de Edge Function-logs en de HTTP-antwoorden in `net._http_response`; een succesvolle taak betekent alleen dat het HTTP-verzoek is ingepland.

## Tech stack

- [React](https://react.dev/) en [TypeScript](https://www.typescriptlang.org/)
- [Vite](https://vitejs.dev/)
- [Tailwind CSS](https://tailwindcss.com/)
- [Supabase](https://supabase.com/) voor authenticatie en gegevensopslag

## Aan de slag

### Vereisten

- Node.js (een recente LTS-versie wordt aanbevolen)
- npm
- Een Supabase-project

### Installatie

1. Clone het project en ga naar de projectmap:

   ```bash
   git clone <repository-url>
   cd schaken-maximapark
   ```

2. Installeer de afhankelijkheden:

   ```bash
   npm install
   ```

3. Maak een `.env.local` bestand in de hoofdmap en voeg je Supabase-configuratie toe:

   ```dotenv
   VITE_SUPABASE_URL=https://<project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<anon-key>
   ```

   De variabelen vind je in je Supabase-project onder **Project Settings → API**.

4. Configureer Google-login in Supabase:

   - open **Authentication → Providers**;
   - schakel **Google** in;
   - voeg bij **Authorized redirect URLs** de URL van je lokale app toe, bijvoorbeeld `http://localhost:5173`;
   - voeg voor productie ook het definitieve domein van de app toe.

5. Maak de database-tabellen en security policies aan door [`supabase/schema.sql`](supabase/schema.sql) uit te voeren in de Supabase SQL editor. Voer daarna ook de SQL-migraties uit de map [`supabase/migrations/`](supabase/migrations/) uit, in chronologische volgorde.

6. Start de ontwikkelserver:

   ```bash
   npm run dev
   ```

Open daarna de URL die Vite toont (standaard `http://localhost:5173`).

## Beschikbare scripts

| Commando | Doel |
| --- | --- |
| `npm run dev` | Start de ontwikkelserver |
| `npm run build` | Typechecks en maakt een productiebuild |
| `npm test` | Test de paring- en standengine |
| `npm run lint` | Voert ESLint uit |
| `npm run preview` | Toont lokaal de productiebuild |

## Projectstructuur

```text
src/
├── components/       # UI-componenten
├── lib/              # Supabase-client en gedeelde hulpfuncties
│   └── tournament/   # Paring, borden, tijdschatting en stand
├── App.tsx           # Applicatie-entry en algemene status
└── main.tsx          # React/Vite-entrypoint
tests/                # Tests van de toernooi-engine
supabase/
├── schema.sql        # Tabellen, policies en database-triggers
└── migrations/       # Databasewijzigingen en uitbreidingen
```

## Bijdragen

Suggestions, bugreports en pull requests zijn welkom. Open bij grotere wijzigingen eerst een issue, zodat we de gewenste richting kunnen bespreken.

## Licentie

Zie [`LICENSE`](LICENSE) voor de licentievoorwaarden.
