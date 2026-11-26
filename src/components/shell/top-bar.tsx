"use client";

import { useEffect } from "react";
import { PillTabs } from "@/components/ui/pill-tabs";
import { PlayIcon } from "@/components/ui/icons";
import { usePipelineStore, type WorkspaceView } from "@/lib/store";

const VIEW_TABS = ["Chat", "Compare", "Log"] as const;
const TAB_TO_VIEW: Record<string, WorkspaceView> = {
  Chat: "chat",
  Compare: "compare",
  Log: "log",
};
const VIEW_TO_TAB: Record<WorkspaceView, string> = {
  chat: "Chat",
  compare: "Compare",
  log: "Log",
};

/** Mono config pill — a value that IS data, so it reads in mono. */
function ConfigChip({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex h-6 items-center gap-1.5 rounded-full border border-hairline bg-panel px-2.5 font-mono text-xs">
      <span className="text-muted">{label}</span>
      <span className="text-fg">{value}</span>
    </span>
  );
}

export function TopBar() {
  const config = usePipelineStore((s) => s.config);
  const document = usePipelineStore((s) => s.document);
  const query = usePipelineStore((s) => s.query);
  const runPhase = usePipelineStore((s) => s.runPhase);
  const startRun = usePipelineStore((s) => s.startRun);
  const view = usePipelineStore((s) => s.view);
  const setView = usePipelineStore((s) => s.setView);

  const running =
    runPhase !== "idle" && runPhase !== "done" && runPhase !== "error";
  const canRun = Boolean(document && query.trim()) && !running;

  function rerun() {
    const q = usePipelineStore.getState().query.trim();
    if (q) startRun(q);
  }

  // ⌘⏎ / Ctrl+⏎ — re-run the current query from anywhere.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        rerun();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <header className="relative flex h-12 shrink-0 items-center gap-4 border-b border-hairline bg-panel px-4">
      {/* Wordmark */}
      <div className="flex items-baseline text-sm font-medium tracking-tight">
        <span className="text-fg">glassbox</span>
        <span className="text-muted">·rag</span>
      </div>

      <span aria-hidden className="h-4 w-px bg-hairline" />

      {/* Config chips */}
      <div className="flex items-center gap-1.5">
        <ConfigChip
          label="chunk"
          value={`${config.chunkSize}/${config.chunkOverlap}`}
        />
        <ConfigChip label="rank" value={config.retrievalMethod} />
        <ConfigChip label="k" value={String(config.topK)} />
        <ConfigChip label="temp" value={config.temperature.toFixed(1)} />
      </div>

      {/* View tabs — dead centre, like a transport control */}
      <div className="absolute left-1/2 -translate-x-1/2 max-lg:hidden">
        <PillTabs
          tabs={VIEW_TABS}
          value={VIEW_TO_TAB[view]}
          onChange={(tab) => setView(TAB_TO_VIEW[tab] ?? "chat")}
        />
      </div>

      {/* Right cluster */}
      <div className="ml-auto flex items-center gap-3">
        <span className="text-xs text-muted">
          {document ? document.name : "No document"}
        </span>
        <button
          type="button"
          disabled={!canRun}
          onClick={rerun}
          className="flex h-7 items-center gap-1.5 rounded-md bg-white pl-2.5 pr-2 text-sm font-medium text-canvas transition-opacity duration-150 enabled:hover:opacity-90 disabled:opacity-50"
        >
          <PlayIcon width={11} height={11} strokeWidth={1.75} />
          {running ? "Running…" : "Run"}
          <kbd className="ml-0.5 font-mono text-2xs text-canvas/55">⌘⏎</kbd>
        </button>
      </div>
    </header>
  );
}
