import {
  GENERATION_MAX_TOKENS,
  GENERATION_MODEL,
} from "@/lib/generation-config";

/**
 * Generation proxy — the ONLY server-side piece of the pipeline. Everything
 * else (extraction, chunking, embedding, retrieval, grounding) runs in the
 * browser; this route exists solely so the OpenRouter key never reaches the
 * client.
 *
 * It requests the completion from OpenRouter NON-streaming, then re-streams
 * the finished text to the browser word by word so the answer still types
 * itself into Zone A. This indirection is deliberate: Node's built-in fetch
 * (undici) stalls on OpenRouter's streaming SSE responses in some
 * environments — it receives the ": OPENROUTER PROCESSING" keep-alives and
 * then never delivers the data chunks, freezing generation. A non-streaming
 * upstream request is reliable; the client contract (plain-text deltas over a
 * readable stream) is unchanged.
 */

/** Pace of the synthetic re-stream — one chunk of words every tick. */
const RESTREAM_TICK_MS = 18;
const WORDS_PER_TICK = 2;

export async function POST(req: Request): Promise<Response> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) {
    return Response.json(
      {
        error:
          "OPENROUTER_API_KEY is not set. Add it to .env.local (see .env.local.example) and restart the dev server.",
      },
      { status: 500 },
    );
  }

  let body: { system?: string; user?: string; temperature?: number };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Malformed request body." }, { status: 400 });
  }
  if (!body.system || !body.user) {
    return Response.json({ error: "Missing prompt." }, { status: 400 });
  }

  let upstream: Response;
  try {
    upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: GENERATION_MODEL,
        stream: false,
        max_tokens: GENERATION_MAX_TOKENS,
        temperature: body.temperature ?? 0.2,
        // Disable chain-of-thought. Reasoning models (qwen3-plus, minimax,
        // deepseek-r1, …) otherwise spend the whole token budget "thinking"
        // in a separate field and return little or no prose. This app wants a
        // few sentences of plain, groundable text; the flag is ignored by
        // models that don't reason.
        reasoning: { enabled: false },
        messages: [
          { role: "system", content: body.system },
          { role: "user", content: body.user },
        ],
      }),
    });
  } catch {
    return Response.json(
      { error: "Could not reach OpenRouter — check your connection." },
      { status: 502 },
    );
  }

  if (!upstream.ok) {
    const detail = await safeErrorDetail(upstream);
    const friendly =
      upstream.status === 429
        ? "Rate-limited by the free model. Wait a moment and run again."
        : upstream.status === 401
          ? "OpenRouter rejected the API key — check OPENROUTER_API_KEY in .env.local."
          : upstream.status === 404
            ? `Model "${GENERATION_MODEL}" is unavailable — it may have been deprecated. Swap the slug in src/lib/generation-config.ts.`
            : `Generation failed (${upstream.status})${detail ? `: ${detail}` : "."}`;
    return Response.json({ error: friendly }, { status: upstream.status });
  }

  let answer = "";
  try {
    const json = await upstream.json();
    answer = json?.choices?.[0]?.message?.content ?? "";
  } catch {
    return Response.json(
      { error: "OpenRouter returned an unreadable response. Run again." },
      { status: 502 },
    );
  }

  if (!answer.trim()) {
    return Response.json(
      {
        error:
          "The model returned an empty answer — likely rate-limiting. Run again.",
      },
      { status: 502 },
    );
  }

  // Re-stream the finished answer to the client word by word, so it still
  // types itself into the chat. Split on whitespace but keep the spaces.
  const pieces = answer.match(/\S+\s*/g) ?? [answer];
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const slice = pieces.splice(0, WORDS_PER_TICK);
      if (slice.length === 0) {
        controller.close();
        return;
      }
      controller.enqueue(encoder.encode(slice.join("")));
      if (pieces.length > 0) {
        await new Promise((r) => setTimeout(r, RESTREAM_TICK_MS));
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

async function safeErrorDetail(res: Response): Promise<string | null> {
  try {
    const json = await res.json();
    return json?.error?.message ?? null;
  } catch {
    return null;
  }
}
