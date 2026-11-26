"use client";

import { motion } from "framer-motion";
import { fadeRise, stagger } from "@/lib/motion";
import { usePipelineStore } from "@/lib/store";

interface Stat {
  label: string;
  value: string | null;
  unit?: string;
}

/** Horizontal strip of stat cards under the top bar — large mono numerals. */
export function MetricStrip() {
  const chunkCount = usePipelineStore((s) => s.chunks.length);
  const chunkTokens = usePipelineStore((s) =>
    s.chunks.reduce((sum, c) => sum + c.tokens, 0),
  );
  const dims = usePipelineStore((s) => s.embeddings?.dims ?? null);
  const topScore = usePipelineStore((s) => s.retrieved[0]?.score ?? null);
  const method = usePipelineStore((s) => s.config.retrievalMethod);
  const retrievalLatency = usePipelineStore((s) => s.retrievalLatencyMs);
  const generationLatency = usePipelineStore((s) => s.answer.latencyMs);
  // Generation dominates once it exists — that's the number people feel.
  const latency = generationLatency ?? retrievalLatency;

  const stats: Stat[] = [
    { label: "Chunks", value: chunkCount ? String(chunkCount) : null },
    { label: "Embedding dims", value: dims ? String(dims) : null, unit: "d" },
    {
      label: "Tokens",
      value: chunkTokens ? chunkTokens.toLocaleString() : null,
      unit: "tok",
    },
    {
      label: "Latency",
      value: latency !== null ? String(Math.round(latency)) : null,
      unit: "ms",
    },
    {
      label: "Top score",
      value:
        topScore !== null
          ? method === "cosine"
            ? topScore.toFixed(3)
            : topScore.toFixed(2)
          : null,
      unit: method === "cosine" ? "cos" : "bm25",
    },
  ];

  return (
    <motion.div
      variants={stagger(0.1, 0.04)}
      initial="hidden"
      animate="show"
      className="grid shrink-0 grid-cols-5 divide-x divide-hairline border-b border-hairline bg-panel"
    >
      {stats.map((stat) => (
        <motion.div key={stat.label} variants={fadeRise} className="px-4 py-3">
          <div className="text-xs text-muted">{stat.label}</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span
              className={`font-mono text-xl tabular-nums ${
                stat.value ? "text-fg" : "text-muted/50"
              }`}
            >
              {stat.value ?? "—"}
            </span>
            {stat.unit && (
              <span className="font-mono text-xs text-muted/60">
                {stat.unit}
              </span>
            )}
          </div>
        </motion.div>
      ))}
    </motion.div>
  );
}
