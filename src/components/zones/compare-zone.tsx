"use client";

import { useEffect, useMemo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { EASE, fadeRise, stagger } from "@/lib/motion";
import {
  usePipelineStore,
  type ChunkStrategy,
  type CompareSide,
  type CompareSideResult,
  type EvidenceSnapshot,
  type GroundedSentence,
  type RetrievalMethod,
  type Verdict,
} from "@/lib/store";
import { buildDelta, overallVerdict, type CompareDelta } from "@/lib/compare";
import { runComparison } from "@/lib/compare-run";
import { formatScore } from "@/lib/retrieval";
import { Segmented } from "@/components/ui/segmented";
import { Stepper } from "@/components/zones/inspector/chunking-controls";
import { PlayIcon } from "@/components/ui/icons";

const BLUE = "var(--color-stage-retrieval)";
const VERDICT_COLOR: Record<Verdict, string> = {
  grounded: "var(--color-verdict-grounded)",
  weak: "var(--color-verdict-weak)",
  ungrounded: "var(--color-verdict-ungrounded)",
};

const STRATEGIES: { id: ChunkStrategy; label: string }[] = [
  { id: "recursive", label: "Recursive" },
  { id: "fixed", label: "Fixed" },
];
const METHODS: { id: RetrievalMethod; label: string }[] = [
  { id: "cosine", label: "Cosine" },
  { id: "bm25", label: "BM25" },
];
const SIZE = { min: 128, max: 2048, step: 64 };
const OVERLAP_STEP = 16;

const PHASE_LABEL: Record<string, string> = {
  chunking: "chunking…",
  embedding: "embedding…",
  retrieving: "ranking…",
  generating: "generating…",
  grounding: "scoring grounding…",
};

/**
 * The Compare view: one query, two configs, and the divergence between
 * them made legible in seconds. The delta strip is the hero — evidence
 * that only one side retrieved, facts sliced across boundaries, answers
 * that drift apart.
 */
export function CompareZone() {
  const document = usePipelineStore((s) => s.document);
  const compare = usePipelineStore((s) => s.compare);
  const mainQuery = usePipelineStore((s) => s.query);
  const setCompareQuery = usePipelineStore((s) => s.setCompareQuery);

  // Arriving with a fresh compare and a live chat query — seed it.
  useEffect(() => {
    if (!compare.query && mainQuery.trim()) setCompareQuery(mainQuery.trim());
    // Seed once on mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const running = compare.status === "running";
  const resultA = compare.results.a;
  const resultB = compare.results.b;

  const delta = useMemo(
    () => (resultA && resultB ? buildDelta(resultA, resultB) : null),
    [resultA, resultB],
  );

  return (
    <section
      aria-label="Compare"
      className="flex min-w-0 flex-1 flex-col bg-canvas"
    >
      <header className="flex h-10 shrink-0 items-center justify-between border-b border-hairline px-4">
        <h2 className="text-sm font-medium text-fg">Compare</h2>
        <span className="font-mono text-xs text-muted/70">
          {running ? "running" : compare.status}
        </span>
      </header>

      {!document ? (
        <EmptyState
          title="Nothing to compare yet"
          body="Load a document in the chat view, then run one query under two configs side by side."
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <QueryRow running={running} />

          {/* The hero — the delta, before anything else */}
          <AnimatePresence>
            {delta && compare.status === "done" && <DeltaHero delta={delta} />}
          </AnimatePresence>

          {compare.status === "error" && compare.error && (
            <div className="mx-4 mt-4 rounded-md border border-hairline bg-card px-3 py-2.5">
              <p className="text-sm text-fg">{compare.error}</p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-px bg-hairline px-4 py-4 [&>*]:bg-canvas">
            {(["a", "b"] as CompareSide[]).map((side) => (
              <CompareColumn
                key={side}
                side={side}
                result={compare.results[side]}
                phase={compare.phase[side]}
                running={running}
                delta={delta}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/* ---------- query row ---------- */

function QueryRow({ running }: { running: boolean }) {
  const query = usePipelineStore((s) => s.compare.query);
  const setCompareQuery = usePipelineStore((s) => s.setCompareQuery);
  const canRun = query.trim().length > 0 && !running;

  return (
    <div className="flex items-center gap-2.5 border-b border-hairline px-4 py-3">
      <input
        type="text"
        value={query}
        disabled={running}
        onChange={(e) => setCompareQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && canRun) {
            e.preventDefault();
            void runComparison();
          }
        }}
        placeholder="One question, two configs…"
        className="h-8 min-w-0 flex-1 rounded-md border border-hairline bg-card px-3 text-sm text-fg placeholder:text-muted/60 focus:outline-none disabled:cursor-not-allowed"
      />
      <button
        type="button"
        disabled={!canRun}
        onClick={() => void runComparison()}
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-white pl-3 pr-3.5 text-sm font-medium text-canvas transition-opacity duration-150 enabled:hover:opacity-90 disabled:opacity-50"
      >
        <PlayIcon width={11} height={11} strokeWidth={1.75} />
        {running ? "Comparing…" : "Run both"}
      </button>
    </div>
  );
}

/* ---------- delta hero ---------- */

function DeltaHero({ delta }: { delta: CompareDelta }) {
  const splitCount = delta.splitsOfA.length + delta.splitsOfB.length;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.4, ease: EASE }}
      className="border-b border-hairline bg-panel px-4 py-4"
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-xs text-muted">delta</span>
        <p className="font-mono text-lg text-fg">{delta.headline}</p>
      </div>

      <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted">
        {delta.cause}
      </p>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {delta.configDelta.map((d) => (
          <span
            key={d}
            className="rounded-full border border-hairline bg-card px-2.5 py-0.5 font-mono text-2xs text-fg"
          >
            {d}
          </span>
        ))}
        {splitCount > 0 && (
          <span
            className="rounded-full border px-2.5 py-0.5 font-mono text-2xs"
            style={{
              color: BLUE,
              borderColor: `color-mix(in srgb, ${BLUE} 45%, var(--color-hairline))`,
            }}
          >
            {splitCount} boundary split{splitCount > 1 ? "s" : ""}
          </span>
        )}
      </div>
    </motion.div>
  );
}

/* ---------- one side ---------- */

function CompareColumn({
  side,
  result,
  phase,
  running,
  delta,
}: {
  side: CompareSide;
  result: CompareSideResult | null;
  phase: string | null;
  running: boolean;
  delta: CompareDelta | null;
}) {
  const uniqueIds = useMemo(() => {
    if (!delta) return new Set<string>();
    const list = side === "a" ? delta.evidence.onlyA : delta.evidence.onlyB;
    return new Set(list.map((e) => e.chunkId));
  }, [delta, side]);

  const splitByChunk = useMemo(() => {
    if (!delta) return new Map<string, { pieces: number; retrievedPieces: number }>();
    const splits = side === "a" ? delta.splitsOfA : delta.splitsOfB;
    return new Map(
      splits.map((s) => [
        s.span.chunkId,
        { pieces: s.pieces, retrievedPieces: s.retrievedPieces },
      ]),
    );
  }, [delta, side]);

  const uniqueSentences =
    delta === null
      ? null
      : side === "a"
        ? delta.answers.uniqueA
        : delta.answers.uniqueB;

  return (
    <div className={side === "a" ? "pr-4" : "pl-4"}>
      <ConfigEditor side={side} disabled={running} />

      {running && !result && (
        <p className="mt-4 font-mono text-xs text-muted/70">
          {phase ? PHASE_LABEL[phase] : "queued…"}
        </p>
      )}

      {result && (
        <motion.div
          variants={stagger(0.03, 0.05)}
          initial="hidden"
          animate="show"
          className="mt-4 space-y-4"
        >
          {/* Evidence */}
          <motion.div variants={fadeRise}>
            <div className="mb-2 flex items-baseline justify-between">
              <span className="text-xs text-muted">retrieved evidence</span>
              <span className="font-mono text-2xs text-muted/70">
                {result.chunkCount} chunks total
              </span>
            </div>
            <ol className="space-y-1.5">
              {result.retrieved.map((e) => (
                <EvidenceRow
                  key={e.chunkId}
                  evidence={e}
                  method={result.config.retrievalMethod}
                  unique={uniqueIds.has(e.chunkId)}
                  otherSide={side === "a" ? "b" : "a"}
                  split={splitByChunk.get(e.chunkId) ?? null}
                />
              ))}
            </ol>
          </motion.div>

          {/* Answer */}
          <motion.div variants={fadeRise}>
            <div className="mb-2 flex items-baseline justify-between">
              <span className="text-xs text-muted">answer</span>
              <SideStats result={result} />
            </div>
            <div className="rounded-md border border-hairline bg-panel px-3 py-2.5">
              <CompareAnswer
                sentences={result.sentences}
                unique={uniqueSentences}
              />
            </div>
            {uniqueSentences?.some(Boolean) && (
              <p className="mt-1.5 text-2xs text-muted/60">
                underlined sentences have no counterpart on the other side
              </p>
            )}
          </motion.div>
        </motion.div>
      )}
    </div>
  );
}

function SideStats({ result }: { result: CompareSideResult }) {
  const verdict = overallVerdict(result.sentences);
  return (
    <span className="flex items-center gap-2 font-mono text-2xs text-muted/70">
      {verdict && (
        <span className="flex items-center gap-1">
          <span
            aria-hidden
            className="size-1.5 rounded-full"
            style={{ backgroundColor: VERDICT_COLOR[verdict] }}
          />
          {verdict}
        </span>
      )}
      <span>{(result.latencyMs / 1000).toFixed(1)}s</span>
    </span>
  );
}

/* ---------- config editor ---------- */

function ConfigEditor({
  side,
  disabled,
}: {
  side: CompareSide;
  disabled: boolean;
}) {
  const config = usePipelineStore((s) => s.compare.configs[side]);
  const updateCompareConfig = usePipelineStore((s) => s.updateCompareConfig);
  const patch = (p: Parameters<typeof updateCompareConfig>[1]) =>
    updateCompareConfig(side, p);

  const maxOverlap = config.chunkSize - SIZE.step;

  return (
    <div className="rounded-md border border-hairline bg-card">
      <div className="flex items-center gap-2 border-b border-hairline bg-panel px-3 py-1.5">
        <span className="font-mono text-xs text-fg">config {side}</span>
        <span className="ml-auto font-mono text-2xs text-muted/70">
          {config.chunkSize}/{config.chunkOverlap} · {config.retrievalMethod} ·
          k{config.topK} · t{config.temperature.toFixed(1)}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">
        <Segmented
          options={STRATEGIES}
          value={config.chunkStrategy}
          onChange={(chunkStrategy) => patch({ chunkStrategy })}
          disabled={disabled}
        />
        <Stepper
          label="Size"
          value={config.chunkSize}
          onStep={(dir) => {
            const chunkSize = clamp(
              config.chunkSize + dir * SIZE.step,
              SIZE.min,
              SIZE.max,
            );
            patch({
              chunkSize,
              chunkOverlap: Math.min(config.chunkOverlap, chunkSize - SIZE.step),
            });
          }}
          atMin={disabled || config.chunkSize <= SIZE.min}
          atMax={disabled || config.chunkSize >= SIZE.max}
        />
        <Stepper
          label="Overlap"
          value={config.chunkOverlap}
          onStep={(dir) =>
            patch({
              chunkOverlap: clamp(
                config.chunkOverlap + dir * OVERLAP_STEP,
                0,
                maxOverlap,
              ),
            })
          }
          atMin={disabled || config.chunkOverlap <= 0}
          atMax={disabled || config.chunkOverlap >= maxOverlap}
        />
        <Segmented
          options={METHODS}
          value={config.retrievalMethod}
          onChange={(retrievalMethod) => patch({ retrievalMethod })}
          disabled={disabled}
        />
        <Stepper
          label="k"
          value={config.topK}
          onStep={(dir) => patch({ topK: clamp(config.topK + dir, 1, 8) })}
          atMin={disabled || config.topK <= 1}
          atMax={disabled || config.topK >= 8}
        />
        <Stepper
          label="Temp"
          value={config.temperature}
          onStep={(dir) =>
            patch({
              temperature: clamp(
                Math.round((config.temperature + dir * 0.1) * 10) / 10,
                0,
                1,
              ),
            })
          }
          atMin={disabled || config.temperature <= 0}
          atMax={disabled || config.temperature >= 1}
        />
      </div>
    </div>
  );
}

/* ---------- evidence row ---------- */

function EvidenceRow({
  evidence,
  method,
  unique,
  otherSide,
  split,
}: {
  evidence: EvidenceSnapshot;
  method: RetrievalMethod;
  unique: boolean;
  otherSide: CompareSide;
  split: { pieces: number; retrievedPieces: number } | null;
}) {
  return (
    <li
      className="relative overflow-hidden rounded-md border bg-card py-2 pl-3.5 pr-3"
      style={{
        borderColor: unique
          ? `color-mix(in srgb, ${BLUE} 45%, var(--color-hairline))`
          : "var(--color-hairline)",
      }}
    >
      {/* Divergence accent — colour only where the sides disagree */}
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-0.5"
        style={{ backgroundColor: BLUE, opacity: unique ? 1 : 0.15 }}
      />
      <div className="flex items-baseline gap-2">
        <span className="font-mono text-2xs tabular-nums text-muted/70">
          {String(evidence.rank).padStart(2, "0")}
        </span>
        <span className="rounded-sm border border-hairline px-1.5 py-px font-mono text-2xs text-muted">
          {evidence.chunkId}
        </span>
        {evidence.page && (
          <span className="font-mono text-2xs text-muted/60">
            p{evidence.page}
          </span>
        )}
        {unique && (
          <span className="font-mono text-2xs" style={{ color: BLUE }}>
            only here
          </span>
        )}
        {split && (
          <span
            className="font-mono text-2xs"
            style={{ color: BLUE }}
            title={`This span is sliced into ${split.pieces} chunks under config ${otherSide} — only ${split.retrievedPieces} retrieved there.`}
          >
            split ×{split.pieces} in {otherSide}
          </span>
        )}
        <span className="ml-auto font-mono text-xs tabular-nums text-fg">
          {formatScore(evidence.score, method)}
        </span>
      </div>
      <p className="mt-1 line-clamp-2 font-mono text-xs leading-relaxed text-muted">
        {evidence.excerpt}
      </p>
    </li>
  );
}

/* ---------- answer ---------- */

function CompareAnswer({
  sentences,
  unique,
}: {
  sentences: GroundedSentence[];
  unique: boolean[] | null;
}) {
  return (
    <p className="text-sm leading-relaxed text-fg">
      {sentences.map((sentence, i) => {
        const color = sentence.verdict ? VERDICT_COLOR[sentence.verdict] : null;
        const isUnique = unique?.[i] ?? false;
        return (
          <span key={i}>
            <span
              className={`rounded-sm box-decoration-clone px-0.5 ${
                isUnique
                  ? "underline decoration-dotted decoration-1 underline-offset-4"
                  : ""
              }`}
              style={{
                backgroundColor: color
                  ? `color-mix(in srgb, ${color} 13%, transparent)`
                  : undefined,
                textDecorationColor: isUnique
                  ? "color-mix(in srgb, var(--color-fg) 60%, transparent)"
                  : undefined,
              }}
            >
              {sentence.text}
            </span>{" "}
          </span>
        );
      })}
    </p>
  );
}

/* ---------- misc ---------- */

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-1 items-center justify-center px-8">
      <motion.div
        variants={fadeRise}
        initial="hidden"
        animate="show"
        className="max-w-sm text-center"
      >
        <p className="text-base text-fg">{title}</p>
        <p className="mt-1.5 text-sm text-muted">{body}</p>
      </motion.div>
    </div>
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
