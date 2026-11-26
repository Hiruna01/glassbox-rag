"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { EASE, fadeRise } from "@/lib/motion";
import { SendIcon } from "@/components/ui/icons";
import type { GroundedSentence, Verdict } from "@/lib/store";
import { usePipelineStore } from "@/lib/store";
import { formatScore } from "@/lib/retrieval";
import { DocMinimap } from "./minimap";

const VERDICT_COLOR: Record<Verdict, string> = {
  grounded: "var(--color-verdict-grounded)",
  weak: "var(--color-verdict-weak)",
  ungrounded: "var(--color-verdict-ungrounded)",
};

const PHASE_LABEL: Record<string, string> = {
  retrieving: "retrieving evidence…",
  retrieved: "evidence ranked",
  augmenting: "assembling prompt…",
  generating: "streaming answer…",
  grounding: "scoring grounding…",
};

/** Zone A — conversation with the document. */
export function ChatZone() {
  const document = usePipelineStore((s) => s.document);
  const query = usePipelineStore((s) => s.query);
  const startRun = usePipelineStore((s) => s.startRun);
  const [draft, setDraft] = useState("");

  function submit() {
    const text = draft.trim();
    if (!text || !document) return;
    startRun(text);
    setDraft("");
  }

  return (
    <section
      aria-label="Chat"
      className="flex min-w-0 basis-[40%] bg-canvas"
    >
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-10 shrink-0 items-center justify-between border-b border-hairline px-4">
          <h2 className="text-sm font-medium text-fg">Chat</h2>
          <span className="font-mono text-xs text-muted/70">session 001</span>
        </header>

        {/* Transcript */}
        <div className="flex flex-1 flex-col overflow-y-auto px-4 py-4">
          {!query ? (
            <div className="flex flex-1 items-center justify-center px-4">
              <motion.div
                variants={fadeRise}
                initial="hidden"
                animate="show"
                className="max-w-sm text-center"
              >
                <p className="text-base text-fg">
                  {document ? "Ask the document something" : "Nothing to talk to yet"}
                </p>
                <p className="mt-1.5 text-sm text-muted">
                  {document
                    ? "Watch the question run the whole pipeline — and get an answer you can trace back to its evidence."
                    : "Load a document and every answer will show you exactly where it came from."}
                </p>
              </motion.div>
            </div>
          ) : (
            <Transcript />
          )}
        </div>

        {/* Composer */}
        <div className="shrink-0 p-3 pt-0">
          <div className="rounded-lg border border-hairline bg-card p-3">
            <input
              type="text"
              value={draft}
              disabled={!document}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder={
                document ? "Ask about the document…" : "Load a document to start…"
              }
              className="w-full bg-transparent text-base text-fg placeholder:text-muted/60 focus:outline-none disabled:cursor-not-allowed"
            />
            <div className="mt-2.5 flex items-center justify-between">
              <span className="font-mono text-2xs text-muted/60">
                ⏎ send · ⇧⏎ newline
              </span>
              <button
                type="button"
                disabled={!document || !draft.trim()}
                onClick={submit}
                aria-label="Send"
                className="flex size-7 items-center justify-center rounded-md border border-hairline bg-panel text-muted transition-colors duration-150 enabled:hover:text-fg disabled:opacity-50"
              >
                <SendIcon width={13} height={13} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* The document as a strip — heat-shaded after every query */}
      <DocMinimap />
    </section>
  );
}

/* ---------- transcript ---------- */

function Transcript() {
  const query = usePipelineStore((s) => s.query);
  const runId = usePipelineStore((s) => s.runId);
  const runPhase = usePipelineStore((s) => s.runPhase);

  return (
    <div className="mt-auto space-y-3">
      {/* User message — pulses once as the query leaves for the pipeline */}
      <motion.div
        key={`q-${runId}`}
        initial={{ opacity: 0, y: 8, borderColor: "var(--color-fg)" }}
        animate={{
          opacity: 1,
          y: 0,
          borderColor: "var(--color-hairline)",
        }}
        transition={{ duration: 0.55, ease: EASE }}
        className="ml-auto max-w-[85%] rounded-lg border bg-card px-3.5 py-2.5"
      >
        <p className="text-base text-fg">{query}</p>
      </motion.div>

      {/* Run status line, while the pipeline is doing its thing */}
      <AnimatePresence>
        {PHASE_LABEL[runPhase] && (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="font-mono text-2xs text-muted/70"
          >
            {PHASE_LABEL[runPhase]}
          </motion.p>
        )}
      </AnimatePresence>

      <AnswerBubble />
    </div>
  );
}

