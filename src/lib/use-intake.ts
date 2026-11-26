"use client";

import { useCallback } from "react";
import { usePipelineStore } from "./store";
import {
  extractPdf,
  extractTxt,
  fileKind,
  toLoadedDocument,
} from "./extract";
import { buildSampleDocument } from "./sample-document";

/**
 * Bridges file input (drop or picker) to the store: validates, parses with
 * a progress signal, and loads the resulting document. Reused by the
 * inspector dropzone and the global drop overlay so there is one code path.
 */
export function useIntake() {
  const loadDocument = usePipelineStore((s) => s.loadDocument);
  const setIntake = usePipelineStore((s) => s.setIntake);

  const loadFile = useCallback(
    async (file: File) => {
      const kind = fileKind(file);
      if (!kind) {
        setIntake({
          state: "error",
          progress: 0,
          fileName: file.name,
          error: "Unsupported file — upload a PDF or TXT.",
        });
        return;
      }

      setIntake({ state: "parsing", progress: 0, fileName: file.name, error: undefined });
      try {
        const extraction =
          kind === "pdf"
            ? await extractPdf(file, (p) => setIntake({ progress: p }))
            : await extractTxt(file);

        if (extraction.text.trim().length === 0) {
          setIntake({
            state: "error",
            progress: 0,
            fileName: file.name,
            error: "No text found — the file may be scanned or empty.",
          });
          return;
        }

        loadDocument(toLoadedDocument(file, kind, extraction));
      } catch (err) {
        setIntake({
          state: "error",
          progress: 0,
          fileName: file.name,
          error: err instanceof Error ? err.message : "Could not read the file.",
        });
      }
    },
    [loadDocument, setIntake],
  );

  const loadSample = useCallback(() => {
    loadDocument(buildSampleDocument());
  }, [loadDocument]);

  return { loadFile, loadSample };
}
