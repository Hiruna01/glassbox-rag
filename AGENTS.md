# Glassbox RAG

A premium web app that makes Retrieval-Augmented Generation visually
transparent: users chat with an uploaded document and watch their data move
through the RAG pipeline. Portfolio piece — visual quality is the top priority.

Stack: Next.js 15 (App Router) + TypeScript, Tailwind CSS v4, Framer Motion,
Zustand.

## Design system — non-negotiable rules

Aesthetic: monochrome "instrument". Flat design — **no gradients, no glow, no
glassmorphism, no drop shadows**. Depth comes only from lightness steps
(canvas → panel → card) and 1px hairline borders. Generous negative space.

- All tokens live in `@theme` in `src/app/globals.css`. Never hard-code hex
  values or ad-hoc colours in components — use the token classes
  (`bg-canvas`, `bg-panel`, `bg-card`, `border-hairline`, `text-fg`,
  `text-muted`, …).
- Colour is reserved for **data only**:
  - Stage palette (`--color-stage-*`): extraction, chunking, embedding,
    retrieval, augmentation, generation. Used wherever a stage's data appears.
  - Verdict palette (`--color-verdict-*`): grounded / weak / ungrounded.
    Reserved for groundedness verdicts, never reused.
  - Everything else is grayscale. The one primary action is a white button
    with dark text.
- Typography: Geist (sans) for interface chrome; Geist Mono for anything that
  IS data — chunk text, scores, tokens, config values, prompts. Sentence case
  everywhere (no ALL CAPS, no Title Case labels).
- Motion: use the primitives in `src/lib/motion.ts` (one easing `EASE`, three
  durations). `MotionConfig reducedMotion="user"` is global — don't bypass it.

## Layout

Three-zone workspace in `src/components/shell/workspace.tsx`:
icon rail (48px) | Zone A Chat ~40% | Zone B Pipeline rail ~22% | Zone C
Inspector ~38%, separated by hairline dividers, under a top bar + metric strip.

## State

Pipeline state lives in the Zustand store `src/lib/store.ts`
(`usePipelineStore`): document, chunks, embeddings, query, retrieved, answer,
config, per-stage status, transient intake status. Stage definitions (names,
colours, order) live in `src/lib/stages.ts`.

## Pipeline stages (fully wired: intake → grounded generation)

- Extraction is client-side: `src/lib/extract.ts` (pdf.js for PDF, native for
  TXT). The pdf.js worker is copied to `public/pdf.worker.min.mjs` by
  `scripts/copy-pdf-worker.mjs` on predev/prebuild — don't hand-edit the copy.
- Chunking is **pure** in `src/lib/chunking.ts` (`recursiveCharacterSplit`,
  `fixedCharacterSplit`, `chunkDocument`) — keep new strategies pure and
  deterministic there; the UI never chunks inline.
- `src/components/pipeline/pipeline-engine.tsx` is a headless orchestrator
  (mounted once in the workspace) that re-runs extraction/chunking status +
  output whenever the document or chunk config changes. Don't drive stage
  output from view components — go through the store and let the engine react.
- Zone C inspector is stage-driven off `activeStage`
  (`src/components/zones/inspector/*`). The chunk boundary overlay animates via
  Framer Motion `layout`; overlap regions are the tinted, duplicated spans.
- Intake (drop + picker + sample) funnels through `src/lib/use-intake.ts`.
- Embedding runs fully in-browser: `src/workers/embedding.worker.ts` hosts
  transformers.js (Xenova/all-MiniLM-L6-v2, q8, 384d) AND umap-js — never
  import either on the main thread. `src/lib/embedding-client.ts` is the only
  handle (promise API, request ids, progress callbacks). The worker keeps the
  fitted UMAP so queries can be `transform`ed onto the same map.
- Retrieval is **pure** in `src/lib/retrieval.ts` (`retrieveCosine`,
  `retrieveBm25` with per-term contributions, `cosineAngleDeg`,
  `formatScore` — cosine 3 dp, bm25 2 dp). Cluster labels for the map are
  pure in `src/lib/embedding-map.ts`.
- The engine debounces re-embedding (500ms) after chunk changes and guards
  stale worker results with a chunk-offset signature; embeddings/projection/
  retrieved are invalidated in `setChunks`. The query vector is cached per
  query text so method/k changes re-rank without re-embedding.
