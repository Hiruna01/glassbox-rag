"use client";

import { motion } from "framer-motion";
import { fade } from "@/lib/motion";
import { usePipelineStore } from "@/lib/store";
import { IconRail } from "./icon-rail";
import { TopBar } from "./top-bar";
import { MetricStrip } from "./metric-strip";
import { ChatZone } from "@/components/zones/chat-zone";
import { PipelineRail } from "@/components/zones/pipeline-rail";
import { InspectorZone } from "@/components/zones/inspector-zone";
import { CompareZone } from "@/components/zones/compare-zone";
import { LogZone } from "@/components/zones/log-zone";
import { PipelineEngine } from "@/components/pipeline/pipeline-engine";
import { DropOverlay } from "@/components/intake/drop-overlay";

/**
 * The workspace shell:
 * top bar + metric strip over [icon rail | active view]. The chat view is
 * the classic three zones; Compare and Log swap in their own surfaces.
 * The engine stays mounted across views, so the pipeline never stops.
 */
export function Workspace() {
  const view = usePipelineStore((s) => s.view);

  return (
    <motion.div
      variants={fade}
      initial="hidden"
      animate="show"
      className="flex h-full flex-col"
    >
      <PipelineEngine />
      <DropOverlay />
      <TopBar />
      <MetricStrip />
      <div className="flex min-h-0 flex-1">
        <IconRail />
        <motion.div
          key={view}
          variants={fade}
          initial="hidden"
          animate="show"
          className="flex min-w-0 flex-1"
        >
          {view === "chat" ? (
            <>
              <ChatZone />
              <div aria-hidden className="w-px shrink-0 bg-hairline" />
              <PipelineRail />
              <div aria-hidden className="w-px shrink-0 bg-hairline" />
              <InspectorZone />
            </>
          ) : view === "compare" ? (
            <CompareZone />
          ) : (
            <LogZone />
          )}
        </motion.div>
      </div>
    </motion.div>
  );
}
