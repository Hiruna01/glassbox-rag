"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { layoutTransition } from "@/lib/motion";

/**
 * Pill tab group. The active pill is a shared-layout element, so it
 * glides between tabs — the reusable "shared-layout expand" primitive.
 * Pass `value` to control it from outside; otherwise it self-manages.
 */
export function PillTabs({
  tabs,
  initial,
  value,
  onChange,
}: {
  tabs: readonly string[];
  initial?: string;
  value?: string;
  onChange?: (tab: string) => void;
}) {
  const [internal, setInternal] = useState(initial ?? tabs[0]);
  const active = value ?? internal;
  const setActive = setInternal;

  return (
    <div
      role="tablist"
      className="flex items-center gap-0.5 rounded-full border border-hairline bg-panel p-0.5"
    >
      {tabs.map((tab) => {
        const isActive = tab === active;
        return (
          <button
            key={tab}
            role="tab"
            aria-selected={isActive}
            onClick={() => {
              setActive(tab);
              onChange?.(tab);
            }}
            className={`relative h-6 rounded-full px-3 text-xs transition-colors duration-150 ${
              isActive ? "text-fg" : "text-muted hover:text-fg"
            }`}
          >
            {isActive && (
              <motion.span
                layoutId="pill-tabs-active"
                transition={layoutTransition}
                className="absolute inset-0 rounded-full border border-hairline bg-card"
              />
            )}
            <span className="relative">{tab}</span>
          </button>
        );
      })}
    </div>
  );
}