- Generation is the ONLY server piece: `src/app/api/generate/route.ts`
  proxies OpenRouter (key in `.env.local` → `OPENROUTER_API_KEY`, never
  client-side). It requests the completion **non-streaming** (`stream:false`)
  then re-streams the finished text to the browser word-by-word as plain-text
  deltas. This indirection is deliberate and MUST stay: Node's built-in fetch
  (undici) stalls on OpenRouter's streaming SSE in this environment — it gets
  the `: OPENROUTER PROCESSING` keep-alives then never delivers data chunks,
  freezing generation forever. Non-streaming upstream is reliable; the client
  contract (text deltas over a ReadableStream) is unchanged. The route also
  sends `reasoning:{enabled:false}` so reasoning models don't burn the whole
  token budget thinking. The model slug lives solely in
  `src/lib/generation-config.ts` — one-line swap when the free model dies.
- A submitted question is an orchestrated **run**: `startRun` bumps
  `runId`, and `src/lib/run.ts` sequences phases (`runPhase`) — retrieval
  settles → top-chunk chip flies rail→X-ray (shared layoutId
  `RUN_CHIP_LAYOUT_ID`) → prompt layers (`src/lib/augmentation.ts`, pure) →
  streamed answer → per-sentence grounding. Dwells collapse to 0 under
  reduced motion. Retrieval freshness is checked via `retrievedFor` (the
  query the results were ranked for) — don't read `retrieved` in a run
  without it.
- Grounding (`src/lib/grounding.ts`, pure) embeds each answer sentence with
  the same MiniLM worker and cosine-scores it against the retrieved chunks;
  thresholds 0.55/0.35 → grounded/weak/ungrounded. It is an estimate, and
  the UI must keep saying so.

## Diagnostic layer (playground · compare · log · minimap)

- The top-bar pill tabs and icon rail both drive `view` in the store
  (`chat` | `compare` | `log`); the workspace swaps surfaces on it. The
  engine stays mounted across views.
- The parameter playground (`src/components/pipeline/parameter-playground.tsx`)
  is a collapsible drawer at the head of the pipeline rail (chat view only) —
  it only writes `config` through `updateConfig`; the engine reacts.
- Compare (`src/components/zones/compare-zone.tsx`): one query under two
  configs. `src/lib/compare-run.ts` runs both sides headlessly (sequential
  generations, per-config vector cache) writing only the `compare` slice;
  ALL diff logic (span-overlap evidence matching, boundary-split detection,
  sentence Jaccard, cause heuristics) is pure in `src/lib/compare.ts` —
  chunks from different configs match by CHARACTER SPAN, never by id.
- Run log: `run.ts` freezes every finished/failed run into a self-contained
  `RunRecord` (evidence snapshots carry text + spans, so records survive
  re-chunking). Clicking a row replays it: the SAME `PipelineRail` renders
  `ReplayStageCard`s driven by `replay.step`, and stage-card clicks scrub.
  Auto-play lives in the store (`replay.playing` + `advanceReplay`);
  reduced motion jumps straight to the final step.
- Minimap (`src/components/zones/minimap.tsx`, inner edge of chat): needs
  scores for EVERY chunk, so retrieval also stores `chunkScores`
  (`scoreCosineAll` / `scoreBm25All` in retrieval.ts). Click = `revealChunk`
  → inspector flips to extraction and scrolls to the span.
- The hover contract is one store field: `hoverChunkId`. Answer spans,
  retrieval cards, chunk blocks and minimap segments all set it on hover;
  the same surfaces plus the extraction/source view light up when their
  chunk matches. NEVER select a fresh object out of the store for this
  (zustand getSnapshot loops) — select the chunk reference and derive.

## Working in this repo

- `npm run build` is the verification gate — it runs lint + typecheck. ESLint
  is strict: `prefer-const` and unused `eslint-disable` directives FAIL the
  build, not just warn.
- Test pure `src/lib/*` logic with `npx tsx <file>.mts` from the repo ROOT
  (relative imports resolve from cwd, not the file dir). Those modules import
  only `type`s from `store.ts`, so they run standalone without zustand/React.
- Swapping the generation model means editing BOTH `GENERATION_MODEL` and
  `GENERATION_MODEL_SHORT` in `generation-config.ts` — the "one-line swap"
  comment is really two (slug + display name shown on the rail card).

<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->
