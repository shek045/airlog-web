import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import type { Flight } from "../model";
import { authorizeGmail, clearGmail, prepareGoogle, revokeGmail } from "./gmail";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim();
const sessionError = "Sign in again to access your passport.";
const callbackError = "Sign-in was cancelled or expired. Try again in the same tab.";

export function isConfigured(): boolean {
  return !!(url && /^https:\/\/[a-z0-9.-]+\/?$/i.test(url) &&
    key?.startsWith("sb_publishable_") && googleClientId?.endsWith(".apps.googleusercontent.com"));
}

let client: SupabaseClient | undefined;
const storageKey = `airlog:${url}`;

function db() {
  if (typeof window === "undefined" || !isConfigured()) {
    throw new Error("Google sign-in has not been configured.");
  }
  client ??= createClient(url!, key!, {
    auth: {
      flowType: "pkce",
      detectSessionInUrl: false,
      autoRefreshToken: true,
      persistSession: true,
      storageKey,
      storage: {
        getItem: (name) => window.sessionStorage.getItem(name),
        removeItem: (name) => window.sessionStorage.removeItem(name),
        setItem(name, value) {
          if (name === storageKey) {
            // Supabase may include Google provider credentials in the initial sign-in session.
            const session = JSON.parse(value);
            delete session.provider_token;
            delete session.provider_refresh_token;
            value = JSON.stringify(session);
          }
          window.sessionStorage.setItem(name, value);
        },
      },
    },
  });
  return client;
}

type Account = { id: string; email: string };
type Current = Account & { googleId: string; revision?: string | null };
let current: Current | undefined;
let initializing: Promise<Account | null> | undefined;

function reset() {
  current = undefined;
  clearGmail();
}

function owner() {
  if (!current) throw new Error(sessionError);
  return current;
}

function googleSubject(user: User | null) {
  return user?.identities?.find((identity) => identity.provider === "google")?.id;
}

export async function signIn(): Promise<void> {
  const { error } = await db().auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${window.location.origin}/` },
  });
  if (error) throw new Error("Could not start Google sign-in. Try again.");
}

async function restore(): Promise<Account | null> {
  const { searchParams, hash, pathname } = new URL(window.location.href);
  const fragment = new URLSearchParams(hash.slice(1));
  const code = searchParams.get("code");
  const invalid = ["error", "error_description", "access_token", "refresh_token"]
    .some((key) => fragment.has(key) || searchParams.has(key));
  if (code || invalid) {
    window.history.replaceState(window.history.state, "", pathname);
    if (invalid || !code) throw new Error(callbackError);
    const flowId = searchParams.get("sb_flow_id");
    const { error } = await db().auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
    if (error) throw new Error(callbackError);
  }

  const { data, error } = await db().auth.getSession();
  if (error) throw new Error(sessionError);
  if (!data.session) {
    reset();
    return null;
  }
  const result = await db().auth.getUser();
  const user = result.data.user;
  const googleId = googleSubject(user);
  if (result.error || !user?.email || !googleId) {
    reset();
    throw new Error(sessionError);
  }
  if (current?.id !== user.id || current.googleId !== googleId) {
    reset();
    current = { id: user.id, email: user.email, googleId };
  }
  prepareGoogle();
  return { id: user.id, email: user.email };
}

export async function getAccount(): Promise<Account | null> {
  if (!isConfigured() || typeof window === "undefined") return null;
  // React can mount twice. A PKCE code may be exchanged only once.
  initializing ??= restore().finally(() => { initializing = undefined; });
  return initializing;
}

export async function getGmailToken(): Promise<string> {
  const account = owner();
  return authorizeGmail(googleClientId!, account.googleId, async () => {
    const { data, error } = await db().auth.getUser();
    return !error && current === account && data.user?.id === account.id &&
      googleSubject(data.user) === account.googleId;
  });
}

export async function disconnectGmail(): Promise<void> {
  await revokeGmail();
}

export async function loadFlights(): Promise<Flight[]> {
  const account = owner();
  const { data, error } = await db().from("airlog_passports")
    .select("revision,flights").eq("user_id", account.id).maybeSingle();
  if (current !== account) throw new Error(sessionError);
  if (error) throw new Error("Could not load your passport. Check your connection and sign in again.");
  account.revision = data?.revision ?? null;
  return data?.flights ?? [];
}

function flightFields({ id, date, from, to, number, airline, status, reason, bookingKey }: Flight): Flight {
  const record = { id, date, from, to, number, airline, status, reason, bookingKey };
  if (Object.values(record).some((value) => value !== undefined && typeof value !== "string") ||
      (bookingKey !== undefined && !/^[0-9a-f]{64}$/.test(bookingKey))) {
    throw new Error("Unexpected flight details. Check the import before saving.");
  }
  return record;
}

export async function saveFlights(flights: Flight[]): Promise<void> {
  const account = owner();
  if (account.revision === undefined) throw new Error("Load your passport before saving changes.");
  const values = { flights: flights.map(flightFields), revision: crypto.randomUUID() };
  const table = db().from("airlog_passports");
  const query = account.revision === null
    ? table.insert({ user_id: account.id, ...values })
    : table.update(values).eq("user_id", account.id).eq("revision", account.revision);
  const { error, data } = await query.select("revision").maybeSingle();
  if (current !== account) throw new Error(sessionError);
  if (error?.code === "23505" || (!error && !data)) {
    throw new Error("Your passport changed elsewhere. Reload before saving again.");
  }
  if (error || !data) throw new Error("Could not save your flights. Check the details and your connection.");
  account.revision = data.revision;
}

export async function signOut(): Promise<void> {
  reset();
  try {
    const { error } = await db().auth.signOut({ scope: "local" });
    if (error) throw new Error("Signed out locally. Could not confirm the session ended on Supabase.");
  } finally {
    window.sessionStorage.removeItem(storageKey);
  }
}

export async function deleteAccount(): Promise<void> {
  const account = owner();
  const { error } = await db().rpc("airlog_delete_account", { expected_user: account.id });
  if (error) throw new Error("Could not delete your account. Sign in again and retry.");
  // Account removal must work even without a live Gmail token or a Google connection.
  await Promise.allSettled([revokeGmail(), signOut()]);
}
