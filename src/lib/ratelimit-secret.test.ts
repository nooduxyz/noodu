import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

/* Every load is its own process, as after a restart or on a second instance. All values are dummies; nothing connects. */
const NAMES = ["KV_REDIS_URL", "REDIS_URL", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN"];
const root = fileURLToPath(new URL("../..", import.meta.url));
const CODE = `import("./src/lib/ratelimit.ts").then((m) => { process.stdout.write((m.hidden ?? m.default.hidden)("n4:203.0.113.7", 1)); process.exit(0); });`;

function load(vars: Record<string, string>) {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const n of NAMES) delete env[n];
  delete env.NODE_TEST_CONTEXT;
  const key = execFileSync(process.execPath, ["--conditions=react-server", "--import", "tsx", "-e", CODE], { cwd: root, env: { ...env, ...vars }, encoding: "utf8" });
  assert.match(key, /^[0-9a-f]{32}$/);
  return key;
}

const REST = "https://store.invalid";
const ACCEPTED: Record<string, Record<string, string>> = {
  KV_REDIS_URL: { KV_REDIS_URL: "redis://dummy-a.invalid:6379" },
  REDIS_URL: { REDIS_URL: "redis://dummy-b.invalid:6379" },
  UPSTASH_REDIS_REST_TOKEN: { UPSTASH_REDIS_REST_URL: REST, UPSTASH_REDIS_REST_TOKEN: "dummy-c" },
  KV_REST_API_TOKEN: { KV_REST_API_URL: REST, KV_REST_API_TOKEN: "dummy-d" },
};

for (const [name, vars] of Object.entries(ACCEPTED))
  test(`${name}: the same visitor gets the same key on every instance`, () => {
    const key = load(vars);
    assert.equal(load(vars), key);
    // The key follows the credential, not something constant.
    const changed = Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, k === name ? v.replace("dummy", "other") : v]));
    assert.notEqual(load(changed), key);
  });

test("with several set, the key follows the store that is used", () => {
  const all = Object.assign({}, ...Object.values(ACCEPTED)) as Record<string, string>;
  assert.equal(load(all), load(ACCEPTED.KV_REDIS_URL));
  const { KV_REDIS_URL: _a, ...noKvUrl } = all;
  assert.equal(load(noKvUrl), load(ACCEPTED.REDIS_URL));
  const { REDIS_URL: _b, ...restOnly } = noKvUrl;
  assert.equal(load(restOnly), load(ACCEPTED.UPSTASH_REDIS_REST_TOKEN));
});

test("without a shared store, or with a token but no address, the key is random per process", () => {
  assert.notEqual(load({}), load({}));
  assert.notEqual(load({ KV_REST_API_TOKEN: "dummy-d" }), load({ KV_REST_API_TOKEN: "dummy-d" }));
});
