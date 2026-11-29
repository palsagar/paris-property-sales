import assert from "node:assert/strict";
import { test } from "node:test";
import { edgeCache } from "./edgeCache";

const ZONE = "0123456789abcdef0123456789abcdef";
const log = { info() {}, warn() {} };

test("edge cache: without the Cloudflare variables it sends no header and never calls Cloudflare", () => {
  let calls = 0;
  const cache = edgeCache({}, "example.fr", (async () => { calls++; return new Response(); }) as typeof fetch);
  cache.purgeAtStart(log);
  assert.equal(cache.header, "");
  assert.equal(calls, 0);
});

test("edge cache: with the variables it states one day and purges its own host only", async () => {
  const seen: { url: string; body: string; auth: string }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    seen.push({ url, body: String(init.body), auth: (init.headers as Record<string, string>)["Authorization"]! });
    return new Response("{}");
  }) as typeof fetch;
  const cache = edgeCache({ CLOUDFLARE_ZONE_ID: ZONE, CLOUDFLARE_API_TOKEN: "t0ken" }, "example.fr", fetcher);
  cache.purgeAtStart(log);
  await new Promise((r) => setImmediate(r));
  assert.equal(cache.header, "max-age=86400");
  assert.deepEqual(seen, [{ url: `https://api.cloudflare.com/client/v4/zones/${ZONE}/purge_cache`, body: '{"hosts":["example.fr"]}', auth: "Bearer t0ken" }]);
});

test("edge cache: a zone id that is not 32 hex digits turns it off", () => {
  assert.equal(edgeCache({ CLOUDFLARE_ZONE_ID: "../x", CLOUDFLARE_API_TOKEN: "t" }, "example.fr").header, "");
});
