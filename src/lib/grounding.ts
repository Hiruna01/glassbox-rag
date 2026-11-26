import type { Verdict } from "./store";
import { cosineSimilarity } from "./retrieval";

/**
 * Grounding — pure scoring helpers. Each answer sentence is embedded with
 * the same MiniLM model as the chunks and compared (cosine) against the
 * retrieved chunks. This is an ESTIMATE of support, not a proof: high
 * similarity means the sentence talks like the evidence, not that it is
 * entailed by it. The UI says so.
 */

/** Cosine thresholds for MiniLM sentence↔chunk similarity. */
export const GROUNDED_MIN = 0.55;
export const WEAK_MIN = 0.35;

export function verdictFor(score: number): Verdict {
  if (score >= GROUNDED_MIN) return "grounded";
  if (score >= WEAK_MIN) return "weak";
  return "ungrounded";
}

/**
 * Split an answer into sentences for per-sentence grounding. Periods,
 * question marks, exclamations and newlines end a sentence; trailing
 * quotes/brackets stay attached.
 */
export function splitSentences(text: string): string[] {
  const matches = text.match(/[^.!?\n]+[.!?]+["')\]]*|[^.!?\n]+/g) ?? [];
  return matches.map((s) => s.trim()).filter((s) => s.length > 1);
}

/** Best supporting chunk for a sentence vector among candidate vectors. */
export function bestSupport(
  sentenceVector: number[],
  candidates: { chunkId: string; vector: number[] }[],
): { chunkId: string | null; score: number } {
  let bestId: string | null = null;
  let best = -Infinity;
  for (const c of candidates) {
    const s = cosineSimilarity(sentenceVector, c.vector);
    if (s > best) {
      best = s;
      bestId = c.chunkId;
    }
  }
  return { chunkId: bestId, score: best === -Infinity ? 0 : best };
}
