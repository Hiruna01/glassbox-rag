"use client";

import { motion } from "framer-motion";
import { fadeRise } from "@/lib/motion";
import { InspectIcon } from "@/components/ui/icons";
import { usePipelineStore } from "@/lib/store";
import { STAGES } from "@/lib/stages";
import { UploadDropzone } from "@/components/intake/upload-dropzone";
import { ExtractionView } from "./inspector/extraction-view";
import { ChunkingView } from "./inspector/chunking-view";
import { EmbeddingView } from "./inspector/embedding-view";
import { RetrievalView } from "./inspector/retrieval-view";
import { AugmentationView } from "./inspector/augmentation-view";

/** Zone C — the inspector. Its contents follow the selected pipeline stage. */
export function InspectorZone() {
  const doc = usePipelineStore((s) => s.document);
  const activeStage = usePipelineStore((s) => s.activeStage);

  return (
    <section
      aria-label="Inspector"
      className="flex min-w-0 basis-[38%] flex-col bg-canvas"
    >
      <header className="flex h-10 shrink-0 items-center justify-between border-b border-hairline px-4">
        <h2 className="text-sm font-medium text-fg">Inspector</h2>
        <span className="font-mono text-xs text-muted/70">
          {doc ? doc.name : "—"}
        </span>
      </header>

      <div className="min-h-0 flex-1">
        {!doc ? (
          <div className="flex h-full items-center justify-center">
            <UploadDropzone />
          </div>
        ) : activeStage === "chunking" ? (
          <ChunkingView doc={doc} />
        ) : activeStage === "extraction" ? (
          <ExtractionView doc={doc} />
        ) : activeStage === "embedding" ? (
          <EmbeddingView />
        ) : activeStage === "retrieval" ? (
          <RetrievalView />
        ) : activeStage === "augmentation" ? (
          <AugmentationView />
        ) : (
          <StagePlaceholder stage={activeStage} />
        )}
      </div>
    </section>
  );
}

/** Stages beyond chunking aren't wired yet — a quiet, honest placeholder. */
function StagePlaceholder({ stage }: { stage: string | null }) {
  const def = STAGES.find((s) => s.id === stage);
  return (
    <div className="flex h-full items-center justify-center px-8">
      <motion.div
        variants={fadeRise}
        initial="hidden"
        animate="show"
        className="max-w-xs text-center"
      >
        <div className="mx-auto flex size-10 items-center justify-center rounded-md border border-hairline bg-card text-muted">
          <InspectIcon />
        </div>
        <p className="mt-3.5 text-base text-fg">
          {stage === "generation" ? "Generation lives in the chat" : "Nothing to inspect"}
        </p>
        <p className="mt-1.5 text-sm text-muted">
          {stage === "generation"
            ? "The answer streams into Zone A with grounding colours — hover a sentence there to trace its evidence."
            : `${def ? def.name : "This stage"} has no data yet — run a query to light it up.`}
        </p>
      </motion.div>
    </div>
  );
}
