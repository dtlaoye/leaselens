import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, createHttpApi, isAbort } from "./api";

afterEach(() => vi.unstubAllGlobals());

const HEALTH = { ok: true, version: "t", providers: {} };

describe("createHttpApi", () => {
  it("shares identical in-flight requests and sends the install id", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(HEALTH), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const api = createHttpApi("http://localhost:8787/", "install-1");
    await Promise.all([api.health(), api.health(), api.health()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:8787/v1/health");
    expect((init.headers as Record<string, string>)["X-LeaseLens-Client"]).toBe("install-1");
  });

  it("lets a caller stop waiting without failing other callers", async () => {
    let resolve!: (r: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => (resolve = r))));
    const api = createHttpApi("http://x", "i");
    const ctrl = new AbortController();
    const a = api.health(ctrl.signal);
    const b = api.health();
    ctrl.abort();
    await expect(a).rejects.toSatisfy(isAbort);
    resolve(new Response(JSON.stringify(HEALTH)));
    await expect(b).resolves.toMatchObject({ ok: true });
  });

  it("rejects malformed responses and surfaces server error messages", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ unexpected: true }))));
    await expect(createHttpApi("http://x", "i").health()).rejects.toBeInstanceOf(ApiError);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { code: "rate_limited", message: "Slow down", retryAfterSeconds: 9 } }), { status: 429 })));
    await expect(createHttpApi("http://y", "i").health()).rejects.toMatchObject({ status: 429, message: "Slow down", retryAfterSeconds: 9 });
  });

  it("reports an unreachable server clearly", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(createHttpApi("http://z", "i").health()).rejects.toMatchObject({ status: 0, message: "The research server could not be reached." });
  });
});
