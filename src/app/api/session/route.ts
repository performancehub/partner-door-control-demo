import { NextRequest, NextResponse } from "next/server";
import {
  clearSessionCookie,
  createKeySession,
  deleteKeySession,
  getRequestApiBaseUrl,
  getRequestKeySource,
  KEY_SESSION_COOKIE,
  setSessionCookie
} from "@/lib/keySession";
import {
  getPartnerApiBaseUrl,
  resolvePartnerApiBaseUrl,
  toApiErrorResponse,
  validatePartnerKey
} from "@/lib/performanceHubClient";

export async function GET(request: NextRequest) {
  const source = getRequestKeySource(request);

  return NextResponse.json({
    configured: Boolean(source),
    source,
    apiBaseUrl: getPartnerApiBaseUrl(getRequestApiBaseUrl(request))
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      apiKey?: string;
      apiBaseUrl?: string;
    };
    const apiKey = body.apiKey?.trim();
    const apiBaseUrl = resolvePartnerApiBaseUrl(body.apiBaseUrl || "stage");

    if (!apiKey) {
      return NextResponse.json(
        { message: "Enter a Performance Hub partner API key." },
        { status: 400 }
      );
    }

    await validatePartnerKey(apiKey, apiBaseUrl);

    const previousSessionId = request.cookies.get(KEY_SESSION_COOKIE)?.value;
    deleteKeySession(previousSessionId);

    const sessionId = createKeySession(apiKey, apiBaseUrl);
    const response = NextResponse.json({
      configured: true,
      source: "browser-entered session",
      apiBaseUrl
    });

    setSessionCookie(response, sessionId);

    return response;
  } catch (error) {
    const { status, body } = toApiErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

export async function DELETE(request: NextRequest) {
  deleteKeySession(request.cookies.get(KEY_SESSION_COOKIE)?.value);

  const response = NextResponse.json({
    configured: Boolean(process.env.PH_PARTNER_SECRET_KEY),
    source: process.env.PH_PARTNER_SECRET_KEY ? "environment" : null,
    apiBaseUrl: getPartnerApiBaseUrl(process.env.PH_PARTNER_API_BASE_URL)
  });

  clearSessionCookie(response);

  return response;
}
