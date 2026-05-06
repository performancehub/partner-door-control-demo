import { NextRequest, NextResponse } from "next/server";
import { getRequestApiBaseUrl, getRequestApiKey } from "@/lib/keySession";
import {
  partnerApiRequest,
  toApiErrorResponse
} from "@/lib/performanceHubClient";
import type { ApiEnvelope, Facility } from "@/lib/types";

export async function GET(request: NextRequest) {
  const apiKey = getRequestApiKey(request);

  if (!apiKey) {
    return NextResponse.json(
      { message: "Configure a partner API key first." },
      { status: 401 }
    );
  }

  try {
    const facilities = await partnerApiRequest<ApiEnvelope<Facility[]>>(
      apiKey,
      "/facilities",
      {},
      getRequestApiBaseUrl(request)
    );

    return NextResponse.json(facilities);
  } catch (error) {
    const { status, body } = toApiErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
