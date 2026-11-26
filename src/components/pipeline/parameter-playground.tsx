"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { EASE } from "@/lib/motion";
import { usePipelineStore, type ChunkStrategy, type RetrievalMethod } from "@/lib/store";
import { GENERATION_MODEL_SHORT } from "@/lib/generation-config";
import { Segmented } from "@/components/ui/segmented";
import { Stepper } from "@/components/zones/inspector/chunking-controls";
import { ChevronIcon, PlayIcon } from "@/components/ui/icons";

const SIZE = { min: 128, max: 2048, step: 64 };
const OVERLAP = { min: 0, max: 512, step: 16 };

const STRATEGIES: { id: ChunkStrategy; label: string }[] = [
  { id: "recursive", label: "Recursive" },
  { id: "fixed", label: "Fixed" },
];
const METHODS: { id: RetrievalMethod; label: string }[] = [
  { id: "cosine", label: "Cosine" },
  { id: "bm25", label: "BM25" },
];

/**
 * The parameter playground — a collapsible drawer at the head of the
 * pipeline rail exposing every pipeline knob in one place. Chunk changes
 * re-run chunking/embedding live via the engine; Run re-fires the whole
 * query so the rail re-animates end to end.
 */
export function ParameterPlayground() {
  const [open, setOpen] = useState(false);
  const config = usePipelineStore((s) => s.config);
  const updateConfig = usePipelineStore((s) => s.updateConfig);
  const query = usePipelineStore((s) => s.query);
  const document = usePipelineStore((s) => s.document);
  const runPhase = usePipelineStore((s) => s.runPhase);
  const startRun = usePipelineStore((s) => s.startRun);

  const running =
    runPhase !== "idle" && runPhase !== "done" && runPhase !== "error";
  const canRun = Boolean(document && query.trim()) && !running;

  const setSize = (next: number) => {
    const chunkSize = clamp(next, SIZE.min, SIZE.max);
    updateConfig({
      chunkSize,
      chunkOverlap: Math.min(config.chunkOverlap, chunkSize - SIZE.step),
    });
  };
  const setOverlap = (next: number) =>
    updateConfig({
      chunkOverlap: clamp(
        next,
        OVERLAP.min,
        Math.min(OVERLAP.max, config.chunkSize - SIZE.step),
      ),
    });
  const setTemperature = (dir: 1 | -1) =>
    updateConfig({
      temperature: clamp(
        Math.round((config.temperature + dir * 0.1) * 10) / 10,
        0,
        1,
      ),
    });

  return (
    <div className="mb-3 overflow-hidden rounded-md border border-hairline bg-card">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-2.5 text-left transition-colors duration-150 hover:bg-card-hover"
      >
        <span className="text-sm text-fg">Parameters</span>
        <span className="ml-auto font-mono text-2xs text-muted">
          {config.chunkSize}/{config.chunkOverlap} · {config.retrievalMethod} ·
          k{config.topK} · t{config.temperature.toFixed(1)}
        </span>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.24, ease: EASE }}
          className="text-muted"
        >
          <ChevronIcon width={12} height={12} />
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: EASE }}
            className="overflow-hidden"
          >
            <div className="space-y-3 border-t border-hairline px-3 py-3">
              <PlaygroundRow label="Strategy">
                <Segmented
                  options={STRATEGIES}
                  value={config.chunkStrategy}
                  onChange={(chunkStrategy) => updateConfig({ chunkStrategy })}
                />
              </PlaygroundRow>
              <PlaygroundRow label="Size">
                <Stepper
                  label="Size"
                  value={config.chunkSize}
                  onStep={(dir) => setSize(config.chunkSize + dir * SIZE.step)}
                  atMin={config.chunkSize <= SIZE.min}
                  atMax={config.chunkSize >= SIZE.max}
                  bare
                />
              </PlaygroundRow>
              <PlaygroundRow label="Overlap">
                <Stepper
                  label="Overlap"
                  value={config.chunkOverlap}
                  onStep={(dir) =>
                    setOverlap(config.chunkOverlap + dir * OVERLAP.step)
                  }
                  atMin={config.chunkOverlap <= OVERLAP.min}
                  atMax={
                    config.chunkOverlap >=
                    Math.min(OVERLAP.max, config.chunkSize - SIZE.step)
                  }
                  bare
                />
              </PlaygroundRow>

              <div aria-hidden className="h-px bg-hairline" />

              <PlaygroundRow label="Method">
                <Segmented
                  options={METHODS}
                  value={config.retrievalMethod}
                  onChange={(retrievalMethod) =>
                    updateConfig({ retrievalMethod })
                  }
                />
              </PlaygroundRow>
              <PlaygroundRow label="Top k">
                <Stepper
                  label="Top k"
                  value={config.topK}
                  onStep={(dir) =>
                    updateConfig({
                      topK: clamp(config.topK + dir, 1, 8),
                    })
                  }
                  atMin={config.topK <= 1}
                  atMax={config.topK >= 8}
                  bare
                />
              </PlaygroundRow>

              <div aria-hidden className="h-px bg-hairline" />

              <PlaygroundRow label="Model">
                <span className="font-mono text-xs text-fg">
                  {GENERATION_MODEL_SHORT}
                </span>
              </PlaygroundRow>
              <PlaygroundRow label="Temperature">
                <Stepper
                  label="Temperature"
                  value={config.temperature}
                  onStep={setTemperature}
                  atMin={config.temperature <= 0}
                  atMax={config.temperature >= 1}
                  bare
                />
              </PlaygroundRow>

              <button
                type="button"
                disabled={!canRun}
                onClick={() => startRun(query.trim())}
                className="flex h-7 w-full items-center justify-center gap-1.5 rounded-md border border-hairline bg-panel text-xs text-fg transition-colors duration-150 enabled:hover:bg-card-hover disabled:opacity-50"
              >
                <PlayIcon width={10} height={10} />
                {running
                  ? "Running…"
                  : query.trim()
                    ? "Run with these settings"
                    : "Ask a question first"}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function PlaygroundRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-muted">{label}</span>
      {children}
    </div>
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
