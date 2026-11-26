"use client";

/**
 * Main-thread handle on the embedding worker: one lazily created worker,
 * promise-based request/response keyed by request id, with progress
 * callbacks surfaced per request. All heavy work stays off this thread.
 */

export interface EmbedProgressEvents {
  onModelProgress?: (fraction: number) => void;
  onEmbedProgress?: (done: number, total: number) => void;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  events: EmbedProgressEvents;
}

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, Pending>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(
      new URL("../workers/embedding.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker.onmessage = (event) => {
      const data = event.data as { id: number; type: string } & Record<string, unknown>;
      const entry = pending.get(data.id);
      if (!entry) return;

      if (data.type === "model-progress") {
        entry.events.onModelProgress?.(data.fraction as number);
      } else if (data.type === "embed-progress") {
        entry.events.onEmbedProgress?.(data.done as number, data.total as number);
      } else if (data.type === "error") {
        pending.delete(data.id);
        entry.reject(new Error(data.message as string));
      } else {
        pending.delete(data.id);
        entry.resolve(data);
      }
    };
  }
  return worker;
}

function request<T>(
  message: Record<string, unknown>,
  events: EmbedProgressEvents = {},
): Promise<T> {
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject, events });
    getWorker().postMessage({ id, ...message });
  });
}

export async function embedChunkTexts(
  texts: string[],
  events: EmbedProgressEvents,
): Promise<{ vectors: number[][]; dims: number }> {
  return request<{ vectors: number[][]; dims: number }>(
    { type: "embed", texts },
    events,
  );
}

export async function embedQueryText(text: string): Promise<number[]> {
  const { vectors } = await request<{ vectors: number[][] }>({
    type: "embed-query",
    text,
  });
  return vectors[0] ?? [];
}

export async function projectVectors(
  vectors: number[][],
): Promise<[number, number][]> {
  const { points } = await request<{ points: [number, number][] }>({
    type: "project",
    vectors,
  });
  return points;
}

/** Place a query vector on the last fitted map, or null if there isn't one. */
export async function projectQueryVector(
  vector: number[],
): Promise<[number, number] | null> {
  const { point } = await request<{ point: [number, number] | null }>({
    type: "project-query",
    vector,
  });
  return point;
}
