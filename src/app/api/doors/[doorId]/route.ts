import { NextRequest, NextResponse } from "next/server";
import { getRequestApiBaseUrl, getRequestApiKey } from "@/lib/keySession";
import {
  partnerApiRequest,
  toApiErrorResponse
} from "@/lib/performanceHubClient";
import type { ApiEnvelope, Door } from "@/lib/types";

type RouteContext = {
  params: Promise<{
    doorId: string;
  }>;
};

export async function GET(request: NextRequest, context: RouteContext) {
  const apiKey = getRequestApiKey(request);

  if (!apiKey) {
    return NextResponse.json(
      { message: "Configure a partner API key first." },
      { status: 401 }
    );
  }

  const { doorId } = await context.params;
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

  if (!facilityId && !linkingIdentifier) {
    return NextResponse.json(
      { message: "Provide either facility_id or linking_identifier." },
      { status: 400 }
    );
  }

  try {
    const door = await partnerApiRequest<ApiEnvelope<Door>>(
      apiKey,
      `/access-control/doors/${encodeURIComponent(doorId)}?${query}`,
      {},
      getRequestApiBaseUrl(request)
    );

    return NextResponse.json(door);
  } catch (error) {
    const { status, body } = toApiErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
