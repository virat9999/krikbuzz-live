import { test } from "node:test";
import assert from "node:assert/strict";
import { accepts, signingKey, publicOrigin } from "./security.js";
test("production origin and signing material fail closed", () => {
  assert.throws(() => signingKey("", true));
  assert.throws(() => signingKey("a".repeat(63), true));
  assert.throws(() => publicOrigin("", true));
  assert.throws(() => publicOrigin("https://example.org/path", true));
  assert(
    !accepts("https://other.example", "example.org", "https://example.org"),
  );
  assert(accepts(undefined, "example.org", "https://example.org"));
  assert(accepts("https://example.org", "example.org", "https://example.org"));
  assert(!accepts("http://attack.invalid", "attack.invalid"));
});
