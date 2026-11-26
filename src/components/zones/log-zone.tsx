"use client";

import { useEffect } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { fadeRise, stagger } from "@/lib/motion";
import { STAGES } from "@/lib/stages";
import {
  usePipelineStore,
  type RunRecord,
  type Verdict,
} from "@/lib/store";
import { formatScore } from "@/lib/retrieval";
import { GENERATION_MODEL_SHORT } from "@/lib/generation-config";
import { PipelineRail } from "./pipeline-rail";
import { CloseIcon, PauseIcon, PlayIcon } from "@/components/ui/icons";

const VERDICT_COLOR: Record<Verdict, string> = {
  grounded: "var(--color-verdict-grounded)",
  weak: "var(--color-verdict-weak)",
  ungrounded: "var(--color-verdict-ungrounded)",
};

/** ms between replay steps while auto-playing. */
const REPLAY_STEP_MS = 650;

/**
 * The Log view: every query as a recorded run. Clicking a row replays it —
 * the pipeline rail (centre) steps through the recorded states while the
 * detail panel (right) shows what each stage produced, under a scrubber
 * that rewinds as easily as it plays.
 */
export function LogZone() {
  const playing = usePipelineStore((s) => s.replay.playing);
  const advanceReplay = usePipelineStore((s) => s.advanceReplay);

  // The auto-play heartbeat — advance until the store stops it at the end.
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(advanceReplay, REPLAY_STEP_MS);
    return () => clearInterval(timer);
  }, [playing, advanceReplay]);

  return (
    <div className="flex min-w-0 flex-1">
      <RunTable />
      <div aria-hidden className="w-px shrink-0 bg-hairline" />
      <PipelineRail />
      <div aria-hidden className="w-px shrink-0 bg-hairline" />
      <ReplayDetail />
    </div>
  );
}

/* ---------- the table ---------- */

function RunTable() {
  const runLog = usePipelineStore((s) => s.runLog);
  const activeId = usePipelineStore((s) => s.replay.recordId);
  const startReplay = usePipelineStore((s) => s.startReplay);
  const scrubReplay = usePipelineStore((s) => s.scrubReplay);
  const reducedMotion = useReducedMotion();

  function replay(record: RunRecord) {
    startReplay(record.id, !reducedMotion);
    // Reduced motion: land on the finished state instead of stepping there.
    if (reducedMotion) scrubReplay(5);
  }

  return (
    <section
      aria-label="Run log"
      className="flex min-w-0 basis-[40%] flex-col bg-canvas"
    >
      <header className="flex h-10 shrink-0 items-center justify-between border-b border-hairline px-4">
        <h2 className="text-sm font-medium text-fg">Run log</h2>
        <span className="font-mono text-xs text-muted/70">
          {runLog.length} run{runLog.length === 1 ? "" : "s"}
        </span>
      </header>

      {runLog.length === 0 ? (
        <div className="flex flex-1 items-center justify-center px-8">
          <motion.div
            variants={fadeRise}
            initial="hidden"
            animate="show"
            className="max-w-xs text-center"
          >
            <p className="text-base text-fg">No runs recorded yet</p>
            <p className="mt-1.5 text-sm text-muted">
              Every question you ask is recorded here — click a row to rewind
              it through the pipeline.
            </p>
          </motion.div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* Column headings */}
          <div className="sticky top-0 grid grid-cols-[64px_1fr_92px_64px_56px] gap-2 border-b border-hairline bg-canvas px-4 py-1.5 text-2xs text-muted">
            <span>time</span>
            <span>question</span>
            <span>verdict</span>
            <span className="text-right">top score</span>
            <span className="text-right">latency</span>
          </div>

          <motion.ol variants={stagger(0.02, 0.03)} initial="hidden" animate="show">
            {runLog.map((record) => (
              <motion.li key={record.id} variants={fadeRise}>
                <button
                  type="button"
                  onClick={() => replay(record)}
                  aria-pressed={record.id === activeId}
                  className={`grid w-full grid-cols-[64px_1fr_92px_64px_56px] items-baseline gap-2 border-b border-hairline px-4 py-2.5 text-left transition-colors duration-150 ${
                    record.id === activeId
                      ? "bg-card-hover"
                      : "hover:bg-card"
                  }`}
                >
                  <span className="font-mono text-2xs tabular-nums text-muted">
                    {timeOf(record.timestamp)}
                  </span>
                  <span className="truncate text-sm text-fg">
                    {record.query}
                  </span>
                  <span>
                    {record.status === "error" ? (
                      <span className="font-mono text-2xs text-muted/60">
                        failed
                      </span>
                    ) : (
                      <VerdictPill verdict={record.verdict} />
                    )}
                  </span>
                  <span className="text-right font-mono text-xs tabular-nums text-fg">
                    {record.topScore !== null
                      ? formatScore(
                          record.topScore,
                          record.config.retrievalMethod,
                        )
                      : "—"}
                  </span>
                  <span className="text-right font-mono text-xs tabular-nums text-muted">
                    {record.generationLatencyMs !== null
                      ? `${(record.generationLatencyMs / 1000).toFixed(1)}s`
                      : "—"}
                  </span>
                </button>
              </motion.li>
            ))}
          </motion.ol>
        </div>
      )}
    </section>
  );
}

