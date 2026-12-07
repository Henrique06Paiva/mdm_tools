import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ApiService, ApiHttpError, parseJwt } from "../api";

function createFakeJwt(payload: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = btoa(JSON.stringify(payload));
  return `${header}.${body}.signature`;
}

describe("ApiService security & reliability", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("never stores user password in sessionStorage or localStorage on login", async () => {
    const token = createFakeJwt({
      username: "operador1",
      isRootUser: false,
      exp: Math.floor(Date.now() / 1000) + 3600,
    });

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ access_token: token }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const service = new ApiService();
    const ok = await service.login("operador1", "SenhaSuperSecreta!123");

    expect(ok).toBe(true);
    expect(localStorage.getItem("mdm_token")).toBe(token);
    expect(sessionStorage.getItem("mdm_password")).toBeNull();
    expect(localStorage.getItem("mdm_password")).toBeNull();
  });

  it("validates JWT expiration proactively in hasToken()", () => {
    const expiredToken = createFakeJwt({
      username: "expirado",
      exp: Math.floor(Date.now() / 1000) - 120,
    });
    localStorage.setItem("mdm_token", expiredToken);

    const expiredService = new ApiService();
    expect(expiredService.hasToken()).toBe(false);

    const validToken = createFakeJwt({
      username: "ativo",
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    localStorage.setItem("mdm_token", validToken);

    const validService = new ApiService();
    expect(validService.hasToken()).toBe(true);
  });

  it("enforces fail-closed isRoot: false when token is missing or invalid", () => {
    const anonymousService = new ApiService();
    const restrictions = anonymousService.getRestrictions();
    expect(restrictions.isRoot).toBe(false);
    expect(restrictions.corpDisabled).toBe(true);

    localStorage.setItem("mdm_token", "invalid.jwt.token");
    const brokenService = new ApiService();
    expect(brokenService.getRestrictions().isRoot).toBe(false);
  });

  it("grants isRoot only when valid JWT explicitly sets isRootUser === true", () => {
    const rootToken = createFakeJwt({
      username: "admin",
      isRootUser: true,
      corporationId: 1,
    });
    localStorage.setItem("mdm_token", rootToken);
    const rootService = new ApiService();
    expect(rootService.getRestrictions().isRoot).toBe(true);

    const corpToken = createFakeJwt({
      username: "corp_op",
      isRootUser: false,
      isCorpUser: true,
      corporationId: 42,
    });
    localStorage.setItem("mdm_token", corpToken);
    const corpService = new ApiService();
    const corpRes = corpService.getRestrictions();
    expect(corpRes.isRoot).toBe(false);
    expect(corpRes.isCorp).toBe(true);
    expect(corpRes.defaultCorpId).toBe("42");
  });

  it("does NOT retry deterministic 4xx client errors and reads plain-text or JSON errors safely", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response("Serial malformado no filtro", {
        status: 400,
        headers: { "Content-Type": "text/plain" },
      }),
    );
    globalThis.fetch = fetchSpy;

    const service = new ApiService();
    await expect(
      service.fetch("https://example.com/api-eqp/equipment", {}, 3, 10),
    ).rejects.toThrow(ApiHttpError);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("retries 5xx server errors up to configured retries", async () => {
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Gateway Timeout" }), {
          status: 504,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [{ id: 10 }] }), {
          status: 200,
        }),
      );
    globalThis.fetch = fetchSpy;

    const service = new ApiService();
    const res = await service.fetch<{ items: { id: number }[] }>(
      "https://example.com/api-eqp/equipment",
      {},
      3,
      5,
    );

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(res.items).toHaveLength(1);
  });

  it("aborts immediately without retrying when AbortSignal is triggered", async () => {
    const controller = new AbortController();
    controller.abort();

    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy;

    const service = new ApiService();
    await expect(
      service.fetch(
        "https://example.com/api-eqp/equipment",
        { signal: controller.signal },
        3,
        10,
      ),
    ).rejects.toThrow(/cancelada|Abort/i);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("parses URL-safe base64 JWT payloads accurately", () => {
    const token = createFakeJwt({ username: "henrique", corporationId: 7 });
    const parsed = parseJwt(token);
    expect(parsed?.username).toBe("henrique");
    expect(parsed?.corporationId).toBe(7);
  });
});
