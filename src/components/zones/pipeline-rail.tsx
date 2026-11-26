"use client";

import { motion } from "framer-motion";
import { fadeRise, layoutTransition, stagger, stageActivate } from "@/lib/motion";
import { STAGES, type StageDef, type StageId } from "@/lib/stages";
import { usePipelineStore, type RunRecord, type StageStatus } from "@/lib/store";
import { useIntake } from "@/lib/use-intake";
import { formatScore } from "@/lib/retrieval";
import { GENERATION_MODEL_SHORT } from "@/lib/generation-config";
import { RUN_CHIP_LAYOUT_ID } from "@/components/zones/inspector/augmentation-view";
import { ParameterPlayground } from "@/components/pipeline/parameter-playground";

/** Zone B — the six-stage pipeline, stacked and joined by connectors.
 *  In the log view it becomes the replay instrument: recorded runs drive
 *  the cards, and clicking a stage scrubs the timeline to it. */
export function PipelineRail() {
  const document = usePipelineStore((s) => s.document);
  const view = usePipelineStore((s) => s.view);
  const replayRecord = usePipelineStore((s) =>
    s.view === "log" && s.replay.recordId
      ? (s.runLog.find((r) => r.id === s.replay.recordId) ?? null)
      : null,
  );
  const { loadSample } = useIntake();
  const dormant = !document;
  const chatView = view === "chat";

  return (
    <section
      aria-label="Pipeline"
      className="flex min-w-0 basis-[22%] flex-col bg-canvas"
    >
      <header className="flex h-10 shrink-0 items-center justify-between border-b border-hairline px-4">
        <h2 className="text-sm font-medium text-fg">Pipeline</h2>
        <span className="font-mono text-xs text-muted/70">
          {replayRecord ? "replay" : dormant ? "dormant" : "idle"}
        </span>
      </header>

      <div className="flex-1 overflow-y-auto p-3">
        {chatView && <ParameterPlayground />}

        {chatView && dormant && (
          <motion.div
            variants={fadeRise}
            initial="hidden"
            animate="show"
            className="mb-3 rounded-md border border-hairline bg-card px-3 py-3.5 text-center"
          >
            <p className="text-sm text-fg">Nothing loaded</p>
            <p className="mt-0.5 text-xs text-muted">
              The pipeline lights up as data moves through it.
            </p>
            <button
              type="button"
              onClick={loadSample}
              className="mt-3 h-7 w-full rounded-md border border-hairline bg-panel text-xs text-fg transition-colors duration-150 hover:bg-card-hover"
            >
              Load sample document
            </button>
          </motion.div>
        )}

        <motion.ol
          variants={stagger(0.15, 0.05)}
          initial="hidden"
          animate="show"
          className={dormant && !replayRecord ? "opacity-50" : undefined}
        >
          {STAGES.map((stage, i) => (
            <motion.li key={stage.id} variants={fadeRise}>
              {i > 0 && (
                <div aria-hidden className="ml-[21px] h-3.5 w-px bg-hairline" />
              )}
              {replayRecord ? (
                <ReplayStageCard
                  stage={stage}
                  index={i}
                  record={replayRecord}
                />
              ) : (
                <StageCard
                  stage={stage}
                  index={i}
                  interactive={!dormant && chatView}
                />
              )}
            </motion.li>
          ))}
        </motion.ol>
      </div>
    </section>
  );
}

/* ---------- shared card frame ---------- */

