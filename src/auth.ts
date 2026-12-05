let accessToken: string | null = null;

export type AuthResult = {
  accessToken?: string;
  token?: string;
  user?: unknown;
};

export function getAccessToken() {
  return accessToken;
}

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export async function postAuth<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    credentials: "include",
    body: body ? JSON.stringify(body) : undefined,
  });

  const result = await response.json().catch(() => null) as (T & { message?: string; error?: string }) | null;
  if (!response.ok) {
    const message = result?.message || result?.error || "Authentication failed.";
    throw new Error(message);
  }
  return (result ?? {}) as T;
}

export function setAccessTokenFromResult(result: AuthResult) {
  const token = result.accessToken || result.token;
  setAccessToken(typeof token === "string" ? token : null);
  return token;
}
