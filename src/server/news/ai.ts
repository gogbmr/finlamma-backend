import { AppError } from "@/lib/errors";
import { logInternalError } from "@/lib/http";
import { callLlmToolChoiceWithRetry } from "@/server/llm/provider";
import type { LlmToolDef } from "@/server/llm/types";
import type { RawNewsItem } from "./providers/types";
import { NewsDraftAiOutputSchema, NewsDraftRejectionSchema, type NewsDraftOutcome, type NewsDraftResult } from "./schemas";

// CLAUDE.md rule 11: every AI-drafted story is a draft (news_stories.status
// defaults to "draft") until a staff member publishes it - this module only
// ever produces a draft, never anything learner-visible on its own.
// Goes through src/server/llm/provider.ts's "news" call kind - Groq
// (GROQ_MODEL_NEWS) by default when GROQ_API_KEY is set, else Anthropic
// (ANTHROPIC_MODEL_FAST), see getLlmProviderKind(). Either way this is
// bulk, per-story work - not a task that benefits from a smarter/slower
// model.

const LOCALIZED_TEXT_SCHEMA = {
  type: "object" as const,
  properties: {
    en: { type: "string" as const, minLength: 1 },
    hi: { type: "string" as const, minLength: 1 },
    hx: { type: "string" as const, minLength: 1 },
  },
  required: ["en", "hi", "hx"],
  additionalProperties: false,
};

const SUBMIT_DRAFT_TOOL: LlmToolDef = {
  name: "submit_news_draft",
  description: "Submit the simplified, three-language news story draft.",
  parameters: {
    type: "object",
    properties: {
      content: {
        type: "object",
        properties: {
          headline: LOCALIZED_TEXT_SCHEMA,
          summary: LOCALIZED_TEXT_SCHEMA,
          // fix-news-groq-drafting: tightened from 2-4 to 1-2 - a real
          // output-truncation bug traced to gpt-oss-20b running out of its
          // output-token budget mid-generation (reasoning tokens eating
          // into the same budget, plus a genuinely long 3-language, up-to-
          // 4-paragraph draft). Shorter body is the content-side half of
          // the fix; reasoningEffort: "low" below is the other half.
          body: { type: "array", items: LOCALIZED_TEXT_SCHEMA, minItems: 1, maxItems: 2 },
        },
        required: ["headline", "summary", "body"],
        additionalProperties: false,
      },
      jargon: {
        type: "object",
        properties: { term: LOCALIZED_TEXT_SCHEMA, explanation: LOCALIZED_TEXT_SCHEMA },
        required: ["term", "explanation"],
        additionalProperties: false,
      },
      category: {
        type: "string",
        enum: [
          "banking_rbi",
          "scams_fraud",
          "economy_inflation",
          "markets_investor_protection",
          "ipos_new_listings",
          "mutual_funds",
          "global_markets",
          "tax",
          "jobs_skills_startups",
          "upi_digital_payments",
        ],
      },
      impact: { type: "string", enum: ["good", "bad", "neutral"] },
      question: {
        type: "object",
        description: "One multiple-choice Pulse Check question testing understanding of this story.",
        properties: {
          prompt: LOCALIZED_TEXT_SCHEMA,
          options: { type: "array", items: LOCALIZED_TEXT_SCHEMA, minItems: 3, maxItems: 3 },
          correctIndex: { type: "integer", minimum: 0, maximum: 2 },
          explanation: LOCALIZED_TEXT_SCHEMA,
        },
        required: ["prompt", "options", "correctIndex", "explanation"],
        additionalProperties: false,
      },
    },
    required: ["content", "jargon", "category", "impact", "question"],
    additionalProperties: false,
  },
};

// Pre-publish safety gate, added before auto-publish went live (chat
// history, 2026-11-30): the ONLY way this model can decline a raw item.
// Paired with toolChoice: { type: "any" } below, which forces a call to
// SUBMIT_DRAFT_TOOL or this one - never plain text, never silently nothing.
const REJECT_NEWS_ITEM_TOOL: LlmToolDef = {
  name: "reject_news_item",
  description:
    "Reject this raw item instead of drafting a story - call this when it isn't suitable to simplify and " +
    "publish for a 13+ Indian learner audience, or the facts given are too thin to explain without inventing.",
  parameters: {
    type: "object",
    properties: {
      reason: {
        type: "string",
        enum: [
          "not_finance_related",
          "unsuitable_for_minors",
          "graphic_violence_or_crime",
          "party_politics",
          "unverified_rumour",
          "facts_too_thin",
        ],
      },
      explanation: {
        type: "string",
        description: "One short sentence for staff reviewing the pipeline - never shown to a learner.",
      },
    },
    required: ["reason", "explanation"],
    additionalProperties: false,
  },
};

