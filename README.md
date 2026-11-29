<div align="center">

# Takrar Mitra
### तक्रार मित्र · *Complaint Friend*

**Speak a civic problem in your own language. Get a formal complaint, a follow-up plan and a tracking link. No government system required.**

![React](https://img.shields.io/badge/React-19-20232a?logo=react&logoColor=61dafb)
![Vite](https://img.shields.io/badge/Vite-build-646cff?logo=vite&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-3.4-0ea5e9?logo=tailwindcss&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-ready-2496ed?logo=docker&logoColor=white)
![Languages](https://img.shields.io/badge/languages-6-8b5cf6)
![Works offline](https://img.shields.io/badge/works-offline-10b981)
![API keys](https://img.shields.io/badge/API%20keys-not%20required-10b981)

<img src="docs/screenshots/03-understood.png" alt="Takrar Mitra voice complaint screen" width="900">

</div>

---

## The problem

Reporting a pothole, an overflowing garbage bin or a dead streetlight in India usually means a long form, in English, on a portal that many people have never used. The people who live with these problems every day are the least able to report them: daily-wage workers, vendors, elderly residents, first-time smartphone users.

Even when a complaint is filed, nobody checks back. There is no receipt a citizen can understand, no reminder, and no record to point to after three weeks of silence.

## The solution

Takrar Mitra is a voice-first complaint companion.

1. You **speak** (or type) the problem in Hindi, Marathi, Tamil, Telugu, Bengali or English.
2. The app **understands** it: issue, location, details. It reads the result back and asks for a yes or no.
3. It **files** a formal complaint letter in the standard grievance format, with a unique reference number, plus a plain-language receipt in your language.
4. It **keeps pushing**: a 21-day escalation letter, a shareable tracking link, email to the authority, and a downloadable letter.
5. A **City Dashboard** turns every complaint into an operations view for ward officers and civic groups.

It does not depend on any municipality, portal or API. Everything it needs runs in the browser.

## Screens

| | |
|:--:|:--:|
| **Pick a language** | **Speak, type or dictate** |
| <img src="docs/screenshots/01-language.png" width="440"> | <img src="docs/screenshots/02-voice.png" width="440"> |
| **Read-back and filing** | **Track and escalate** |
| <img src="docs/screenshots/04-letter.png" width="440"> | <img src="docs/screenshots/05-tracking.png" width="440"> |
| **City Dashboard** | **Same dashboard in Hindi** |
| <img src="docs/screenshots/06-dashboard.png" width="440"> | <img src="docs/screenshots/07-dashboard-hindi.png" width="440"> |

## Features

**For citizens**
- **Voice first.** Spoken prompts, a large microphone button, spoken read-back, and a spoken yes or no. Every button also works by touch.
- **Six languages, one at a time.** English, Hindi, Marathi, Tamil, Telugu, Bengali. Once a language is chosen, every label, message, letter and chart uses only that language.
- **Type or dictate.** A text box accepts typing or dictation from WisprFlow or any voice keyboard, then runs the same pipeline.
- **Editable understanding.** Issue, location and details can be corrected before filing.
- **Formal letters.** A complaint in grievance-portal style with a reference such as `CMP-20261129-6819`, a citizen receipt, and a Level-2 escalation notice after 21 days.
- **Closing the loop.** A read-only tracking link, "Email to authority", and "Download letter".
- **Reply translator.** Paste an official English reply and hear it in your language.
- **Photo evidence and ward-level location.** Photos are downscaled; GPS is rounded to about 1 km.
- **Anonymous mode** for people who fear retaliation, and **assisted mode** for CSC operators, NGOs and Panchayat workers filing on someone's behalf.
- **Emergency tab** with the key helpline numbers.

**For officers and civic groups: the City Dashboard**
- Headline numbers: complaints received (versus the previous period), open now, resolved %, average days to fix, share within the 7-day deadline, escalations.
- **Ward heat map.** Darker means more open complaints. Click a ward to filter everything else.
- **Trend** of complaints filed versus resolved, with hover details and a table view.
- **Ageing** of open complaints, with overdue ones marked.
- **Issue mix, language mix and department performance** (open, average days, on-time rate).
- **"What needs attention"**: findings written from the numbers, for example which ward needs a field team first.
- **Longest-waiting list** and **CSV download** of the filtered data.
- Filters by period (7, 30, 90 days), ward and issue type.

> The dashboard's city figures are generated sample data (fixed seed, identical on every run). The "Your reports" section shows the complaints you filed in the app.

## How it works

```mermaid
flowchart LR
    A[Voice or typed text] --> B{AI key set?}
    B -- yes --> C[Gemini extraction<br/>9 s timeout]
    B -- no --> D[Offline NLP engine]
    C -- error or timeout --> D
    C --> E[Issue, location, details]
    D --> E
    E --> F[Spoken read-back<br/>yes / no / edit]
    F --> G[Letter generator<br/>receipt, complaint, escalation]
    G --> H[(AES-256-GCM<br/>browser storage)]
    H --> I[Tracking, share link,<br/>email, download]
    H --> J[City Dashboard]
```

**Design decisions**

- **Offline by default.** A keyword-and-pattern engine understands all six languages with no network call. The optional AI path improves accuracy but is never required; any failure drops back to the offline engine automatically.
- **One language at a time.** Stored data is language-neutral (issue type, department key, ISO date) and is rendered in the active language when shown. Switching language re-renders old complaints too.
- **Private by construction.** Audio is never stored. Name, complaints and photos are encrypted with AES-256-GCM using a non-extractable WebCrypto key held in IndexedDB. Tracking links carry no name, phone or photo.
- **No CDN.** Tailwind and fonts are compiled and bundled, so the interface loads without internet.
- **Voice that always works.** If the device has no voice pack for a language, speech output falls back to a streamed voice, then to the browser voice.

## Quick start

**Docker (one command)**
```bash
docker compose up --build
```
Open **http://localhost:3000**

**Node**
```bash
npm install
npm run dev
```
Open **http://localhost:3000**

No `.env` file and no keys are needed. Without a key the app shows "AI key not set" and uses its offline engine.

**Try it in two minutes**

1. Choose a language. Log in with any 10-digit mobile number, a name, and OTP `123456` (login is simulated).
2. On the Voice tab, click the demo preset (or speak, or type) and confirm.
3. Open **Track Complaints** and click **Simulate 3 weeks later** to see the escalation.
4. Try **Share tracking link** and **Download letter**.
5. Open **City Dashboard**: click a ward, change the period, download the CSV.
6. Change language from the header and watch every screen change with it.

## Optional: turn on AI

```bash
cp .env.example .env      # put a key in VITE_LLM_API_KEY
docker compose up --build
```

| Variable | Purpose | Default |
|---|---|---|
| `VITE_LLM_API_KEY` | Gemini key for AI understanding and reply translation | empty (offline mode) |
| `VITE_LLM_MODEL` | Model name | `gemini-2.5-flash` |

Vite embeds these in the browser bundle at build time, so use a restricted, low-quota key. A production deployment should call the model from a small backend.

## Tech stack

| Layer | Choice |
|---|---|
| UI | React 19, Vite, Tailwind CSS 3.4 (compiled locally), lucide-react icons |
| Voice | Web Speech API (recognition and synthesis) with a streamed-voice fallback |
| Understanding | Offline multilingual NLP engine, optional Gemini REST call |
| Storage | WebCrypto AES-256-GCM, IndexedDB key, localStorage ciphertext |
| Charts | Hand-written SVG, colours checked for colour-blind safety |
| Packaging | Docker multi-stage build (Node 20, nginx on port 3000) |

## Project structure

```
├── docker-compose.yml        # one service, port 3000:3000
├── Dockerfile                # Node build -> nginx
├── nginx.conf                # serves the app on port 3000
├── .env.example              # optional settings, empty placeholders
├── docs/screenshots/         # images used in this README
└── src/
    ├── main.jsx
    ├── App.jsx               # screens, voice flow, tracking, translator, SOS
    ├── Dashboard.jsx         # City Dashboard
    ├── data/
    │   ├── languages.js      # UI text, demo presets, issue names (6 languages)
    │   ├── dashboardStrings.js
    │   └── dashboardData.js  # sample city data and analytics
    └── utils/
        ├── voice.js          # speech recognition and speech output
        ├── nlpEngine.js      # offline extraction, letters, translations
        ├── llm.js            # optional Gemini calls with fallback
        └── secureStore.js    # encrypted storage
```

## Current limits

- Login and OTP are simulated. Complaints are not sent to any government portal; the app prepares the letter and the citizen sends it (email, print, or hand it over).
- Speech recognition uses the browser's engine (Chrome or Edge). Some languages need internet for voice output if the device has no local voice pack.
- Tracking links are snapshots. Live status across devices needs a backend.
- The dashboard's city data is sample data.

## Roadmap

- A small backend so tracking links show live status and several citizens can support one complaint.
- Real login and OTP, plus ward detection from GPS.
- Direct filing where a municipality offers an open complaint API or email intake.
- WhatsApp as a second input and notification channel.
- A public, anonymised ward scorecard built from real complaints.
- Offline speech recognition for low-connectivity areas.

---

<div align="center">
Built so that anyone, in any language, can be heard.
</div>