import { create } from "zustand";
import type { StageId } from "./stages";
import { GENERATION_MODEL } from "./generation-config";

/* ---------- domain types ---------- */

export type StageStatus = "idle" | "running" | "done" | "error";
export type Verdict = "grounded" | "weak" | "ungrounded";
export type RetrievalMethod = "cosine" | "bm25";
export type ChunkStrategy = "recursive" | "fixed";

/** One page's extent within the flattened document text. */
export interface PageSpan {
  page: number;
  charStart: number;
  charEnd: number;
}

/** A fully parsed, in-memory document. */
export interface LoadedDocument {
  id: string;
  name: string;
  kind: "pdf" | "txt";
  bytes: number;
  /** Flattened extracted text — the source of truth for chunking. */
  text: string;
  charCount: number;
  /** Page extents (empty for plain text). */
  pages: PageSpan[];
  pageCount: number;
}

export interface Chunk {
  id: string;
  index: number;
  text: string;
  tokens: number;
  charStart: number;
  charEnd: number;
  /** 1-based source page this chunk begins on, if the document is paginated. */
  page?: number;
}

/** In-memory chunk vectors, row-aligned with the chunk list they were built from. */
export interface EmbeddingSet {
  model: string;
  dims: number;
  count: number;
  /** One L2-normalised vector per chunk, same order as `chunks`. */
  vectors: number[][];
  /** Chunk ids the vectors were computed for (guards against staleness). */
  chunkIds: string[];
}

/** A chunk's position on the 2D embedding map, normalised to [0, 1]. */
export interface MapPoint {
  chunkId: string;
  x: number;
  y: number;
}

/** A light cluster label floating on the embedding map. */
export interface ClusterLabel {
  label: string;
  x: number;
  y: number;
}

/** Per-term BM25 contribution, for the score anatomy. */
export interface TermContribution {
  term: string;
  score: number;
}

export interface RetrievedChunk {
  chunkId: string;
  rank: number;
  score: number;
  /** Matched query terms with their score contributions (BM25 only). */
  terms?: TermContribution[];
}

/** One labelled layer of the assembled prompt, for the X-ray. */
export interface PromptLayer {
  kind: "system" | "context" | "question";
  label: string;
  text: string;
  tokens: number;
  /** Context layers carry their source chunk and retrieval score. */
  chunkId?: string;
  score?: number;
}

/** The streamed answer and its lifecycle. */
export interface AnswerState {
  text: string;
  status: "idle" | "streaming" | "done" | "error";
  error: string | null;
  latencyMs: number | null;
}

/** One answer sentence with its grounding verdict (null = still scoring). */
export interface GroundedSentence {
  text: string;
  verdict: Verdict | null;
  chunkId: string | null;
  score: number | null;
}

export interface GroundingState {
  status: "idle" | "scoring" | "done";
  sentences: GroundedSentence[];
}

/** Phases of one orchestrated query run, in order. */
export type RunPhase =
  | "idle"
  | "retrieving"
  | "retrieved"
  | "augmenting"
  | "generating"
  | "grounding"
  | "done"
  | "error";

export interface PipelineConfig {
  chunkStrategy: ChunkStrategy;
  chunkSize: number;
  chunkOverlap: number;
  topK: number;
  retrievalMethod: RetrievalMethod;
  embeddingModel: string;
  generationModel: string;
  temperature: number;
}

/** Which surface fills the workspace beside the icon rail. */
export type WorkspaceView = "chat" | "compare" | "log";

/** Score for one chunk against the current query — the minimap heat. */
export interface ChunkScore {
  chunkId: string;
  score: number;
}

/** Evidence frozen into a run record / compare result — self-contained,
 *  so it survives re-chunking and document swaps. */
export interface EvidenceSnapshot {
  chunkId: string;
  rank: number;
  score: number;
  charStart: number;
  charEnd: number;
  page?: number;
  excerpt: string;
}

