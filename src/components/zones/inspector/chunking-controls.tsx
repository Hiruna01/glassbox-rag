"use client";

import { usePipelineStore, type ChunkStrategy } from "@/lib/store";

const STRATEGIES: { id: ChunkStrategy; label: string }[] = [
  { id: "recursive", label: "Recursive" },
  { id: "fixed", label: "Fixed" },
];

const SIZE = { min: 128, max: 2048, step: 64 };
const OVERLAP = { min: 0, max: 512, step: 16 };

/** Minimal chunking parameter surface (the full playground comes later). */
export function ChunkingControls() {
  const strategy = usePipelineStore((s) => s.config.chunkStrategy);
  const chunkSize = usePipelineStore((s) => s.config.chunkSize);
  const chunkOverlap = usePipelineStore((s) => s.config.chunkOverlap);
  const updateConfig = usePipelineStore((s) => s.updateConfig);

  const setSize = (next: number) => {
    const size = clamp(next, SIZE.min, SIZE.max);
    // Overlap can never reach the chunk size.
    updateConfig({ chunkSize: size, chunkOverlap: Math.min(chunkOverlap, size - SIZE.step) });
  };
  const setOverlap = (next: number) =>
    updateConfig({
      chunkOverlap: clamp(next, OVERLAP.min, Math.min(OVERLAP.max, chunkSize - SIZE.step)),
    });

  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 border-b border-hairline px-4 py-2.5">
      {/* Strategy */}
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted">Strategy</span>
        <div className="flex items-center gap-0.5 rounded-md border border-hairline bg-panel p-0.5">
          {STRATEGIES.map((s) => {
            const active = s.id === strategy;
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={active}
                onClick={() => updateConfig({ chunkStrategy: s.id })}
                className={`h-6 rounded px-2.5 text-xs transition-colors duration-150 ${
                  active
                    ? "bg-card text-fg"
                    : "text-muted hover:text-fg"
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>
      </div>

      <Stepper
        label="Size"
        value={chunkSize}
        onStep={(dir) => setSize(chunkSize + dir * SIZE.step)}
        atMin={chunkSize <= SIZE.min}
        atMax={chunkSize >= SIZE.max}
      />
      <Stepper
        label="Overlap"
        value={chunkOverlap}
        onStep={(dir) => setOverlap(chunkOverlap + dir * OVERLAP.step)}
        atMin={chunkOverlap <= OVERLAP.min}
        atMax={chunkOverlap >= Math.min(OVERLAP.max, chunkSize - SIZE.step)}
      />
    </div>
  );
}

export function Stepper({
  label,
  value,
  onStep,
  atMin,
  atMax,
  bare = false,
}: {
  label: string;
  value: number;
  onStep: (dir: 1 | -1) => void;
  atMin: boolean;
  atMax: boolean;
  /** Skip the inline label — for rows that already label the control. */
  bare?: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      {!bare && <span className="text-xs text-muted">{label}</span>}
      <div className="flex items-center rounded-md border border-hairline bg-panel">
        <StepButton label={`decrease ${label}`} disabled={atMin} onClick={() => onStep(-1)}>
          −
        </StepButton>
        <span className="w-11 text-center font-mono text-xs tabular-nums text-fg">
          {value}
        </span>
        <StepButton label={`increase ${label}`} disabled={atMax} onClick={() => onStep(1)}>
          +
        </StepButton>
      </div>
    </div>
  );
}

function StepButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-6 items-center justify-center font-mono text-sm text-muted transition-colors duration-150 enabled:hover:text-fg disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
