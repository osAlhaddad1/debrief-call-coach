# Debrief: private call coach

Upload a call recording, pick the sales and communication books to judge it by, and get an evidence-based report: your top 3 priorities, strengths, mistakes ranked by severity, skill scores, a section for each book, key moments, and numbers calculated directly from the transcript. Everything is stored in the cloud, and the app is protected by a single username and password.

## How it works

| Step | Service | Cost |
|---|---|---|
| Speech → text | Groq, Whisper large-v3 | Free tier |
| Analysis | OpenRouter, free models only (picks the best one, with fallbacks) | Free |
| Audio files | Vercel Blob | Free on the Hobby plan |
| Transcripts and reports | Upstash Redis (through Vercel) | Free tier |
| Hosting | Vercel | Free on the Hobby plan |

Built for someone with high standards:
- **Essentials and Full report.** Essentials shows only what matters. The full report is one click away.
- **In-depth analysis.** A long written debrief of the whole call, phase by phase.
- Every point quotes the call **with a timestamp you can click to hear**. Quotes that can't be found word-for-word in the transcript are marked *paraphrased?*.
- **"Don't overthink these"** and **"What this call can't tell you"** sections, so you don't over-correct.
- Minor points are folded away and labelled "safe to ignore for now".
- Talk ratio, questions asked, longest monologue, pace and filler words are **calculated in code, not guessed by the AI**.
- The **Progress** page shows a 3-call rolling average, because one call is noise.

---

## Setup (about 15 minutes, one time)

### 1. Get two free API keys
1. **OpenRouter**: sign up at https://openrouter.ai, then go to **Keys → Create key**.
   *Tip:* a free account allows a limited number of free-model requests per day. Adding a one-time $10 credit raises that limit a lot, and free models still cost $0.
2. **Groq**: sign up at https://console.groq.com, then go to **API Keys → Create**.

### 2. Put the app on Vercel
Make a free account at https://vercel.com. Then, in this folder:

```powershell
npx vercel
```

Log in when it asks and accept the defaults. This creates the project and a first deployment.
(Or push this folder to GitHub and import it at vercel.com/new.)

### 3. Connect the storage (in the Vercel dashboard → your project → **Storage**)
1. **Create → Blob**, then connect it to the project. This adds `BLOB_READ_WRITE_TOKEN`.
2. **Create → Upstash for Redis** (Marketplace, free plan), then connect it to the project. This adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`.

### 4. Add your environment variables (**Settings → Environment Variables**)

| Name | Value |
|---|---|
| `APP_USERNAME` | the username you want |
| `APP_PASSWORD` | a long password |
| `AUTH_SECRET` | any long random string (run `[guid]::NewGuid().ToString() + [guid]::NewGuid().ToString()` in PowerShell) |
| `OPENROUTER_API_KEY` | from step 1 |
| `GROQ_API_KEY` | from step 1 |

Optional: `OPENROUTER_MODEL` (pin a model) and `GROQ_MODEL` (`whisper-large-v3-turbo` is faster).

### 5. Deploy for real

```powershell
npx vercel --prod
```

Open the URL, log in, and go to **Settings**. All four connections should say *Connected*. Fill in "About you" once so every call starts with that context.

---

## Automatic deploys from GitHub

`.github/workflows/deploy.yml` builds every push and pull request. Every push to `main` is also deployed to Vercel production. To turn on deploying (one time):

1. Run `npx vercel link` in this folder and pick your Vercel project. This creates `.vercel/project.json`, which is git-ignored.
2. Create a token at https://vercel.com/account/tokens.
3. In GitHub, go to **Settings → Secrets and variables → Actions** and add:
   - `VERCEL_TOKEN`: the token
   - `VERCEL_ORG_ID`: `orgId` from `.vercel/project.json`
   - `VERCEL_PROJECT_ID`: `projectId` from `.vercel/project.json`

Until these secrets exist, the deploy step is skipped and only the build check runs.
Don't *also* connect the repo through Vercel's own Git integration, or every push gets deployed twice.

## Run it on this computer (optional)

```powershell
npm install
```

```powershell
npm run dev
```

Then open http://localhost:3000. Without the cloud variables it saves to a local `.data` folder. Put your variables in `.env.local` (see `.env.example`). Set `MOCK_AI=1` to try the full flow with fake data and no keys.

## Good to know
- **Any length of call.** Long files are split into pieces in the browser before transcription. M4A/MP4 recordings (e.g. from phones) are decoded 100 seconds at a time, so even a 3-hour call uses little memory.
- **Very long calls.** Groq's free plan transcribes about 2 hours of audio per hour. Past that, the app pauses with a countdown and carries on by itself; keep the tab open. If something fails, retry continues from the last finished piece.
- **Speakers.** Whisper doesn't know who is talking, so the AI guesses YOU and THEM. Open **Transcript** on a call, click a label to fix it, then re-run the analysis.
- **Re-analysing** a call with other books reuses the stored transcript, so it's quick.
- **Paid models (optional).** In **Settings → Analysis model**, pick a paid model (recommended ones show the estimated cost per 1-hour call, e.g. a few cents). Add credit at openrouter.ai/settings/credits first. Each report shows what its analysis actually cost. If a paid model is down, the app falls back to another paid model, never silently to a free one.
- **Free models** are sometimes busy. The app retries and falls back automatically. If an analysis still fails, press retry. Nothing that already finished is lost.
- **Privacy.** Audio files have long, unguessable URLs in Vercel Blob. Reports and transcripts can only be reached after logging in. Deleting a call deletes its audio and reports.
- **Books.** The library has 15 well-known titles. Each one is a playbook in `lib/books.ts`: the book's core idea, its vocabulary, and its named techniques, each with what it sounds like done well and done badly. The report grades every technique (applied, partly, missed or no chance) with the moment in the call and the line the book would have you say. You can also type any other book title; the AI then uses its own knowledge of that book.
- **Filler words** are counted in English, French and Dutch.
