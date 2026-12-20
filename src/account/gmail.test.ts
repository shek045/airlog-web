import { afterEach, expect, it, vi } from "vitest";
import { authorizeGmail, clearGmail, revokeGmail } from "./gmail";

const granted = {
  access_token: "fake-access",
  scope: "openid https://www.googleapis.com/auth/gmail.readonly",
  expires_in: "3600",
};

function popup() {
  let config!: {
    callback: (response: Partial<typeof granted> & { error?: string }) => void;
    error_callback: () => void;
  };
  const requestAccessToken = vi.fn();
  const initTokenClient = vi.fn((options: typeof config) => {
    config = options;
    return { requestAccessToken };
  });
  const revoke = vi.fn((_token, callback) => callback({ successful: true }));
  vi.stubGlobal("window", { google: { accounts: { oauth2: { initTokenClient, revoke } } } });
  const fetch = vi.fn(async () => Response.json({ sub: "google-a" }));
  vi.stubGlobal("fetch", fetch);
  return {
    start: (sameSession = true) => authorizeGmail("test-client", "google-a", async () => sameSession),
    grant: () => config.callback(granted),
    get config() { return config; },
    requestAccessToken, fetch, revoke,
  };
}

afterEach(() => {
  clearGmail();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("opens synchronously, requests only identity and readonly Gmail, verifies the subject and revokes", async () => {
  const google = popup();
  const result = google.start();
  expect(google.requestAccessToken).toHaveBeenCalledOnce();
  expect(google.config).toMatchObject({
    login_hint: "google-a", scope: granted.scope, include_granted_scopes: false,
  });
  google.grant();
  await expect(result).resolves.toBe(granted.access_token);
  expect(google.fetch).toHaveBeenCalledWith("https://openidconnect.googleapis.com/v1/userinfo",
    expect.objectContaining({ headers: { Authorization: "Bearer fake-access" } }));
  await revokeGmail();
  expect(google.revoke).toHaveBeenCalledWith(granted.access_token, expect.any(Function));
  await expect(revokeGmail()).rejects.toThrow("myaccount.google.com/connections");
});

it.each([{ error: "access_denied" }, { scope: "openid" }, { expires_in: "0" }])(
  "rejects incomplete grants without contacting userinfo: %o", async (changes) => {
    const google = popup();
    const result = google.start();
    google.config.callback({ ...granted, ...changes });
    await expect(result).rejects.toThrow("did not grant");
    expect(google.fetch).not.toHaveBeenCalled();
  },
);

it("rejects a different Google subject and a different Supabase session", async () => {
  const google = popup();
  google.fetch.mockResolvedValueOnce(Response.json({ sub: "google-b" }));
  const mismatch = google.start();
  google.grant();
  await expect(mismatch).rejects.toThrow("same Google account");
  const stale = google.start(false);
  google.grant();
  await expect(stale).rejects.toThrow("verify");
  await expect(revokeGmail()).rejects.toThrow("No active");
});

it("cancels a pending grant on sign-out and ignores late popup callbacks", async () => {
  const google = popup();
  const result = google.start();
  expect(() => google.start()).toThrow("open Google popup");
  clearGmail();
  google.grant();
  await expect(result).rejects.toThrow("interrupted");
  expect(google.fetch).not.toHaveBeenCalled();
  const retry = google.start();
  google.config.error_callback();
  await expect(retry).rejects.toThrow("blocked");
});

it("forgets expired tokens and provides a manual fallback after failed revocation", async () => {
  vi.useFakeTimers();
  const google = popup();
  const token = google.start();
  google.grant();
  await token;
  vi.advanceTimersByTime(3_600_000);
  await expect(revokeGmail()).rejects.toThrow("No active");
  expect(google.revoke).not.toHaveBeenCalled();
  const retry = google.start();
  google.grant();
  await retry;
  google.revoke.mockImplementationOnce((_token, callback) => callback({ successful: false }));
  await expect(revokeGmail()).rejects.toThrow("myaccount.google.com/connections");
});
