"use client";

import type { CompareSide, PipelineConfig } from "./store";
import { usePipelineStore } from "./store";
import { chunkDocument } from "./chunking";
import { retrieveBm25, retrieveCosine } from "./retrieval";
import { buildPrompt } from "./augmentation";
import { toEvidenceSnapshots } from "./compare";
import { bestSupport, splitSentences, verdictFor } from "./grounding";
import { embedChunkTexts, embedQueryText } from "./embedding-client";

/**
 * The comparison run: the SAME query pushed through TWO configs, headlessly.
 * Reuses the pure pipeline pieces (chunking, retrieval, prompt assembly,
 * grounding) plus the shared embedding worker — nothing here touches the
 * live pipeline's state except the `compare` slice.
 *
 * Sides run sequentially (kinder to the free-tier generation route), and a
 * newer comparison silently supersedes an in-flight one via a module token.
 */

let compareToken = 0;

/** Chunk vectors are expensive — cache them per document + chunk config. */
const vectorCache = new Map<
  string,
  { chunkIds: string[]; vectors: number[][] }
>();
const VECTOR_CACHE_CAP = 6;

function chunkConfigKey(docId: string, cfg: PipelineConfig): string {
  return `${docId}|${cfg.chunkStrategy}|${cfg.chunkSize}|${cfg.chunkOverlap}`;
}

export async function runComparison(): Promise<void> {
  const store = usePipelineStore;
  const s = () => store.getState();

  const doc = s().document;
  const query = s().compare.query.trim();
  if (!doc || !query || s().compare.status === "running") return;

  const token = ++compareToken;
  const live = () => compareToken === token;
  s().beginCompare();

  try {
    const queryVector = await embedQueryText(query);
    if (!live()) return;

    for (const side of ["a", "b"] as CompareSide[]) {
      const cfg = { ...s().compare.configs[side] };

      s().setComparePhase(side, "chunking");
      const chunks = chunkDocument(doc, cfg);
      if (chunks.length === 0) throw new Error("The document produced no chunks.");

      s().setComparePhase(side, "embedding");
      const cacheKey = chunkConfigKey(doc.id, cfg);
      let entry = vectorCache.get(cacheKey);
      if (!entry) {
        const { vectors } = await embedChunkTexts(
          chunks.map((c) => c.text),
          {},
        );
        entry = { chunkIds: chunks.map((c) => c.id), vectors };
        vectorCache.set(cacheKey, entry);
        if (vectorCache.size > VECTOR_CACHE_CAP) {
          const oldest = vectorCache.keys().next().value;
          if (oldest !== undefined) vectorCache.delete(oldest);
        }
      }
      if (!live()) return;

      s().setComparePhase(side, "retrieving");
      const retrieved =
        cfg.retrievalMethod === "bm25"
          ? retrieveBm25(query, chunks, cfg.topK)
          : retrieveCosine(queryVector, entry.chunkIds, entry.vectors, cfg.topK);
      if (retrieved.length === 0) {
        throw new Error(
          `Config ${side.toUpperCase()} retrieved nothing — with bm25 that means no shared terms. Try cosine on that side.`,
        );
      }

      s().setComparePhase(side, "generating");
      const { system, user } = buildPrompt(query, retrieved, chunks);
      const started = performance.now();
      const answer = await generate(system, user, cfg.temperature);
      const latencyMs = performance.now() - started;
      if (!live()) return;
      if (!answer.trim()) {
        throw new Error(
          "The model returned an empty answer — likely rate-limiting. Run the comparison again.",
        );
      }

      s().setComparePhase(side, "grounding");
      const index = new Map(entry.chunkIds.map((id, i) => [id, i]));
      const candidates = retrieved.flatMap((r) => {
        const i = index.get(r.chunkId);
        return i === undefined
          ? []
          : [{ chunkId: r.chunkId, vector: entry.vectors[i] }];
      });
      const sentences = [];
      for (const text of splitSentences(answer.trim())) {
        const vector = await embedQueryText(text);
        if (!live()) return;
        const support = bestSupport(vector, candidates);
        sentences.push({
          text,
          verdict: verdictFor(support.score),
          chunkId: support.chunkId,
          score: support.score,
        });
      }

      s().setCompareResult(side, {
        config: cfg,
        chunkCount: chunks.length,
        chunkBounds: chunks.map((c) => ({
          charStart: c.charStart,
          charEnd: c.charEnd,
        })),
        retrieved: toEvidenceSnapshots(retrieved, chunks),
        answer: answer.trim(),
        sentences,
        latencyMs,
      });
      s().setComparePhase(side, null);
    }

    if (live()) s().finishCompare("done");
  } catch (err) {
    console.error("[compare]", err);
    if (live()) {
      s().finishCompare(
        "error",
        err instanceof Error ? err.message : "The comparison broke mid-run.",
      );
    }
  }
}

async function generate(
  system: string,
  user: string,
  temperature: number,
): Promise<string> {
  const res = await fetch("/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ system, user, temperature }),
  });
  if (!res.ok || !res.body) {
    throw new Error(
      res.status === 429
        ? "Rate-limited by the free model. Wait a moment and run the comparison again."
        : `Generation failed (${res.status}).`,
    );
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  return text;
}
