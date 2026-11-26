/**
 * Generation model — the ONE place the OpenRouter slug lives.
 * Free-tier models get deprecated; when this one dies, swap the slug here
 * and everything (API route, rail metadata, prompt X-ray) follows.
 * Browse alternatives: https://openrouter.ai/models?max_price=0
 */
export const GENERATION_MODEL = "google/gemini-3.1-flash-lite";

/** Short display name for rail cards and chips. */
export const GENERATION_MODEL_SHORT = "gemini-3.1-flash-lite";

/** Keep answers tight — this is a demo of grounding, not an essay writer. */
export const GENERATION_MAX_TOKENS = 1000;
