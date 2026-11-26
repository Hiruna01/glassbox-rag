import type {
  Chunk,
  CompareSideResult,
  EvidenceSnapshot,
  PipelineConfig,
  RetrievedChunk,
  Verdict,
} from "./store";
import { tokenize } from "./retrieval";

/**
 * Pure diff logic for the config comparison. Everything here is a
 * deterministic function of the two side results — no store access — so the
 * Compare view can derive the whole delta with one useMemo.
 *
 * Chunks from different configs have different ids and boundaries, so
 * evidence is matched by CHARACTER SPAN overlap, not by id.
 */

/* ---------- evidence snapshots ---------- */

const EXCERPT_CHARS = 280;

/** Freeze retrieved chunks into self-contained snapshots (log + compare). */
export function toEvidenceSnapshots(
  retrieved: RetrievedChunk[],
  chunks: Chunk[],
): EvidenceSnapshot[] {
  const byId = new Map(chunks.map((c) => [c.id, c]));
  const out: EvidenceSnapshot[] = [];
  for (const r of retrieved) {
    const chunk = byId.get(r.chunkId);
    if (!chunk) continue;
    out.push({
      chunkId: chunk.id,
      rank: r.rank,
      score: r.score,
      charStart: chunk.charStart,
      charEnd: chunk.charEnd,
      page: chunk.page,
      excerpt: chunk.text.trim().slice(0, EXCERPT_CHARS),
    });
  }
  return out;
}

/* ---------- span matching ---------- */

interface Span {
  charStart: number;
  charEnd: number;
}

/** Overlap as a fraction of the smaller span (0..1). */
export function spanOverlap(a: Span, b: Span): number {
  const inter =
    Math.min(a.charEnd, b.charEnd) - Math.max(a.charStart, b.charStart);
  if (inter <= 0) return 0;
  const smaller = Math.min(a.charEnd - a.charStart, b.charEnd - b.charStart);
  return smaller <= 0 ? 0 : inter / smaller;
}

/** Two retrieved spans count as "the same evidence" above this overlap. */
const SAME_EVIDENCE_MIN = 0.5;

export interface EvidenceDiff {
  /** Pairs retrieved by both sides (matched by span overlap). */
  shared: { a: EvidenceSnapshot; b: EvidenceSnapshot }[];
  onlyA: EvidenceSnapshot[];
  onlyB: EvidenceSnapshot[];
}

/** Greedy best-overlap matching between the two retrieved lists. */
export function diffEvidence(
  a: EvidenceSnapshot[],
  b: EvidenceSnapshot[],
): EvidenceDiff {
  const shared: EvidenceDiff["shared"] = [];
  const usedB = new Set<number>();
  const onlyA: EvidenceSnapshot[] = [];

  for (const ea of a) {
    let bestIdx = -1;
    let best = 0;
    b.forEach((eb, i) => {
      if (usedB.has(i)) return;
      const overlap = spanOverlap(ea, eb);
      if (overlap > best) {
        best = overlap;
        bestIdx = i;
      }
    });
    if (bestIdx >= 0 && best >= SAME_EVIDENCE_MIN) {
      usedB.add(bestIdx);
      shared.push({ a: ea, b: b[bestIdx] });
    } else {
      onlyA.push(ea);
    }
  }

  const onlyB = b.filter((_, i) => !usedB.has(i));
  return { shared, onlyA, onlyB };
}

/* ---------- boundary splits ---------- */

export interface BoundarySplit {
  /** The evidence span retrieved whole on one side… */
  span: EvidenceSnapshot;
  /** …covered by this many chunks under the OTHER side's boundaries… */
  pieces: number;
  /** …of which the other side actually retrieved this many. */
  retrievedPieces: number;
}

/** How many character positions two spans share, in absolute chars. */
function overlapChars(a: Span, b: Span): number {
  return Math.max(
    0,
    Math.min(a.charEnd, b.charEnd) - Math.max(a.charStart, b.charStart),
  );
}

