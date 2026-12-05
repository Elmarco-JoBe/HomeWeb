import "server-only";

export const NETATMO_SCOPE = "read_thermostat write_thermostat";

type Tokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
};

export async function exchangeNetatmoToken(
  params: URLSearchParams,
  fetcher: typeof fetch = fetch,
): Promise<Tokens> {
  const response = await fetcher("https://api.netatmo.com/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params,
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`Netatmo OAuth HTTP ${response.status}`);
  }
  const body: unknown = await response.json();
  if (!body || typeof body !== "object") throw new Error("Invalid Netatmo OAuth response");
  const value = body as Record<string, unknown>;
  if (
    typeof value.access_token !== "string" || !value.access_token ||
    typeof value.refresh_token !== "string" || !value.refresh_token ||
    typeof value.expires_in !== "number" || !Number.isFinite(value.expires_in) ||
    value.expires_in <= 0 || value.expires_in > 2_592_000
  ) {
    throw new Error("Invalid Netatmo OAuth response");
  }
  return {
    accessToken: value.access_token,
    refreshToken: value.refresh_token,
    expiresAt: new Date(Date.now() + value.expires_in * 1000).toISOString(),
  };
}

export function netatmoConfig() {
  const clientId = process.env.NETATMO_CLIENT_ID;
  const clientSecret = process.env.NETATMO_CLIENT_SECRET;
  const redirectUri = process.env.NETATMO_REDIRECT_URI;
  const ownerId = process.env.NETATMO_CONNECT_USER_ID;
  if (!clientId || !clientSecret || !redirectUri || !ownerId) {
    throw new Error("Netatmo OAuth is not configured");
  }
  const url = new URL(redirectUri);
  if (
    (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) ||
    url.pathname !== "/api/netatmo/callback" || url.search || url.hash || url.username || url.password
  ) {
    throw new Error("Invalid Netatmo redirect URI");
  }
  return { clientId, clientSecret, redirectUri, ownerId };
}
