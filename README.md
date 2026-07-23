# Ledger — a local resume builder

A resume builder that runs entirely on your own device. No account, no server,
no data leaving your computer — everything is stored in your browser's local
storage, on this device only.

## What it does

- **Start from scratch**: pick a template, then answer questions one section
  at a time (personal info → education → skills → experience → projects →
  achievements → certifications).
- **Upload an old resume** (`.pdf`, `.docx`, or `.txt`): Ledger pulls out your
  contact info and tries to sort the rest into the right sections
  automatically, then hands you the same step-by-step wizard, pre-filled, so
  you can check and adjust everything.
- **Upload a certificate** (image or PDF) on the Certifications step: Ledger
  reads it (OCR for images, text extraction for PDFs) and uses a locally
  running AI model to fill in the certificate name, issuer, and date, plus
  suggest related skills — see [AI features](#ai-features-optional-local)
  below.
- **AI-enhance your content** (optional, requires [Ollama](https://ollama.com)
  running on your machine): suggest a professional summary, rewrite a bullet
  point to be punchier, or suggest skills based on what you've written so
  far. Every suggestion is shown for you to accept or discard — nothing is
  changed automatically.
- **3 templates** (Modern, Classic, Minimal) — switch any time, your content
  stays the same.
- **Autosave** — every keystroke is saved locally as you go, so you can close
  the tab and pick up later from the dashboard.
- **Export** — download the finished resume as a PDF (via your browser's
  print dialog) or as a standalone `.html` file.

## Running it

### Locally

Because Ledger needs to read PDF/Word/image files in the browser, it has to
be opened through a local web address (`http://localhost:...`) rather than by
double-clicking `index.html` directly — browsers block that for security
reasons. A tiny launcher is included so this is still a one-click start:

- **Mac / Linux**: double-click `Start Ledger (Mac, Linux).command`
- **Windows**: double-click `Start Ledger (Windows).bat`

Either one starts a small local server (using Python, which is preinstalled
on most Macs/Linux machines, or Node's `npx` as a fallback) and opens
`http://localhost:8420` in your default browser. Closing the terminal window
stops the server; your data isn't affected since it lives in the browser, not
the server.

If neither Python nor Node is installed, install Python from
[python.org](https://www.python.org/) (check "Add to PATH" during setup) and
run the launcher again.

### On Vercel

Ledger is a static site (no build step, no backend), so it deploys as-is:

```
npx vercel        # deploy this folder directly, no git required
```

or connect the repo in the Vercel dashboard — `vercel.json` already points
Vercel at the `app/` folder as the output directory. Once deployed, your
resumes still live only in each visitor's own browser `localStorage`; Ledger
itself has no server or database.

## AI features (optional, local)

The certificate auto-fill and "suggest/improve" buttons call a locally
running [Ollama](https://ollama.com) instance directly from your browser
(`http://localhost:11434`) — nothing is ever sent to a Ledger server, and the
app works completely fine without Ollama installed; the AI buttons just show
a note explaining how to enable them.

1. Install Ollama and pull a model, e.g. `ollama pull llama3.2`.
2. Run `ollama serve` (or just have the Ollama app running).
3. If you're using the **local** launcher (`localhost:8420`), that's it —
   click the "AI" status pill in the top bar to confirm it says connected.
4. If you're using a **deployed** (e.g. Vercel) URL instead, Ollama needs to
   be told to allow that origin once, since it's a different host than
   `localhost`:
   ```
   OLLAMA_ORIGINS=https://your-project.vercel.app ollama serve
   ```
   (On Windows: `set OLLAMA_ORIGINS=https://your-project.vercel.app` then
   `ollama serve`.) The AI status panel in the app shows the exact value to
   use for whatever URL you're currently on.

## Where your data lives

Everything is saved in your browser's `localStorage` for this page, under the
key `ledger.resumes.v1`. That means:

- Your resumes stay on this device and this browser — nothing is uploaded
  anywhere.
- If you use a different browser, or clear your browser's site data for
  `localhost:8420`, your saved resumes won't be there.
- Want a backup? Use **Download .html** on the finished resume — that file
  works on its own, forever, with no app needed.

## Project structure

```
resume-builder/
├── Start Ledger (Mac, Linux).command   ← launcher
├── Start Ledger (Windows).bat          ← launcher
├── vercel.json                         ← points Vercel at app/
├── README.md
└── app/
    ├── index.html
    ├── style.css
    ├── app.js          — screens, routing, AI status panel
    ├── store.js         — data model + localStorage
    ├── parser.js         — resume/certificate file → text (incl. OCR)
    ├── templates.js       — the 3 resume layouts
    ├── wizard.js          — the step-by-step form + AI suggestion UI
    ├── ai.js              — local Ollama client (summaries, bullets, skills, certs)
    └── libs/               — bundled PDF/Word/OCR readers (offline, no CDN)
        └── tesseract/       — OCR engine + English language data, for certificate images
```

## Notes on the resume parser

Extracting clean, structured data from an arbitrary PDF or Word resume is
inherently a best-effort process — layouts vary too much to get it perfect
every time. Ledger looks for common section headers (Education, Experience,
Skills, Projects, Achievements, Certifications) and splits entries on blank
lines. It will usually get contact info, section grouping, and rough entries
right, but always double-check the wizard screens before exporting — that's
exactly what they're there for.