/**
 * Facts split across a boundary: spans one side retrieved whole that the
 * other side's chunking slices into 2+ pieces — and (worse) the other side
 * retrieved fewer than all the pieces, so part of the evidence went missing.
 */
export function findBoundarySplits(
  evidence: EvidenceSnapshot[],
  otherBounds: Span[],
  otherRetrieved: EvidenceSnapshot[],
): BoundarySplit[] {
  const splits: BoundarySplit[] = [];
  for (const span of evidence) {
    // A chunk "covers a piece" of the span if it holds a meaningful slice.
    const minSlice = Math.min(80, (span.charEnd - span.charStart) * 0.2);
    const pieces = otherBounds.filter(
      (b) => overlapChars(span, b) >= minSlice,
    );
    if (pieces.length < 2) continue;
    const retrievedPieces = pieces.filter((piece) =>
      otherRetrieved.some((r) => spanOverlap(piece, r) >= SAME_EVIDENCE_MIN),
    ).length;
    if (retrievedPieces < pieces.length) {
      splits.push({ span, pieces: pieces.length, retrievedPieces });
    }
  }
  return splits;
}

/* ---------- answer diff ---------- */

/** Token Jaccard similarity between two sentences (0..1). */
export function sentenceSimilarity(a: string, b: string): number {
  const ta = new Set(tokenize(a));
  const tb = new Set(tokenize(b));
  if (ta.size === 0 && tb.size === 0) return 1;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  const union = ta.size + tb.size - inter;
  return union === 0 ? 0 : inter / union;
}

/** Below this similarity a sentence counts as unique to its side. */
const SAME_SENTENCE_MIN = 0.55;

export interface AnswerDiff {
  /** Per-sentence: true when the sentence has no counterpart on the other side. */
  uniqueA: boolean[];
  uniqueB: boolean[];
  /** Fraction of sentences (across both sides) that found a counterpart. */
  agreement: number;
}

export function diffAnswers(a: string[], b: string[]): AnswerDiff {
  const uniqueA = a.map(
    (sa) => !b.some((sb) => sentenceSimilarity(sa, sb) >= SAME_SENTENCE_MIN),
  );
  const uniqueB = b.map(
    (sb) => !a.some((sa) => sentenceSimilarity(sa, sb) >= SAME_SENTENCE_MIN),
  );
  const total = a.length + b.length;
  const matched =
    total === 0
      ? 0
      : uniqueA.filter((u) => !u).length + uniqueB.filter((u) => !u).length;
  return { uniqueA, uniqueB, agreement: total === 0 ? 1 : matched / total };
}

/* ---------- verdicts ---------- */

/** Overall verdict for a run — the weakest verdict among the sentences. */
export function overallVerdict(
  sentences: { verdict: Verdict | null }[],
): Verdict | null {
  let worst: Verdict | null = null;
  const order: Verdict[] = ["grounded", "weak", "ungrounded"];
  for (const s of sentences) {
    if (!s.verdict) continue;
    if (worst === null || order.indexOf(s.verdict) > order.indexOf(worst)) {
      worst = s.verdict;
    }
  }
  return worst;
}

/* ---------- the whole delta, assembled ---------- */

export interface CompareDelta {
  evidence: EvidenceDiff;
  /** Spans whole in A but sliced by B's boundaries (and vice versa). */
  splitsOfA: BoundarySplit[];
  splitsOfB: BoundarySplit[];
  answers: AnswerDiff;
  /** The ~3-second insight. */
  headline: string;
  cause: string;
  /** Human-readable list of what differs between the two configs. */
  configDelta: string[];
}

export function configDelta(a: PipelineConfig, b: PipelineConfig): string[] {
  const out: string[] = [];
  if (a.chunkStrategy !== b.chunkStrategy)
    out.push(`strategy ${a.chunkStrategy} → ${b.chunkStrategy}`);
  if (a.chunkSize !== b.chunkSize || a.chunkOverlap !== b.chunkOverlap)
    out.push(
      `chunk ${a.chunkSize}/${a.chunkOverlap} → ${b.chunkSize}/${b.chunkOverlap}`,
    );
  if (a.retrievalMethod !== b.retrievalMethod)
    out.push(`rank ${a.retrievalMethod} → ${b.retrievalMethod}`);
  if (a.topK !== b.topK) out.push(`k ${a.topK} → ${b.topK}`);
  if (a.temperature !== b.temperature)
    out.push(`temp ${a.temperature} → ${b.temperature}`);
  return out;
}

