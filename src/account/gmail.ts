const gmailScope = "https://www.googleapis.com/auth/gmail.readonly";
const revokeHelp = "Remove Airlog at myaccount.google.com/connections to revoke Google access.";

type TokenResponse = {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
};

type GoogleAuth = {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    include_granted_scopes: boolean;
    login_hint: string;
    callback: (result: TokenResponse) => void;
    error_callback: () => void;
  }): { requestAccessToken(): void };
  revoke(token: string, callback: (result: { successful: boolean }) => void): void;
};

function googleAuth() {
  return (window as Window & { google?: { accounts?: { oauth2?: GoogleAuth } } })
    .google?.accounts?.oauth2;
}

let loading = false;
let token: string | undefined;
let expiry: ReturnType<typeof setTimeout> | undefined;
let cancel: (() => void) | undefined;

// The popup must open synchronously inside the user's click, not after loading a script.
export function prepareGoogle() {
  if (googleAuth() || loading) return;
  const script = document.createElement("script");
  script.src = "https://accounts.google.com/gsi/client";
  script.async = true;
  script.onload = script.onerror = () => { loading = false; };
  loading = true;
  document.head.append(script);
}

function forgetToken() {
  clearTimeout(expiry);
  token = undefined;
}

export function clearGmail() {
  cancel?.();
  forgetToken();
}

export function authorizeGmail(clientId: string, googleId: string, verifySession: () => Promise<boolean>) {
  const auth = googleAuth();
  if (!auth) {
    prepareGoogle();
    throw new Error("Google authorization is not ready. Check your connection and try again.");
  }
  if (cancel) throw new Error("Finish the open Google popup first.");

  return new Promise<string>((resolve, reject) => {
    const finish = (message?: string) => {
      if (cancel !== abort) return;
      cancel = undefined;
      clearTimeout(timeout);
      if (message) reject(new Error(message));
    };
    const abort = () => finish("Google authorization was interrupted. Try again.");
    const timeout = setTimeout(abort, 180_000);
    cancel = abort;

    async function callback(response: TokenResponse) {
      if (cancel !== abort) return;
      const accessToken = response.access_token;
      const lifetime = Number(response.expires_in);
      const scopes = response.scope?.split(/\s+/);
      if (response.error || !accessToken || !Number.isFinite(lifetime) || lifetime <= 60 ||
          !scopes?.includes(gmailScope) || !scopes.includes("openid")) {
        finish("Google did not grant read-only Gmail access. Try again to scan.");
        return;
      }
      const expiresAt = Date.now() + lifetime * 1000;
      try {
        // login_hint is not proof: bind the token to the stable Google subject, not a mutable email.
        const info = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
          headers: { Authorization: `Bearer ${accessToken}` },
          credentials: "omit",
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(15_000),
        });
        if (!info.ok) throw new Error();
        const profile: { sub?: string } = await info.json();
        if (profile.sub !== googleId) {
          finish("Choose the same Google account you used to sign in to Airlog.");
          return;
        }
        if (!await verifySession() || expiresAt <= Date.now() + 30_000) throw new Error();
        if (cancel !== abort) return;
        forgetToken();
        token = accessToken;
        expiry = setTimeout(forgetToken, expiresAt - Date.now());
        finish();
        resolve(accessToken);
      } catch {
        finish("Could not verify your Google account. Sign in again before scanning.");
      }
    }

    try {
      auth.initTokenClient({
        client_id: clientId,
        scope: `openid ${gmailScope}`,
        include_granted_scopes: false,
        login_hint: googleId,
        callback,
        error_callback: () => finish("Google popup closed or blocked. Allow popups and try again."),
      }).requestAccessToken();
    } catch {
      abort();
    }
  });
}

export async function revokeGmail() {
  const current = token;
  clearGmail();
  const auth = googleAuth();
  if (!current || !auth) throw new Error(`No active Gmail token in this tab. ${revokeHelp}`);
  return new Promise<void>((resolve, reject) => {
    const fail = () => reject(new Error(`Could not confirm revocation. ${revokeHelp}`));
    const timeout = setTimeout(fail, 10_000);
    try {
      auth.revoke(current, (result) => {
        clearTimeout(timeout);
        if (result?.successful) resolve();
        else fail();
      });
    } catch {
      clearTimeout(timeout);
      fail();
    }
  });
}