function AnswerBubble() {
  const answer = usePipelineStore((s) => s.answer);
  const grounding = usePipelineStore((s) => s.grounding);
  const query = usePipelineStore((s) => s.query);
  const startRun = usePipelineStore((s) => s.startRun);
  const setHoverChunk = usePipelineStore((s) => s.setHoverChunk);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  // The three-panel hover contract: hovering an answer span lights its
  // evidence chunk in the inspector, the minimap and the source view.
  function handleHover(index: number | null) {
    setHoveredIndex(index);
    setHoverChunk(
      index !== null ? (grounding.sentences[index]?.chunkId ?? null) : null,
    );
  }

  if (answer.status === "idle") return null;

  const hovered =
    hoveredIndex !== null ? (grounding.sentences[hoveredIndex] ?? null) : null;

  return (
    <motion.div
      variants={fadeRise}
      initial="hidden"
      animate="show"
      className="max-w-[92%] rounded-lg border border-hairline bg-panel px-3.5 py-3"
    >
      {answer.status === "error" ? (
        <div>
          <p className="text-sm text-fg">{answer.error}</p>
          <button
            type="button"
            onClick={() => startRun(query)}
            className="mt-2.5 h-7 rounded-md border border-hairline bg-card px-3 text-xs text-fg transition-colors duration-150 hover:bg-card-hover"
          >
            Run again
          </button>
        </div>
      ) : grounding.sentences.length > 0 ? (
        <GroundedAnswer
          sentences={grounding.sentences}
          hoveredIndex={hoveredIndex}
          onHover={handleHover}
        />
      ) : (
        <p className="whitespace-pre-wrap text-base leading-relaxed text-fg">
          {answer.text}
          {answer.status === "streaming" && (
            <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-fg" />
          )}
        </p>
      )}

      {/* Evidence panel — fills on hover with the supporting chunk */}
      <AnimatePresence>
        {hovered && hovered.chunkId && (
          <EvidencePanel key="evidence" sentence={hovered} />
        )}
      </AnimatePresence>

      {/* The honest footnote */}
      {(grounding.status === "done" || grounding.status === "scoring") && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-hairline pt-2.5">
          {(["grounded", "weak", "ungrounded"] as const).map((v) => (
            <span
              key={v}
              className="flex items-center gap-1.5 font-mono text-2xs text-muted/70"
            >
              <span
                className="size-1.5 rounded-full"
                style={{ backgroundColor: VERDICT_COLOR[v] }}
              />
              {v === "weak" ? "weakly supported" : v}
            </span>
          ))}
          <span className="ml-auto text-2xs text-muted/60">
            grounding is a similarity estimate, not a proof — hover a sentence
            to see its evidence
          </span>
        </div>
      )}
    </motion.div>
  );
}

/* ---------- grounded answer spans ---------- */

function GroundedAnswer({
  sentences,
  hoveredIndex,
  onHover,
}: {
  sentences: GroundedSentence[];
  hoveredIndex: number | null;
  onHover: (index: number | null) => void;
}) {
  return (
    <p className="text-base leading-relaxed text-fg">
      {sentences.map((sentence, i) => {
        const color = sentence.verdict ? VERDICT_COLOR[sentence.verdict] : null;
        return (
          <span key={i}>
            <motion.span
              initial={false}
              animate={{
                backgroundColor: color
                  ? `color-mix(in srgb, ${color} ${
                      hoveredIndex === i ? 26 : 13
                    }%, transparent)`
                  : "rgba(0,0,0,0)",
              }}
              transition={{ duration: 0.35, ease: EASE }}
              onMouseEnter={() => onHover(i)}
              onMouseLeave={() => onHover(null)}
              className="rounded-sm box-decoration-clone px-0.5"
              style={{ cursor: sentence.chunkId ? "help" : "default" }}
            >
              {sentence.text}
            </motion.span>{" "}
          </span>
        );
      })}
    </p>
  );
}

function EvidencePanel({ sentence }: { sentence: GroundedSentence }) {
  const chunk = usePipelineStore((s) =>
    s.chunks.find((c) => c.id === sentence.chunkId),
  );
  if (!chunk || sentence.score === null || !sentence.verdict) return null;
  const color = VERDICT_COLOR[sentence.verdict];

  return (
    <motion.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.22, ease: EASE }}
      className="overflow-hidden"
    >
      <div className="mt-2.5 rounded-md border border-hairline bg-card px-3 py-2.5">
        <div className="flex items-baseline gap-2">
          <span className="text-2xs text-muted">best evidence</span>
          <span className="rounded-sm border border-hairline px-1.5 py-px font-mono text-2xs text-fg">
            {chunk.id}
          </span>
          {chunk.page && (
            <span className="font-mono text-2xs text-muted/60">
              p{chunk.page}
            </span>
          )}
          <span
            className="ml-auto font-mono text-xs tabular-nums"
            style={{ color }}
          >
            {formatScore(sentence.score, "cosine")}
          </span>
        </div>
        <p className="mt-1.5 line-clamp-3 font-mono text-xs leading-relaxed text-muted">
          {chunk.text.trim()}
        </p>
      </div>
    </motion.div>
  );
}
