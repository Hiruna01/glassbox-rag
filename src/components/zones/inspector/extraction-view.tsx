"use client";

import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { fadeRise, stagger } from "@/lib/motion";
import type { LoadedDocument } from "@/lib/store";
import { usePipelineStore } from "@/lib/store";

const STAGE_COLOR = "var(--color-stage-extraction)";
const FOCUS_TINT =
  "color-mix(in srgb, var(--color-stage-retrieval) 22%, transparent)";

/** Zone C for the extraction stage: raw extracted text, page markers, mono.
 *  Doubles as the SOURCE VIEW of the hover contract — the focused chunk's
 *  span lights up in place, and minimap clicks scroll straight to it. */
export function ExtractionView({ doc }: { doc: LoadedDocument }) {
  // Select the chunk itself — a stable reference — never a fresh object,
  // or the store snapshot loops forever.
  const focusChunk = usePipelineStore((s) =>
    s.hoverChunkId
      ? (s.chunks.find((c) => c.id === s.hoverChunkId) ?? null)
      : null,
  );
  const reveal = usePipelineStore((s) => s.reveal);
  const chunks = usePipelineStore((s) => s.chunks);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const focusSpan = focusChunk
    ? { start: focusChunk.charStart, end: focusChunk.charEnd }
    : null;

  // A reveal request (minimap click) → jump the scroll to the chunk's
  // position. Mono text scrolls ~linearly with character offset.
  useEffect(() => {
    if (!reveal || !scrollRef.current || doc.charCount === 0) return;
    const chunk = chunks.find((c) => c.id === reveal.chunkId);
    if (!chunk) return;
    const el = scrollRef.current;
    const ratio = chunk.charStart / doc.charCount;
    el.scrollTo({
      top: Math.max(0, ratio * el.scrollHeight - el.clientHeight * 0.3),
      behavior: "smooth",
    });
  }, [reveal, chunks, doc.charCount]);

  // Paginated docs render page-by-page; unpaginated render as one body.
  const segments =
    doc.pages.length > 0
      ? doc.pages.map((p) => ({
          page: p.page,
          start: p.charStart,
          end: p.charEnd,
        }))
      : [{ page: null, start: 0, end: doc.text.length }];

  return (
    <div className="flex h-full flex-col">
      <InspectorSubheader
        stageColor={STAGE_COLOR}
        title="Extraction"
        meta={`${doc.charCount.toLocaleString()} chars · ${doc.pageCount} ${
          doc.pageCount === 1 ? "page" : "pages"
        }`}
      />

      <motion.div
        ref={scrollRef}
        variants={stagger(0.06, 0.05)}
        initial="hidden"
        animate="show"
        className="flex-1 overflow-y-auto px-4 py-4"
      >
        {segments.map((segment, i) => (
          <motion.div key={i} variants={fadeRise} className={i > 0 ? "mt-6" : ""}>
            {segment.page !== null && (
              <div className="mb-2 flex items-center gap-2">
                <span
                  className="font-mono text-2xs uppercase tracking-wide"
                  style={{ color: STAGE_COLOR }}
                >
                  page {String(segment.page).padStart(2, "0")}
                </span>
                <span className="h-px flex-1 bg-hairline" />
              </div>
            )}
            <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-fg/90">
              <SegmentText
                text={doc.text}
                start={segment.start}
                end={segment.end}
                focus={focusSpan}
              />
            </pre>
          </motion.div>
        ))}
      </motion.div>
    </div>
  );
}

/** A segment's text with the focused span (if it intersects) tinted. */
function SegmentText({
  text,
  start,
  end,
  focus,
}: {
  text: string;
  start: number;
  end: number;
  focus: { start: number; end: number } | null;
}) {
  const hiStart = focus ? Math.max(start, focus.start) : end;
  const hiEnd = focus ? Math.min(end, focus.end) : end;
  if (!focus || hiStart >= hiEnd) return <>{text.slice(start, end)}</>;

  return (
    <>
      {text.slice(start, hiStart)}
      <span style={{ backgroundColor: FOCUS_TINT }}>
        {text.slice(hiStart, hiEnd)}
      </span>
      {text.slice(hiEnd, end)}
    </>
  );
}

export function InspectorSubheader({
  stageColor,
  title,
  meta,
}: {
  stageColor: string;
  title: string;
  meta: string;
}) {
  return (
    <div className="flex h-9 shrink-0 items-center gap-2 border-b border-hairline px-4">
      <span
        aria-hidden
        className="size-2 rounded-full"
        style={{ backgroundColor: stageColor }}
      />
      <span className="text-sm text-fg">{title}</span>
      <span className="ml-auto font-mono text-xs text-muted">{meta}</span>
    </div>
  );
}
