"use client";

import { useMemo } from "react";
import { usePipelineStore } from "@/lib/store";

const BLUE = "var(--color-stage-retrieval)";

/**
 * The document minimap — a thin vertical strip where the whole document
 * appears as its chunk segments. After a query the segments heat-shade by
 * retrieval score: bright = retrieved, faint = near-miss, dark = cold.
 * Hover joins the three-panel contract; click reveals the span in the
 * source view (inspector → extraction).
 */
export function DocMinimap() {
  const doc = usePipelineStore((s) => s.document);
  const chunks = usePipelineStore((s) => s.chunks);
  const chunkScores = usePipelineStore((s) => s.chunkScores);
  const retrieved = usePipelineStore((s) => s.retrieved);
  const method = usePipelineStore((s) => s.config.retrievalMethod);
  const hoverChunkId = usePipelineStore((s) => s.hoverChunkId);
  const setHoverChunk = usePipelineStore((s) => s.setHoverChunk);
  const revealChunk = usePipelineStore((s) => s.revealChunk);

  const heat = useMemo(() => {
    const scores = new Map(chunkScores.map((s) => [s.chunkId, s.score]));
    const retrievedIds = new Set(retrieved.map((r) => r.chunkId));
    if (scores.size === 0) return { scores, retrievedIds, min: 0, span: 1 };
    let min = Infinity;
    let max = -Infinity;
    for (const score of scores.values()) {
      if (score < min) min = score;
      if (score > max) max = score;
    }
    return { scores, retrievedIds, min, span: Math.max(max - min, 1e-9) };
  }, [chunkScores, retrieved]);

  if (!doc || chunks.length === 0 || doc.charCount === 0) return null;

  return (
    <div
      aria-label="Document minimap"
      className="relative w-3.5 shrink-0 border-l border-hairline bg-panel"
    >
      {chunks.map((chunk) => {
        const top = (chunk.charStart / doc.charCount) * 100;
        const height = Math.max(
          ((chunk.charEnd - chunk.charStart) / doc.charCount) * 100,
          0.4,
        );
        const score = heat.scores.get(chunk.id);
        const isRetrieved = heat.retrievedIds.has(chunk.id);
        const focused = hoverChunkId === chunk.id;

        // Cold document (no query yet) → neutral gray blocks.
        // Scored → retrieval blue, opacity tracking the normalised score.
        const shaded = score !== undefined;
        const opacity = !shaded
          ? 0.18
          : isRetrieved
            ? 0.95
            : 0.08 + ((score - heat.min) / heat.span) * 0.45;

        return (
          <button
            key={chunk.id}
            type="button"
            onMouseEnter={() => setHoverChunk(chunk.id)}
            onMouseLeave={() => setHoverChunk(null)}
            onClick={() => revealChunk(chunk.id)}
            aria-label={`Chunk ${chunk.id}${
              score !== undefined
                ? `, score ${formatMapScore(score, method)}`
                : ""
            }`}
            title={
              score !== undefined
                ? `${chunk.id} · ${formatMapScore(score, method)}`
                : chunk.id
            }
            className="absolute left-[3px] right-[3px] rounded-[1px]"
            style={{
              top: `${top}%`,
              height: `calc(${height}% - 1px)`,
              minHeight: 2,
              backgroundColor: shaded ? BLUE : "var(--color-fg)",
              opacity: focused ? 1 : opacity,
              outline: focused ? "1px solid var(--color-fg)" : "none",
              outlineOffset: 1,
            }}
          />
        );
      })}
    </div>
  );
}

function formatMapScore(score: number, method: "cosine" | "bm25"): string {
  return method === "cosine" ? score.toFixed(3) : score.toFixed(2);
}
