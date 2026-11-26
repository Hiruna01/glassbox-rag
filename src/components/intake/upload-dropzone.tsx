"use client";

import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { fadeRise, stagger } from "@/lib/motion";
import { DocsIcon } from "@/components/ui/icons";
import { useIntake } from "@/lib/use-intake";
import { usePipelineStore } from "@/lib/store";

/** The primary intake surface shown in Zone C while no document is loaded. */
export function UploadDropzone() {
  const { loadFile, loadSample } = useIntake();
  const intake = usePipelineStore((s) => s.intake);
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const parsing = intake.state === "parsing";

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) loadFile(file);
  }

  return (
    <motion.div
      variants={stagger(0.08, 0.06)}
      initial="hidden"
      animate="show"
      className="mx-auto flex w-full max-w-sm flex-col items-center px-8"
    >
      <motion.button
        type="button"
        variants={fadeRise}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        aria-label="Upload a PDF or TXT document"
        className={`group flex w-full flex-col items-center rounded-lg border border-dashed px-6 py-10 text-center transition-colors duration-150 ${
          dragging
            ? "border-fg/40 bg-card"
            : "border-hairline bg-card/40 hover:bg-card"
        }`}
      >
        <span className="flex size-10 items-center justify-center rounded-md border border-hairline bg-panel text-muted transition-colors duration-150 group-hover:text-fg">
          <DocsIcon width={18} height={18} />
        </span>
        <span className="mt-3.5 text-base text-fg">
          {parsing ? "Reading document…" : "Drop a document here"}
        </span>
        <span className="mt-1 text-sm text-muted">
          {parsing
            ? intake.fileName
            : "PDF or TXT · or click to browse"}
        </span>

        {parsing && (
          <span className="mt-4 block h-0.5 w-full overflow-hidden rounded-full bg-hairline">
            <motion.span
              className="block h-full rounded-full bg-fg"
              initial={false}
              animate={{ width: `${Math.round(intake.progress * 100) || 8}%` }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            />
          </span>
        )}
      </motion.button>

      {intake.state === "error" && (
        <motion.p
          variants={fadeRise}
          className="mt-3 font-mono text-xs text-verdict-ungrounded"
        >
          {intake.error}
        </motion.p>
      )}

      <motion.div
        variants={fadeRise}
        className="mt-5 flex w-full items-center gap-3 text-2xs text-muted/60"
      >
        <span className="h-px flex-1 bg-hairline" />
        or
        <span className="h-px flex-1 bg-hairline" />
      </motion.div>

      <motion.button
        type="button"
        variants={fadeRise}
        onClick={loadSample}
        disabled={parsing}
        className="mt-5 h-8 w-full rounded-md border border-hairline bg-panel text-sm text-fg transition-colors duration-150 hover:bg-card-hover disabled:opacity-50"
      >
        Load sample document
      </motion.button>

      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.txt,application/pdf,text/plain"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) loadFile(file);
          e.target.value = "";
        }}
      />
    </motion.div>
  );
}