/** One recorded query run — everything the log needs to replay it. */
export interface RunRecord {
  id: string;
  timestamp: number;
  status: "done" | "error";
  error: string | null;
  query: string;
  config: PipelineConfig;
  docName: string;
  docChars: number;
  docPages: number;
  chunkCount: number;
  embedDims: number | null;
  retrieved: EvidenceSnapshot[];
  retrievalLatencyMs: number | null;
  promptLayers: PromptLayer[];
  answer: string;
  generationLatencyMs: number | null;
  sentences: GroundedSentence[];
  /** Overall verdict — the weakest verdict among the sentences. */
  verdict: Verdict | null;
  topScore: number | null;
}

/** Replay of a recorded run on the pipeline rail; step indexes STAGES. */
export interface ReplayState {
  recordId: string | null;
  step: number;
  playing: boolean;
}

export type CompareSide = "a" | "b";

export type ComparePhase =
  | "chunking"
  | "embedding"
  | "retrieving"
  | "generating"
  | "grounding";

/** One side's full pipeline output for a comparison run. */
export interface CompareSideResult {
  config: PipelineConfig;
  chunkCount: number;
  /** Every chunk boundary — needed to spot facts split across boundaries. */
  chunkBounds: { charStart: number; charEnd: number }[];
  retrieved: EvidenceSnapshot[];
  answer: string;
  sentences: GroundedSentence[];
  latencyMs: number;
}

export interface CompareState {
  query: string;
  configs: Record<CompareSide, PipelineConfig>;
  status: "idle" | "running" | "done" | "error";
  phase: Record<CompareSide, ComparePhase | null>;
  results: Record<CompareSide, CompareSideResult | null>;
  error: string | null;
}

/** Transient intake (upload + parse) status. */
export interface IntakeState {
  state: "idle" | "parsing" | "error";
  progress: number; // 0..1
  fileName?: string;
  error?: string;
}

/** Transient embedding-worker status, for progress UI. */
export interface EmbedProgress {
  phase: "idle" | "model" | "embedding" | "projecting";
  /** 0..1 within the current phase. */
  fraction: number;
}

/* ---------- store ---------- */

interface PipelineState {
  document: LoadedDocument | null;
  chunks: Chunk[];
  embeddings: EmbeddingSet | null;
  projection: MapPoint[];
  clusterLabels: ClusterLabel[];
  query: string;
  queryVector: number[] | null;
  /** The query's position on the embedding map (UMAP transform), if known. */
  queryPoint: { x: number; y: number } | null;
  retrieved: RetrievedChunk[];
  /** Scores for EVERY chunk against the current query (minimap heat). */
  chunkScores: ChunkScore[];
  /** The (trimmed) query the current `retrieved` list was ranked for —
   *  lets the run orchestrator distinguish fresh results from stale ones. */
  retrievedFor: string | null;
  /** Wall-clock ms for the last query → ranked-chunks pass. */
  retrievalLatencyMs: number | null;
  /** Increments per submitted query; drives the run orchestrator. */
  runId: number;
  runPhase: RunPhase;
  promptLayers: PromptLayer[];
  answer: AnswerState;
  grounding: GroundingState;
  config: PipelineConfig;
  stageStatus: Record<StageId, StageStatus>;
  activeStage: StageId | null;
  intake: IntakeState;
  embedProgress: EmbedProgress;
  view: WorkspaceView;
  /** Chunk currently under the pointer anywhere — the hover contract. */
  hoverChunkId: string | null;
  /** Scroll-the-source-view-to-this-chunk request (token bust re-requests). */
  reveal: { chunkId: string; token: number } | null;
  runLog: RunRecord[];
  replay: ReplayState;
  compare: CompareState;

