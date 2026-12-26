# Benkyo Nakama (勉強仲間) — AI-Powered Japanese Speaking Partner PWA

A calm, voice-first Progressive Web Application designed to build spontaneous Japanese speaking fluency, practical vocabulary, contextual kanji mastery, and real Japanese job interview readiness.

---

## Key Features

- **Voice-First Speaking Partner (`/speak`)**: Real-time microphone recording with Web Audio activity visualizer, duration counter, live transcription, repeat/discard controls, and automatic script/language detection across **Japanese, English, Tamil, and code-switched speech**.
- **Two Distinct Modes**:
  - **Learning Mode**: Contextual grammar feedback, natural alternatives, politeness notes, Tamil/English explanations, automatic vocabulary extraction, and evolving JLPT reference assessment (N5–N1).
  - **Rapid Conversation Mode (`/rapid`)**: Uninterrupted natural Japanese conversation with **no automatic grammar popups or error highlighting**.
- **Global AI Voice Output Toggle (OFF by default)**: Responses stay text-only unless you explicitly enable AI voice output. Includes replay, stop, voice selection, and speaking speed controls (0.6×–1.5×).
- **Contextual Furigana (`<ruby>`) Everywhere**: Powered by **`kuromoji`** Japanese morphological analysis with okurigana alignment—enabled by default globally and toggleable from the top bar or Settings.
- **Persistent Contextual Vocabulary (`/vocabulary`)**: Deduplicated by dictionary/base form, tracks encounters, familiarity status (`new`, `known`, `active`, `needs_revision`, `misunderstood`), real conversation contexts, deterministic verb/adjective conjugations, AI-expandable collocations/usage patterns, and direct links to each kanji.
- **Kanji Learning Module (`/kanji`)**: Reference catalog + user-encountered kanji with radicals, stroke counts, on'yomi/kun'yomi contextual explanations, common words with furigana & audio, and revision tracking.
- **Grammar & Speaking Analysis (`/grammar`)**: Categorized log of actual corrections captured during Learning Mode sessions.
- **Resume-Aware Interview Training (`/interview`)**: Upload PDF, DOCX, or TXT resumes, extract text server-side, review/edit structured candidate profiles before starting, and run realistic mock interviews across 8 modes (General, HR, Technical, Self-Introduction, Project Explanation, Behavioral, Workplace Etiquette/Keigo, Advanced N2/N1) with full evaluation reports and model answers.
- **Honest Analytics & Dashboard (`/dashboard`, `/progress`)**: Real Recharts visualizations built strictly from stored user data—no fabricated scores or stats.
- **Muted Pastel Design System**: Warm cream (`#F8F4EC`), soft lavender (`#EAE5F5`), baby pink (`#F4E5E9`), muted purple (`#85769D`), and matching plum/lavender dark mode (`#292535` / `#332C3B`) with Light, Dark, and System modes.
- **Installable PWA**: Web app manifest, SVG app icons, install prompt, service worker offline shell, offline network status badge, and cached read access to vocabulary/kanji/grammar.

---

## Architecture Overview

```
src/
├── app/
│   ├── api/                 # Next.js REST API Route Handlers
│   │   ├── auth/            # register, login, logout, me (GET/PATCH/DELETE)
│   │   ├── conversations/   # CRUD + /[id]/message full NLP/AI pipeline
│   │   ├── grammar/         # Categorized grammar analyses
│   │   ├── integrations/    # Non-secret provider status check
│   │   ├── interviews/      # start, /[id], /[id]/turn, /[id]/evaluate
│   │   ├── japanese/        # /analyze (kuromoji morphological furigana)
│   │   ├── kanji/           # catalog + /[char] progress
│   │   ├── progress/        # Aggregated real analytics
│   │   ├── resumes/         # Multipart PDF/DOCX/TXT upload + review PATCH
│   │   ├── speech/          # /transcribe (STT) + /synthesize (TTS)
│   │   └── vocabulary/      # CRUD + /[id]/enrich
│   ├── dashboard/           # Main personalized dashboard
│   ├── speak/               # Learning Mode speaking studio
│   ├── rapid/               # Rapid Conversation Mode
│   ├── vocabulary/          # Library + /[id] detail expansion
│   ├── kanji/               # Library + /[char] detail view
│   ├── grammar/             # Grammar & speaking analysis
│   ├── interview/           # Portal + /resumes/[id] + /[id] simulation
│   ├── progress/            # Charts & proficiency profile
│   ├── settings/            # Theme, language, voice, learning & privacy
│   ├── onboarding/          # Initial level & preference setup
│   ├── login/ & register/   # Authentication screens
│   └── offline/             # PWA offline fallback page
├── components/              # AppShell, FuriganaText, SpeakingStudio, AppProvider
├── hooks/                   # useVoiceRecorder, useTTS
├── lib/
│   ├── ai/                  # Provider-independent LLM layer (Gemini/OpenAI/Anthropic/OpenAI-compatible)
│   ├── auth/                # scrypt password hashing, HMAC cookie signing, Supabase Auth integration
│   ├── config/              # Env helpers & safe integration status
│   ├── db/                  # Unified repository (Supabase Postgres OR Local Persistent Mode)
│   ├── japanese/            # kuromoji morphology, conjugation engine, language detect, kanji catalog
│   ├── resume/              # PDF (pdf-parse), DOCX (mammoth), TXT validation & extraction
│   └── speech/              # Provider-independent STT & TTS adapters
└── types/domain.ts          # Shared TypeScript interfaces

supabase/migrations/
└── 001_initial_schema.sql   # Full Postgres schema, FK indexes, RLS policies, private Storage bucket
```

