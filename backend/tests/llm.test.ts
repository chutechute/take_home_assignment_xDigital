// Unit tests for the Gemini client, with fetch replaced by a fake.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createGeminiClassifier, parseSkillList } from "../src/llm.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseSkillList", () => {
  it("keeps only known skills, without duplicates", () => {
    expect(parseSkillList('["Backend","Frontend","Backend","Cooking"]', ["Frontend", "Backend"])).toEqual([
      "Backend",
      "Frontend",
    ]);
  });

  it("rejects an answer that is not a JSON array", () => {
    expect(() => parseSkillList('{"skills":[]}', ["Frontend"])).toThrow();
  });
});

describe("createGeminiClassifier", () => {
  it("sends the title and allowed skills, and reads the JSON answer", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '["Frontend"]' }] } }] })),
    );
    vi.stubGlobal("fetch", fetchMock);

    const classify = createGeminiClassifier("test-key", "gemini-test");
    expect(await classify("Responsive homepage", ["Frontend", "Backend"])).toEqual(["Frontend"]);

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toContain("/models/gemini-test:generateContent");
    expect(options.headers["x-goog-api-key"]).toBe("test-key");
    const body = JSON.parse(options.body);
    expect(body.contents[0].parts[0].text).toContain('Task: "Responsive homepage"');
    expect(body.generationConfig.responseSchema.items.enum).toEqual(["Frontend", "Backend"]);
  });

  it("throws when Gemini returns an error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("quota", { status: 429 })));
    const classify = createGeminiClassifier("k", "m");
    await expect(classify("x", ["Frontend"])).rejects.toThrow("429");
  });
});