  loadDocument: (document: LoadedDocument) => void;
  setChunks: (chunks: Chunk[]) => void;
  setEmbeddings: (embeddings: EmbeddingSet | null) => void;
  setProjection: (projection: MapPoint[], clusterLabels: ClusterLabel[]) => void;
  setQuery: (query: string) => void;
  setQueryVector: (queryVector: number[] | null) => void;
  setQueryPoint: (queryPoint: { x: number; y: number } | null) => void;
  setRetrieved: (
    retrieved: RetrievedChunk[],
    latencyMs?: number | null,
    forQuery?: string | null,
    chunkScores?: ChunkScore[],
  ) => void;
  /** Begin an orchestrated run for a query: bumps runId, clears the answer. */
  startRun: (query: string) => void;
  setRunPhase: (runPhase: RunPhase) => void;
  setPromptLayers: (promptLayers: PromptLayer[]) => void;
  appendAnswer: (delta: string) => void;
  setAnswerStatus: (
    status: AnswerState["status"],
    error?: string | null,
  ) => void;
  setAnswerLatency: (latencyMs: number) => void;
  initGrounding: (texts: string[]) => void;
  resolveGrounding: (
    index: number,
    verdict: Verdict,
    chunkId: string | null,
    score: number,
  ) => void;
  setGroundingStatus: (status: GroundingState["status"]) => void;
  setStageStatus: (stage: StageId, status: StageStatus) => void;
  setActiveStage: (stage: StageId | null) => void;
  updateConfig: (patch: Partial<PipelineConfig>) => void;
  setIntake: (patch: Partial<IntakeState>) => void;
  setEmbedProgress: (patch: Partial<EmbedProgress>) => void;
  setView: (view: WorkspaceView) => void;
  setHoverChunk: (chunkId: string | null) => void;
  /** Focus a chunk in the source view: switch the inspector to extraction,
   *  highlight the span and ask the view to scroll to it. */
  revealChunk: (chunkId: string) => void;
  addRunRecord: (record: RunRecord) => void;
  startReplay: (recordId: string, playing?: boolean) => void;
  scrubReplay: (step: number) => void;
  advanceReplay: () => void;
  setReplayPlaying: (playing: boolean) => void;
  exitReplay: () => void;
  setCompareQuery: (query: string) => void;
  updateCompareConfig: (
    side: CompareSide,
    patch: Partial<PipelineConfig>,
  ) => void;
  beginCompare: () => void;
  setComparePhase: (side: CompareSide, phase: ComparePhase | null) => void;
  setCompareResult: (side: CompareSide, result: CompareSideResult) => void;
  finishCompare: (status: "done" | "error", error?: string | null) => void;
  reset: () => void;
}

const IDLE_STAGES: Record<StageId, StageStatus> = {
  extraction: "idle",
  chunking: "idle",
  embedding: "idle",
  retrieval: "idle",
  augmentation: "idle",
  generation: "idle",
};

export const DEFAULT_CONFIG: PipelineConfig = {
  chunkStrategy: "recursive",
  chunkSize: 512,
  chunkOverlap: 64,
  topK: 4,
  retrievalMethod: "cosine",
  embeddingModel: "all-MiniLM-L6-v2",
  generationModel: GENERATION_MODEL,
  temperature: 0.2,
};

const IDLE_INTAKE: IntakeState = { state: "idle", progress: 0 };
const IDLE_EMBED: EmbedProgress = { phase: "idle", fraction: 0 };
const IDLE_REPLAY: ReplayState = { recordId: null, step: 0, playing: false };
/** Keep the log bounded — 50 runs is plenty for a session. */
const RUN_LOG_CAP = 50;

/** Side B starts deliberately contrasting, so the first comparison lands. */
const idleCompare = (): CompareState => ({
  query: "",
  configs: {
    a: { ...DEFAULT_CONFIG },
    b: {
      ...DEFAULT_CONFIG,
      chunkSize: 256,
      chunkOverlap: 0,
      retrievalMethod: "bm25",
    },
  },
  status: "idle",
  phase: { a: null, b: null },
  results: { a: null, b: null },
  error: null,
});
const IDLE_ANSWER: AnswerState = {
  text: "",
  status: "idle",
  error: null,
  latencyMs: null,
};
const IDLE_GROUNDING: GroundingState = { status: "idle", sentences: [] };

