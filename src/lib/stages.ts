export type StageId =
  | "extraction"
  | "chunking"
  | "embedding"
  | "retrieval"
  | "augmentation"
  | "generation";

export interface StageDef {
  id: StageId;
  /** Sentence-case display name. */
  name: string;
  /** CSS custom property carrying the stage colour. */
  cssVar: string;
  /** Mono metadata line shown on the card while dormant. */
  dormantMeta: string;
}

/** The six pipeline stages, in execution order. */
export const STAGES: StageDef[] = [
  {
    id: "extraction",
    name: "Extraction",
    cssVar: "var(--color-stage-extraction)",
    dormantMeta: "awaiting document",
  },
  {
    id: "chunking",
    name: "Chunking",
    cssVar: "var(--color-stage-chunking)",
    dormantMeta: "512 tok · 64 overlap",
  },
  {
    id: "embedding",
    name: "Embedding",
    cssVar: "var(--color-stage-embedding)",
    dormantMeta: "all-MiniLM-L6-v2 · 384d",
  },
  {
    id: "retrieval",
    name: "Retrieval",
    cssVar: "var(--color-stage-retrieval)",
    dormantMeta: "cosine · k=4",
  },
  {
    id: "augmentation",
    name: "Augmentation",
    cssVar: "var(--color-stage-augmentation)",
    dormantMeta: "template v1",
  },
  {
    id: "generation",
    name: "Generation",
    cssVar: "var(--color-stage-generation)",
    dormantMeta: "llama-3.3-70b · free",
  },
];
