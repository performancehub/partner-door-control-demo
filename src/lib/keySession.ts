import { randomUUID } from "crypto";
import type { NextRequest, NextResponse } from "next/server";

export const KEY_SESSION_COOKIE = "ph_partner_key_session";

const sessionStore = globalThis as typeof globalThis & {
  __phPartnerKeySessions?: Map<string, KeySession>;
};

type KeySession = {
  apiKey: string;
  apiBaseUrl: string;
};

const keySessions =
  sessionStore.__phPartnerKeySessions ?? new Map<string, KeySession>();

sessionStore.__phPartnerKeySessions = keySessions;

export function createKeySession(apiKey: string, apiBaseUrl: string) {
  const sessionId = randomUUID();
  keySessions.set(sessionId, { apiKey, apiBaseUrl });

  return sessionId;
}

export function getKeySession(sessionId?: string) {
  if (!sessionId) {
    return undefined;
  }

  return keySessions.get(sessionId);
}

export function deleteKeySession(sessionId?: string) {
  if (!sessionId) {
    return;
  }

  keySessions.delete(sessionId);
}

export function getRequestApiKey(request: NextRequest) {
  return (
    process.env.PH_PARTNER_SECRET_KEY ||
    getKeySession(request.cookies.get(KEY_SESSION_COOKIE)?.value)?.apiKey
  );
}

export function getRequestApiBaseUrl(request: NextRequest) {
  return (
    process.env.PH_PARTNER_API_BASE_URL ||
    getKeySession(request.cookies.get(KEY_SESSION_COOKIE)?.value)?.apiBaseUrl
  );
}

export function getRequestKeySource(request: NextRequest) {
  if (process.env.PH_PARTNER_SECRET_KEY) {
    return "environment";
  }

  if (getKeySession(request.cookies.get(KEY_SESSION_COOKIE)?.value)) {
    return "browser-entered session";
  }

  return null;
}

export function setSessionCookie(response: NextResponse, sessionId: string) {
  response.cookies.set(KEY_SESSION_COOKIE, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/"
  });
}

export function clearSessionCookie(response: NextResponse) {
  response.cookies.set(KEY_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0
  });
}