function timeOf(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function VerdictPill({ verdict }: { verdict: Verdict | null }) {
  if (!verdict) {
    return <span className="font-mono text-2xs text-muted/60">—</span>;
  }
  return (
    <span className="flex items-center gap-1.5 font-mono text-2xs text-muted">
      <span
        aria-hidden
        className="size-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: VERDICT_COLOR[verdict] }}
      />
      {verdict}
    </span>
  );
}

/* ---------- the replay detail panel ---------- */

function ReplayDetail() {
  const record = usePipelineStore((s) =>
    s.replay.recordId
      ? (s.runLog.find((r) => r.id === s.replay.recordId) ?? null)
      : null,
  );
  const step = usePipelineStore((s) => s.replay.step);
  const exitReplay = usePipelineStore((s) => s.exitReplay);

  return (
    <section
      aria-label="Replay"
      className="flex min-w-0 basis-[38%] flex-col bg-canvas"
    >
      <header className="flex h-10 shrink-0 items-center justify-between border-b border-hairline px-4">
        <h2 className="text-sm font-medium text-fg">Replay</h2>
        {record ? (
          <button
            type="button"
            onClick={exitReplay}
            aria-label="Exit replay"
            className="flex size-6 items-center justify-center rounded-md text-muted transition-colors duration-150 hover:bg-card hover:text-fg"
          >
            <CloseIcon width={12} height={12} />
          </button>
        ) : (
          <span className="font-mono text-xs text-muted/70">—</span>
        )}
      </header>

      {!record ? (
        <div className="flex flex-1 items-center justify-center px-8">
          <motion.div
            variants={fadeRise}
            initial="hidden"
            animate="show"
            className="max-w-xs text-center"
          >
            <p className="text-base text-fg">Nothing replaying</p>
            <p className="mt-1.5 text-sm text-muted">
              Pick a run from the log and scrub it back and forth through the
              pipeline.
            </p>
          </motion.div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* The recorded question */}
          <div className="border-b border-hairline px-4 py-3">
            <p className="text-sm text-fg">{record.query}</p>
            <p className="mt-1 font-mono text-2xs text-muted/70">
              {timeOf(record.timestamp)} · {record.docName} ·{" "}
              {record.config.chunkSize}/{record.config.chunkOverlap} ·{" "}
              {record.config.retrievalMethod} · k{record.config.topK}
            </p>
          </div>

          <ReplayScrubber record={record} step={step} />

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <StageDetail record={record} step={step} />
          </div>
        </div>
      )}
    </section>
  );
}

/* ---------- the scrubber ---------- */

