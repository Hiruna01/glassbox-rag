import type { LoadedDocument, PageSpan } from "./store";

/**
 * Client-side document extraction. PDFs go through pdf.js (dynamically
 * imported so the worker never touches the server bundle); plain text is
 * read natively. Both produce a flattened text string plus page extents.
 */

export interface Extraction {
  text: string;
  pages: PageSpan[];
  pageCount: number;
}

/** Inserted between pages in the flattened text (outside any page span). */
const PAGE_SEPARATOR = "\n\n";

export type ProgressFn = (fraction: number) => void;

export function fileKind(file: File): "pdf" | "txt" | null {
  const name = file.name.toLowerCase();
  if (file.type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (file.type.startsWith("text/") || name.endsWith(".txt")) return "txt";
  return null;
}

/** Read a .txt file natively. Single unpaginated body → no page markers. */
export async function extractTxt(file: File): Promise<Extraction> {
  const raw = await file.text();
  const text = raw.replace(/\r\n/g, "\n");
  return { text, pages: [], pageCount: 1 };
}

/** Extract a PDF page-by-page, preserving line breaks and page offsets. */
export async function extractPdf(
  file: File,
  onProgress?: ProgressFn,
): Promise<Extraction> {
  const pdfjs = await import("pdfjs-dist");
  // Served from /public, copied there by scripts/copy-pdf-worker.mjs.
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const data = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data }).promise;

  const pages: PageSpan[] = [];
  let text = "";

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();

    let pageText = "";
    for (const item of content.items) {
      if (!("str" in item)) continue;
      pageText += item.str;
      if (item.hasEOL) pageText += "\n";
    }
    pageText = pageText.replace(/[ \t]+\n/g, "\n").trimEnd();

    const charStart = text.length;
    text += pageText;
    pages.push({ page: pageNumber, charStart, charEnd: text.length });

    if (pageNumber < pdf.numPages) text += PAGE_SEPARATOR;
    onProgress?.(pageNumber / pdf.numPages);
  }

  return { text, pages, pageCount: pdf.numPages };
}

/** Assemble a store-ready document from a raw extraction. */
export function toLoadedDocument(
  file: { name: string; size: number },
  kind: "pdf" | "txt",
  extraction: Extraction,
): LoadedDocument {
  return {
    id: `doc-${Date.now().toString(36)}`,
    name: file.name,
    kind,
    bytes: file.size,
    text: extraction.text,
    charCount: extraction.text.length,
    pages: extraction.pages,
    pageCount: extraction.pageCount,
  };
}
