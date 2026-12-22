# Schaken in het Maximapark

[![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![React](https://img.shields.io/badge/React-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)](https://supabase.com/)

Een eenvoudige webapp voor schakers die elkaar in het **Maximapark** willen treffen. De app helpt deelnemers om aankomende speelmomenten te vinden, zich aan of af te melden en te zien wie er komt.

## Waarvoor dient deze app?

Schaken buiten organiseren kan lastig zijn als niet bekend is wie aanwezig gaat zijn of of er genoeg schaakstukken zijn. Schaken Maximapark maakt dit overzichtelijk:

- bekijk de komende speelmomenten;
- meld je aan of af voor een zondagse speelsessie;
- geef aan of je zelf een schaakstukken-set meeneemt;
- zie deelnemers gegroepeerd op speelniveau;
- controleer of er voldoende schaakmaterialen beschikbaar zijn voor alle aanwezigen.

## Functionaliteiten

- Google-login via Supabase Auth
- Persoonlijk profiel met bijnaam en niveau (`Beginner`, `Gevorderd` of `Expert`)
- Overzicht van de komende vier zondagen om 11:00 uur
- Aanmeldingen per speelmoment
- Inventarisatie van meegebrachte schaakstukken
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

5. Maak de database-tabellen en security policies aan door [`supabase/schema.sql`](supabase/schema.sql) uit te voeren in de Supabase SQL editor.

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
└── schema.sql        # Tabellen, policies en database-trigger
```

## Bijdragen

Suggestions, bugreports en pull requests zijn welkom. Open bij grotere wijzigingen eerst een issue, zodat we de gewenste richting kunnen bespreken.

## Licentie

Zie [`LICENSE`](LICENSE) voor de licentievoorwaarden.