function ReplayScrubber({ record, step }: { record: RunRecord; step: number }) {
  const playing = usePipelineStore((s) => s.replay.playing);
  const scrubReplay = usePipelineStore((s) => s.scrubReplay);
  const startReplay = usePipelineStore((s) => s.startReplay);
  const setReplayPlaying = usePipelineStore((s) => s.setReplayPlaying);

  function togglePlay() {
    if (playing) {
      setReplayPlaying(false);
    } else if (step >= 5) {
      startReplay(record.id, true); // rewind and go again
    } else {
      setReplayPlaying(true);
    }
  }

  return (
    <div className="border-b border-hairline px-4 py-3">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? "Pause replay" : "Play replay"}
          className="flex size-6 shrink-0 items-center justify-center rounded-md border border-hairline bg-card text-muted transition-colors duration-150 hover:text-fg"
        >
          {playing ? (
            <PauseIcon width={10} height={10} />
          ) : (
            <PlayIcon width={10} height={10} />
          )}
        </button>

        {/* The timeline — six stops, one per stage */}
        <div className="relative h-6 flex-1">
          <span
            aria-hidden
            className="absolute left-0 right-0 top-1/2 h-px -translate-y-1/2 bg-hairline"
          />
          <motion.span
            aria-hidden
            className="absolute left-0 top-1/2 h-px -translate-y-1/2 bg-fg/50"
            animate={{ width: `${(step / 5) * 100}%` }}
            transition={{ duration: 0.25 }}
          />
          {STAGES.map((stage, i) => (
            <button
              key={stage.id}
              type="button"
              onClick={() => scrubReplay(i)}
              aria-label={`Scrub to ${stage.name.toLowerCase()}`}
              title={stage.name}
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 p-1.5"
              style={{ left: `${(i / 5) * 100}%` }}
            >
              <span
                className="block size-2 rounded-full border transition-colors duration-200"
                style={{
                  backgroundColor:
                    i <= step ? stage.cssVar : "var(--color-card)",
                  borderColor:
                    i <= step ? stage.cssVar : "var(--color-hairline)",
                }}
              />
            </button>
          ))}
        </div>

        <span className="w-24 shrink-0 text-right font-mono text-2xs text-muted">
          {String(step + 1).padStart(2, "0")}/06 ·{" "}
          {STAGES[step].name.toLowerCase()}
        </span>
      </div>

      {/* Keyboard scrub, hidden but focusable */}
      <input
        type="range"
        min={0}
        max={5}
        step={1}
        value={step}
        onChange={(e) => scrubReplay(Number(e.target.value))}
        aria-label="Replay timeline"
        className="sr-only"
      />
    </div>
  );
}

/* ---------- per-stage recorded detail ---------- */

