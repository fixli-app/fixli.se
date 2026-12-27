import { createHmac } from "node:crypto";
import { expect, it } from "vitest";
import { signedBy } from "../../src/lib/webhook";

const key = Buffer.from("en nyckel som bara vi har");
const secret = `v1,whsec_${key.toString("base64")}`;
const now = 1_800_000_000_000;
const signed = (body: string, time = now / 1000) => new Headers({
  "webhook-id": "a", "webhook-timestamp": String(time),
  "webhook-signature": `v1,fel v1,${createHmac("sha256", key).update(`a.${time}.${body}`).digest("base64")}`,
});

it("godtar bara färska anrop med rätt signatur", () => {
  expect(signedBy(secret, signed("{}"), "{}", now)).toBe(true);
  expect(signedBy(secret, signed("{}"), '{"a":1}', now)).toBe(false);
  expect(signedBy(secret, signed("{}", now / 1000 - 301), "{}", now)).toBe(false);
  expect(signedBy("v1,whsec_", signed("{}"), "{}", now)).toBe(false);
  expect(signedBy(secret, new Headers(), "{}", now)).toBe(false);
});