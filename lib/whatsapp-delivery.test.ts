import assert from "node:assert/strict";
import { test } from "node:test";
import { sendWhatsAppTemplateMessage } from "./whatsapp";

test("each send bypasses cache and exposes the provider reference without claiming delivery", async () => {
  const keys = ["WHATSAPP_HUB_USER", "WHATSAPP_HUB_PASS", "WHATSAPP_HUB_URL", "WHATSAPP_DEBUG"];
  const saved = keys.map(key => process.env[key]);
  const originalFetch = globalThis.fetch;
  const requests: RequestInit[] = [];
  try {
    process.env.WHATSAPP_HUB_USER = "test-user";
    process.env.WHATSAPP_HUB_PASS = "test-password";
    process.env.WHATSAPP_HUB_URL = "http://example.invalid/api/sendmsgutil.php";
    process.env.WHATSAPP_DEBUG = "false";
    globalThis.fetch = async (_input, options) => {
      requests.push(options!);
      return new Response(`S.${10000 + requests.length}  \r\n`);
    };
    const message = { phone: "9999999999", template: "orderalertfinal", params: ["09/12/2026 at lunch", "Test", "1) Waiter supply: 25 persons", "", "", "", "", ""] };
    assert.deepEqual(await sendWhatsAppTemplateMessage(message), { success: true, providerMessageId: "10001" });
    assert.deepEqual(await sendWhatsAppTemplateMessage(message), { success: true, providerMessageId: "10002" });
    assert.equal(requests.length, 2);
    for (const request of requests) {
      assert.equal(request.cache, "no-store");
      assert.equal(new Headers(request.headers).get("Cache-Control"), "no-cache");
    }
    globalThis.fetch = async () => new Response("Insufficient credits", { status: 200 });
    assert("error" in await sendWhatsAppTemplateMessage(message));
  } finally {
    globalThis.fetch = originalFetch;
    keys.forEach((key, index) => { if (saved[index] === undefined) delete process.env[key]; else process.env[key] = saved[index]; });
  }
});
