import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const auth = readFileSync(new URL("../src/middleware/auth.ts", import.meta.url), "utf8");
const server = readFileSync(new URL("../src/server.ts", import.meta.url), "utf8");
const worker = readFileSync(new URL("../src/worker.ts", import.meta.url), "utf8");
const deposits = readFileSync(new URL("../src/services/korapay-deposits.ts", import.meta.url), "utf8");
const payouts = readFileSync(new URL("../src/services/korapay-payouts.ts", import.meta.url), "utf8");

describe("Stage 6 runtime cleanup", () => {
  it("uses database-backed opaque cookie sessions and has no legacy Bearer JWT branch", () => {
    expect(auth).toContain("findSession(cookieToken)");
    expect(auth).not.toContain("verifySession");
    expect(auth).not.toContain('header.slice(7)');
    expect(auth).not.toContain('startsWith("Bearer ")');
  });
  it("does not persist untrusted invalid-signature webhook payloads", () => {
    expect(deposits).toContain("recordInvalidWebhookSignature(PROVIDER)");
    expect(payouts).toContain("recordInvalidWebhookSignature(PROVIDER)");
    expect(deposits).not.toContain("invalid_${payloadHash}");
    expect(payouts).not.toContain("invalid_payout_${payloadHash}");
  });
  it("keeps recurring jobs in the worker and only opts the API into local jobs", () => {
    expect(worker).toContain("processEmailOutbox");
    expect(worker).toContain("expireDueTasks");
    expect(worker).toContain("sweepProofFiles");
    expect(worker).toContain("reconcileDueKorapayPayouts");
    expect(server).toContain("if (env.RUN_JOBS_IN_API)");
    expect(server).toContain("loadSettingsSafely()");
    expect(server.indexOf("if (env.RUN_JOBS_IN_API) {" )).toBeLessThan(server.indexOf("setInterval(runEmails, 10_000)"));
    expect(server).not.toContain("setInterval(runEmailWorker, 10_000)");
  });
});
