import type { ApiErrorBody } from "./types";

export const PARTNER_API_ENDPOINTS = {
  stage: "https://stage.partner-api.performancehub.co/partner/v1",
  production: "https://partner-api.performancehub.co/partner/v1"
} as const;

export type PartnerApiEnvironment = keyof typeof PARTNER_API_ENDPOINTS;

const ALLOWED_HOSTS = new Set([
  "stage.partner-api.performancehub.co",
  "partner-api.performancehub.co"
]);

export class PartnerApiError extends Error {
  status: number;
  reason?: string;
  body?: unknown;
  endpoint: string;
  method: string;

  constructor({
    message,
    status,
    reason,
    body,
    endpoint,
    method
  }: {
    message: string;
    status: number;
    reason?: string;
    body?: unknown;
    endpoint: string;
    method: string;
  }) {
    super(message);
    this.name = "PartnerApiError";
    this.status = status;
    this.reason = reason;
    this.body = body;
    this.endpoint = endpoint;
    this.method = method;
  }
}

export function getPartnerApiBaseUrl(input?: string) {
  return resolvePartnerApiBaseUrl(input || process.env.PH_PARTNER_API_BASE_URL);
}

export function resolvePartnerApiBaseUrl(input?: string) {
  if (!input) {
    return PARTNER_API_ENDPOINTS.stage;
  }

  if (input === "stage" || input === "production") {
    return PARTNER_API_ENDPOINTS[input];
  }

  const withProtocol = /^https?:\/\//.test(input)
    ? input
    : `https://${input}`;
  const url = new URL(withProtocol);

  if (!ALLOWED_HOSTS.has(url.hostname)) {
    throw new Error(
      "Partner API endpoint must be stage.partner-api.performancehub.co or partner-api.performancehub.co."
    );
  }

  url.protocol = "https:";
  url.pathname = "/partner/v1";
  url.search = "";
  url.hash = "";

  return url.toString().replace(/\/$/, "");
}

export function getBasicAuthHeader(apiKey: string) {
  return `Basic ${Buffer.from(`${apiKey}:`).toString("base64")}`;
}

export async function partnerApiRequest<T>(
  apiKey: string,
  path: string,
  init: RequestInit = {},
  apiBaseUrl?: string
) {
  const baseUrl = getPartnerApiBaseUrl(apiBaseUrl);
  const endpoint = `${baseUrl}${path}`;
  const method = init.method || "GET";
  const response = await fetch(endpoint, {
    ...init,
    headers: {
      Authorization: getBasicAuthHeader(apiKey),
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers
    },
    cache: "no-store"
  });

  const body = await readJson(response);

  if (!response.ok) {
    const errorBody = body as ApiErrorBody | null;
    const reason = errorBody?.reason || errorBody?.error || errorBody?.status;
    const upstreamMessage =
      errorBody?.message ||
      reason ||
      `Partner API request failed with ${response.status}`;
    const message = `Partner API ${method} ${endpoint} failed with HTTP ${response.status}: ${upstreamMessage}`;

    throw new PartnerApiError({
      message,
      status: response.status,
      reason,
      body,
      endpoint,
      method
    });
  }

  return body as T;
}

export async function validatePartnerKey(apiKey: string, apiBaseUrl?: string) {
  await partnerApiRequest<{ message: string }>(
    apiKey,
    "/auth/ping",
    {},
    apiBaseUrl
  );
}

async function readJson(response: Response) {
  const text = await response.text();

  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { message: text };
  }
}

export function toApiErrorResponse(error: unknown) {
  if (error instanceof PartnerApiError) {
    return {
      status: error.status,
      body: {
        message: error.message,
        reason: error.reason,
        partnerApiStatus: error.status,
        partnerApiEndpoint: error.endpoint,
        partnerApiMethod: error.method,
        partnerApiBody: error.body
      }
    };
  }

  if (error instanceof Error) {
    return {
      status: 500,
      body: {
        message: error.message
      }
    };
  }

  return {
    status: 500,
    body: {
      message: "Unexpected server error"
    }
  };
}