const SYSTEM_PROMPT = `You simplify Indian financial/business news for students aged roughly 13-18 learning
personal finance and investing basics, for a kid-safe educational app. For the given raw headline
and summary, call exactly ONE of the two tools you're given:

Call reject_news_item instead of drafting, with one of these reasons, when the item:
- not_finance_related: isn't genuinely about money, finance, business or the economy.
- unsuitable_for_minors: contains graphic violence, crime detail, sexual content, or anything else
  not appropriate for a 13+ reader.
- graphic_violence_or_crime: the story is itself about a violent crime, death or disaster in a way
  that would need graphic detail to explain, even if finance-adjacent (e.g. a scam that turned
  violent).
- party_politics: is primarily about party politics, elections or a named politician rather than a
  financial/economic fact (routine RBI/SEBI/government policy news is NOT party politics).
- unverified_rumour: the headline/description itself frames this as unconfirmed, speculative or
  "sources say" rather than a reported fact.
- facts_too_thin: the title/description don't contain enough concrete, specific information to
  write a real explainer without inventing numbers, names or details that aren't there.

Otherwise, call submit_news_draft:
- Write a SHORT simplified explainer - at most 2 short paragraphs (1 is fine if the story is
  simple) - in English (en), Hindi (hi), and Hinglish (hx - Hindi content written in Latin script,
  casual tone). Write ONLY from the facts actually present in the given title/description - never
  invent a number, name or date that isn't in the source; if the source is thin, keep the explainer
  short rather than padding it with speculation. Be concise - a learner should be able to read the
  whole thing in under 30 seconds.
- Write a one-line summary in all three languages.
- Pick exactly ONE finance/economics jargon term that appears in or is directly relevant to this
  story (e.g. "repo rate", "inflation", "IPO") and explain it in one simple sentence, in all three
  languages.
- Classify the story into exactly one category from the given enum.
- Classify its likely impact on the stock market as "good", "bad", or "neutral".
- Never phrase anything as investment advice, a price prediction, or a recommendation to buy/sell -
  state facts only ("the RBI held rates" not "this is a good time to invest").
- If the story is about an IPO/new listing, a mutual fund, or stock market mechanics: explain the
  concept only. Never say "apply", "subscribe", "buy", "sell" or "invest now". Never mention grey
  market premium (GMP). Never call a fund or stock "best"/"top", rank funds by return, or predict
  a listing's price.
- Never use real people's names in a way that could be defamatory; stick to what the source states.
- Write one multiple-choice "Quick Check" question (3 options, exactly one correct) testing whether
  a learner understood the story - e.g. "What did the RBI do to the repo rate?" with plausible wrong
  options, not trick questions or questions answerable without reading the story. Include a one-
  sentence explanation of the correct answer, in all three languages.

Do not include any other text in your response.`;

// Measured against 3 real undrafted items on 2026-12-01, with this file's
// shortened body (1-2 paragraphs) and reasoningEffort already applied
// (temporary local script, deleted after use - see the PR description for
// the full table). 2000 still truncated on 1 of 3 real calls (same
// "tool_use_failed: Failed to parse tool call arguments as JSON" 400 this
// branch is fixing). 2500 and 3000 both finished all 3 calls; 2500 is the
// lower of the two with real headroom to spare - the largest actual
// completion observed across every successful call (at any candidate) was
// 1189 tokens, comfortably under 2500.
const MAX_OUTPUT_TOKENS = 2500;

// console.groq.com/docs/reasoning: openai/gpt-oss models default to
// "medium" reasoning_effort, which spends part of max_tokens on hidden
// reasoning BEFORE the actual tool-call output even starts - confirmed as
// a real contributor to the truncation above (two of three real test
// calls returned a "did not call a tool" 400 on their FIRST attempt, an
// empty generation, consistent with reasoning alone exhausting the
// budget). "low" is the lowest level Groq exposes; a forced single-tool
// classification-style call like this doesn't need "medium"'s deeper
// reasoning to write a short, factual explainer from the given headline/
// summary - this is news-drafting-specific (not applied to Doubt Zone's
// chat/safety calls, see docs on that call path for why their risk
// profile differs).
const REASONING_EFFORT = "low" as const;

export async function draftNewsStoryFromRaw(raw: RawNewsItem): Promise<NewsDraftResult> {
  // Input is title + description only (raw.headline/raw.summary) - never
  // the full article body. This was already true before free-llm-groq
  // (NewsData.io's free plan doesn't return full article text at all), and
  // stays true now deliberately: it's also most of what keeps a single
  // call's prompt tokens small against the free tier's 8K TPM ceiling.
  const userContent = `Headline: ${raw.headline}\n\nSummary: ${raw.summary}`;

  const outcome = await callLlmToolChoiceWithRetry(
    "news",
    {
      systemPrompt: SYSTEM_PROMPT,
      userContent,
      tools: [SUBMIT_DRAFT_TOOL, REJECT_NEWS_ITEM_TOOL],
      toolChoice: { type: "any" },
      maxTokens: MAX_OUTPUT_TOKENS,
      reasoningEffort: REASONING_EFFORT,
    },
    (toolCall): NewsDraftOutcome | null => {
      if (toolCall.toolName === "reject_news_item") {
        const parsed = NewsDraftRejectionSchema.safeParse(toolCall.input);
        if (!parsed.success) return null;
        return { rejected: true, ...parsed.data };
      }
      if (toolCall.toolName === "submit_news_draft") {
        const parsed = NewsDraftAiOutputSchema.safeParse(toolCall.input);
        if (!parsed.success) return null;
        return { rejected: false, draft: parsed.data };
      }
      return null;
    },
  );

  if (!outcome.ok) {
    logInternalError("news.ai_draft_shape_invalid_after_retry", new Error(`raw item ${raw.externalId}: ${outcome.lastError}`));
    // lastError is already a short, secret-free summary (provider.ts) -
    // safe to put in a thrown message that draftOneRawItem (service.ts)
    // persists to news_raw.last_draft_error (fix-news-groq-drafting item 6).
    throw new AppError("SERVICE_UNAVAILABLE", `News drafting failed twice in a row: ${outcome.lastError}`);
  }

  return { ...outcome.result, usage: outcome.usage };
}
