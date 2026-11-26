# RAG Glassbox

![RAG Glassbox: learn how RAG works](docs/thumbnail.webp)

**An interactive web app that shows how Retrieval-Augmented Generation (RAG) works, step by step.**

Most RAG demos are black boxes: you ask a question and get an answer. Glassbox
shows you everything in between. Upload a document, ask it a question, and
watch your data go through each stage of the pipeline: extraction, chunking,
embedding, retrieval, augmentation and generation. Every intermediate result
can be inspected, tuned and compared.

---

## Features

- **The whole pipeline, visible.** Six stage cards show live status and output.
  Click any stage to open it in the inspector.
- **Chunk boundary overlay.** See exactly where the text is split, with
  overlap regions highlighted. The overlay animates as you change chunk size or
  overlap.
- **Embedding map.** Chunks are embedded in your browser and projected to 2D
  with UMAP. Your question is placed on the same map, so you can see which
  chunks it lands near.
- **Two retrieval methods.** Cosine similarity over embeddings, or BM25 with a
  per-term score breakdown, so you can see why a chunk ranked where it did.
- **Prompt X-ray.** The final prompt is shown as layers (system, context
  chunks, question) with a token budget.
- **Groundedness check.** Each sentence of the answer is scored against the
  retrieved chunks and marked *grounded*, *weak* or *ungrounded*. This is an
  estimate, not a fact-check.
- **Parameter playground.** Change the chunking strategy, size, overlap,
  retrieval method, top-k and temperature, and the pipeline re-runs.
- **Compare mode.** Run one question under two configurations side by side and
  see which evidence changed and why.
- **Run log and replay.** Every run is saved. Replay any of them stage by stage.
- **Linked hover.** Hover over a chunk anywhere (answer, retrieval card, chunk
  view, minimap) and it lights up everywhere else.

## How it works

| Stage | Where it runs | What happens |
| --- | --- | --- |
| 01 Extraction | Browser | PDF (via pdf.js) or plain text is turned into raw text |
| 02 Chunking | Browser | Recursive or fixed-size character splitting with overlap |
| 03 Embedding | Browser (Web Worker) | `all-MiniLM-L6-v2` via transformers.js produces 384-d vectors; UMAP projects them to 2D |
| 04 Retrieval | Browser | Cosine similarity or BM25 ranks chunks; the top-k are kept |
| 05 Augmentation | Browser | Retrieved chunks are assembled into a layered prompt |
| 06 Generation | Server (`/api/generate`) | The prompt is sent to an LLM through OpenRouter; the answer streams back |

Everything except generation runs on your machine. Your document never leaves
the browser; only the final prompt is sent to the model.

## Tech stack

- [Next.js 15](https://nextjs.org) (App Router) and TypeScript
- [Tailwind CSS v4](https://tailwindcss.com)
- [Framer Motion](https://motion.dev) for animation
- [Zustand](https://zustand.docs.pmnd.rs) for pipeline state
- [transformers.js](https://huggingface.co/docs/transformers.js) and
  [umap-js](https://github.com/PAIR-code/umap-js) for in-browser embeddings
- [pdf.js](https://mozilla.github.io/pdf.js/) for PDF text extraction
- [OpenRouter](https://openrouter.ai) for generation

## Getting started

### Prerequisites

- Node.js 20 or later
- An [OpenRouter API key](https://openrouter.ai/keys) (free models work)

### Setup

1. Clone the repository and install dependencies:

   ```bash
   git clone https://github.com/Hiruna01/glassbox-rag.git
   cd glassbox-rag
   npm install
   ```

2. Create a `.env.local` file in the project root with your key:

   ```bash
   OPENROUTER_API_KEY=your-key-here
   ```

3. Start the development server:

   ```bash
   npm run dev
   ```

4. Open [http://localhost:3000](http://localhost:3000), then drop in a PDF or
   TXT file (or load the sample document) and ask a question.

The first time you run a query, the embedding model (about 23 MB) is
downloaded and cached by your browser.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Production build, including lint and typecheck |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |

### Changing the model

The generation model is set in
[`src/lib/generation-config.ts`](src/lib/generation-config.ts). To switch,
update both `GENERATION_MODEL` (the OpenRouter slug) and
`GENERATION_MODEL_SHORT` (the name shown in the UI). Browse free models at
[openrouter.ai/models](https://openrouter.ai/models?max_price=0).

## Project structure

```
src/
├── app/
│   ├── api/generate/      # OpenRouter proxy (the only server code)
│   └── globals.css        # Design tokens
├── components/
│   ├── shell/             # Workspace layout, top bar, metric strip
│   ├── pipeline/          # Headless pipeline engine, parameter playground
│   └── zones/             # Chat, pipeline rail, inspector, compare, log
├── lib/                   # Pure pipeline logic: chunking, retrieval,
│                          # augmentation, grounding, compare, store
└── workers/
    └── embedding.worker.ts  # transformers.js + UMAP, off the main thread
```

## Troubleshooting

- **`sh: next: command not found`**: dependencies are missing or incomplete.
  Delete `node_modules` and run `npm ci`.
- **Generation fails or never starts**: check that `OPENROUTER_API_KEY` is set
  in `.env.local`, and that the model in `generation-config.ts` is still
  available on OpenRouter.
