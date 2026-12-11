import { timingSafeEqual } from "node:crypto";

export function isPiTokenConfigured(): boolean {
  const token = process.env.HOMEWEB_PI_STATUS_TOKEN;
  return typeof token === "string" && /^[0-9a-f]{64}$/i.test(token);
}

export function hasValidPiToken(request: Request): boolean {
  const expectedToken = process.env.HOMEWEB_PI_STATUS_TOKEN;
  const match = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i);
  if (!expectedToken || !isPiTokenConfigured() || !match) return false;
  const expected = Buffer.from(expectedToken);
  const provided = Buffer.from(match[1]);
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}
