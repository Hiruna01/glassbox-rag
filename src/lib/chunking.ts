import type { Chunk, LoadedDocument, PipelineConfig } from "./store";

/**
 * Pure chunking logic. Every function here is deterministic and side-effect
 * free — given the same text and options it returns the same char ranges —
 * so it can be unit tested in isolation and reasoned about visually.
 */

export interface ChunkingOptions {
  chunkSize: number;
  chunkOverlap: number;
}

/** A chunk as a pair of character offsets into the source text. */
export interface CharRange {
  charStart: number;
  charEnd: number;
}

/** Rough token estimate — ~4 chars per token, the usual back-of-envelope. */
export function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.round(trimmed.length / 4));
}

/** Clamp options into a sane, non-degenerate range. */
function normalise({ chunkSize, chunkOverlap }: ChunkingOptions): ChunkingOptions {
  const size = Math.max(1, Math.floor(chunkSize));
  const overlap = Math.min(Math.max(0, Math.floor(chunkOverlap)), size - 1);
  return { chunkSize: size, chunkOverlap: overlap };
}

/* ---------- fixed-width splitting ---------- */

/**
 * Fixed character splitting: a hard window of `chunkSize` chars advanced by
 * `chunkSize - chunkOverlap` each step. No respect for word boundaries.
 */
export function fixedCharacterSplit(
  text: string,
  options: ChunkingOptions,
): CharRange[] {
  const { chunkSize, chunkOverlap } = normalise(options);
  const ranges: CharRange[] = [];
  const len = text.length;
  if (len === 0) return ranges;

  const step = Math.max(1, chunkSize - chunkOverlap);
  for (let start = 0; start < len; start += step) {
    const end = Math.min(start + chunkSize, len);
    ranges.push({ charStart: start, charEnd: end });
    if (end >= len) break;
  }
  return ranges;
}

/* ---------- recursive splitting ---------- */

// Tried in order: paragraph, line, sentence, word, character.
const SEPARATORS = ["\n\n", "\n", ". ", " ", ""] as const;

/**
 * Break [start, end) into atomic ranges that each fit within `chunkSize`,
 * preferring the coarsest separator that does the job. Separators stay
 * attached to the preceding atom so the atoms tile the text with no gaps —
 * which keeps character offsets exact.
 */
function atomize(
  text: string,
  start: number,
  end: number,
  sepIndex: number,
  chunkSize: number,
): CharRange[] {
  if (end - start <= chunkSize) return [{ charStart: start, charEnd: end }];

  const sep = SEPARATORS[sepIndex] ?? "";

  // Last resort: chop on the character grid.
  if (sep === "") {
    const out: CharRange[] = [];
    for (let s = start; s < end; s += chunkSize) {
      out.push({ charStart: s, charEnd: Math.min(s + chunkSize, end) });
    }
    return out;
  }

  // Split on this separator, keeping it at the tail of each piece.
  const pieces: CharRange[] = [];
  let s = start;
  let idx = text.indexOf(sep, s);
  while (idx !== -1 && idx < end) {
    const pieceEnd = Math.min(idx + sep.length, end);
    pieces.push({ charStart: s, charEnd: pieceEnd });
    s = pieceEnd;
    idx = text.indexOf(sep, s);
  }
  if (s < end) pieces.push({ charStart: s, charEnd: end });

  // Separator absent here — try a finer one.
  if (pieces.length <= 1) {
    return atomize(text, start, end, sepIndex + 1, chunkSize);
  }

  const out: CharRange[] = [];
  for (const piece of pieces) {
    if (piece.charEnd - piece.charStart <= chunkSize) {
      out.push(piece);
    } else {
      out.push(
        ...atomize(text, piece.charStart, piece.charEnd, sepIndex + 1, chunkSize),
      );
    }
  }
  return out;
}

/**
 * Greedily pack atoms into chunks up to `chunkSize`. After emitting a chunk,
 * a tail of atoms totalling up to `chunkOverlap` chars is carried over to
 * seed the next chunk — that carried tail is the overlap.
 */
function mergeAtoms(
  atoms: CharRange[],
  chunkSize: number,
  chunkOverlap: number,
): CharRange[] {
  const chunks: CharRange[] = [];
  const current: CharRange[] = [];
  let currentLen = 0;

  const lengthOf = (r: CharRange) => r.charEnd - r.charStart;
  const flush = () => {
    if (current.length > 0) {
      chunks.push({
        charStart: current[0].charStart,
        charEnd: current[current.length - 1].charEnd,
      });
    }
  };

  for (const atom of atoms) {
    const atomLen = lengthOf(atom);

    if (currentLen + atomLen > chunkSize && current.length > 0) {
      flush();
      // Drop from the front until the retained tail is within the overlap
      // budget and leaves room for the incoming atom.
      while (
        current.length > 0 &&
        (currentLen > chunkOverlap || currentLen + atomLen > chunkSize)
      ) {
        currentLen -= lengthOf(current[0]);
        current.shift();
      }
    }

    current.push(atom);
    currentLen += atomLen;
  }
  flush();

  return chunks;
}

/**
 * Recursive character splitting: respects paragraph, then line, then
 * sentence, then word boundaries, falling back to hard character cuts only
 * when a single unit exceeds `chunkSize`.
 */
export function recursiveCharacterSplit(
  text: string,
  options: ChunkingOptions,
): CharRange[] {
  const { chunkSize, chunkOverlap } = normalise(options);
  if (text.length === 0) return [];
  const atoms = atomize(text, 0, text.length, 0, chunkSize);
  return mergeAtoms(atoms, chunkSize, chunkOverlap);
}

/* ---------- strategy dispatch → store chunks ---------- */

/** Find the 1-based page that a character offset falls on. */
function pageAt(offset: number, doc: LoadedDocument): number | undefined {
  for (const span of doc.pages) {
    if (offset >= span.charStart && offset < span.charEnd) return span.page;
  }
  return doc.pages.length > 0 ? doc.pages[doc.pages.length - 1].page : undefined;
}

/** Run the configured strategy against a document and produce store chunks. */
export function chunkDocument(
  doc: LoadedDocument,
  config: PipelineConfig,
): Chunk[] {
  const options: ChunkingOptions = {
    chunkSize: config.chunkSize,
    chunkOverlap: config.chunkOverlap,
  };
  const ranges =
    config.chunkStrategy === "fixed"
      ? fixedCharacterSplit(doc.text, options)
      : recursiveCharacterSplit(doc.text, options);

  return ranges.map((range, index) => {
    const text = doc.text.slice(range.charStart, range.charEnd);
    return {
      id: `c${String(index).padStart(2, "0")}`,
      index,
      text,
      tokens: estimateTokens(text),
      charStart: range.charStart,
      charEnd: range.charEnd,
      page: pageAt(range.charStart, doc),
    } satisfies Chunk;
  });
}
