"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { EASE } from "@/lib/motion";
import { usePipelineStore } from "@/lib/store";
import { InspectorSubheader } from "./extraction-view";

const VIOLET = "var(--color-stage-embedding)";
const BLUE = "var(--color-stage-retrieval)";

/** Zone C for the embedding stage: progress while vectors cook, then the
 *  2D map — a quiet star map of the document's semantic space. */
export function EmbeddingView() {
  const embeddings = usePipelineStore((s) => s.embeddings);
  const progress = usePipelineStore((s) => s.embedProgress);

  const meta = embeddings
    ? `${embeddings.model} · ${embeddings.dims}d · ${embeddings.count} vec`
    : "all-MiniLM-L6-v2";

  return (
    <div className="flex h-full flex-col">
      <InspectorSubheader stageColor={VIOLET} title="Embedding" meta={meta} />
      {embeddings ? (
        <EmbeddingMap />
      ) : (
        <EmbedProgressPanel phase={progress.phase} fraction={progress.fraction} />
      )}
    </div>
  );
}

function EmbedProgressPanel({
  phase,
  fraction,
}: {
  phase: "idle" | "model" | "embedding" | "projecting";
  fraction: number;
}) {
  const label =
    phase === "model"
      ? `downloading model · ${Math.round(fraction * 100)}%`
      : phase === "embedding"
        ? `embedding chunks · ${Math.round(fraction * 100)}%`
        : phase === "projecting"
          ? "projecting map…"
          : "waiting for chunks…";

  return (
    <div className="flex flex-1 items-center justify-center px-8">
      <div className="w-full max-w-xs text-center">
        <p className="font-mono text-xs text-muted">{label}</p>
        <div className="mt-3 h-0.5 w-full overflow-hidden rounded-full bg-hairline">
          <motion.div
            className="h-full rounded-full"
            style={{ backgroundColor: VIOLET }}
            initial={false}
            animate={{
              width: phase === "idle" ? "0%" : `${Math.max(4, fraction * 100)}%`,
            }}
            transition={{ duration: 0.3, ease: EASE }}
          />
        </div>
        {phase === "model" && (
          <p className="mt-3 text-xs text-muted/70">
            One-time download — the model is cached by your browser and runs
            locally from then on.
          </p>
        )}
      </div>
    </div>
  );
}

/* ---------- the map ---------- */

function EmbeddingMap() {
  const projection = usePipelineStore((s) => s.projection);
  const clusterLabels = usePipelineStore((s) => s.clusterLabels);
  const retrieved = usePipelineStore((s) => s.retrieved);
  const queryPoint = usePipelineStore((s) => s.queryPoint);
  const query = usePipelineStore((s) => s.query);
  const [hovered, setHovered] = useState<string | null>(null);

  const retrievedScores = useMemo(
    () => new Map(retrieved.map((r) => [r.chunkId, r.score])),
    [retrieved],
  );
  const hasQuery = query.trim().length > 0 && retrieved.length > 0;

  if (projection.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <p className="font-mono text-xs text-muted">projecting map…</p>
      </div>
    );
  }

  // Line opacity scaled by score rank within the retrieved set.
  const scores = retrieved.map((r) => r.score);
  const maxScore = Math.max(...scores, 0.0001);
  const minScore = Math.min(...scores, maxScore);
  const span = maxScore - minScore || 1;

  const hoveredPoint = hovered
    ? projection.find((p) => p.chunkId === hovered)
    : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col p-4">
      <div className="relative mx-auto aspect-square max-h-full w-full max-w-full rounded-md border border-hairline">
        <svg
          viewBox="0 0 100 100"
          className="size-full"
          role="img"
          aria-label="2D projection of chunk embeddings"
        >
          {/* Cluster labels — beneath everything, barely there */}
          {clusterLabels.map((label) => (
            <text
              key={label.label}
              x={label.x * 100}
              y={label.y * 100}
              textAnchor="middle"
              className="fill-muted font-mono"
              style={{ fontSize: 2.6, opacity: 0.4 }}
            >
              {label.label}
            </text>
          ))}

          {/* Query → neighbour lines */}
          {hasQuery &&
            queryPoint &&
            retrieved.map((r) => {
              const target = projection.find((p) => p.chunkId === r.chunkId);
              if (!target) return null;
              const strength = (r.score - minScore) / span; // 0..1
              return (
                <motion.line
                  key={`line-${r.chunkId}`}
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{
                    pathLength: 1,
                    opacity: 0.2 + strength * 0.5,
                    x1: queryPoint.x * 100,
                    y1: queryPoint.y * 100,
                    x2: target.x * 100,
                    y2: target.y * 100,
                  }}
                  transition={{ duration: 0.45, ease: EASE }}
                  stroke={BLUE}
                  strokeWidth={0.25}
                />
              );
            })}

          {/* Chunk points */}
          {projection.map((point, i) => {
            const isRetrieved = retrievedScores.has(point.chunkId);
            const dim = hasQuery && !isRetrieved;
            return (
              <motion.circle
                key={point.chunkId}
                initial={{ opacity: 0 }}
                animate={{
                  cx: point.x * 100,
                  cy: point.y * 100,
                  opacity: dim ? 0.22 : isRetrieved ? 1 : 0.55,
                  r: isRetrieved ? 1.15 : hovered === point.chunkId ? 1.1 : 0.7,
                }}
                transition={{ duration: 0.4, ease: EASE, delay: i * 0.008 }}
                fill={isRetrieved ? BLUE : "var(--color-muted)"}
                onMouseEnter={() => setHovered(point.chunkId)}
                onMouseLeave={() => setHovered(null)}
                style={{ cursor: "default" }}
              />
            );
          })}

          {/* Query marker — a small white diamond */}
          {hasQuery && queryPoint && (
            <motion.rect
              initial={{ opacity: 0 }}
              animate={{
                opacity: 1,
                x: queryPoint.x * 100 - 0.9,
                y: queryPoint.y * 100 - 0.9,
              }}
              transition={{ duration: 0.4, ease: EASE }}
              width={1.8}
              height={1.8}
              fill="var(--color-fg)"
              style={{
                transformBox: "fill-box",
                transformOrigin: "center",
                transform: "rotate(45deg)",
              }}
            />
          )}
        </svg>

        {/* Hover tag — HTML so it stays crisp */}
        {hoveredPoint && (
          <span
            className="pointer-events-none absolute -translate-x-1/2 rounded-sm border border-hairline bg-panel px-1.5 py-px font-mono text-2xs text-fg"
            style={{
              left: `${hoveredPoint.x * 100}%`,
              top: `calc(${hoveredPoint.y * 100}% - 18px)`,
            }}
          >
            {hoveredPoint.chunkId}
          </span>
        )}
      </div>

      {/* Legend */}
      <div className="mx-auto mt-3 flex items-center gap-4 font-mono text-2xs text-muted/70">
        <span className="flex items-center gap-1.5">
          <span className="size-1 rounded-full bg-muted/60" /> chunk
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full" style={{ backgroundColor: BLUE }} />
          retrieved
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-1.5 rotate-45 bg-fg" /> query
        </span>
      </div>
    </div>
  );
}
