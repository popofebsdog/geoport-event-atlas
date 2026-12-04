import test from "node:test";
import assert from "node:assert/strict";
import { pdfResponse } from "../server/remote-media.js";

test("PDF client cancellation aborts a pending public fetch without waiting for its deadline", async () => {
  const controller = new AbortController();
  let started;
  const begun = new Promise((resolve) => {
    started = resolve;
  });
  const result = pdfResponse(
    "https://documents.example/report.pdf",
    new Request("https://atlas.example/api/events/e/pdf", {
      signal: controller.signal,
    }),
    {},
    async (_url, options) => {
      started();
      return new Promise((_, reject) => {
        if (options.signal.aborted) reject(options.signal.reason);
        else
          options.signal.addEventListener(
            "abort",
            () => reject(options.signal.reason),
            { once: true },
          );
      });
    },
  );
  await begun;
  controller.abort();
  let deadline;
  try {
    await assert.rejects(
      Promise.race([
        result,
        new Promise((_, reject) => {
          deadline = setTimeout(
            () => reject(new Error("client abort was not propagated")),
            150,
          );
        }),
      ]),
      { name: "AbortError" },
    );
  } finally {
    clearTimeout(deadline);
  }
});

test("PDF redirects keep the same combined caller cancellation signal", async () => {
  const controller = new AbortController(),
    signals = [];
  const result = await pdfResponse(
    "https://documents.example/report.pdf",
    new Request("https://atlas.example/api/events/e/pdf", {
      signal: controller.signal,
    }),
    {},
    async (_url, options) => {
      signals.push(options.signal);
      return signals.length === 1
        ? new Response(null, {
            status: 302,
            headers: { Location: "https://cdn.example/report.pdf" },
          })
        : new Response("%PDF", {
            headers: { "Content-Type": "application/pdf" },
          });
    },
  );
  assert.equal(signals.length, 2);
  assert.equal(signals[0], signals[1]);
  controller.abort();
  assert.equal(signals[0].aborted, true);
  await result.body.cancel();
});
