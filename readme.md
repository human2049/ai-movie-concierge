# CONCIERGE — AI Movie Concierge & Film Vault

**CONCIERGE** is a local-first, full-stack AI movie concierge and personal film vault. It pairs a high-contrast monochrome React interface with a FastAPI backend, using **Google Gemini** for natural-language discovery and clue-based film identification, and **TMDB** for verified metadata, artwork caching, and audience reviews.

---

## Key Features

* **Streaming AI Concierge (`/concierge`):** Real-time Server-Sent Events (SSE) chat that translates natural-language moods and constraints into editable **"Understood as"** criteria chips and TMDB-verified movie cards.
* **Forgotten-Movie Identify Workbench (`/identify`):** Two-pane detective workspace that extracts plot/era clues, asks narrowing questions, and ranks candidate matches with a 5-segment match meter and matched/unconfirmed clue checklists.
* **Mood & Genre Discover (`/discover`):** Browse without typing using 8 mood tiles, 12 multi-select genres (with include/exclude modes), a **Hidden Gems** filter, and a *"Similar to"* matcher.
* **Personal Film Vault (`/vault` & `/vault/:id`):** Local SQLite library with grid/list views, watched status tracking (`Not watched`, `Watching`, `Watched`, `Dropped`), 1–10 personal ratings, private notes, custom and AI provenance tags, and Gemini-summarized TMDB audience reviews.
* **Priority Watchlist (`/watchlist`):** Queue management with priority tiers (`High`, `Medium`, `Normal`), one-click **Watched** conversion, and optimistic **Undo** toasts.
* **Local-First Architecture & Offline Artwork:** Disk-cached TMDB posters (`/api/images/...`), 10-token Light/Dark/System theme system, `Ctrl + K` Command Palette, CSV/JSON export, and one-click SQLite database backups.

---

## Tech Stack

* **Frontend:** React 18, TypeScript, Vite, React Router, Lucide Icons, self-hosted Inter Variable font, 10-token CSS design system.
* **Backend:** Python 3.11+, FastAPI, async SQLAlchemy (`aiosqlite`), SQLite (`movies.db`), Pydantic v2, `httpx`.
* **AI & Data:** Google GenAI SDK (`gemini-3.5-flash-lite` / `gemini-2.5-pro` structured outputs & SSE streaming) and The Movie Database (TMDB) v3 API.

---

## Project Structure

```text
ai-movie-concierge/
├── main.py                  # FastAPI entry point, image proxy & SPA static serving
├── config.py                # Environment & settings loader
├── database.py              # Async SQLAlchemy engine & SQLite session setup
├── models/                  # SQLAlchemy ORM entities (movies, tags, reviews, chat)
├── routers/                 # REST & SSE endpoints (/api/movies, /api/chat, /api/watchlist)
├── schemas/                 # Pydantic request & response models
├── services/                # Gemini AI, TMDB client, vault CRUD, review & image cache
├── web/                     # React + TypeScript + Vite frontend
│   ├── src/app/             # AppShell & Ctrl+K CommandPalette
│   ├── src/components/      # Provenance chips, MovieRow & Toast primitives
│   ├── src/features/        # Dashboard, Concierge, Identify, Discover, Vault, Watchlist, Settings
│   └── src/styles/          # 10-token monochrome theme system (tokens.css)
├── .env.example             # Environment variable template
└── start.bat                # One-click Windows launcher
```

---

## Quick Start (Windows / macOS / Linux)

### 1. Prerequisites
* **Python 3.11+**
* **Node.js 20+ (LTS)**
* A **Google Gemini API Key** ([Google AI Studio](https://aistudio.google.com/))
* A **TMDB Read Access Token** ([TMDB API Settings](https://www.themoviedb.org/settings/api))

### 2. Configure Environment Variables
Copy `.env.example` to `.env` in the project root and add your credentials:

```env
GEMINI_API_KEY=your_gemini_api_key_here
TMDB_READ_TOKEN=your_tmdb_read_access_token_here
GEMINI_MODEL=gemini-3.5-flash-lite
```

*(You can also configure or update API keys directly inside the app under **Settings**.)*

### 3. Install Backend Dependencies
```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

### 4. Build the React Frontend
```powershell
cd web
npm install
npm run build
cd ..
```

### 5. Run the Application
Start the single-process server (or double-click `start.bat` on Windows):

```powershell
uvicorn main:app --host 127.0.0.1 --port 8000
```

Open **`http://127.0.0.1:8000`** in your browser. Interactive API docs are available at **`http://127.0.0.1:8000/docs`**.

---

## Development Mode (Hot Reload)

To develop frontend changes with instant hot-module replacement while FastAPI handles `/api` routes:

1. **Terminal 1 (Backend):**
   ```powershell
   uvicorn main:app --reload
   ```
2. **Terminal 2 (Frontend):**
   ```powershell
   cd web
   npm run dev
   ```
   Open **`http://127.0.0.1:5173`** (Vite automatically proxies `/api` requests to port `8000`).

---

## Attribution

This product uses the TMDB API but is not endorsed or certified by TMDB.