export type SessionCookieOptions = { httpOnly: true; secure: boolean; sameSite: "lax"; path: "/"; maxAge?: number };
export function sessionCookieName(production: boolean) { return production ? "__Host-boostora_session" : "boostora_session"; }
export function sessionCookieOptions(production: boolean, remember: boolean): SessionCookieOptions {
  return { httpOnly: true, secure: production, sameSite: "lax", path: "/", ...(remember ? { maxAge: 30 * 24 * 60 * 60 * 1000 } : {}) };
}

export function isAllowedFrontendOrigin(requestOrigin: string | undefined, frontendOrigin: string): boolean {
  return !!requestOrigin && requestOrigin === frontendOrigin;
}
