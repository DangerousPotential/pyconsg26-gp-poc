# GPS Writing Studio

GPS Writing Studio is an AI-powered General Paper writing assistant for students. It helps users generate structured GP essays, refine draft paragraphs with annotations, and create current-affairs-based argumentative paragraphs using live search examples.

The project is built as a React and Vite frontend backed by a FastAPI service. The backend integrates with DeepSeek for language generation, LangGraph for the staged essay-writing workflow, and DuckDuckGo search through `ddgs` for fresh examples in random paragraph mode.

## Documentation

- [Architecture writeup](./ARCHITECTURE_WRITEUP.md)
- [Interaction logs](./INTERACTION_LOGS.md)

## Features

- Essay Generator: creates a full GP essay through a staged agent workflow for planning, introduction, body paragraphs, rebuttal, conclusion, and final supervision.
- Paragraph Synthesiser: rewrites a student paragraph into a polished 220 to 280 word GP paragraph and returns annotations explaining key improvements.
- Random Paragraph: searches for current examples on a selected theme and turns them into an adaptable GP paragraph with compact source citations.
- Streaming output: shows generation progress and intermediate essay stages while the backend is still working.
- Configurable writing settings: model, temperature, top-p, max tokens, tone, essay length, and case study region.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite |
| Styling | Tailwind CSS, custom CSS, lucide-react, Radix Slot |
| Backend | FastAPI, Uvicorn |
| AI orchestration | LangGraph |
| LLM provider | DeepSeek Chat Completions API |
| Search | DuckDuckGo via `ddgs` |
| Transport | NDJSON streaming over HTTP |

## Requirements

- Node.js 20 or newer
- npm 10 or newer
- Python 3.11 or newer
- A DeepSeek API key

## Environment Setup

Create a backend environment file from the example:

```bash
cp .env.example .env
```

Update `.env` with your DeepSeek API key:

```env
DEEPSEEK_API_KEY=your_deepseek_api_key_here
```

The frontend uses `http://127.0.0.1:8000` as the default API base URL. To point it at another backend, set:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

## Local Development

Install frontend dependencies:

```bash
npm install
```

Create and activate a Python virtual environment:

```bash
python3 -m venv .venv
source .venv/bin/activate
```

Install backend dependencies:

```bash
pip install -r backend/requirements.txt
```

Start the FastAPI backend:

```bash
npm run dev:api
```

In a second terminal, start the Vite frontend:

```bash
npm run dev
```

Open the app at:

```text
http://127.0.0.1:5173
```

## Production Build

Build the frontend:

```bash
npm run build
```

Preview the production frontend locally:

```bash
npm run preview
```

Run the API server without reload for production-style execution:

```bash
.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

For a real production deployment, serve the built `dist/` assets from a static host or reverse proxy, run FastAPI behind a production process manager, set `DEEPSEEK_API_KEY` as a secret, and configure the frontend with the deployed API URL through `VITE_API_BASE_URL`.

## API Overview

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Health check |
| `GET` | `/api/features` | Returns feature cards used by the product |
| `GET` | `/api/paragraphs` | Returns sample GP paragraph data |
| `POST` | `/api/generate` | Generates a non-streamed response |
| `POST` | `/api/generate/stream` | Streams generation events as NDJSON |

The primary frontend workflow uses `/api/generate/stream`.

## Project Structure

```text
.
├── backend/
│   ├── main.py
│   └── requirements.txt
├── src/
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── ARCHITECTURE_WRITEUP.md
├── INTERACTION_LOGS.md
├── package.json
├── tailwind.config.ts
└── vite.config.ts
```

## Quality Checks

Run a production build before shipping changes:

```bash
npm run build
```

Check the backend health endpoint after starting the API:

```bash
curl http://127.0.0.1:8000/api/health
```

Expected response:

```json
{"status":"ok"}
```
