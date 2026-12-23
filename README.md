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
- Aanmelden en afmelden; inschrijving sluit vanaf het starttijdstip
- Countdown tot het eerstvolgende speelmoment
- Deelnemers gegroepeerd op niveau, met overzicht bij aanklikken of hover
- Aangeven of je schaakstukken en/of een schaakklok meebrengt
- Chat voor ingeschreven deelnemers rond het starttijdstip (vanaf 2 uur vooraf tot 30 minuten na aanvang)
- Chat met vaste meldingen, waaronder aankomst, vertraging en afmelding; berichten hebben een cooldown van 10 minuten
- Uitloggen en accountbeheer in het accountmenu
- Automatische waarschuwing als er waarschijnlijk te weinig schaaksets zijn
- Responsieve, donkere gebruikersinterface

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
| `npm run lint` | Voert ESLint uit |
| `npm run preview` | Toont lokaal de productiebuild |

## Projectstructuur

```text
src/
├── components/       # UI-componenten
├── lib/              # Supabase-client en gedeelde hulpfuncties
├── App.tsx           # Applicatie-entry en algemene status
└── main.tsx          # React/Vite-entrypoint
supabase/
├── schema.sql        # Tabellen, policies en database-triggers
└── migrations/       # Databasewijzigingen en uitbreidingen
```

## Bijdragen

Suggestions, bugreports en pull requests zijn welkom. Open bij grotere wijzigingen eerst een issue, zodat we de gewenste richting kunnen bespreken.

## Licentie

Zie [`LICENSE`](LICENSE) voor de licentievoorwaarden.
