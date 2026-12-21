import test from "node:test";
import assert from "node:assert/strict";
import { authRouteKind } from "../lib/authLimit.ts";

test("the auth routes that sign in or send mail are the ones counted", () => {
  assert.equal(authRouteKind("/api/auth/sign-in/email"), "signin");
  for (const p of ["/api/auth/sign-up/email", "/api/auth/sign-in/magic-link", "/api/auth/request-password-reset", "/api/auth/send-verification-email/"])
    assert.equal(authRouteKind(p), "mail", p);
  for (const p of ["/api/auth/sign-out", "/api/auth/get-session", "/api/auth/magic-link/verify"]) assert.equal(authRouteKind(p), null, p);
});
