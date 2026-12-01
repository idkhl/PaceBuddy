# PaceBuddy

PaceBuddy is an AI-powered running coach that connects to your Strava account to generate personalized training plans based on your recent runs, heart rate zones, and race goals.

## Features

- **Strava Integration**: Secure OAuth 2.0 flow with CSRF `state`, server-side SQLite sessions (AES-256-GCM encrypted at rest), and a 10-minute server cache to respect Strava rate limits.
- **Structured AI Training Plans**: Uses Google's Gemini API (server-side only) with JSON schema output and live SSE streaming progress to render week-by-week cards with color-coded session types.
- **Saved Plans Library**: Save, view, rename, and delete training plans tied to your Strava account.
- **Race Pace Calculator**: Built-in Riegel formula predictor to estimate race finish times and target paces.
- **Neo-Brutalist Theming & Dark Mode**: Self-hosted fonts (`Inter` & `Space Grotesk`) and semantic CSS tokens in `src/index.css`.

## Tech Stack

- **Frontend**: React 19, Vite, Tailwind CSS v4, Motion (`motion/react`), Lucide Icons
- **Backend**: Express (Node.js ≥ 22.18), `better-sqlite3`, `helmet`, `dotenv`
- **AI**: `@google/genai` (Gemini Flash)
- **Quality**: TypeScript (`strict`), ESLint, Vitest, GitHub Actions CI

## Getting Started (Local Development)

### 1. Prerequisites
- [Node.js](https://nodejs.org/) **22.18+**
- A **Google Gemini API Key** ([Google AI Studio](https://aistudio.google.com/))
- A **Strava API Application** ([Strava API Settings](https://www.strava.com/settings/api))
  - Set the **Authorization Callback Domain** to `localhost`.

### 2. Installation
```bash
npm install
```

### 3. Environment Variables
Copy `.env.example` to `.env` and fill in your credentials (loaded automatically by the server via `dotenv`):

```env
GEMINI_API_KEY="your_gemini_api_key_here"
STRAVA_CLIENT_ID="your_strava_client_id"
STRAVA_CLIENT_SECRET="your_strava_client_secret"
SESSION_SECRET="a_random_32_byte_hex_secret"
```

> 🔒 `GEMINI_API_KEY` is only read by the Express server (`/api/plan/*` routes) and is never sent to the browser.

### 4. Run in Development
```bash
npm run dev
```
Open `http://localhost:3000`.

### 5. Production
```bash
npm run build   # builds the frontend into dist/
npm start       # serves dist/ + API with NODE_ENV=production
```

### 6. Scripts
- `npm run typecheck` — strict TypeScript check (`tsc --noEmit`)
- `npm run lint` — ESLint
- `npm test` — Vitest unit tests
- `npm run build` — production Vite build

## Customizing the Theme

Modify the `:root` and `[data-theme="dark"]` CSS variables in `src/index.css`:

```css
:root {
  --background-color: #f7f3e6;
  --surface-color: #ffffff;
  --secondary-color: #dff478;
  --primary-color: #92bad5;
  --primary-hover-color: #788ce3;
  --text-and-borders-color: #17243f;
}
```
