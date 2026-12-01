import { describe, expect, it } from "vitest";
import { buildDoubtZoneSystemPrompt } from "./prompt";

describe("buildDoubtZoneSystemPrompt", () => {
  it("includes the mentor persona and language instruction", () => {
    const prompt = buildDoubtZoneSystemPrompt({ mentorPersona: "Wise and calm.", language: "hi" });

    expect(prompt).toContain("Wise and calm.");
    expect(prompt).toContain("Reply in Hindi");
  });

  it("falls back to a generic persona when none is given", () => {
    const prompt = buildDoubtZoneSystemPrompt({ mentorPersona: "", language: "en" });

    expect(prompt).toContain("A warm, encouraging mentor.");
  });

  it("includes the lesson topic only when provided", () => {
    const withTopic = buildDoubtZoneSystemPrompt({
      mentorPersona: "x",
      language: "en",
      lessonTopic: "Compound interest",
    });
    const withoutTopic = buildDoubtZoneSystemPrompt({ mentorPersona: "x", language: "en" });

    expect(withTopic).toContain("Compound interest");
    expect(withoutTopic).not.toContain("The learner opened this chat from a lesson");
  });

  it("states the never-investment-advice rule", () => {
    const prompt = buildDoubtZoneSystemPrompt({ mentorPersona: "x", language: "en" });

    expect(prompt).toContain("never investment advice");
    expect(prompt).toContain("Never predict what a price will do");
  });

  it("never hands the model a specific phone number to relay - the deterministic redirect owns that", () => {
    const prompt = buildDoubtZoneSystemPrompt({ mentorPersona: "x", language: "en" });

    expect(prompt).not.toMatch(/\d{4,}/);
    expect(prompt).toContain("do not guess at or state any phone number yourself");
  });

  it("instructs the model never to ask for identifying details", () => {
    const prompt = buildDoubtZoneSystemPrompt({ mentorPersona: "x", language: "en" });

    expect(prompt.toLowerCase()).toContain("never ask for or store the learner's name");
  });

  // free-llm-groq, point 2/open-quiz-question: prompt-only for the
  // staff/allowlist rollout (the app already hides Chat while a quiz
  // question is open - server-side enforcement is a documented blocker,
  // docs/WORK_LOG.md, before this can go to everyone).
  it("instructs the model to refuse revealing or hinting at an open quiz question's answer", () => {
    const prompt = buildDoubtZoneSystemPrompt({ mentorPersona: "x", language: "en" });

    expect(prompt.toLowerCase()).toContain("never reveal, confirm, hint at, or help work out that question's answer");
  });

  // free-llm-groq, point 6: real-money decisions get redirected to a
  // parent/teacher, never answered directly even in general terms.
  it("instructs the model to redirect real financial decisions to a parent/guardian/teacher", () => {
    const prompt = buildDoubtZoneSystemPrompt({ mentorPersona: "x", language: "en" });

    expect(prompt).toContain("bring to a parent, guardian, or teacher");
  });

  // doubt-zone-reply-tuning: short, simple, on-topic replies - style rules
  // only, never a relaxation of any rule above.
  describe("answer style rules", () => {
    it("caps the answer length and asks for plain, teen-friendly language", () => {
      const prompt = buildDoubtZoneSystemPrompt({ mentorPersona: "x", language: "en" });

      expect(prompt).toContain("2 to 4 short sentences");
      expect(prompt).toContain("about 70 words or fewer");
      expect(prompt).toContain("simple, everyday words a 13-16 year old would use");
      expect(prompt).toMatch(/At most one short, everyday Indian-life\s+example/);
    });

    it("forbids lists/headings and repeating the question unless asked", () => {
      const prompt = buildDoubtZoneSystemPrompt({ mentorPersona: "x", language: "en" });

      expect(prompt).toContain("No bullet points, numbered lists, or headings unless the learner specifically asks");
      expect(prompt).toContain("Don't repeat or restate the learner's question back to them");
    });

    it("tightens the off-topic redirect to one short sentence, no partial answer first", () => {
      const prompt = buildDoubtZoneSystemPrompt({ mentorPersona: "x", language: "en" });

      expect(prompt).toMatch(/redirect in ONE\s+short sentence/);
      expect(prompt).toContain("no partial answer to the off-topic question first");
    });
  });
});
