import { afterEach, expect, it, vi } from "vitest";
import type { Flight } from "../model";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("keeps the demo offline without configuration", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubGlobal("fetch", vi.fn());
  const api = await import("./index");
  expect(api.isConfigured()).toBe(false);
  await expect(api.getAccount()).resolves.toBeNull();
  await expect(api.signIn()).rejects.toThrow("not been configured");
  await expect(api.getGmailToken()).rejects.toThrow("Sign in");
  expect(fetch).not.toHaveBeenCalled();
});

it("uses real Supabase PKCE and scoped snapshot operations with synthetic HTTP responses", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", "test.apps.googleusercontent.com");
  const user = {
    id: crypto.randomUUID(), email: "test@example.invalid", identities: [{ provider: "google", id: "sub-a" }],
  };
  const session = {
    user, access_token: "fake-session", refresh_token: "fake-refresh", expires_in: 3600,
    token_type: "bearer", provider_token: "never-store", provider_refresh_token: "never-store",
  };
  const requests: { url: URL; method: string; body: string }[] = [];
  let conflict = false;
  let deleteFailed = true;
  const http = vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const request = new Request(input, options);
    const url = new URL(request.url);
    const body = await request.text();
    requests.push({ url, method: request.method, body });
    switch (url.pathname) {
      case "/auth/v1/token":
        return Response.json(session);
      case "/auth/v1/user":
        return Response.json(user);
      case "/auth/v1/logout":
        return new Response(null, { status: 204 });
      case "/rest/v1/airlog_passports":
        if (request.method === "GET" || conflict) return Response.json([]);
        return Response.json([{ revision: JSON.parse(body).revision }]);
      case "/rest/v1/rpc/airlog_delete_account":
        return deleteFailed ? Response.json({ message: "backend details" }, { status: 403 })
          : new Response(null, { status: 204 });
      default:
        return new Response(null, { status: 400 });
    }
  });
  const storage = new Map<string, string>();
  const location = { origin: "https://app.invalid", href: "https://app.invalid/", assign: vi.fn() };
  const document = { visibilityState: "hidden" };
  vi.stubGlobal("fetch", http);
  vi.stubGlobal("document", document);
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.stubGlobal("window", {
    document, location, google: { accounts: { oauth2: {} } },
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
    sessionStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
    history: { replaceState(_state: unknown, _title: string, path: string) {
      location.href = new URL(path, location.origin).href;
    } },
  });

  const api = await import("./index");
  expect(api.isConfigured()).toBe(true);
  location.href += "#access_token=untrusted";
  await expect(api.getAccount()).rejects.toThrow("expired");
  expect(location.href).toBe("https://app.invalid/");
  expect(http).not.toHaveBeenCalled();
  await api.signIn();
  const auth = new URL(location.assign.mock.calls[0][0]);
  expect(auth.searchParams.get("redirect_to")).toBe("https://app.invalid/");
  expect(auth.searchParams.get("provider")).toBe("google");
  expect(auth.searchParams.get("code_challenge_method")).toBe("s256");
  expect(auth.href).not.toContain("gmail");
  location.href += "?code=synthetic&next=https://untrusted.invalid/";
  const [first, second] = await Promise.all([api.getAccount(), api.getAccount()]);
  expect(location.href).toBe("https://app.invalid/");
  expect(first).toEqual({ id: user.id, email: user.email });
  expect(second).toEqual(first);
  expect(requests.filter((request) => request.url.pathname === "/auth/v1/token")).toHaveLength(1);
  expect(JSON.parse(requests[0].body)).toMatchObject({ auth_code: "synthetic", code_verifier: expect.any(String) });
  expect([...storage.values()].join()).not.toContain("never-store");
  await expect(api.saveFlights([])).rejects.toThrow("Load");
  await expect(api.loadFlights()).resolves.toEqual([]);
  expect(requests.at(-1)?.url.searchParams.get("user_id")).toBe(`eq.${user.id}`);
  const leg: Flight = {
    id: "leg-1", date: "2026-01-01", from: "LAX", to: "SFO", airline: "Example",
    number: "EX1", status: "confirmed",
  };
  await expect(api.saveFlights([{ ...leg, bookingKey: "not-hashed" }])).rejects.toThrow("Unexpected");
  const extra = { ...leg, body: "do-not-send", subject: "do-not-send", user_id: "other" };
  await api.saveFlights([extra]);
  const insert = JSON.parse(requests.at(-1)!.body);
  expect(insert).toEqual({ user_id: user.id, revision: expect.any(String), flights: [leg] });
  await api.saveFlights([]);
  expect(requests.at(-1)?.method).toBe("PATCH");
  expect(requests.at(-1)?.url.searchParams.get("revision")).toBe(`eq.${insert.revision}`);
  conflict = true;
  await expect(api.saveFlights([leg])).rejects.toThrow("changed elsewhere");
  await expect(api.deleteAccount()).rejects.toThrow("Could not delete");
  expect(JSON.parse(requests.at(-1)!.body)).toEqual({ expected_user: user.id });
  deleteFailed = false;
  await api.deleteAccount();
  await expect(api.loadFlights()).rejects.toThrow("Sign in");
  expect([...storage.values()].join()).not.toContain("fake-session");
  expect(requests.every((request) => request.url.origin === "https://test.supabase.invalid")).toBe(true);
});
