import { AppError } from "@/lib/errors";
import { logInternalError } from "@/lib/http";
import { callLlmToolChoiceWithRetry } from "@/server/llm/provider";
import type { LlmToolDef } from "@/server/llm/types";
import type { RawNewsItem } from "./providers/types";
import { NewsDraftAiOutputSchema, NewsDraftRejectionSchema, type NewsDraftResult } from "./schemas";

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
          body: { type: "array", items: LOCALIZED_TEXT_SCHEMA, minItems: 2, maxItems: 4 },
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
- Write a 2-3 paragraph simplified explainer in English (en), Hindi (hi), and Hinglish (hx - Hindi
  content written in Latin script, casual tone). Write ONLY from the facts actually present in the
  given title/description - never invent a number, name or date that isn't in the source; if the
  source is thin, keep the explainer short rather than padding it with speculation.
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

// Output tokens capped lower than before (was 2048) - free-llm-groq:
// the free tier's daily token budget is tight enough (200K TPD) that a
// single day's ~50-item sweep needs a deliberately small per-call ceiling,
// not just whatever the model would otherwise use. 1200 is comfortably
// above what a 2-3 paragraph x3-language draft + a 3-language jargon term +
// a 3-language 3-option question actually needs.
const MAX_OUTPUT_TOKENS = 1200;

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
    },
    (toolCall): NewsDraftResult | null => {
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

  if (!outcome) {
    logInternalError("news.ai_draft_shape_invalid_after_retry", new Error(`raw item ${raw.externalId}`));
    throw new AppError("SERVICE_UNAVAILABLE", "News drafting model returned a malformed response twice in a row");
  }

  return outcome.result;
}
