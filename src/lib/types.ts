export type ApiEnvelope<T> = {
  data: T;
};

export type ApiErrorBody = {
  error?: string;
  message?: string;
  reason?: string;
  status?: string;
};

export type Facility = {
  facility_id: string;
  org_id: string;
  name: string;
  brand?: string;
  website_url?: string;
  place_data?: {
    formatted_address?: string;
    country?: {
      iso_code?: string;
      full_name?: string;
    };
    province?: {
      abbreviation?: string;
      full_name?: string;
    };
    city?: {
      short_name?: string;
      full_name?: string;
    };
  };
  timezone?: string;
};

export type Door = {
  door_id: string;
  facility_id: string;
  linking_identifier?: string;
  name: string;
  zone?: string;
  status?: "online" | "offline" | string;
  online?: boolean;
  relay_state?: "locked" | "unlocked" | string;
  maintenance_mode?: "off" | "force-open" | "force-closed" | string;
  hold_time_seconds?: number;
  last_seen?: string;
};

export type UnlockRequest = {
  facility_id?: string;
  linking_identifier?: string;
  member_id: string;
  first_name: string;
  last_name: string;
  full_name?: string;
  check_in_id?: string;
  idempotency_key?: string;
};

export type UnlockSuccess = {
  status: "unlocked";
  door_id: string;
  facility_id: string;
  event_id?: string;
  command_id?: string;
  hold_time_seconds?: number;
  confirmed_at?: string;
};

export type UnlockFailure = {
  status: "failed";
  reason: string;
  door_id?: string;
  facility_id?: string;
  event_id?: string;
};

export type UnlockResponse = UnlockSuccess | UnlockFailure;