---

## Quick Start (Local Development)

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```

**Important Notes on Providers:**
- **No API keys are hardcoded** and the app **never simulates AI responses with fake static replies**.
- **AI Provider** (set one to enable live conversation, grammar correction, resume structuring & interview evaluation):
  - `GEMINI_API_KEY` (default model: `gemini-3.5-flash-lite`)
  - `OPENAI_API_KEY` (default model: `gpt-4o-mini`)
  - `ANTHROPIC_API_KEY` (default model: `claude-3-5-sonnet-latest`)
  - Or any OpenAI-compatible server via `AI_BASE_URL`, `AI_API_KEY`, and `AI_MODEL` (e.g., Ollama, Groq, OpenRouter).
- **Speech-to-Text (STT)**:
  - Set `OPENAI_API_KEY`, `DEEPGRAM_API_KEY`, or `GEMINI_API_KEY` for server-side multilingual STT with true automatic detection of Japanese, English, Tamil, and code-switched audio.
  - When unconfigured, the app transparently uses browser **Web Speech API** fallback.
- **Text-to-Speech (TTS)**:
  - Set `OPENAI_API_KEY` or `ELEVENLABS_API_KEY` for neural Japanese audio.
  - When unconfigured, the app uses browser **`speechSynthesis`** (`ja-JP` voices).
- **Database & Auth**:
  - For **Production (Supabase)**: set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`, then run `supabase/migrations/001_initial_schema.sql` in the Supabase SQL Editor.
  - For **Zero-Setup Local Mode**: leave Supabase variables unset. All users (with `scrypt`-hashed passwords and HMAC-signed HttpOnly session cookies), conversations, vocabulary, kanji, grammar notes, uploaded resumes, and mock interviews persist on disk inside `.data/`.

### 3. Run locally
```bash
npm run dev
```
Open `http://localhost:3000`.

### 4. Production build
```bash
npm run typecheck
npm run build
npm start
```

---

## REST API Summary

| Endpoint | Methods | Purpose |
| --- | --- | --- |
| `/api/auth/register` | `POST` | Create user account (Supabase Auth or local scrypt) |
| `/api/auth/login` | `POST` | Sign in and set HttpOnly session cookie |
| `/api/auth/logout` | `POST` | Clear session cookies |
| `/api/auth/me` | `GET`, `PATCH`, `DELETE` | Fetch profile, update preferences/level, or delete account |
| `/api/integrations` | `GET` | Safe runtime check of configured providers (no secrets) |
| `/api/japanese/analyze` | `POST` | Contextual furigana & language detection via `kuromoji` |
| `/api/speech/transcribe` | `POST` | Multipart audio upload → server STT (ja/en/ta auto-detect) |
| `/api/speech/synthesize` | `POST` | Japanese text → audio stream (server TTS) |
| `/api/conversations` | `GET`, `POST`, `DELETE` | List, create, or clear all conversations |
| `/api/conversations/[id]` | `GET`, `PATCH`, `DELETE` | Read, switch mode/update, or delete session |
| `/api/conversations/[id]/message` | `POST` | Full speaking pipeline (furigana, AI reply, vocab/kanji/grammar tracking) |
| `/api/vocabulary` | `GET`, `POST` | Search/filter vocabulary or add manually |
| `/api/vocabulary/[id]` | `GET`, `PATCH`, `DELETE` | Detailed word view with conjugations & contexts |
| `/api/vocabulary/[id]/enrich` | `POST` | Generate detailed usage patterns, collocations & examples via AI |
| `/api/kanji` & `/api/kanji/[char]` | `GET`, `PATCH` | Kanji catalog, user appearances, and familiarity status |
| `/api/grammar` | `GET` | Categorized grammar correction history |
| `/api/progress` | `GET` | Aggregated real weekly stats & trends |
| `/api/resumes` & `/api/resumes/[id]` | `GET`, `POST`, `PATCH`, `DELETE` | Resume upload/extraction (PDF/DOCX/TXT) & profile editing |
| `/api/interviews` & `/api/interviews/[id]` | `GET`, `POST`, `DELETE` | Start resume-aware mock interviews & browse history |
| `/api/interviews/[id]/turn` | `POST` | Submit candidate answer & receive next interviewer question |
| `/api/interviews/[id]/evaluate` | `POST` | Generate structured evaluation report & model answers |

---

## Security & Deployment Notes

- Never commit `.env.local` or `.data/`. Both are excluded in `.gitignore`.
- Uploaded resumes are stored privately (Supabase private bucket `resumes` with per-user RLS policies, or local `.data/uploads/<userId>/` outside `public/`).
- Before deploying publicly to production, upgrade `next` to the latest patched 15.x release (`npm install next@latest`), configure Supabase Auth/Postgres/Storage, set a strong `SESSION_SECRET`, and serve over HTTPS so microphone access and PWA service worker installation work across Android, iOS, and desktop browsers.
"# Benkyo-Nakama" 
