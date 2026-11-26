/**
 * Embedding worker. Runs transformers.js (all-MiniLM-L6-v2, quantised) and
 * umap-js off the main thread so the UI never blocks. The model is fetched
 * once from the HuggingFace hub and cached by the browser (Cache API).
 *
 * Protocol (all messages carry the request `id` they answer):
 *   → { id, type: "embed", texts }         embed a batch of chunk texts
 *   → { id, type: "embed-query", text }    embed a single query
 *   → { id, type: "project", vectors }     UMAP-project vectors to 2D
 *   ← { id, type: "model-progress", fraction }
 *   ← { id, type: "embed-progress", done, total }
 *   ← { id, type: "embedded", vectors, dims }
 *   ← { id, type: "projected", points }    [x, y] pairs normalised to 0..1
 *   ← { id, type: "error", message }
 */

import { pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";
import { UMAP } from "umap-js";

export const MODEL_ID = "Xenova/all-MiniLM-L6-v2";

type InMessage =
  | { id: number; type: "embed"; texts: string[] }
  | { id: number; type: "embed-query"; text: string }
  | { id: number; type: "project"; vectors: number[][] }
  | { id: number; type: "project-query"; vector: number[] };

/** The last fitted projection, kept so queries can be dropped into the
 *  same 2D space via UMAP transform. */
let fitted: {
  umap: UMAP;
  minX: number;
  spanX: number;
  minY: number;
  spanY: number;
  margin: number;
  scale: number;
} | null = null;

let extractorPromise: Promise<FeatureExtractionPipeline> | null = null;

function getExtractor(onModelProgress: (fraction: number) => void) {
  extractorPromise ??= pipeline("feature-extraction", MODEL_ID, {
    dtype: "q8",
    progress_callback: (p) => {
      // Track the ONNX weights file — it dominates the download.
      if (
        p.status === "progress" &&
        "file" in p &&
        typeof p.file === "string" &&
        p.file.endsWith(".onnx") &&
        typeof p.progress === "number"
      ) {
        onModelProgress(p.progress / 100);
      }
    },
  });
  return extractorPromise;
}

async function embedTexts(
  texts: string[],
  id: number,
  onBatchDone: (done: number, total: number) => void,
): Promise<number[][]> {
  const extractor = await getExtractor((fraction) =>
    postMessage({ id, type: "model-progress", fraction }),
  );

  const BATCH = 8;
  const vectors: number[][] = [];
  for (let i = 0; i < texts.length; i += BATCH) {
    const batch = texts.slice(i, i + BATCH);
    const output = await extractor(batch, { pooling: "mean", normalize: true });
    vectors.push(...(output.tolist() as number[][]));
    onBatchDone(Math.min(i + BATCH, texts.length), texts.length);
  }
  return vectors;
}

/** UMAP → 2D, normalised into [0, 1] with a small margin. */
function projectTo2d(vectors: number[][]): [number, number][] {
  const n = vectors.length;

  // Too few points for a manifold — space them on a diagonal band.
  if (n <= 3) {
    fitted = null;
    return vectors.map((_, i) => [
      0.25 + (0.5 * i) / Math.max(1, n - 1),
      0.35 + 0.3 * ((i % 2) - 0.5),
    ]);
  }

  const umap = new UMAP({
    nComponents: 2,
    nNeighbors: Math.min(15, n - 2),
    minDist: 0.15,
    spread: 1,
  });
  const raw = umap.fit(vectors);

  // Normalise to [margin, 1 - margin].
  const xs = raw.map((p) => p[0]);
  const ys = raw.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const margin = 0.08;
  const scale = 1 - margin * 2;

  fitted = { umap, minX, spanX, minY, spanY, margin, scale };

  return raw.map((p) => [
    margin + ((p[0] - minX) / spanX) * scale,
    margin + ((p[1] - minY) / spanY) * scale,
  ]);
}

/** Drop a query vector into the last fitted projection. Null if none. */
function projectQuery(vector: number[]): [number, number] | null {
  if (!fitted) return null;
  try {
    const [p] = fitted.umap.transform([vector]);
    const x = fitted.margin + ((p[0] - fitted.minX) / fitted.spanX) * fitted.scale;
    const y = fitted.margin + ((p[1] - fitted.minY) / fitted.spanY) * fitted.scale;
    // Transformed points may land outside the training extent — clamp softly.
    return [Math.min(0.98, Math.max(0.02, x)), Math.min(0.98, Math.max(0.02, y))];
  } catch {
    return null;
  }
}

self.onmessage = async (event: MessageEvent<InMessage>) => {
  const message = event.data;
  const { id } = message;
  try {
    if (message.type === "embed") {
      const vectors = await embedTexts(message.texts, id, (done, total) =>
        postMessage({ id, type: "embed-progress", done, total }),
      );
      postMessage({
        id,
        type: "embedded",
        vectors,
        dims: vectors[0]?.length ?? 0,
      });
    } else if (message.type === "embed-query") {
      const vectors = await embedTexts([message.text], id, () => {});
      postMessage({ id, type: "embedded", vectors, dims: vectors[0]?.length ?? 0 });
    } else if (message.type === "project") {
      postMessage({ id, type: "projected", points: projectTo2d(message.vectors) });
    } else if (message.type === "project-query") {
      postMessage({
        id,
        type: "query-projected",
        point: projectQuery(message.vector),
      });
    }
  } catch (err) {
    postMessage({
      id,
      type: "error",
      message: err instanceof Error ? err.message : "Embedding worker failed.",
    });
  }
};
