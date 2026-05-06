import { NextRequest, NextResponse } from "next/server";
import { getRequestApiBaseUrl, getRequestApiKey } from "@/lib/keySession";
import {
  partnerApiRequest,
  toApiErrorResponse
} from "@/lib/performanceHubClient";
import type { ApiEnvelope, Door } from "@/lib/types";

export async function GET(request: NextRequest) {
  const apiKey = getRequestApiKey(request);

  if (!apiKey) {
    return NextResponse.json(
      { message: "Configure a partner API key first." },
      { status: 401 }
    );
  }

  const searchParams = request.nextUrl.searchParams;
  const facilityId = searchParams.get("facility_id");
  const linkingIdentifier = searchParams.get("linking_identifier");
  const query = new URLSearchParams();

  if (facilityId) {
    query.set("facility_id", facilityId);
  }

  if (linkingIdentifier) {
    query.set("linking_identifier", linkingIdentifier);
  }

  try {
    const doors = await partnerApiRequest<ApiEnvelope<Door[]>>(
      apiKey,
      `/access-control/doors${query.size ? `?${query}` : ""}`,
      {},
      getRequestApiBaseUrl(request)
    );

    return NextResponse.json(doors);
  } catch (error) {
    const { status, body } = toApiErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