function StageDetail({ record, step }: { record: RunRecord; step: number }) {
  const stage = STAGES[step];

  return (
    <motion.div
      key={step}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
    >
      <div className="mb-3 flex items-center gap-2">
        <span
          aria-hidden
          className="size-2 rounded-full"
          style={{ backgroundColor: stage.cssVar }}
        />
        <span className="text-sm text-fg">{stage.name}</span>
        <span className="ml-auto font-mono text-2xs text-muted/60">
          recorded
        </span>
      </div>

      {step === 0 && (
        <DetailCard
          rows={[
            ["document", record.docName],
            ["characters", record.docChars.toLocaleString()],
            ["pages", String(record.docPages)],
          ]}
        />
      )}

      {step === 1 && (
        <DetailCard
          rows={[
            ["strategy", record.config.chunkStrategy],
            [
              "size / overlap",
              `${record.config.chunkSize} / ${record.config.chunkOverlap}`,
            ],
            ["chunks", String(record.chunkCount)],
          ]}
        />
      )}

      {step === 2 && (
        <DetailCard
          rows={[
            ["model", record.config.embeddingModel],
            [
              "dimensions",
              record.embedDims !== null ? `${record.embedDims}d` : "—",
            ],
            ["vectors", String(record.chunkCount)],
          ]}
        />
      )}

      {step === 3 && (
        <div className="space-y-2">
          <DetailCard
            rows={[
              ["method", record.config.retrievalMethod],
              ["k", String(record.config.topK)],
              [
                "latency",
                record.retrievalLatencyMs !== null
                  ? `${Math.round(record.retrievalLatencyMs)}ms`
                  : "—",
              ],
            ]}
          />
          <ol className="space-y-1.5">
            {record.retrieved.map((e) => (
              <li
                key={e.chunkId}
                className="rounded-md border border-hairline bg-card px-3 py-2"
              >
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-2xs tabular-nums text-muted/70">
                    {String(e.rank).padStart(2, "0")}
                  </span>
                  <span
                    className="rounded-sm border border-hairline px-1.5 py-px font-mono text-2xs"
                    style={{ color: "var(--color-stage-retrieval)" }}
                  >
                    {e.chunkId}
                  </span>
                  {e.page && (
                    <span className="font-mono text-2xs text-muted/60">
                      p{e.page}
                    </span>
                  )}
                  <span className="ml-auto font-mono text-xs tabular-nums text-fg">
                    {formatScore(e.score, record.config.retrievalMethod)}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 font-mono text-xs leading-relaxed text-muted">
                  {e.excerpt}
                </p>
              </li>
            ))}
          </ol>
        </div>
      )}

      {step === 4 &&
        (record.promptLayers.length === 0 ? (
          <p className="text-sm text-muted">
            The run failed before a prompt was assembled.
          </p>
        ) : (
          <div className="space-y-1.5">
            {record.promptLayers.map((layer, i) => (
              <div
                key={i}
                className="flex items-center gap-2 rounded-md border border-hairline bg-card px-3 py-2"
              >
                <span
                  aria-hidden
                  className="size-1.5 rounded-full"
                  style={{
                    backgroundColor:
                      layer.kind === "context"
                        ? "var(--color-stage-retrieval)"
                        : "var(--color-stage-augmentation)",
                  }}
                />
                <span className="text-xs text-muted">{layer.label}</span>
                {layer.chunkId && (
                  <span className="font-mono text-2xs text-muted/70">
                    {layer.chunkId}
                  </span>
                )}
                <span className="ml-auto font-mono text-2xs tabular-nums text-muted">
                  ~{layer.tokens} tok
                </span>
              </div>
            ))}
            <p className="pt-1 text-right font-mono text-2xs text-muted/60">
              ~{record.promptLayers.reduce((sum, l) => sum + l.tokens, 0)} tok
              total
            </p>
          </div>
        ))}

      {step === 5 &&
        (record.status === "error" ? (
          <div className="rounded-md border border-hairline bg-card px-3 py-2.5">
            <p className="text-sm text-fg">
              {record.error ?? "This run failed."}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="rounded-md border border-hairline bg-panel px-3 py-2.5">
              <p className="text-sm leading-relaxed text-fg">
                {record.sentences.length > 0
                  ? record.sentences.map((sentence, i) => (
                      <span key={i}>
                        <span
                          className="rounded-sm box-decoration-clone px-0.5"
                          style={{
                            backgroundColor: sentence.verdict
                              ? `color-mix(in srgb, ${VERDICT_COLOR[sentence.verdict]} 13%, transparent)`
                              : undefined,
                          }}
                        >
                          {sentence.text}
                        </span>{" "}
                      </span>
                    ))
                  : record.answer}
              </p>
            </div>
            <div className="flex items-center gap-3 font-mono text-2xs text-muted/70">
              <span>{GENERATION_MODEL_SHORT}</span>
              {record.generationLatencyMs !== null && (
                <span>{(record.generationLatencyMs / 1000).toFixed(1)}s</span>
              )}
              <span className="ml-auto">
                <VerdictPill verdict={record.verdict} />
              </span>
            </div>
          </div>
        ))}
    </motion.div>
  );
}

function DetailCard({ rows }: { rows: [string, string][] }) {
  return (
    <div className="divide-y divide-hairline rounded-md border border-hairline bg-card">
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="flex items-baseline justify-between px-3 py-2"
        >
          <span className="text-xs text-muted">{label}</span>
          <span className="font-mono text-xs text-fg">{value}</span>
        </div>
      ))}
    </div>
  );
}
