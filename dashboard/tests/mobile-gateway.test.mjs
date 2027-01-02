import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import nacl from "tweetnacl";
import { createMobileHandler, desktopTarget } from "../mobile-gateway-plugin.ts";

test("central móvel limita rotas e métodos do desktop", () => {
  assert.equal(desktopTarget("/api/finance?month=2026-12", "GET"), "/api/finance?month=2026-12");
  assert.equal(desktopTarget("/api/wellness", "POST"), "/api/wellness");
  for (const [path, method] of [["/api/bridge", "POST"], ["/api/mobile", "GET"], ["/api/admin", "DELETE"],
    ["https://example.com/api/admin", "GET"], ["/api/constructor", "GET"], ["/api/local-mobile-gateway", "POST"]]) {
    assert.equal(desktopTarget(path, method), null);
  }
});

test("gateway autentica respostas e recusa repetição, expiração e chave incorreta", async () => {
  const serverKey = nacl.box.keyPair(), client = nacl.box.keyPair();
  let calls = 0;
  const server = createServer(createMobileHandler(serverKey, async input => {
    calls++;
    return { status: 200, data: { echo: input.action } };
  }));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}/v1`;
  const b64 = bytes => Buffer.from(bytes).toString("base64");
  function envelope(timestamp = Date.now(), key = serverKey.publicKey) {
    const nonce = nacl.randomBytes(24);
    const cipher = nacl.box(Buffer.from(JSON.stringify({ action: "test", timestamp })), nonce, key, client.secretKey);
    return { publicKey: b64(client.publicKey), nonce: b64(nonce), ciphertext: b64(cipher) };
  }
  const post = body => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  try {
    const packet = envelope(), response = await post(packet);
    assert.equal(response.status, 200);
    const sealed = await response.json();
    const plain = nacl.box.open(Buffer.from(sealed.ciphertext, "base64"), Buffer.from(sealed.nonce, "base64"), serverKey.publicKey, client.secretKey);
    assert.ok(plain);
    assert.deepEqual(JSON.parse(Buffer.from(plain).toString()), { status: 200, data: { echo: "test" } });
    assert.equal((await post(packet)).status, 400);
    assert.equal((await post(envelope(Date.now() - 300000))).status, 400);
    assert.equal((await post(envelope(Date.now(), nacl.box.keyPair().publicKey))).status, 400);
    assert.equal(calls, 1);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