export function buildDelta(
  a: CompareSideResult,
  b: CompareSideResult,
): CompareDelta {
  const evidence = diffEvidence(a.retrieved, b.retrieved);
  const splitsOfA = findBoundarySplits(a.retrieved, b.chunkBounds, b.retrieved);
  const splitsOfB = findBoundarySplits(b.retrieved, a.chunkBounds, a.retrieved);
  const answers = diffAnswers(
    a.sentences.map((s) => s.text),
    b.sentences.map((s) => s.text),
  );
  const delta = configDelta(a.config, b.config);

  const diverged = evidence.onlyA.length + evidence.onlyB.length;
  const total = diverged + evidence.shared.length;
  const splitCount = splitsOfA.length + splitsOfB.length;
  const answersDiverge = answers.agreement < 0.75;

  const headline =
    total === 0
      ? "nothing retrieved on either side"
      : diverged === 0 && splitCount > 0
        ? `${splitCount} passage${splitCount > 1 ? "s" : ""} split at a chunk boundary${
            answersDiverge ? " · answers diverge" : ""
          }`
        : diverged === 0 && !answersDiverge
          ? "same evidence, same answer"
          : diverged === 0
            ? "same evidence — but the answers diverge"
            : `${diverged} of ${total} evidence spans differ${
                answersDiverge ? " · answers diverge" : " · answers agree"
              }`;

  return {
    evidence,
    splitsOfA,
    splitsOfB,
    answers,
    headline,
    cause: describeCause(a.config, b.config, {
      diverged,
      answersDiverge,
      splitsOfA,
      splitsOfB,
    }),
    configDelta: delta,
  };
}

function describeCause(
  a: PipelineConfig,
  b: PipelineConfig,
  facts: {
    diverged: number;
    answersDiverge: boolean;
    splitsOfA: BoundarySplit[];
    splitsOfB: BoundarySplit[];
  },
): string {
  const split = facts.splitsOfA[0] ?? facts.splitsOfB[0];
  if (split) {
    const side = facts.splitsOfA.length > 0 ? "b" : "a";
    const size = side === "b" ? b.chunkSize : a.chunkSize;
    return `likely cause: a passage one side retrieves whole is sliced into ${split.pieces} chunks at size ${size} — only ${split.retrievedPieces} of the pieces made it back, so the evidence straddles a boundary.`;
  }
  if (facts.diverged > 0 && a.retrievalMethod !== b.retrievalMethod) {
    return "likely cause: the rankers disagree — bm25 rewards exact term matches, cosine rewards similar meaning, so they surface different passages.";
  }
  if (facts.diverged > 0 && a.topK !== b.topK) {
    return `likely cause: k=${Math.max(a.topK, b.topK)} admits ${Math.abs(
      a.topK - b.topK,
    )} more chunk(s) than k=${Math.min(a.topK, b.topK)} — the extra evidence changes what the model sees.`;
  }
  if (
    facts.diverged > 0 &&
    (a.chunkSize !== b.chunkSize || a.chunkStrategy !== b.chunkStrategy)
  ) {
    return "likely cause: different chunk boundaries carve the document into different passages, so the same query ranks different spans.";
  }
  if (facts.answersDiverge && a.temperature !== b.temperature) {
    return "likely cause: same evidence either way — the wording drift comes from temperature.";
  }
  if (facts.answersDiverge) {
    return "likely cause: the evidence is the same but generation is stochastic — small prompt differences (chunk framing, order) nudge the wording.";
  }
  return "the two configs land in the same place — this query isn't sensitive to the difference.";
}
