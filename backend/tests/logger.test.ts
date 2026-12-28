import { Writable } from "node:stream";
import { pino } from "pino";
import request from "supertest";
import express from "express";
import { describe, expect, it } from "vitest";
import { REDACT, httpLogger } from "../src/logger.js";

describe("logging", () => {
  it("never writes secrets such as the API key", () => {
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk, _enc, done) {
        lines.push(chunk.toString());
        done();
      },
    });
    const log = pino({ redact: REDACT }, sink);
    log.info({ apiKey: "secret-key", config: { apiKey: "secret-key" } }, "config loaded");
    expect(lines.join("")).not.toContain("secret-key");
    expect(lines.join("")).toContain("[REDACTED]");
  });

  it("gives each request an id, returned in X-Request-Id", async () => {
    const app = express()
      .use(httpLogger)
      .get("/", (_req, res) => {
        res.send("ok");
      });
    const res = await request(app).get("/");
    expect(res.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
    const echoed = await request(app).get("/").set("X-Request-Id", "abc-123");
    expect(echoed.headers["x-request-id"]).toBe("abc-123");
  });
});
