"use client";

import { usePipelineStore } from "./store";
import { buildPrompt } from "./augmentation";
import { overallVerdict, toEvidenceSnapshots } from "./compare";
import { bestSupport, splitSentences, verdictFor } from "./grounding";
import { embedQueryText } from "./embedding-client";

/**
 * The orchestrated query run: retrieval settles → the top chunk travels into
 * the prompt X-ray → the answer streams → grounding verdicts resolve
 * sentence by sentence. Phases are paced with short dwells so each stage is
 * legible (~2s to first token); with reduced motion the dwells collapse to 0
 * and the run is as fast as the pipeline allows.
 *
 * Cancellation: a new run bumps `runId`; this function checks it (and the
 * abort signal) between every step and silently stops if superseded.
 */

class Cancelled extends Error {}

export async function runSequence(
  runId: number,
  signal: AbortSignal,
  dwellMs: number,
): Promise<void> {
  const store = usePipelineStore;
  const s = () => store.getState();
  const guard = () => {
    if (signal.aborted || s().runId !== runId) throw new Cancelled();
  };
  const sleep = (ms: number) =>
    ms <= 0
      ? Promise.resolve()
      : new Promise<void>((r) => setTimeout(r, ms)).then(guard);

  try {
    /* ---- 1 · retrieval settles ---- */
    // Results are fresh only if they were ranked for THIS query — the
    // reactive retrieval effect stamps them with the query text.
    const queryText = s().query.trim();
    const retrievalReady = () =>
      (s().stageStatus.retrieval === "done" &&
        s().retrievedFor === queryText) ||
      s().stageStatus.retrieval === "error";

    if (retrievalReady()) {
      // Cached from an identical query — still flash the stage so the
      // rail reads in sequence.
      s().setStageStatus("retrieval", "running");
      await sleep(dwellMs);
      s().setStageStatus("retrieval", "done");
    } else {
      await waitFor(retrievalReady, (ready) => ready, 20_000, signal);
      guard();
      await sleep(dwellMs * 0.5);
    }
    if (s().stageStatus.retrieval === "error") {
      return fail("Retrieval failed — see the console for details.");
    }

    const retrieved = s().retrieved;
    if (retrieved.length === 0) {
      return fail(
        "Nothing was retrieved for this query — with BM25 that means no shared terms. Try cosine, or rephrase.",
      );
    }

    /* ---- 2 · the top chunk chip appears on the rail ---- */
    s().setRunPhase("retrieved");
    await sleep(dwellMs * 0.8);

    /* ---- 3 · augmentation: assemble the prompt, chip flies into the X-ray ---- */
    guard();
    const { layers, system, user } = buildPrompt(
      s().query,
      retrieved,
      s().chunks,
    );
    s().setPromptLayers(layers);
    s().setRunPhase("augmenting");
    s().setActiveStage("augmentation");
    s().setStageStatus("augmentation", "running");
    await sleep(dwellMs);
    s().setStageStatus("augmentation", "done");

    /* ---- 4 · generation: stream the answer ---- */
    guard();
    s().setRunPhase("generating");
    s().setStageStatus("generation", "running");
    s().setAnswerStatus("streaming");
    const started = performance.now();

    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system,
        user,
        temperature: s().config.temperature,
      }),
      signal,
    });
    guard();

    if (!res.ok || !res.body) {
      const message = await errorMessage(res);
      return fail(message);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      guard();
      if (done) break;
      s().appendAnswer(decoder.decode(value, { stream: true }));
    }

    s().setAnswerLatency(performance.now() - started);
    const answerText = s().answer.text.trim();
    if (!answerText) {
      return fail("The model returned an empty answer — likely rate-limiting. Run again.");
    }
    s().setAnswerStatus("done");
    s().setStageStatus("generation", "done");

    /* ---- 5 · grounding: score each sentence against the evidence ---- */
    s().setRunPhase("grounding");
    const sentences = splitSentences(answerText);
    s().initGrounding(sentences);

    // Candidate vectors: the retrieved chunks' embeddings. If the vectors
    // are still cooking (BM25 can outrun the embedder), wait briefly.
    const embeddings = await waitFor(
      () => s().embeddings,
      (e) => e !== null,
      60_000,
      signal,
    ).catch(() => null);
    guard();

    if (embeddings) {
      const index = new Map(embeddings.chunkIds.map((id, i) => [id, i]));
      const candidates = retrieved
        .map((r) => {
          const i = index.get(r.chunkId);
          return i === undefined
            ? null
            : { chunkId: r.chunkId, vector: embeddings.vectors[i] };
        })
        .filter((c): c is { chunkId: string; vector: number[] } => c !== null);

      // Sequential on purpose: verdicts resolve one by one down the answer.
      for (let i = 0; i < sentences.length; i++) {
        guard();
        const vector = await embedQueryText(sentences[i]);
        guard();
        const support = bestSupport(vector, candidates);
        s().resolveGrounding(
          i,
          verdictFor(support.score),
          support.chunkId,
          support.score,
        );
      }
    }
    s().setGroundingStatus("done");
    s().setRunPhase("done");
    record("done", null);
  } catch (err) {
    if (err instanceof Cancelled) return;
    if (err instanceof DOMException && err.name === "AbortError") return;
    console.error("[run]", err);
    fail(
      err instanceof Error && err.message.includes("fetch")
        ? "Could not reach the generation route — is the dev server running?"
        : "Something broke mid-run — see the console.",
    );
  }

  function fail(message: string): void {
    if (signal.aborted || s().runId !== runId) return;
    s().setAnswerStatus("error", message);
    s().setRunPhase("error");
    if (s().stageStatus.generation === "running") {
      s().setStageStatus("generation", "error");
    }
    record("error", message);
  }

  /** Freeze the finished (or failed) run into the log, self-contained. */
  function record(status: "done" | "error", error: string | null): void {
    const state = s();
    if (!state.document) return;
    state.addRunRecord({
      id: `run-${runId}-${Date.now()}`,
      timestamp: Date.now(),
      status,
      error,
      query: state.query,
      config: { ...state.config },
      docName: state.document.name,
      docChars: state.document.charCount,
      docPages: state.document.pageCount,
      chunkCount: state.chunks.length,
      embedDims: state.embeddings?.dims ?? null,
      retrieved: toEvidenceSnapshots(state.retrieved, state.chunks),
      retrievalLatencyMs: state.retrievalLatencyMs,
      promptLayers: state.promptLayers,
      answer: state.answer.text,
      generationLatencyMs: state.answer.latencyMs,
      sentences: state.grounding.sentences,
      verdict: overallVerdict(state.grounding.sentences),
      topScore: state.retrieved[0]?.score ?? null,
    });
  }
}

async function errorMessage(res: Response): Promise<string> {
  try {
    const json = await res.json();
    if (typeof json?.error === "string") return json.error;
  } catch {
    /* fall through */
  }
  return res.status === 429
    ? "Rate-limited by the free model. Wait a moment and run again."
    : `Generation failed (${res.status}).`;
}

/** Resolve when a store selector satisfies a predicate, or reject on timeout. */
function waitFor<T>(
  select: () => T,
  predicate: (value: T) => boolean,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<T> {
  const initial = select();
  if (predicate(initial)) return Promise.resolve(initial);

  return new Promise<T>((resolve, reject) => {
    const unsubscribe = usePipelineStore.subscribe(() => {
      const value = select();
      if (predicate(value)) {
        cleanup();
        resolve(value);
      }
    });
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("timeout"));
    }, timeoutMs);
    const onAbort = () => {
      cleanup();
      reject(new DOMException("aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort);
    function cleanup() {
      unsubscribe();
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
    }
  });
}
