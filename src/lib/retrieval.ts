import type { Chunk, ChunkScore, RetrievedChunk, TermContribution } from "./store";

/**
 * Pure retrieval logic over in-memory vectors and text. Both methods are
 * deterministic functions of their inputs — no store access, no side
 * effects — so they can be unit tested and swapped live.
 */

/* ---------- cosine similarity ---------- */

/** Cosine similarity between two vectors. Safe on zero vectors (→ 0). */
export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/** Cosine score for EVERY chunk, in chunk order — feeds the minimap heat. */
export function scoreCosineAll(
  queryVector: number[],
  chunkIds: string[],
  vectors: number[][],
): ChunkScore[] {
  return chunkIds.map((chunkId, i) => ({
    chunkId,
    score: cosineSimilarity(queryVector, vectors[i]),
  }));
}

/** Top-k ranking from a full score list (descending, rank 1-based). */
export function rankFromScores(scores: ChunkScore[], k: number): RetrievedChunk[] {
  return [...scores]
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, k))
    .map((s, rank) => ({ chunkId: s.chunkId, rank: rank + 1, score: s.score }));
}

/** Rank chunks by cosine similarity of their vectors to the query vector. */
export function retrieveCosine(
  queryVector: number[],
  chunkIds: string[],
  vectors: number[][],
  k: number,
): RetrievedChunk[] {
  return rankFromScores(scoreCosineAll(queryVector, chunkIds, vectors), k);
}

/* ---------- BM25 ---------- */

const STOPWORDS = new Set(
  (
    "a an and are as at be but by for from has have i if in into is it its " +
    "no not of on or s so such t that the their then there these they this " +
    "to was we were what when where which who will with you your"
  ).split(" "),
);

/** Lowercase word tokens, stopwords removed. */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

export interface Bm25Options {
  k1: number;
  b: number;
}

const BM25_DEFAULTS: Bm25Options = { k1: 1.2, b: 0.75 };

/** BM25 score for EVERY chunk, in chunk order — feeds the minimap heat. */
function bm25ScoreAll(
  query: string,
  chunks: Chunk[],
  options: Bm25Options = BM25_DEFAULTS,
): { chunkId: string; score: number; terms: TermContribution[] }[] {
  const { k1, b } = options;
  const queryTerms = Array.from(new Set(tokenize(query)));
  if (queryTerms.length === 0 || chunks.length === 0) return [];

  // Term frequencies per chunk + document frequencies.
  const tfs = chunks.map((chunk) => {
    const tf = new Map<string, number>();
    for (const token of tokenize(chunk.text)) {
      tf.set(token, (tf.get(token) ?? 0) + 1);
    }
    return tf;
  });
  const avgLen =
    tfs.reduce((sum, tf) => sum + totalTokens(tf), 0) / chunks.length || 1;

  const df = new Map<string, number>();
  for (const term of queryTerms) {
    df.set(term, tfs.filter((tf) => tf.has(term)).length);
  }

  const scored = chunks.map((chunk, i) => {
    const tf = tfs[i];
    const docLen = totalTokens(tf);
    const terms: TermContribution[] = [];
    let score = 0;

    for (const term of queryTerms) {
      const f = tf.get(term) ?? 0;
      if (f === 0) continue;
      const n = df.get(term) ?? 0;
      const idf = Math.log(1 + (chunks.length - n + 0.5) / (n + 0.5));
      const contribution =
        (idf * (f * (k1 + 1))) / (f + k1 * (1 - b + (b * docLen) / avgLen));
      score += contribution;
      terms.push({ term, score: contribution });
    }

    terms.sort((a, b2) => b2.score - a.score);
    return { chunkId: chunk.id, score, terms };
  });

  return scored;
}

/** Full BM25 score list, one entry per chunk (zeros included). */
export function scoreBm25All(
  query: string,
  chunks: Chunk[],
  options: Bm25Options = BM25_DEFAULTS,
): ChunkScore[] {
  return bm25ScoreAll(query, chunks, options).map(({ chunkId, score }) => ({
    chunkId,
    score,
  }));
}

/**
 * Okapi BM25 over the chunk texts. Returns the top-k chunks with their
 * total scores and the per-term contributions that produced them —
 * the contributions feed the score-anatomy view directly.
 */
export function retrieveBm25(
  query: string,
  chunks: Chunk[],
  k: number,
  options: Bm25Options = BM25_DEFAULTS,
): RetrievedChunk[] {
  return [...bm25ScoreAll(query, chunks, options)]
    .sort((a, b2) => b2.score - a.score)
    .filter((s) => s.score > 0)
    .slice(0, Math.max(1, k))
    .map((s, rank) => ({
      chunkId: s.chunkId,
      rank: rank + 1,
      score: s.score,
      terms: s.terms,
    }));
}

function totalTokens(tf: Map<string, number>): number {
  let n = 0;
  for (const count of tf.values()) n += count;
  return n;
}

/* ---------- display helpers ---------- */

/** Vector angle in degrees implied by a cosine score. */
export function cosineAngleDeg(score: number): number {
  return (Math.acos(Math.min(1, Math.max(-1, score))) * 180) / Math.PI;
}

/** Round a score for display: cosine → 3 dp, bm25 → 2 dp. */
export function formatScore(score: number, method: "cosine" | "bm25"): string {
  return method === "cosine" ? score.toFixed(3) : score.toFixed(2);
}
