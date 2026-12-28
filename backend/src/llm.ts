// Part 5: identify the skills a task needs from its title, using Gemini.

/** Given a task title and the skill names that exist, return the names it needs. */
export type SkillClassifier = (title: string, skillNames: string[]) => Promise<string[]>;

const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models";

export function buildPrompt(title: string, skillNames: string[]): string {
  return `You classify software development tasks by the skills needed to build them.
Available skills: ${skillNames.join(", ")}.
Answer with the skills from that list that the task needs. Pick at least one.

Examples:
"As a visitor, I want to see a responsive homepage so that I can easily navigate on both desktop and mobile devices." -> ["Frontend"]
"As a system administrator, I want audit logs of all data access and modifications so that I can ensure compliance with data protection regulations and investigate any security incidents." -> ["Backend"]
"As a logged-in user, I want to update my profile information and upload a profile picture so that my account details are accurate and personalized." -> ["Frontend", "Backend"]

Task: "${title}"`;
}

export function createGeminiClassifier(apiKey: string, model: string): SkillClassifier {
  return async (title, skillNames) => {
    const response = await fetch(`${GEMINI_URL}/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: buildPrompt(title, skillNames) }] }],
        // Structured output: Gemini must answer with a JSON array whose
        // items are one of our skill names, so we never have to parse free text.
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
          responseSchema: { type: "ARRAY", items: { type: "STRING", format: "enum", enum: skillNames } },
        },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      throw new Error(`Gemini returned ${response.status}: ${await response.text()}`);
    }
    const body = await response.json();
    const text: string | undefined = body?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error("Gemini returned no text");
    return parseSkillList(text, skillNames);
  };
}

/** Parses the model's JSON answer and keeps only known skill names (no duplicates). */
export function parseSkillList(text: string, skillNames: string[]): string[] {
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed)) throw new Error(`Expected a JSON array, got: ${text}`);
  return [...new Set(parsed.filter((s): s is string => skillNames.includes(s)))];
}
