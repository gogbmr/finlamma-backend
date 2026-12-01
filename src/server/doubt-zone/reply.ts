import { AppError } from "@/lib/errors";
import { logInternalError } from "@/lib/http";
import { streamLlmChatReply } from "@/server/llm/provider";
import { findAdviceLikePhrases } from "@/server/trading/advice-language";

export type DoubtZoneChatMessage = { role: "user" | "assistant"; content: string };

// Extends advice-language.ts's static list (authored for staff reviewing
// instrument copy) with phrasing more likely from a model actively
// answering a "what should I do" style question in a live conversation,
// rather than describing a company in third person.
const DOUBT_ZONE_EXTRA_ADVICE_PHRASES = [
  "you should buy",
  "you should sell",
  "you should invest",
  "i recommend buying",
  "i recommend selling",
  "i'd invest in",
  "i would invest in",
  "put your money into",
  "put your money in",
  "go for this stock",
  "this is a good buy",
] as const;

// Exported so the same check can be unit-tested directly, and so a future
// caller (e.g. a moderation review tool) can re-run the exact same check
// against a stored message.
export function findAllDoubtZoneAdvicePhrases(text: string): string[] {
  const lower = text.toLowerCase();
  const extra = DOUBT_ZONE_EXTRA_ADVICE_PHRASES.filter((phrase) => lower.includes(phrase));
  return [...findAdviceLikePhrases(text), ...extra];
}

export type DoubtZoneReplyOutcome =
  | { kind: "ok"; text: string }
  | { kind: "cut_for_advice_language"; partialText: string; matchedPhrases: string[] };

// Streams the main chat reply, calling onDelta with the accumulated text so
// far as it grows (the caller forwards this to the client, e.g. over SSE).
// Goes through src/server/llm/provider.ts's streamLlmChatReply, which
// resolves Groq (GROQ_MODEL_CHAT) or Anthropic (ANTHROPIC_MODEL_SMART)
// depending on getLlmProviderKind() - the mid-stream advice-language
// circuit breaker below is passed as provider.ts's onDelta callback
// (abort: true), which either client honors identically: Groq's SSE loop
// aborts its fetch via AbortController (src/server/llm/groq-client.ts),
// Anthropic's SDK stream calls its own stream.abort()
// (src/server/llm/anthropic-client.ts) - same behavior as before
// free-llm-groq, just inverted from an imperative stream.abort() call at
// this call site to a return-value decision the provider layer acts on.
export async function streamDoubtZoneReply(
  input: { systemPrompt: string; messages: DoubtZoneChatMessage[] },
  onDelta: (accumulatedText: string) => void,
): Promise<DoubtZoneReplyOutcome> {
  let cutMatches: string[] | null = null;

  let outcome: Awaited<ReturnType<typeof streamLlmChatReply>>;
  try {
    outcome = await streamLlmChatReply({
      systemPrompt: input.systemPrompt,
      messages: input.messages,
      maxTokens: 1024,
      onDelta: (accumulated) => {
        if (cutMatches) return { abort: true };
        const matches = findAllDoubtZoneAdvicePhrases(accumulated);
        if (matches.length > 0) {
          cutMatches = matches;
          return { abort: true };
        }
        onDelta(accumulated);
        return { abort: false };
      },
    });
  } catch (err) {
    logInternalError("doubt_zone.reply_stream_failed", err);
    throw new AppError("SERVICE_UNAVAILABLE", "Doubt Zone reply stream failed");
  }

  if (cutMatches) {
    return { kind: "cut_for_advice_language", partialText: outcome.text, matchedPhrases: cutMatches };
  }
  return { kind: "ok", text: outcome.text };
}
