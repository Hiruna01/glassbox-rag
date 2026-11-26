"use client";

import { AnimatePresence, motion } from "framer-motion";
import { EASE } from "@/lib/motion";
import type { Chunk, LoadedDocument } from "@/lib/store";
import { usePipelineStore } from "@/lib/store";
import { InspectorSubheader } from "./extraction-view";
import { ChunkingControls } from "./chunking-controls";

const TEAL = "var(--color-stage-chunking)";
const OVERLAP_TINT = "color-mix(in srgb, var(--color-stage-chunking) 20%, transparent)";
const RULE_COLOR = "color-mix(in srgb, var(--color-stage-chunking) 34%, var(--color-hairline))";

// Cap rendered blocks so a large document stays responsive during reflow.
const MAX_BLOCKS = 140;

/** Zone C for the chunking stage: controls + the animated boundary overlay. */
export function ChunkingView({ doc }: { doc: LoadedDocument }) {
  const chunks = usePipelineStore((s) => s.chunks);
  const strategy = usePipelineStore((s) => s.config.chunkStrategy);

  const shown = chunks.slice(0, MAX_BLOCKS);
  const hidden = chunks.length - shown.length;

  return (
    <div className="flex h-full flex-col">
      <InspectorSubheader
        stageColor={TEAL}
        title="Chunking"
        meta={`${chunks.length} chunks · ${strategy}`}
      />

      <ChunkingControls />

      {/* Boundary overlay — the document, sliced. */}
      <motion.div layout className="flex-1 overflow-y-auto px-4 pb-6">
        <AnimatePresence initial={false}>
          {shown.map((chunk, i) => (
            <ChunkBlock
              key={chunk.id}
              text={doc.text}
              chunk={chunk}
              prev={chunks[i - 1]}
              next={chunks[i + 1]}
            />
          ))}
        </AnimatePresence>

        {hidden > 0 && (
          <p className="mt-4 font-mono text-2xs text-muted/60">
            + {hidden} more chunks not shown
          </p>
        )}
      </motion.div>
    </div>
  );
}

function ChunkBlock({
  text,
  chunk,
  prev,
  next,
}: {
  text: string;
  chunk: Chunk;
  prev?: Chunk;
  next?: Chunk;
}) {
  const setHoverChunk = usePipelineStore((s) => s.setHoverChunk);
  const focused = usePipelineStore((s) => s.hoverChunkId === chunk.id);
  // Split the chunk into [head overlap | core | tail overlap]. Head overlap is
  // the span shared with the previous chunk; tail with the next.
  let headEnd = prev ? Math.min(chunk.charEnd, prev.charEnd) : chunk.charStart;
  let tailStart = next ? Math.max(chunk.charStart, next.charStart) : chunk.charEnd;
  if (tailStart < headEnd) {
    const mid = Math.floor((headEnd + tailStart) / 2);
    headEnd = mid;
    tailStart = mid;
  }

  const head = text.slice(chunk.charStart, headEnd);
  const core = text.slice(headEnd, tailStart);
  const tail = text.slice(tailStart, chunk.charEnd);

  return (
    <motion.div
      layout
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{
        layout: { duration: 0.34, ease: EASE },
        opacity: { duration: 0.18 },
      }}
      onMouseEnter={() => setHoverChunk(chunk.id)}
      onMouseLeave={() => setHoverChunk(null)}
      className="pt-2.5"
    >
      {/* Cut line + chunk-ID tag */}
      <div className="flex items-center gap-2 pb-1.5">
        <span
          className="rounded-sm border px-1.5 py-px font-mono text-2xs"
          style={{
            color: TEAL,
            borderColor: focused
              ? TEAL
              : "color-mix(in srgb, var(--color-stage-chunking) 45%, var(--color-hairline))",
            backgroundColor: focused
              ? "color-mix(in srgb, var(--color-stage-chunking) 14%, transparent)"
              : undefined,
          }}
        >
          {chunk.id}
        </span>
        <span className="font-mono text-2xs text-muted/70">
          {chunk.text.trim().length} ch · {chunk.tokens} tok
          {chunk.page ? ` · p${chunk.page}` : ""}
        </span>
        <span
          aria-hidden
          className="flex-1 border-t border-dashed"
          style={{ borderColor: RULE_COLOR }}
        />
      </div>

      {/* The chunk's text, overlap spans tinted */}
      <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-fg/85">
        {head && (
          <span style={{ backgroundColor: OVERLAP_TINT }}>{head}</span>
        )}
        {core}
        {tail && (
          <span style={{ backgroundColor: OVERLAP_TINT }}>{tail}</span>
        )}
      </pre>
    </motion.div>
  );
}
