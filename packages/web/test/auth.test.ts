import { describe, expect, it } from "vitest";

import { ApiError, authRequiredFromError } from "../src/lib/api";

describe("authRequiredFromError", () => {
  it("extracts auth methods from an auth_required API error", () => {
    const error = new ApiError("Authentication required", 401, {
      code: "auth_required",
      agentId: "codebuddy",
      authMethods: [
        { id: "external", name: "Login with Google/Github" },
        { id: "internal", name: "Login with WeChat" },
      ],
    });
    expect(authRequiredFromError(error)).toEqual({
      agentId: "codebuddy",
      methods: [
        { id: "external", name: "Login with Google/Github" },
        { id: "internal", name: "Login with WeChat" },
      ],
    });
  });

  it("ignores non-auth and malformed errors", () => {
    expect(authRequiredFromError(new ApiError("boom", 500, { code: "auth_required" }))).toBeNull();
    expect(authRequiredFromError(new ApiError("bad", 401, { code: "invalid_input" }))).toBeNull();
    expect(
      authRequiredFromError(
        new ApiError("bad", 401, { code: "auth_required", agentId: "x", authMethods: [] }),
      ),
    ).toBeNull();
    expect(authRequiredFromError(new Error("plain error"))).toBeNull();
  });
});
