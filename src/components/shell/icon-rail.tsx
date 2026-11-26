"use client";

import {
  CompareIcon,
  DocsIcon,
  LogIcon,
  PipelineIcon,
  SettingsIcon,
} from "@/components/ui/icons";
import { usePipelineStore } from "@/lib/store";

/** Slim far-left navigation rail — icon-only, settings pinned to the foot. */
export function IconRail() {
  const view = usePipelineStore((s) => s.view);
  const activeStage = usePipelineStore((s) => s.activeStage);
  const setView = usePipelineStore((s) => s.setView);
  const setActiveStage = usePipelineStore((s) => s.setActiveStage);
  const document = usePipelineStore((s) => s.document);

  const items = [
    {
      id: "pipeline",
      label: "Pipeline",
      Icon: PipelineIcon,
      active: view === "chat" && activeStage !== "extraction",
      onClick: () => setView("chat"),
    },
    {
      id: "compare",
      label: "Compare",
      Icon: CompareIcon,
      active: view === "compare",
      onClick: () => setView("compare"),
    },
    {
      id: "log",
      label: "Log",
      Icon: LogIcon,
      active: view === "log",
      onClick: () => setView("log"),
    },
    {
      id: "docs",
      label: "Source document",
      Icon: DocsIcon,
      active: view === "chat" && activeStage === "extraction",
      onClick: () => {
        setView("chat");
        if (document) setActiveStage("extraction");
      },
    },
  ];

  return (
    <nav
      aria-label="Primary"
      className="flex w-12 shrink-0 flex-col items-center border-r border-hairline bg-panel py-2.5"
    >
      <div className="flex flex-col items-center gap-1">
        {items.map(({ id, label, Icon, active, onClick }) => (
          <RailButton key={id} label={label} active={active} onClick={onClick}>
            <Icon />
          </RailButton>
        ))}
      </div>
      <div className="mt-auto">
        <RailButton label="Settings" active={false} onClick={() => {}}>
          <SettingsIcon />
        </RailButton>
      </div>
    </nav>
  );
}

function RailButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={`relative flex size-8 items-center justify-center rounded-md transition-colors duration-150 ${
        active
          ? "border border-hairline bg-card text-fg"
          : "text-muted hover:bg-card hover:text-fg"
      }`}
    >
      {children}
    </button>
  );
}
