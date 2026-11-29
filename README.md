# Takrar Mitra (तक्रार मित्र)

**A voice-first, multilingual civic complaint tracker for India. It works without any government system.**

Built for the SclarxWispr hackathon (WisprFlow voice platform), Round 2.

Citizens speak a problem (pothole, garbage, streetlight, water leak, other) in their own language. The app understands it, reads it back, files a formal complaint letter, and keeps pushing: reminders, a 21-day escalation letter, a shareable tracking link, and a city dashboard for officials.

## Run it

**Docker (one command)**
```bash
docker compose up --build
```
Open http://localhost:3000

**Without Docker**
```bash
npm install
npm run dev
```
Open http://localhost:3000

No secret keys and no `.env` file are needed. Without a key the app shows "AI key not set" and uses its built-in offline understanding.

## Features

| Area | What it does |
|---|---|
| Voice filing | Speak the problem; the app extracts issue, location and details, reads them back, and listens for a spoken yes or no. Buttons work too. |
| 6 languages | English, Hindi, Marathi, Tamil, Telugu, Bengali. Once a language is chosen, every screen uses only that language. |
| Type or dictate | A text box accepts typing or dictation from WisprFlow or any voice keyboard. |
| Demo presets | One click per language runs the full flow without a microphone. |
| Formal letters | CPGRAMS-style complaint with a unique reference (`CMP-YYYYMMDD-NNNN`), a plain citizen receipt, and a 21-day Level-2 escalation notice. |
| Closing the loop | Read-only tracking link (`#track=...`, no personal data), email to the authority, letter download. |
| Reply translator | Translates an official English reply into the user's language, with audio. |
| City Dashboard | Ward heat map, filed vs resolved trend, ageing, issue and language mix, department performance, auto-written insights, longest-waiting list, CSV download, and your own reports. |
| Optional AI | Gemini turns free speech into structured fields. On timeout or any error, the offline engine takes over automatically. |
| Private storage | Name, complaints and photos are stored with AES-256-GCM (non-extractable key in IndexedDB). |
| Modes | Anonymous filing and assisted filing (for CSC operators, NGOs, Panchayat workers). |

The City Dashboard shows generated sample city data (fixed seed, works offline), plus your real reports from the app.

## Optional: turn on AI

```bash
cp .env.example .env     # put a key in VITE_LLM_API_KEY
docker compose up --build
```
Vite embeds the key in the browser bundle at build time, so use a restricted, low-quota key for demos only. A production version should call the model from a small backend.

## Project structure

```
├── docker-compose.yml        # one service, port 3000:3000
├── Dockerfile                # Node build -> nginx
├── nginx.conf                # serves the app on port 3000
├── .env.example              # optional settings, empty placeholders
├── package.json
├── vite.config.js
├── tailwind.config.js        # local Tailwind build, no CDN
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

## How to test (2 minutes)

1. Pick a language. Log in with any 10-digit mobile number, a name, and OTP `123456`.
2. On the Voice tab, click the demo preset (or speak, or type), then confirm.
3. Open **Track Complaints** and click **Simulate 3 weeks later** for the escalation.
4. Try **Share tracking link** and **Download letter**.
5. Open **City Dashboard**. Click a ward, change the period, download the CSV.
6. Switch language from the header and check that everything changes.

## Limits of this prototype

- OTP login is simulated; nothing is sent to any government portal.
- Speech recognition uses the browser's engine (Chrome or Edge). Some languages need internet for voice output if the device has no local voice pack.
- Tracking links are snapshots; live status needs a backend (planned).
- Audio is never stored. Only structured text and an optional downscaled photo are saved, encrypted, in the browser.
