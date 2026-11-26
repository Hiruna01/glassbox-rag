"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { EASE, fadeRise, stagger } from "@/lib/motion";
import type { RetrievedChunk, RetrievalMethod } from "@/lib/store";
import { usePipelineStore } from "@/lib/store";
import { cosineAngleDeg, formatScore } from "@/lib/retrieval";
import { InspectorSubheader } from "./extraction-view";
import { Stepper } from "./chunking-controls";

const BLUE = "var(--color-stage-retrieval)";

const METHODS: { id: RetrievalMethod; label: string }[] = [
  { id: "cosine", label: "Cosine" },
  { id: "bm25", label: "BM25" },
];

/** Zone C for the retrieval stage: method/k controls + ranked chunk cards
 *  with a score anatomy on hover. */
export function RetrievalView() {
  const retrieved = usePipelineStore((s) => s.retrieved);
  const query = usePipelineStore((s) => s.query);
  const method = usePipelineStore((s) => s.config.retrievalMethod);
  const topK = usePipelineStore((s) => s.config.topK);
  const latency = usePipelineStore((s) => s.retrievalLatencyMs);
  const updateConfig = usePipelineStore((s) => s.updateConfig);

  const meta =
    retrieved.length > 0
      ? `${method} · k=${topK}${latency !== null ? ` · ${Math.round(latency)}ms` : ""}`
      : `${method} · k=${topK}`;

  return (
    <div className="flex h-full flex-col">
      <InspectorSubheader stageColor={BLUE} title="Retrieval" meta={meta} />

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 border-b border-hairline px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted">Method</span>
          <div className="flex items-center gap-0.5 rounded-md border border-hairline bg-panel p-0.5">
            {METHODS.map((m) => {
              const active = m.id === method;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateConfig({ retrievalMethod: m.id })}
                  className={`h-6 rounded px-2.5 text-xs transition-colors duration-150 ${
                    active ? "bg-card text-fg" : "text-muted hover:text-fg"
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        <Stepper
          label="k"
          value={topK}
          onStep={(dir) =>
            updateConfig({ topK: Math.min(8, Math.max(1, topK + dir)) })
          }
          atMin={topK <= 1}
          atMax={topK >= 8}
        />
      </div>

      {/* Results */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {!query.trim() ? (
          <EmptyState
            title="No query yet"
            body="Ask something in chat and the ranked evidence will land here."
          />
        ) : retrieved.length === 0 ? (
          <EmptyState
            title="Nothing retrieved"
            body={
              method === "bm25"
                ? "No chunk shares a term with the query — try cosine, which matches by meaning."
                : "Still ranking — vectors may be cooking."
            }
          />
        ) : (
          <>
            <p className="mb-3 font-mono text-xs text-muted">
              <span className="text-muted/60">query · </span>
              <span className="text-fg">{query.trim()}</span>
            </p>
            <motion.ol
              variants={stagger(0.02, 0.05)}
              initial="hidden"
              animate="show"
              className="space-y-2"
            >
              {retrieved.map((r) => (
                <ResultCard key={r.chunkId} result={r} method={method} />
              ))}
            </motion.ol>
          </>
        )}
      </div>
    </div>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex h-full items-center justify-center">
      <div className="max-w-xs text-center">
        <p className="text-base text-fg">{title}</p>
        <p className="mt-1.5 text-sm text-muted">{body}</p>
      </div>
    </div>
  );
}

/* ---------- result card ---------- */

function ResultCard({
  result,
  method,
}: {
  result: RetrievedChunk;
  method: RetrievalMethod;
}) {
  const chunk = usePipelineStore((s) =>
    s.chunks.find((c) => c.id === result.chunkId),
  );
  const setHoverChunk = usePipelineStore((s) => s.setHoverChunk);
  // Lit when hovered anywhere — here, an answer span, or the minimap.
  const focused = usePipelineStore((s) => s.hoverChunkId === result.chunkId);
  const [hovered, setHovered] = useState(false);
  const top = result.rank === 1;

  if (!chunk) return null;

  return (
    <motion.li
      variants={fadeRise}
      layout
      onMouseEnter={() => {
        setHovered(true);
        setHoverChunk(result.chunkId);
      }}
      onMouseLeave={() => {
        setHovered(false);
        setHoverChunk(null);
      }}
      className={`relative overflow-hidden rounded-md border ${
        focused ? "bg-card-hover" : "bg-card"
      }`}
      style={{
        borderColor: focused
          ? `color-mix(in srgb, ${BLUE} 45%, var(--color-hairline))`
          : "var(--color-hairline)",
      }}
      transition={{ layout: { duration: 0.3, ease: EASE } }}
    >
      {/* Rank accent — only the top result carries full colour */}
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-0.5"
        style={{ backgroundColor: BLUE, opacity: top ? 1 : 0.35 }}
      />

      <div className="py-2.5 pl-4 pr-3">
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-2xs tabular-nums text-muted/70">
            {String(result.rank).padStart(2, "0")}
          </span>
          <span
            className="rounded-sm border border-hairline px-1.5 py-px font-mono text-2xs"
            style={{ color: top ? BLUE : "var(--color-muted)" }}
          >
            {chunk.id}
          </span>
          {chunk.page && (
            <span className="font-mono text-2xs text-muted/60">p{chunk.page}</span>
          )}
          <span
            className="ml-auto font-mono text-sm tabular-nums"
            style={{ color: top ? BLUE : "var(--color-fg)" }}
          >
            {formatScore(result.score, method)}
          </span>
        </div>

        <p className="mt-1.5 line-clamp-3 font-mono text-xs leading-relaxed text-muted">
          {chunk.text.trim()}
        </p>

        {/* Score anatomy — revealed on hover */}
        <AnimatePresence initial={false}>
          {hovered && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.24, ease: EASE }}
              className="overflow-hidden"
            >
              <div className="mt-2.5 border-t border-hairline pt-2.5">
                {method === "cosine" ? (
                  <CosineAnatomy score={result.score} />
                ) : (
                  <Bm25Anatomy result={result} />
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.li>
  );
}

/* ---------- score anatomy: cosine ---------- */

/** A quarter-arc gauge: 0° = identical direction, 90° = orthogonal. */
function CosineAnatomy({ score }: { score: number }) {
  const angle = cosineAngleDeg(score);
  const clamped = Math.min(90, Math.max(0, angle));

  // Gauge geometry: origin bottom-left, radius 30, arc from x-axis up to 90°.
  const r = 30;
  const ox = 4;
  const oy = 36;
  const rad = (clamped * Math.PI) / 180;
  const needleX = ox + r * Math.cos(rad);
  const needleY = oy - r * Math.sin(rad);
  const arcEndX = ox + r * Math.cos(rad);
  const arcEndY = oy - r * Math.sin(rad);

  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 44 40" className="h-10 w-11 shrink-0" aria-hidden>
        {/* Full quarter arc — the possible range */}
        <path
          d={`M ${ox + r} ${oy} A ${r} ${r} 0 0 0 ${ox} ${oy - r}`}
          fill="none"
          stroke="var(--color-hairline)"
          strokeWidth="1.5"
        />
        {/* Swept arc — the actual angle */}
        <motion.path
          d={`M ${ox + r} ${oy} A ${r} ${r} 0 0 0 ${arcEndX} ${arcEndY}`}
          fill="none"
          stroke={BLUE}
          strokeWidth="1.5"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.35, ease: EASE }}
        />
        {/* Needle */}
        <line
          x1={ox}
          y1={oy}
          x2={needleX}
          y2={needleY}
          stroke="var(--color-fg)"
          strokeWidth="1"
        />
        <circle cx={ox} cy={oy} r="1.4" fill="var(--color-fg)" />
      </svg>

      <div className="font-mono text-xs leading-5">
        <div>
          <span className="text-muted">angle </span>
          <span className="text-fg">{angle.toFixed(1)}°</span>
        </div>
        <div>
          <span className="text-muted">cos θ </span>
          <span style={{ color: BLUE }}>{score.toFixed(3)}</span>
        </div>
      </div>

      <p className="ml-auto max-w-[160px] text-2xs leading-4 text-muted/70">
        Smaller angle between query and chunk vectors → closer meaning.
      </p>
    </div>
  );
}

/* ---------- score anatomy: BM25 ---------- */

function Bm25Anatomy({ result }: { result: RetrievedChunk }) {
  const terms = result.terms ?? [];
  if (terms.length === 0) {
    return (
      <p className="font-mono text-2xs text-muted/70">no matched terms</p>
    );
  }
  const max = Math.max(...terms.map((t) => t.score));

  return (
    <div className="space-y-1.5">
      {terms.slice(0, 5).map((t) => (
        <div key={t.term} className="flex items-center gap-2">
          <span className="w-20 truncate font-mono text-xs" style={{ color: BLUE }}>
            {t.term}
          </span>
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-hairline">
            <motion.div
              className="h-full rounded-full"
              style={{ backgroundColor: BLUE, opacity: 0.75 }}
              initial={{ width: 0 }}
              animate={{ width: `${(t.score / max) * 100}%` }}
              transition={{ duration: 0.3, ease: EASE }}
            />
          </div>
          <span className="w-10 text-right font-mono text-2xs tabular-nums text-muted">
            {t.score.toFixed(2)}
          </span>
        </div>
      ))}
      <p className="pt-0.5 font-mono text-2xs text-muted/60">
        per-term BM25 contribution · sum = {formatScore(result.score, "bm25")}
      </p>
    </div>
  );
}
