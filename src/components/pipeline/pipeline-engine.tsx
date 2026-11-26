"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";
import { usePipelineStore } from "@/lib/store";
import { chunkDocument } from "@/lib/chunking";
import {
  rankFromScores,
  retrieveBm25,
  scoreBm25All,
  scoreCosineAll,
} from "@/lib/retrieval";
import { labelClusters } from "@/lib/embedding-map";
import { runSequence } from "@/lib/run";
import {
  embedChunkTexts,
  embedQueryText,
  projectQueryVector,
  projectVectors,
} from "@/lib/embedding-client";

/** Duration of the "settling" window before a stage reports done — long
 *  enough for the stage-activate pulse to read. */
const SETTLE_MS = 450;

/** Debounce before re-embedding after a chunk-config change, so slider
 *  bursts don't queue a model run per tick. */
const EMBED_DEBOUNCE_MS = 500;

/**
 * Headless orchestrator. Watches the store and keeps every wired stage's
 * output and status in sync — no UI of its own. Mounted once, at the
 * workspace root. All heavy lifting happens in the embedding worker.
 */
export function PipelineEngine() {
  const document = usePipelineStore((s) => s.document);
  const chunks = usePipelineStore((s) => s.chunks);
  const embeddings = usePipelineStore((s) => s.embeddings);
  const query = usePipelineStore((s) => s.query);
  const strategy = usePipelineStore((s) => s.config.chunkStrategy);
  const chunkSize = usePipelineStore((s) => s.config.chunkSize);
  const chunkOverlap = usePipelineStore((s) => s.config.chunkOverlap);
  const retrievalMethod = usePipelineStore((s) => s.config.retrievalMethod);
  const topK = usePipelineStore((s) => s.config.topK);

  const setChunks = usePipelineStore((s) => s.setChunks);
  const setEmbeddings = usePipelineStore((s) => s.setEmbeddings);
  const setProjection = usePipelineStore((s) => s.setProjection);
  const setQueryVector = usePipelineStore((s) => s.setQueryVector);
  const setQueryPoint = usePipelineStore((s) => s.setQueryPoint);
  const setRetrieved = usePipelineStore((s) => s.setRetrieved);
  const setStageStatus = usePipelineStore((s) => s.setStageStatus);
  const setEmbedProgress = usePipelineStore((s) => s.setEmbedProgress);

  // Cache of the last embedded query, so method/k changes don't re-embed.
  const queryCache = useRef<{ text: string; vector: number[] } | null>(null);

  const runId = usePipelineStore((s) => s.runId);
  const reducedMotion = useReducedMotion();

  const docId = document?.id ?? null;

  /* ---- query run: one orchestrated sequence per submitted question ---- */
  useEffect(() => {
    if (runId === 0) return;
    const controller = new AbortController();
    // Reduced motion → no theatrical dwells, just the real pipeline speed.
    runSequence(runId, controller.signal, reducedMotion ? 0 : 450);
    return () => controller.abort();
  }, [runId, reducedMotion]);

  /* ---- extraction: completes shortly after a document loads ---- */
  useEffect(() => {
    if (!docId) {
      setStageStatus("extraction", "idle");
      return;
    }
    setStageStatus("extraction", "running");
    const t = setTimeout(() => setStageStatus("extraction", "done"), SETTLE_MS);
    return () => clearTimeout(t);
  }, [docId, setStageStatus]);

  /* ---- chunking: re-runs on document or chunk-param change ---- */
  useEffect(() => {
    if (!document) {
      setChunks([]);
      setStageStatus("chunking", "idle");
      return;
    }
    const config = usePipelineStore.getState().config;
    setChunks(chunkDocument(document, config));
    setStageStatus("chunking", "running");
    const t = setTimeout(() => setStageStatus("chunking", "done"), SETTLE_MS);
    return () => clearTimeout(t);
  }, [document, strategy, chunkSize, chunkOverlap, setChunks, setStageStatus]);

  /* ---- embedding: debounced re-embed whenever the chunk set changes ---- */
  useEffect(() => {
    if (chunks.length === 0) {
      setStageStatus("embedding", "idle");
      setEmbedProgress({ phase: "idle", fraction: 0 });
      return;
    }

    let cancelled = false;
    const signature = chunkSignature(chunks);

    const timer = setTimeout(async () => {
      setStageStatus("embedding", "running");
      setEmbedProgress({ phase: "embedding", fraction: 0 });
      try {
        const { vectors, dims } = await embedChunkTexts(
          chunks.map((c) => c.text),
          {
            onModelProgress: (fraction) =>
              !cancelled && setEmbedProgress({ phase: "model", fraction }),
            onEmbedProgress: (done, total) =>
              !cancelled &&
              setEmbedProgress({ phase: "embedding", fraction: done / total }),
          },
        );
        if (cancelled || currentSignature() !== signature) return;

        setEmbeddings({
          model: "all-MiniLM-L6-v2",
          dims,
          count: vectors.length,
          vectors,
          chunkIds: chunks.map((c) => c.id),
        });
        setStageStatus("embedding", "done");

        // Project to 2D for the map (also in the worker).
        setEmbedProgress({ phase: "projecting", fraction: 1 });
        const points = await projectVectors(vectors);
        if (cancelled || currentSignature() !== signature) return;
        const mapPoints = points.map(([x, y], i) => ({
          chunkId: chunks[i].id,
          x,
          y,
        }));
        setProjection(mapPoints, labelClusters(mapPoints, chunks));
        setEmbedProgress({ phase: "idle", fraction: 0 });
      } catch (err) {
        if (!cancelled) {
          console.error("[embedding]", err);
          setStageStatus("embedding", "error");
          setEmbedProgress({ phase: "idle", fraction: 0 });
        }
      }
    }, EMBED_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [chunks, setEmbeddings, setProjection, setStageStatus, setEmbedProgress]);

  /* ---- retrieval: re-ranks on query, method, k or fresh vectors ---- */
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed || chunks.length === 0) {
      setRetrieved([]);
      setQueryPoint(null);
      setStageStatus("retrieval", "idle");
      return;
    }

    let cancelled = false;
    (async () => {
      setStageStatus("retrieval", "running");
      const started = performance.now();
      try {
        // Query vector: needed for cosine ranking, and for dropping the
        // query point onto the embedding map in either method.
        let vector: number[] | null = null;
        if (embeddings) {
          vector =
            queryCache.current?.text === trimmed
              ? queryCache.current.vector
              : await embedQueryText(trimmed);
          queryCache.current = { text: trimmed, vector };
          if (cancelled) return;
          setQueryVector(vector);
        }

        if (retrievalMethod === "bm25") {
          setRetrieved(
            retrieveBm25(trimmed, chunks, topK),
            performance.now() - started,
            trimmed,
            scoreBm25All(trimmed, chunks),
          );
        } else {
          if (!embeddings || !vector) return; // vectors still cooking; effect re-fires when ready
          const allScores = scoreCosineAll(
            vector,
            embeddings.chunkIds,
            embeddings.vectors,
          );
          if (cancelled) return;
          setRetrieved(
            rankFromScores(allScores, topK),
            performance.now() - started,
            trimmed,
            allScores,
          );
        }
        setStageStatus("retrieval", "done");

        // Drop the query onto the map (best-effort — null hides the point).
        if (vector) {
          const point = await projectQueryVector(vector);
          if (!cancelled) setQueryPoint(point ? { x: point[0], y: point[1] } : null);
        }
      } catch (err) {
        if (!cancelled) {
          console.error("[retrieval]", err);
          setStageStatus("retrieval", "error");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    query,
    retrievalMethod,
    topK,
    embeddings,
    chunks,
    setQueryVector,
    setQueryPoint,
    setRetrieved,
    setStageStatus,
  ]);

  return null;
}

/** Identity of a chunk set — ids are positional, so offsets matter too. */
function chunkSignature(chunks: { id: string; charStart: number; charEnd: number }[]): string {
  return chunks.map((c) => `${c.id}:${c.charStart}-${c.charEnd}`).join("|");
}

function currentSignature(): string {
  return chunkSignature(usePipelineStore.getState().chunks);
}
