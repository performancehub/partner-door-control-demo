import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getRequestApiBaseUrl, getRequestApiKey } from "@/lib/keySession";
import {
  partnerApiRequest,
  toApiErrorResponse
} from "@/lib/performanceHubClient";
import type { UnlockRequest, UnlockResponse } from "@/lib/types";

type RouteContext = {
  params: Promise<{
    doorId: string;
  }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  const apiKey = getRequestApiKey(request);

  if (!apiKey) {
    return NextResponse.json(
      { message: "Configure a partner API key first." },
      { status: 401 }
    );
  }

  try {
    const { doorId } = await context.params;
    const body = (await request.json()) as UnlockRequest;

    if (!body.facility_id && !body.linking_identifier) {
      return NextResponse.json(
        { message: "Provide either facility_id or linking_identifier." },
        { status: 400 }
      );
    }

    if (!body.member_id || !body.first_name || !body.last_name) {
      return NextResponse.json(
        {
          message:
            "member_id, first_name, and last_name are required to unlock a door."
        },
        { status: 400 }
      );
    }

    const unlockBody: UnlockRequest = {
      ...body,
      full_name:
        body.full_name || `${body.first_name.trim()} ${body.last_name.trim()}`,
      idempotency_key: body.idempotency_key || `sample_${randomUUID()}`
    };

    const unlockResult = await partnerApiRequest<UnlockResponse>(
      apiKey,
      `/access-control/doors/${encodeURIComponent(doorId)}/unlock`,
      {
        method: "POST",
        body: JSON.stringify(unlockBody)
      },
      getRequestApiBaseUrl(request)
    );

    return NextResponse.json(unlockResult);
  } catch (error) {
    const { status, body } = toApiErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
