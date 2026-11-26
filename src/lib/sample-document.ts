import type { LoadedDocument, PageSpan } from "./store";

/**
 * A small, self-describing sample document so "Load sample document" works
 * offline with one click. It is written as two "pages" so the extraction
 * inspector's page markers have something to show.
 */

const PAGE_ONE = `Retrieval-Augmented Generation, in plain terms

A language model knows only what it saw during training. Ask it about last week's meeting notes or a contract it has never read, and it will either refuse or, worse, invent a confident answer. Retrieval-augmented generation — RAG — is the standard fix. Instead of trusting the model's memory, we hand it the relevant source text at question time and ask it to answer strictly from that.

The pipeline has a fixed shape. First the document is extracted into plain text. That text is split into chunks small enough to search over but large enough to carry meaning. Each chunk is turned into an embedding: a list of numbers that places related passages near one another in a high-dimensional space. When a question arrives, it is embedded the same way, and the chunks nearest to it are retrieved. Those chunks are pasted into a prompt alongside the question, and the model generates an answer grounded in what it was given.

Every one of these steps is usually invisible. You type a question, an answer appears, and the machinery in between is a black box. When the answer is wrong, there is no obvious place to look.`;

const PAGE_TWO = `Why make the box out of glass

Most failures in a RAG system are not failures of the model at all. They are failures of retrieval. The right passage was chunked in half, or the query landed closer to a distractor, or the prompt template buried the evidence under boilerplate. None of this is visible from the final answer, so teams tune blindly.

Glassbox turns each stage into something you can watch. You can see exactly where a document was cut, which chunks were pulled for a given question and how strongly they matched, and the full prompt that was handed to the model. When an answer is weak or ungrounded, the trace tells you which stage to blame.

Chunking is the first place intuition breaks down. A chunk size of five hundred and twelve characters with sixty-four characters of overlap sounds precise, but it is hard to picture what it does to a real page of text. The point of showing the cut lines directly is to make that abstract number physical: move the slider and watch the boundaries breathe.`;

export function buildSampleDocument(): LoadedDocument {
  const separator = "\n\n";
  const pages: PageSpan[] = [];
  let text = "";

  [PAGE_ONE, PAGE_TWO].forEach((body, i) => {
    const charStart = text.length;
    text += body;
    pages.push({ page: i + 1, charStart, charEnd: text.length });
    if (i === 0) text += separator;
  });

  return {
    id: "doc-sample",
    name: "glassbox-primer.txt",
    kind: "txt",
    bytes: new TextEncoder().encode(text).length,
    text,
    charCount: text.length,
    pages,
    pageCount: pages.length,
  };
}