export const usePipelineStore = create<PipelineState>((set) => ({
  document: null,
  chunks: [],
  embeddings: null,
  projection: [],
  clusterLabels: [],
  query: "",
  queryVector: null,
  queryPoint: null,
  retrieved: [],
  chunkScores: [],
  retrievedFor: null,
  retrievalLatencyMs: null,
  runId: 0,
  runPhase: "idle",
  promptLayers: [],
  answer: { ...IDLE_ANSWER },
  grounding: { ...IDLE_GROUNDING },
  config: DEFAULT_CONFIG,
  stageStatus: { ...IDLE_STAGES },
  activeStage: null,
  intake: { ...IDLE_INTAKE },
  embedProgress: { ...IDLE_EMBED },
  view: "chat",
  hoverChunkId: null,
  reveal: null,
  runLog: [],
  replay: { ...IDLE_REPLAY },
  compare: idleCompare(),

  loadDocument: (document) =>
    set((state) => ({
      document,
      // A fresh document invalidates everything downstream.
      chunks: [],
      embeddings: null,
      projection: [],
      clusterLabels: [],
      query: "",
      queryVector: null,
      queryPoint: null,
      retrieved: [],
      chunkScores: [],
      retrievedFor: null,
      retrievalLatencyMs: null,
      runPhase: "idle",
      promptLayers: [],
      answer: { ...IDLE_ANSWER },
      grounding: { ...IDLE_GROUNDING },
      stageStatus: { ...IDLE_STAGES },
      activeStage: "extraction",
      intake: { ...IDLE_INTAKE },
      embedProgress: { ...IDLE_EMBED },
      hoverChunkId: null,
      reveal: null,
      // Comparison results referenced the old document; configs survive.
      compare: {
        ...state.compare,
        status: "idle",
        phase: { a: null, b: null },
        results: { a: null, b: null },
        error: null,
      },
    })),
  setChunks: (chunks) =>
    set({
      chunks,
      // New chunk boundaries invalidate vectors and everything after them.
      embeddings: null,
      projection: [],
      clusterLabels: [],
      queryVector: null,
      queryPoint: null,
      retrieved: [],
      chunkScores: [],
      retrievedFor: null,
      retrievalLatencyMs: null,
      hoverChunkId: null,
      reveal: null,
    }),
  setEmbeddings: (embeddings) => set({ embeddings }),
  setProjection: (projection, clusterLabels) => set({ projection, clusterLabels }),
  setQuery: (query) => set({ query }),
  setQueryVector: (queryVector) => set({ queryVector }),
  setQueryPoint: (queryPoint) => set({ queryPoint }),
  setRetrieved: (retrieved, latencyMs = null, forQuery = null, chunkScores = []) =>
    set({
      retrieved,
      retrievalLatencyMs: latencyMs,
      retrievedFor: forQuery,
      chunkScores,
    }),
  startRun: (query) =>
    set((state) => ({
      query,
      runId: state.runId + 1,
      runPhase: "retrieving",
      promptLayers: [],
      answer: { ...IDLE_ANSWER },
      grounding: { ...IDLE_GROUNDING },
      stageStatus: {
        ...state.stageStatus,
        augmentation: "idle",
        generation: "idle",
      },
    })),
  setRunPhase: (runPhase) => set({ runPhase }),
  setPromptLayers: (promptLayers) => set({ promptLayers }),
  appendAnswer: (delta) =>
    set((state) => ({
      answer: { ...state.answer, text: state.answer.text + delta },
    })),
  setAnswerStatus: (status, error = null) =>
    set((state) => ({ answer: { ...state.answer, status, error } })),
  setAnswerLatency: (latencyMs) =>
    set((state) => ({ answer: { ...state.answer, latencyMs } })),
  initGrounding: (texts) =>
    set({
      grounding: {
        status: "scoring",
        sentences: texts.map((text) => ({
          text,
          verdict: null,
          chunkId: null,
          score: null,
        })),
      },
    }),
  resolveGrounding: (index, verdict, chunkId, score) =>
    set((state) => ({
      grounding: {
        ...state.grounding,
        sentences: state.grounding.sentences.map((s, i) =>
          i === index ? { ...s, verdict, chunkId, score } : s,
        ),
      },
    })),
  setGroundingStatus: (status) =>
    set((state) => ({ grounding: { ...state.grounding, status } })),
  setStageStatus: (stage, status) =>
    set((state) => ({
      stageStatus: { ...state.stageStatus, [stage]: status },
    })),
  setActiveStage: (activeStage) => set({ activeStage }),
  updateConfig: (patch) =>
    set((state) => ({ config: { ...state.config, ...patch } })),
  setIntake: (patch) =>
    set((state) => ({ intake: { ...state.intake, ...patch } })),
  setEmbedProgress: (patch) =>
    set((state) => ({ embedProgress: { ...state.embedProgress, ...patch } })),
  setView: (view) => set({ view }),
  setHoverChunk: (hoverChunkId) => set({ hoverChunkId }),
  revealChunk: (chunkId) =>
    set((state) => ({
      activeStage: "extraction",
      hoverChunkId: chunkId,
      reveal: { chunkId, token: (state.reveal?.token ?? 0) + 1 },
    })),
  addRunRecord: (record) =>
    set((state) => ({
      runLog: [record, ...state.runLog].slice(0, RUN_LOG_CAP),
    })),
  startReplay: (recordId, playing = true) =>
    set({ replay: { recordId, step: 0, playing } }),
  scrubReplay: (step) =>
    set((state) => ({
      replay: {
        ...state.replay,
        step: Math.min(5, Math.max(0, step)),
        playing: false,
      },
    })),
  advanceReplay: () =>
    set((state) => {
      const step = Math.min(5, state.replay.step + 1);
      return {
        replay: { ...state.replay, step, playing: step < 5 },
      };
    }),
  setReplayPlaying: (playing) =>
    set((state) => ({ replay: { ...state.replay, playing } })),
  exitReplay: () => set({ replay: { ...IDLE_REPLAY } }),
  setCompareQuery: (query) =>
    set((state) => ({ compare: { ...state.compare, query } })),
  updateCompareConfig: (side, patch) =>
    set((state) => ({
      compare: {
        ...state.compare,
        configs: {
          ...state.compare.configs,
          [side]: { ...state.compare.configs[side], ...patch },
        },
      },
    })),
  beginCompare: () =>
    set((state) => ({
      compare: {
        ...state.compare,
        status: "running",
        phase: { a: null, b: null },
        results: { a: null, b: null },
        error: null,
      },
    })),
  setComparePhase: (side, phase) =>
    set((state) => ({
      compare: {
        ...state.compare,
        phase: { ...state.compare.phase, [side]: phase },
      },
    })),
  setCompareResult: (side, result) =>
    set((state) => ({
      compare: {
        ...state.compare,
        results: { ...state.compare.results, [side]: result },
      },
    })),
  finishCompare: (status, error = null) =>
    set((state) => ({
      compare: { ...state.compare, status, error },
    })),
  reset: () =>
    set({
      document: null,
      chunks: [],
      embeddings: null,
      projection: [],
      clusterLabels: [],
      query: "",
      queryVector: null,
      queryPoint: null,
      retrieved: [],
      chunkScores: [],
      retrievedFor: null,
      retrievalLatencyMs: null,
      runPhase: "idle",
      promptLayers: [],
      answer: { ...IDLE_ANSWER },
      grounding: { ...IDLE_GROUNDING },
      stageStatus: { ...IDLE_STAGES },
      activeStage: null,
      intake: { ...IDLE_INTAKE },
      embedProgress: { ...IDLE_EMBED },
      view: "chat",
      hoverChunkId: null,
      reveal: null,
      runLog: [],
      replay: { ...IDLE_REPLAY },
      compare: idleCompare(),
    }),
}));
