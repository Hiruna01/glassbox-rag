"use client";

import { motion } from "framer-motion";
import { fadeRise, layoutTransition, stagger } from "@/lib/motion";
import type { PromptLayer } from "@/lib/store";
import { usePipelineStore } from "@/lib/store";
import { promptTokens } from "@/lib/augmentation";
import { formatScore } from "@/lib/retrieval";
import { InspectorSubheader } from "./extraction-view";

const CORAL = "var(--color-stage-augmentation)";
const BLUE = "var(--color-stage-retrieval)";

/** Shared with the retrieval rail card — the top chunk's tag flies from
 *  there into the first context layer here. */
export const RUN_CHIP_LAYOUT_ID = "run-top-chunk-chip";

/**
 * Zone C for the augmentation stage: the prompt X-ray. The assembled prompt
 * as labelled, stacked layers — making it plain that the model just receives
 * pasted text.
 */
export function AugmentationView() {
  const layers = usePipelineStore((s) => s.promptLayers);
  const method = usePipelineStore((s) => s.config.retrievalMethod);
  const runPhase = usePipelineStore((s) => s.runPhase);
  const total = promptTokens(layers);

  return (
    <div className="flex h-full flex-col">
      <InspectorSubheader
        stageColor={CORAL}
        title="Augmentation"
        meta={layers.length > 0 ? `${layers.length} layers · ~${total} tok` : "prompt x-ray"}
      />

      {layers.length === 0 ? (
        <div className="flex flex-1 items-center justify-center px-8">
          <div className="max-w-xs text-center">
            <p className="text-base text-fg">No prompt assembled yet</p>
            <p className="mt-1.5 text-sm text-muted">
              Ask a question and the exact prompt — instructions, pasted
              chunks, your words — appears here, layer by layer.
            </p>
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {/* Context budget */}
          <div className="mb-4">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-muted">context budget</span>
              <span className="font-mono text-xs text-fg">~{total} tok</span>
            </div>
            <div className="mt-1.5 flex h-1 w-full gap-px overflow-hidden rounded-full">
              {layers.map((layer, i) => (
                <motion.div
                  key={i}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.4, delay: i * 0.06 }}
                  className="h-full origin-left"
                  style={{
                    flexGrow: layer.tokens,
                    backgroundColor:
                      layer.kind === "context"
                        ? BLUE
                        : "var(--color-hairline)",
                    opacity: layer.kind === "context" ? 0.7 : 1,
                  }}
                />
              ))}
            </div>
          </div>

          {/* The layers */}
          <motion.ol
            variants={stagger(0.04, 0.07)}
            initial="hidden"
            animate="show"
          >
            {layers.map((layer, i) => (
              <motion.li key={`${layer.kind}-${layer.chunkId ?? i}`} variants={fadeRise}>
                {i > 0 && (
                  <div aria-hidden className="mx-auto h-2.5 w-px bg-hairline" />
                )}
                <LayerBlock
                  layer={layer}
                  method={method}
                  // The first context block is where the travelling chip lands.
                  hostsRunChip={
                    layer.kind === "context" &&
                    layer.score !== undefined &&
                    layers.find((l) => l.kind === "context") === layer &&
                    runPhase !== "retrieved"
                  }
                />
              </motion.li>
            ))}
          </motion.ol>

          <p className="mt-4 text-2xs leading-4 text-muted/60">
            This is the entire input. The model sees no document, no index, no
            memory — only these pasted characters.
          </p>
        </div>
      )}
    </div>
  );
}

function LayerBlock({
  layer,
  method,
  hostsRunChip,
}: {
  layer: PromptLayer;
  method: "cosine" | "bm25";
  hostsRunChip: boolean;
}) {
  const isContext = layer.kind === "context";

  return (
    <div className="overflow-hidden rounded-md border border-hairline bg-card">
      {/* Layer header */}
      <div className="flex items-center gap-2 border-b border-hairline bg-panel px-3 py-1.5">
        <span
          aria-hidden
          className="size-1.5 rounded-full"
          style={{
            backgroundColor: isContext ? BLUE : CORAL,
            opacity: isContext ? 0.9 : 0.7,
          }}
        />
        <span className="text-xs text-muted">{layer.label}</span>

        {isContext && layer.chunkId && (
          hostsRunChip ? (
            <motion.span
              layoutId={RUN_CHIP_LAYOUT_ID}
              transition={layoutTransition}
              className="rounded-sm border px-1.5 py-px font-mono text-2xs"
              style={{
                color: BLUE,
                borderColor:
                  "color-mix(in srgb, var(--color-stage-retrieval) 45%, var(--color-hairline))",
                backgroundColor: "var(--color-card)",
              }}
            >
              {layer.chunkId}
              {layer.score !== undefined &&
                ` · ${formatScore(layer.score, method)}`}
            </motion.span>
          ) : (
            <span
              className="rounded-sm border border-hairline px-1.5 py-px font-mono text-2xs"
              style={{ color: BLUE }}
            >
              {layer.chunkId}
              {layer.score !== undefined &&
                ` · ${formatScore(layer.score, method)}`}
            </span>
          )
        )}

        <span className="ml-auto font-mono text-2xs tabular-nums text-muted">
          ~{layer.tokens} tok
        </span>
      </div>

      {/* Layer body — the literal text */}
      <pre className="whitespace-pre-wrap break-words px-3 py-2.5 font-mono text-xs leading-relaxed text-fg/85">
        {layer.text}
      </pre>
    </div>
  );
}