/** The stage card's chrome — both the live card and the replay card wear it. */
function StageCardFrame({
  stage,
  index,
  status,
  meta,
  selected,
  disabled,
  onClick,
  children,
}: {
  stage: StageDef;
  index: number;
  status: StageStatus;
  meta: string;
  selected: boolean;
  disabled: boolean;
  onClick: () => void;
  children?: React.ReactNode;
}) {
  const running = status === "running";
  const lit = status !== "idle";

  return (
    <motion.button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-pressed={selected}
      variants={stageActivate}
      custom={stage.cssVar}
      animate={running ? "active" : "idle"}
      className={`relative block w-full overflow-hidden rounded-md border py-2.5 pl-4 pr-3 text-left transition-colors duration-150 ${
        selected
          ? "border-hairline bg-card-hover"
          : "border-hairline bg-card enabled:hover:bg-card-hover"
      } disabled:cursor-default`}
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-0.5 transition-opacity duration-200"
        style={{ backgroundColor: stage.cssVar, opacity: lit ? 1 : 0.4 }}
      />

      <div className="flex items-center gap-2">
        <span className="font-mono text-2xs tabular-nums text-muted/70">
          {String(index + 1).padStart(2, "0")}
        </span>
        <span className="text-sm text-fg">{stage.name}</span>
        <span
          aria-hidden
          className="ml-auto size-1.5 rounded-full transition-colors duration-200"
          style={{
            backgroundColor: lit ? stage.cssVar : "var(--color-hairline)",
          }}
        />
      </div>
      <div className="mt-0.5 pl-[26px] font-mono text-xs text-muted">{meta}</div>

      {children}
    </motion.button>
  );
}

/* ---------- live card ---------- */

/** Live metadata line per stage, driven by real pipeline output. */
function useStageMeta(id: StageId, fallback: string): string {
  const status = usePipelineStore((s) => s.stageStatus[id]);
  const doc = usePipelineStore((s) => s.document);
  const chunkCount = usePipelineStore((s) => s.chunks.length);
  const size = usePipelineStore((s) => s.config.chunkSize);
  const overlap = usePipelineStore((s) => s.config.chunkOverlap);
  const embeddings = usePipelineStore((s) => s.embeddings);
  const embedProgress = usePipelineStore((s) => s.embedProgress);
  const method = usePipelineStore((s) => s.config.retrievalMethod);
  const topK = usePipelineStore((s) => s.config.topK);
  const retrievedCount = usePipelineStore((s) => s.retrieved.length);

  if (status === "idle") return fallback;

  if (id === "extraction") {
    if (status === "running") return "extracting…";
    return doc ? `${doc.charCount.toLocaleString()} chars · ${doc.pageCount}p` : fallback;
  }
  if (id === "chunking") {
    if (status === "running") return "chunking…";
    return `${chunkCount} chunks · ${size}/${overlap}`;
  }
  if (id === "embedding") {
    if (status === "error") return "embedding failed";
    if (status === "running") {
      if (embedProgress.phase === "model")
        return `model ${Math.round(embedProgress.fraction * 100)}%`;
      return `embedding ${Math.round(embedProgress.fraction * 100)}%`;
    }
    return embeddings
      ? `${embeddings.dims}d · ${embeddings.count} vec`
      : fallback;
  }
  if (id === "retrieval") {
    if (status === "error") return "retrieval failed";
    if (status === "running") return "ranking…";
    return retrievedCount > 0 ? `${method} · top ${retrievedCount}` : `${method} · k=${topK}`;
  }
  return fallback;
}

/** Extra meta for the run-driven stages (augmentation, generation). */
function useRunStageMeta(id: StageId, fallback: string): string | null {
  const status = usePipelineStore((s) => s.stageStatus[id]);
  const runPhase = usePipelineStore((s) => s.runPhase);
  const layerCount = usePipelineStore((s) => s.promptLayers.length);
  const promptTok = usePipelineStore((s) =>
    s.promptLayers.reduce((sum, l) => sum + l.tokens, 0),
  );
  const latency = usePipelineStore((s) => s.answer.latencyMs);

  if (id === "augmentation") {
    if (status === "idle") return fallback;
    if (status === "running") return "assembling prompt…";
    return `${layerCount} layers · ~${promptTok} tok`;
  }
  if (id === "generation") {
    if (status === "error") return "failed";
    if (status === "running")
      return runPhase === "grounding" ? "scoring grounding…" : "streaming…";
    if (status === "done" && latency !== null)
      return `${GENERATION_MODEL_SHORT} · ${(latency / 1000).toFixed(1)}s`;
    return fallback;
  }
  return null;
}

