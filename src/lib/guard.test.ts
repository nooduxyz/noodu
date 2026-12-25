import { test } from "node:test";
import assert from "node:assert/strict";

process.env.TRUST_PROXY_HEADERS = "1";
delete process.env.CLIENT_IP_HEADER;
const from = (ip: string) => new Request("http://localhost/api/proof", { headers: { "x-forwarded-for": ip } });

test("public endpoints: rotating addresses inside one /24 or /48 runs into the network's budget", async () => {
  const { allowPublic } = await import("./guard");
  const four: boolean[] = [];
  for (let i = 1; i <= 40; i++) four.push(await allowPublic(null, from(`198.51.100.${i}`), "g4", 1, 1_000));
  assert.equal(four.filter(Boolean).length, 16);
  const six: boolean[] = [];
  for (let i = 1; i <= 40; i++) six.push(await allowPublic(null, from(`2001:db8:7:${i.toString(16)}::1`), "g6", 1, 1_000));
  assert.equal(six.filter(Boolean).length, 16);
  assert.equal(await allowPublic(null, from("198.51.101.1"), "g4", 1, 1_000), true);
});
