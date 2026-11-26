import type { Chunk, PromptLayer, RetrievedChunk } from "./store";
import { estimateTokens } from "./chunking";

/**
 * Prompt assembly — pure. The whole point of the X-ray is that this is
 * nothing clever: instructions, pasted chunks, question. What the layers
 * show in Zone C is byte-for-byte what the model receives.
 */

export const SYSTEM_PROMPT = `You answer questions about a document using only the context blocks provided. If the context does not contain the answer, say plainly that the document does not cover it. Answer in a few sentences of plain prose — no preamble, no headings, no bullet lists.`;

export interface AssembledPrompt {
  layers: PromptLayer[];
  /** Flat strings actually sent to the model. */
  system: string;
  user: string;
}

export function buildPrompt(
  query: string,
  retrieved: RetrievedChunk[],
  chunks: Chunk[],
): AssembledPrompt {
  const byId = new Map(chunks.map((c) => [c.id, c]));

  const layers: PromptLayer[] = [
    {
      kind: "system",
      label: "system instructions",
      text: SYSTEM_PROMPT,
      tokens: estimateTokens(SYSTEM_PROMPT),
    },
  ];

  const contextBlocks: string[] = [];
  for (const r of retrieved) {
    const chunk = byId.get(r.chunkId);
    if (!chunk) continue;
    const text = chunk.text.trim();
    contextBlocks.push(`[${chunk.id}] ${text}`);
    layers.push({
      kind: "context",
      label: `context · rank ${r.rank}`,
      text,
      tokens: estimateTokens(text),
      chunkId: chunk.id,
      score: r.score,
    });
  }

  layers.push({
    kind: "question",
    label: "user question",
    text: query,
    tokens: estimateTokens(query),
  });

  const user = `Context:\n\n${contextBlocks.join("\n\n")}\n\nQuestion: ${query}`;

  return { layers, system: SYSTEM_PROMPT, user };
}

/** Total estimated tokens across all layers. */
export function promptTokens(layers: PromptLayer[]): number {
  return layers.reduce((sum, l) => sum + l.tokens, 0);
}