function StageCard({
  stage,
  index,
  interactive,
}: {
  stage: StageDef;
  index: number;
  interactive: boolean;
}) {
  const status = usePipelineStore((s) => s.stageStatus[stage.id]);
  const activeStage = usePipelineStore((s) => s.activeStage);
  const setActiveStage = usePipelineStore((s) => s.setActiveStage);
  const runPhase = usePipelineStore((s) => s.runPhase);
  const topResult = usePipelineStore((s) => s.retrieved[0] ?? null);
  const method = usePipelineStore((s) => s.config.retrievalMethod);
  const baseMeta = useStageMeta(stage.id, stage.dormantMeta);
  const runMeta = useRunStageMeta(stage.id, stage.dormantMeta);
  const meta = runMeta ?? baseMeta;

  // During the run, the top chunk's tag perches here before flying into
  // the prompt X-ray (shared layoutId).
  const showRunChip =
    stage.id === "retrieval" && runPhase === "retrieved" && topResult !== null;

  return (
    <StageCardFrame
      stage={stage}
      index={index}
      status={status}
      meta={meta}
      selected={interactive && activeStage === stage.id}
      disabled={!interactive}
      onClick={() => setActiveStage(stage.id)}
    >
      {showRunChip && topResult && (
        <motion.span
          layoutId={RUN_CHIP_LAYOUT_ID}
          transition={layoutTransition}
          className="absolute right-2.5 top-2 rounded-sm border px-1.5 py-px font-mono text-2xs"
          style={{
            color: "var(--color-stage-retrieval)",
            borderColor:
              "color-mix(in srgb, var(--color-stage-retrieval) 45%, var(--color-hairline))",
            backgroundColor: "var(--color-card)",
          }}
        >
          {topResult.chunkId} · {formatScore(topResult.score, method)}
        </motion.span>
      )}
    </StageCardFrame>
  );
}

/* ---------- replay card ---------- */

/** Recorded metadata line per stage — the rail speaking in past tense. */
function replayMeta(record: RunRecord, id: StageId): string {
  const cfg = record.config;
  switch (id) {
    case "extraction":
      return `${record.docChars.toLocaleString()} chars · ${record.docPages}p`;
    case "chunking":
      return `${record.chunkCount} chunks · ${cfg.chunkSize}/${cfg.chunkOverlap}`;
    case "embedding":
      return record.embedDims !== null
        ? `${record.embedDims}d · ${record.chunkCount} vec`
        : "no vectors";
    case "retrieval":
      return record.retrieved.length > 0
        ? `${cfg.retrievalMethod} · top ${record.retrieved.length}`
        : `${cfg.retrievalMethod} · nothing retrieved`;
    case "augmentation": {
      const tokens = record.promptLayers.reduce((sum, l) => sum + l.tokens, 0);
      return record.promptLayers.length > 0
        ? `${record.promptLayers.length} layers · ~${tokens} tok`
        : "no prompt assembled";
    }
    case "generation":
      if (record.status === "error") return "failed";
      return record.generationLatencyMs !== null
        ? `${GENERATION_MODEL_SHORT} · ${(record.generationLatencyMs / 1000).toFixed(1)}s`
        : GENERATION_MODEL_SHORT;
  }
}

function ReplayStageCard({
  stage,
  index,
  record,
}: {
  stage: StageDef;
  index: number;
  record: RunRecord;
}) {
  const step = usePipelineStore((s) => s.replay.step);
  const scrubReplay = usePipelineStore((s) => s.scrubReplay);

  const status: StageStatus =
    index < step ? "done" : index === step ? "running" : "idle";

  return (
    <StageCardFrame
      stage={stage}
      index={index}
      status={status}
      meta={index <= step ? replayMeta(record, stage.id) : stage.dormantMeta}
      selected={index === step}
      disabled={false}
      onClick={() => scrubReplay(index)}
    />
  );
}
