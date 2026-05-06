"use client";

import Image from "next/image";
import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import type { ApiEnvelope, Door, Facility, UnlockResponse } from "@/lib/types";

type SessionStatus = {
  configured: boolean;
  source: string | null;
  apiBaseUrl: string;
};

type MemberForm = {
  member_id: string;
  first_name: string;
  last_name: string;
  check_in_id: string;
};

type ApiLog = {
  id: string;
  timestamp: string;
  type: "partner" | "internal";
  method: string;
  url: string;
  docsUrl?: string;
  status: number;
  durationMs: number;
  requestBody?: unknown;
  responseBody: unknown;
};

type RelayCountdowns = Record<string, number>;

const defaultMemberForm: MemberForm = {
  member_id: "mem_12345",
  first_name: "Jane",
  last_name: "Smith",
  check_in_id: ""
};

const partnerApiEndpoints = [
  {
    label: "Stage",
    value: "https://stage.partner-api.performancehub.co/partner/v1"
  },
  {
    label: "Production",
    value: "https://partner-api.performancehub.co/partner/v1"
  }
];

const partnerDocsUrl =
  process.env.NEXT_PUBLIC_PH_PARTNER_DOCS_URL ||
  "https://docs.performancehub.co/api-docs/partner";

export default function Home() {
  const [session, setSession] = useState<SessionStatus | null>(null);
  const [apiBaseUrl, setApiBaseUrl] = useState(partnerApiEndpoints[0].value);
  const [apiKey, setApiKey] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [selectedFacilityId, setSelectedFacilityId] = useState("");
  const [doors, setDoors] = useState<Door[]>([]);
  const [selectedDoorId, setSelectedDoorId] = useState("");
  const [memberForm, setMemberForm] = useState(defaultMemberForm);
  const [unlockResult, setUnlockResult] = useState<UnlockResponse | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<"dashboard" | "settings">(
    "dashboard"
  );
  const [apiLogs, setApiLogs] = useState<ApiLog[]>([]);
  const [devToolbarOpen, setDevToolbarOpen] = useState(false);
  const [showInternalApiLogs, setShowInternalApiLogs] = useState(false);
  const [apiLogSearch, setApiLogSearch] = useState("");
  const [relayCountdowns, setRelayCountdowns] = useState<RelayCountdowns>({});
  const apiBaseUrlRef = useRef(apiBaseUrl);

  useEffect(() => {
    apiBaseUrlRef.current = apiBaseUrl;
  }, [apiBaseUrl]);

  useEffect(() => {
    const hasActiveCountdown = Object.values(relayCountdowns).some(
      (seconds) => seconds > 0
    );

    if (!hasActiveCountdown) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setRelayCountdowns((currentCountdowns) => {
        const nextCountdowns: RelayCountdowns = {};

        for (const [doorId, seconds] of Object.entries(currentCountdowns)) {
          const nextSeconds = seconds - 1;

          if (nextSeconds > 0) {
            nextCountdowns[doorId] = nextSeconds;
          }
        }

        return nextCountdowns;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [relayCountdowns]);

  const selectedFacility = useMemo(
    () =>
      facilities.find(
        (facility) => facility.facility_id === selectedFacilityId
      ),
    [facilities, selectedFacilityId]
  );

  const selectedDoor = useMemo(
    () => doors.find((door) => door.door_id === selectedDoorId),
    [doors, selectedDoorId]
  );

  const apiRequest = useCallback(
    async <T,>(url: string, init: RequestInit = {}) => {
      const startedAt = performance.now();
      const method = init.method || "GET";
      const requestBody = parseJsonBody(init.body);
      const partnerUrl = getPartnerApiUrlForLocalRequest(
        url,
        method,
        requestBody,
        apiBaseUrlRef.current
      );
      const internalUrl = getInternalApiUrl(url);
      const response = await fetch(url, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          ...init.headers
        }
      });
      const responseBody = await response.json().catch(() => null);
      const timestamp = new Date().toISOString();
      const durationMs = Math.round(performance.now() - startedAt);
      const redactedRequestBody = redactSecrets(requestBody);
      const redactedResponseBody = redactSecrets(responseBody);

      setApiLogs((currentLogs) =>
        [
          ...(partnerUrl
            ? [
                {
                  id: `${Date.now()}-${Math.random().toString(36).slice(2)}-partner`,
                  timestamp,
                  type: "partner" as const,
                  method,
                  url: partnerUrl,
                  docsUrl: getDocsUrlForApiRequest(partnerUrl, method),
                  status: getPartnerApiStatus(response.status, responseBody),
                  durationMs,
                  requestBody: redactedRequestBody,
                  responseBody: redactedResponseBody
                }
              ]
            : []),
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2)}-internal`,
            timestamp,
            type: "internal" as const,
            method,
            url: internalUrl,
            status: response.status,
            durationMs,
            requestBody: redactedRequestBody,
            responseBody: redactedResponseBody
          },
          ...currentLogs
        ].slice(0, 50)
      );

      if (!response.ok) {
        throw new Error(
          responseBody?.message ||
            responseBody?.reason ||
            `Request failed with HTTP ${response.status}`
        );
      }

      return responseBody as T;
    },
    []
  );

  const loadSession = useCallback(async () => {
    const status = await apiRequest<SessionStatus>("/api/session");
    setSession(status);
    setApiBaseUrl(status.apiBaseUrl);
    return status;
  }, [apiRequest]);

  const loadFacilities = useCallback(async () => {
    setLoading("facilities");
    setError(null);

    try {
      const response =
        await apiRequest<ApiEnvelope<Facility[]>>("/api/facilities");
      const nextFacilities = response.data || [];

      setFacilities(nextFacilities);
      setSelectedFacilityId((current) =>
        nextFacilities.some((facility) => facility.facility_id === current)
          ? current
          : nextFacilities[0]?.facility_id || ""
      );
    } catch (nextError) {
      setError(getErrorMessage(nextError));
    } finally {
      setLoading(null);
    }
  }, [apiRequest]);

  const loadDoors = useCallback(async (facilityId: string) => {
    if (!facilityId) {
      setDoors([]);
      setSelectedDoorId("");
      return;
    }

    setLoading("doors");
    setError(null);
    setUnlockResult(null);

    try {
      const response = await apiRequest<ApiEnvelope<Door[]>>(
        `/api/doors?facility_id=${encodeURIComponent(facilityId)}`
      );
      const nextDoors = response.data || [];

      setDoors(nextDoors);
      setSelectedDoorId((current) =>
        nextDoors.some((door) => door.door_id === current)
          ? current
          : nextDoors[0]?.door_id || ""
      );
    } catch (nextError) {
      setError(getErrorMessage(nextError));
    } finally {
      setLoading(null);
    }
  }, [apiRequest]);

  useEffect(() => {
    loadSession()
      .then((status) => {
        if (status.configured) {
          return loadFacilities();
        }
        return undefined;
      })
      .catch((nextError) => setError(getErrorMessage(nextError)));
  }, [loadFacilities, loadSession]);

  useEffect(() => {
    if (session?.configured && selectedFacilityId) {
      loadDoors(selectedFacilityId);
    }
  }, [loadDoors, selectedFacilityId, session?.configured]);

  async function handleSaveKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading("session");
    setError(null);
    setMessage(null);

    try {
      const status = await apiRequest<SessionStatus>("/api/session", {
        method: "POST",
        body: JSON.stringify({ apiKey, apiBaseUrl })
      });

      setSession(status);
      setApiBaseUrl(status.apiBaseUrl);
      setApiKey("");
      setActiveView("dashboard");
      setMessage("Partner API key verified and stored in the local server session.");
      await loadFacilities();
    } catch (nextError) {
      setError(getErrorMessage(nextError));
    } finally {
      setLoading(null);
    }
  }

  async function handleClearKey() {
    setLoading("session");
    setError(null);
    setMessage(null);

    try {
      const status = await apiRequest<SessionStatus>("/api/session", {
        method: "DELETE"
      });

      setSession(status);
      setApiBaseUrl(status.apiBaseUrl);
      setFacilities([]);
      setDoors([]);
      setSelectedFacilityId("");
      setSelectedDoorId("");
      setUnlockResult(null);
      setActiveView(status.configured ? "settings" : "dashboard");
      setMessage(
        status.configured
          ? "Cleared the browser-entered session. The environment key is still configured."
          : "Cleared the local key session."
      );
    } catch (nextError) {
      setError(getErrorMessage(nextError));
    } finally {
      setLoading(null);
    }
  }

  async function handleRefreshDoor(doorId: string, quiet = false) {
    if (!selectedFacilityId) {
      return;
    }

    setLoading(`door-${doorId}`);
    setError(null);

    try {
      const response = await apiRequest<ApiEnvelope<Door>>(
        `/api/doors/${encodeURIComponent(
          doorId
        )}?facility_id=${encodeURIComponent(selectedFacilityId)}`
      );

      setDoors((currentDoors) =>
        currentDoors.map((door) =>
          door.door_id === doorId ? response.data : door
        )
      );
      if (!quiet) {
        setMessage(`Refreshed ${response.data.name}.`);
      }
    } catch (nextError) {
      setError(getErrorMessage(nextError));
    } finally {
      setLoading(null);
    }
  }

  async function handleUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedDoor || !selectedFacilityId) {
      setError("Choose a facility and door first.");
      return;
    }

    setLoading("unlock");
    setError(null);
    setMessage(null);
    setUnlockResult(null);

    try {
      const response = await apiRequest<UnlockResponse>(
        `/api/doors/${encodeURIComponent(selectedDoor.door_id)}/unlock`,
        {
          method: "POST",
          body: JSON.stringify({
            facility_id: selectedFacilityId,
            member_id: memberForm.member_id,
            first_name: memberForm.first_name,
            last_name: memberForm.last_name,
            check_in_id: memberForm.check_in_id || undefined
          })
        }
      );

      setUnlockResult(response);
      setMessage(
        response.status === "unlocked"
          ? `${selectedDoor.name} confirmed unlocked.`
          : `Unlock failed: ${response.reason}`
      );
      if (response.status === "unlocked") {
        setRelayCountdowns((currentCountdowns) => ({
          ...currentCountdowns,
          [selectedDoor.door_id]:
            response.hold_time_seconds || selectedDoor.hold_time_seconds || 10
        }));
      }
      await handleRefreshDoor(selectedDoor.door_id, true);
    } catch (nextError) {
      setError(getErrorMessage(nextError));
    } finally {
      setLoading(null);
    }
  }

  const isConfigured = Boolean(session?.configured);

  if (!isConfigured) {
    return (
      <main className="page onboarding-page">
        <div className="onboarding-shell">
          <section className="onboarding-copy">
            <div className="brand standalone">
              <span className="brand-mark" aria-hidden="true">
                <Image
                  src="/demo-partner-logo.png"
                  alt=""
                  width={156}
                  height={90}
                  priority
                />
              </span>
              <div>
                <strong>Partner Door Control Demo</strong>
                <span>Performance Hub</span>
              </div>
            </div>
            <h2>Let&apos;s get started</h2>
            <p className="lead">
              This is a sample project partners can reference when connecting
              their own access control experience to the Performance Hub
              Door/Gate Controller.
            </p>
            <div className="feature-list">
              <b>Key Features:</b>
              <span>Server-side Basic Auth</span>
              <span>Stage or production endpoints</span>
              <span>Door discovery and unlock workflow</span>
            </div>
          </section>

          <section className="card setup-card setup-card-large">
            <div>
              <p className="eyebrow">First-time setup</p>
              <h2>Connect your partner key</h2>
              <p className="muted small">
                The key is posted to this local server, stored in memory, and
                referenced by an httpOnly cookie. It is not stored in
                localStorage.
              </p>
            </div>

            <span className="pill warning">
              {session ? "Key not configured" : "Checking local session..."}
            </span>

            {message ? <div className="notice success">{message}</div> : null}
            {error ? <div className="notice error">{error}</div> : null}

            <form className="stack" onSubmit={handleSaveKey}>
              <label>
                Partner API endpoint
                <select
                  value={apiBaseUrl}
                  onChange={(event) => setApiBaseUrl(event.target.value)}
                  disabled={loading === "session"}
                >
                  {partnerApiEndpoints.map((endpoint) => (
                    <option key={endpoint.value} value={endpoint.value}>
                      {endpoint.label} - {new URL(endpoint.value).hostname}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Partner API secret key
                <span className="password-field">
                  <input
                    type={showApiKey ? "text" : "password"}
                    value={apiKey}
                    onChange={(event) => setApiKey(event.target.value)}
                    placeholder="sk_live_..."
                    autoComplete="off"
                  />
                  <button
                    aria-label={showApiKey ? "Hide API key" : "Show API key"}
                    type="button"
                    onClick={() => setShowApiKey((current) => !current)}
                  >
                    <i
                      className={`fa-solid ${
                        showApiKey ? "fa-eye-slash" : "fa-eye"
                      }`}
                    />
                  </button>
                </span>
              </label>
              <button
                className="button full-width"
                disabled={loading === "session" || !apiKey.trim()}
                type="submit"
              >
                {loading === "session" ? (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    Verifying key...
                  </>
                ) : (
                  "Verify key and open dashboard"
                )}
              </button>
            </form>
          </section>
        </div>
        <DevToolbar
          logs={apiLogs}
          open={devToolbarOpen}
          showInternal={showInternalApiLogs}
          search={apiLogSearch}
          onToggle={() => setDevToolbarOpen((current) => !current)}
          onClear={() => setApiLogs([])}
          onShowInternalChange={setShowInternalApiLogs}
          onSearchChange={setApiLogSearch}
        />
      </main>
    );
  }

  return (
    <main className="page">
      <div className="shell">
        <header className="topbar">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <Image
                src="/demo-partner-logo.png"
                alt=""
                width={156}
                height={90}
                priority
              />
            </span>
            <div>
              <strong>Partner Door Control Demo</strong>
              <span>Performance Hub</span>
            </div>
          </div>
          <nav className="topnav" aria-label="Demo sections">
            <button
              className={activeView === "dashboard" ? "active" : ""}
              type="button"
              onClick={() => setActiveView("dashboard")}
            >
              Dashboard
            </button>
            <button
              className={activeView === "settings" ? "active" : ""}
              type="button"
              onClick={() => setActiveView("settings")}
            >
              Settings
            </button>
            <details className="nav-dropdown">
              <summary>Partner Console</summary>
              <div className="nav-dropdown-menu">
                <a
                  href="https://stage.partner-api.performancehub.co/partner/v1/console"
                  target="_blank"
                  rel="noreferrer"
                >
                  Stage / Sandbox
                </a>
                <a
                  href="https://partner-api.performancehub.co/partner/v1/console"
                  target="_blank"
                  rel="noreferrer"
                >
                  Production
                </a>
              </div>
            </details>
            <button
              className="danger-link"
              disabled={loading === "session"}
              type="button"
              onClick={handleClearKey}
            >
              Reset Session / Logout
            </button>
          </nav>
        </header>

        {message ? <div className="notice success">{message}</div> : null}
        {error ? <div className="notice error">{error}</div> : null}

        <div
          className={
            activeView === "settings"
              ? "dashboard-layout settings-layout"
              : "dashboard-layout"
          }
        >
          {activeView === "dashboard" ? (
            <aside className="sidebar">
              <section className="card panel facility-panel" id="facilities">
                <div className="panel-header">
                  <div>
                    <p className="eyebrow">Step 1</p>
                    <h2>Discover facilities</h2>
                  </div>
                </div>
                {loading === "facilities" && !facilities.length ? (
                  <LoadingState label="Loading facilities..." />
                ) : (
                  <>
                    <div className="field-with-action">
                      <label>
                        Facility
                        <select
                          value={selectedFacilityId}
                          onChange={(event) =>
                            setSelectedFacilityId(event.target.value)
                          }
                          disabled={
                            !session?.configured || loading === "facilities"
                          }
                        >
                          {!facilities.length ? (
                            <option value="">No facilities loaded</option>
                          ) : null}
                          {facilities.map((facility) => (
                            <option
                              key={facility.facility_id}
                              value={facility.facility_id}
                            >
                              {facility.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        aria-label="Refresh facilities"
                        className="icon-button"
                        disabled={
                          !session?.configured || loading === "facilities"
                        }
                        type="button"
                        onClick={loadFacilities}
                      >
                        {loading === "facilities" ? (
                          <span
                            className="spinner muted-spinner"
                            aria-hidden="true"
                          />
                        ) : (
                          <i className="fa-solid fa-rotate-right" />
                        )}
                      </button>
                    </div>
                    {selectedFacility ? (
                      <div className="facility-details">
                        <Meta
                          label="Brand"
                          value={selectedFacility.brand || "Not provided"}
                        />
                        <Meta
                          label="Address"
                          value={
                            selectedFacility.place_data?.formatted_address ||
                            "Not provided"
                          }
                        />
                        <Meta
                          label="City"
                          value={
                            selectedFacility.place_data?.city?.full_name ||
                            selectedFacility.place_data?.city?.short_name ||
                            "Not provided"
                          }
                        />
                        <Meta
                          label="Timezone"
                          value={selectedFacility.timezone || "Not provided"}
                        />
                        <Meta
                          label="Country"
                          value={
                            selectedFacility.place_data?.country?.full_name ||
                            selectedFacility.place_data?.country?.iso_code ||
                            "Not provided"
                          }
                        />
                        <Meta
                          label="Facility ID"
                          value={selectedFacility.facility_id}
                        />
                      </div>
                    ) : (
                      <p className="muted small">
                        Facilities load automatically after setup.
                      </p>
                    )}
                  </>
                )}
              </section>
            </aside>
          ) : null}

          <div className="dashboard-main">
            {activeView === "settings" ? (
              <section className="card panel settings-panel">
                <div className="panel-header">
                  <div>
                    <p className="eyebrow">Configuration</p>
                    <h2>Partner API settings</h2>
                  </div>
                  <span className="panel-badge">Server-side session</span>
                </div>
                <p className="muted">
                  Change the endpoint or replace the API key used by this local
                  sample. Saving a new key verifies it with `GET /auth/ping`,
                  then reloads facilities and doors automatically.
                </p>
                <form className="settings-form" onSubmit={handleSaveKey}>
                  <label>
                    Partner API endpoint
                    <select
                      value={apiBaseUrl}
                      onChange={(event) => setApiBaseUrl(event.target.value)}
                      disabled={loading === "session"}
                    >
                      {partnerApiEndpoints.map((endpoint) => (
                        <option key={endpoint.value} value={endpoint.value}>
                          {endpoint.label} - {new URL(endpoint.value).hostname}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    New partner API secret key
                    <span className="password-field">
                      <input
                        type={showApiKey ? "text" : "password"}
                        value={apiKey}
                        onChange={(event) => setApiKey(event.target.value)}
                        placeholder="sk_live_..."
                        autoComplete="off"
                      />
                      <button
                        aria-label={showApiKey ? "Hide API key" : "Show API key"}
                        type="button"
                        onClick={() => setShowApiKey((current) => !current)}
                      >
                        <i
                          className={`fa-solid ${
                            showApiKey ? "fa-eye-slash" : "fa-eye"
                          }`}
                        />
                      </button>
                    </span>
                  </label>
                  <div className="row">
                    <button
                      className="button"
                      disabled={loading === "session" || !apiKey.trim()}
                      type="submit"
                    >
                      {loading === "session" ? (
                        <>
                          <span className="spinner" aria-hidden="true" />
                          Verifying key...
                        </>
                      ) : (
                        "Verify and save settings"
                      )}
                    </button>
                    <button
                      className="button secondary"
                      disabled={loading === "session"}
                      type="button"
                      onClick={handleClearKey}
                    >
                      Clear local key session
                    </button>
                  </div>
                </form>
              </section>
            ) : (
              <>
                <section
                  className="door-dashboard-grid"
                  aria-label="Access control demo workflow"
                >
                  <section className="card panel" id="doors">
                    <div className="panel-header">
                      <div>
                        <p className="eyebrow">Step 2</p>
                        <h2>Door/Gate Controllers</h2>
                      </div>
                      <button
                        className="button secondary"
                        disabled={!selectedFacilityId || loading === "doors"}
                        type="button"
                        onClick={() => loadDoors(selectedFacilityId)}
                      >
                        Refresh controllers
                      </button>
                    </div>

                    {loading === "doors" ? (
                      <LoadingState label="Loading Door/Gate Controllers..." />
                    ) : selectedDoor ? (
                      <div className="featured-door-card">
                        <div className="door-title">
                          <div>
                            <h3>{selectedDoor.name}</h3>
                            <p className="muted small">
                              {selectedDoor.zone || "No zone set"}
                            </p>
                          </div>
                          <span
                            className={`status-dot ${
                              selectedDoor.online ||
                              selectedDoor.status === "online"
                                ? "online"
                                : "offline"
                            }`}
                          />
                        </div>
                        <div className="door-meta">
                          <Meta
                            label="Status"
                            value={selectedDoor.status || "unknown"}
                          />
                          <Meta
                            label="Relay"
                            value={formatRelayState(
                              selectedDoor,
                              relayCountdowns[selectedDoor.door_id]
                            )}
                          />
                          <Meta
                            label="Maintenance"
                            value={selectedDoor.maintenance_mode || "unknown"}
                          />
                          <Meta
                            label="Hold time"
                            value={
                              selectedDoor.hold_time_seconds
                                ? `${selectedDoor.hold_time_seconds}s`
                                : "default"
                            }
                          />
                        </div>
                        <p className="muted small">
                          Last seen: {formatTimestamp(selectedDoor.last_seen)}
                        </p>
                      </div>
                    ) : (
                      <p className="muted small">
                        No Door/Gate Controllers loaded yet. Select a facility
                        to load available controllers.
                      </p>
                    )}

                    {loading !== "doors" && doors.length > 1 ? (
                      <div className="door-reader-list">
                        {doors.map((door) => (
                          <button
                            className={`door-reader-row ${
                              selectedDoorId === door.door_id ? "selected" : ""
                            }`}
                            key={door.door_id}
                            type="button"
                            onClick={() => setSelectedDoorId(door.door_id)}
                          >
                            <span>
                              <strong>{door.name}</strong>
                              <span>{door.zone || "No zone set"}</span>
                            </span>
                            <span
                              className={`status-dot ${
                                door.online || door.status === "online"
                                  ? "online"
                                  : "offline"
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </section>

                  <section className="card panel" id="unlock">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Step 3</p>
                  <h2>Unlock Door/Gate Controller</h2>
                </div>
                <span className="panel-badge">POST /unlock</span>
              </div>
              <p className="muted small">
                Performance Hub does not decide whether this member may enter.
                That business rule remains in the partner system.
              </p>
              <form className="stack" onSubmit={handleUnlock}>
                <label>
                  Door/Gate Controller
                  <select
                    value={selectedDoorId}
                    onChange={(event) => setSelectedDoorId(event.target.value)}
                    disabled={!doors.length || loading === "doors"}
                    required
                  >
                    {!doors.length ? (
                      <option value="">No controllers loaded</option>
                    ) : null}
                    {doors.map((door) => (
                      <option key={door.door_id} value={door.door_id}>
                        {door.name} {door.zone ? `- ${door.zone}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Member ID
                  <input
                    value={memberForm.member_id}
                    onChange={(event) =>
                      setMemberForm({
                        ...memberForm,
                        member_id: event.target.value
                      })
                    }
                    required
                  />
                </label>
                <div className="row">
                  <label>
                    First name
                    <input
                      value={memberForm.first_name}
                      onChange={(event) =>
                        setMemberForm({
                          ...memberForm,
                          first_name: event.target.value
                        })
                      }
                      required
                    />
                  </label>
                  <label>
                    Last name
                    <input
                      value={memberForm.last_name}
                      onChange={(event) =>
                        setMemberForm({
                          ...memberForm,
                          last_name: event.target.value
                        })
                      }
                      required
                    />
                  </label>
                </div>
                <label>
                  Check-in ID
                  <input
                    value={memberForm.check_in_id}
                    onChange={(event) =>
                      setMemberForm({
                        ...memberForm,
                        check_in_id: event.target.value
                      })
                    }
                    placeholder="optional"
                  />
                </label>
                <button
                  className="button"
                  disabled={
                    !selectedDoor ||
                    !selectedFacilityId ||
                    loading === "unlock"
                  }
                  type="submit"
                >
                  {loading === "unlock" ? (
                    <>
                      <span className="spinner" aria-hidden="true" />
                      Unlocking...
                    </>
                  ) : selectedDoor ? (
                    `Unlock ${selectedDoor.name}`
                  ) : (
                    "Unlock Door/Gate Controller"
                  )}
                </button>
              </form>

                  </section>
                </section>
                {unlockResult ? (
                  <div
                    className={`response-console ${
                      unlockResult.status === "unlocked" ? "success" : "error"
                    }`}
                  >
                    <div className="panel-header">
                      <div>
                        <p className="eyebrow">Door/Gate Controller Response</p>
                        <h2>
                          {unlockResult.status === "unlocked"
                            ? "Unlock confirmed"
                            : "Unlock failed"}
                        </h2>
                      </div>
                      <span
                        className={`status-code ${
                          unlockResult.status === "unlocked" ? "ok" : "error"
                        }`}
                      >
                        {unlockResult.status}
                      </span>
                    </div>
                    <pre>{JSON.stringify(unlockResult, null, 2)}</pre>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      </div>
      <DevToolbar
        logs={apiLogs}
        open={devToolbarOpen}
        showInternal={showInternalApiLogs}
        search={apiLogSearch}
        onToggle={() => setDevToolbarOpen((current) => !current)}
        onClear={() => setApiLogs([])}
        onShowInternalChange={setShowInternalApiLogs}
        onSearchChange={setApiLogSearch}
      />
    </main>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <span className="meta-item">
      <span className="meta-label">{label}</span>
      {value}
    </span>
  );
}

function LoadingState({ label }: { label: string }) {
  return (
    <div className="loading-state">
      <span className="spinner muted-spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

function DevToolbar({
  logs,
  open,
  showInternal,
  search,
  onToggle,
  onClear,
  onShowInternalChange,
  onSearchChange
}: {
  logs: ApiLog[];
  open: boolean;
  showInternal: boolean;
  search: string;
  onToggle: () => void;
  onClear: () => void;
  onShowInternalChange: (showInternal: boolean) => void;
  onSearchChange: (search: string) => void;
}) {
  const visibleLogs = showInternal
    ? logs
    : logs.filter((log) => log.type === "partner");
  const filteredLogs = filterApiLogs(visibleLogs, search);
  const internalLogCount = logs.filter((log) => log.type === "internal").length;
  const partnerLogCount = logs.filter((log) => log.type === "partner").length;

  return (
    <aside className={`dev-toolbar ${open ? "open" : ""}`}>
      <button className="dev-toolbar-summary" type="button" onClick={onToggle}>
        <span>Developer API log</span>
        <strong>
          {partnerLogCount} partner requests
          {showInternal ? `, ${internalLogCount} local requests` : ""}
        </strong>
        <span>{open ? "Collapse" : "Expand"}</span>
      </button>
      {open ? (
        <div className="dev-toolbar-panel">
          <div className="dev-toolbar-header">
            <div>
              <p className="eyebrow">Request inspector</p>
              <h2>Every API request and response</h2>
            </div>
            <button
              className="button secondary"
              disabled={!logs.length}
              type="button"
              onClick={onClear}
            >
              Clear log
            </button>
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={showInternal}
              onChange={(event) => onShowInternalChange(event.target.checked)}
            />
            Show local application API requests
          </label>
          <label className="api-log-search">
            <span>Search requests</span>
            <input
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search URL, method, status, request, response..."
            />
          </label>
          <div className="api-log-list">
            {filteredLogs.length ? (
              filteredLogs.map((log) => (
                <details className="api-log-item" key={log.id}>
                  <summary>
                    <span className="method">{log.method}</span>
                    <span className={`request-type ${log.type}`}>
                      {log.type === "partner"
                        ? "Partner API request"
                        : "Local app request"}
                    </span>
                    <span className="api-log-url">{log.url}</span>
                    <span
                      className={`status-code ${
                        log.status >= 200 && log.status < 300 ? "ok" : "error"
                      }`}
                    >
                      {log.status}
                    </span>
                    <span>{log.durationMs}ms</span>
                  </summary>
                  <div className="api-log-detail">
                    {log.type === "partner" && log.docsUrl ? (
                      <div className="api-log-docs">
                        <a
                          href={log.docsUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          View developer docs for this request
                          <i className="fa-solid fa-arrow-up-right-from-square" />
                        </a>
                      </div>
                    ) : null}
                    <div>
                      <span className="meta-label">Request</span>
                      <pre>{JSON.stringify(log.requestBody ?? null, null, 2)}</pre>
                    </div>
                    <div>
                      <span className="meta-label">Response</span>
                      <pre>{JSON.stringify(log.responseBody, null, 2)}</pre>
                    </div>
                  </div>
                  <p className="muted small">
                    {new Intl.DateTimeFormat(undefined, {
                      timeStyle: "medium"
                    }).format(new Date(log.timestamp))}
                  </p>
                </details>
              ))
            ) : (
              <p className="muted">
                {logs.length
                  ? search
                    ? "No requests match your search."
                    : "Only local application requests are currently hidden. Turn on the checkbox above to view them."
                  : "No requests yet. Connect a key, load facilities, refresh doors, or unlock a door to populate this log."}
              </p>
            )}
          </div>
        </div>
      ) : null}
    </aside>
  );
}

function parseJsonBody(body: BodyInit | null | undefined) {
  if (typeof body !== "string") {
    return undefined;
  }

  try {
    return JSON.parse(body) as unknown;
  } catch {
    return body;
  }
}

function getPartnerApiUrlForLocalRequest(
  url: string,
  method: string,
  requestBody: unknown,
  apiBaseUrl: string
) {
  const baseUrl =
    getRequestBodyApiBaseUrl(requestBody) || apiBaseUrl || partnerApiEndpoints[0].value;
  const [path, queryString] = url.split("?");
  const query = queryString ? `?${queryString}` : "";

  if (path === "/api/session" && method === "POST") {
    return `${baseUrl}/auth/ping`;
  }

  if (path === "/api/facilities") {
    return `${baseUrl}/facilities${query}`;
  }

  if (path === "/api/doors") {
    return `${baseUrl}/access-control/doors${query}`;
  }

  const unlockMatch = path.match(/^\/api\/doors\/([^/]+)\/unlock$/);
  if (unlockMatch) {
    return `${baseUrl}/access-control/doors/${unlockMatch[1]}/unlock`;
  }

  const doorMatch = path.match(/^\/api\/doors\/([^/]+)$/);
  if (doorMatch) {
    return `${baseUrl}/access-control/doors/${doorMatch[1]}${query}`;
  }

  return undefined;
}

function getInternalApiUrl(url: string) {
  return `${window.location.origin}${url}`;
}

function getPartnerApiStatus(localStatus: number, responseBody: unknown) {
  if (
    responseBody &&
    typeof responseBody === "object" &&
    "partnerApiStatus" in responseBody &&
    typeof responseBody.partnerApiStatus === "number"
  ) {
    return responseBody.partnerApiStatus;
  }

  return localStatus;
}

function filterApiLogs(logs: ApiLog[], search: string) {
  const query = search.trim().toLowerCase();

  if (!query) {
    return logs;
  }

  return logs.filter((log) =>
    [
      log.type,
      log.method,
      log.url,
      String(log.status),
      String(log.durationMs),
      stringifyForSearch(log.requestBody),
      stringifyForSearch(log.responseBody)
    ]
      .join(" ")
      .toLowerCase()
      .includes(query)
  );
}

function stringifyForSearch(value: unknown) {
  if (value === undefined || value === null) {
    return "";
  }

  if (typeof value === "string") {
    return value;
  }

  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function getDocsUrlForApiRequest(apiUrl: string, method: string) {
  let pathname = "";

  try {
    pathname = new URL(apiUrl).pathname;
  } catch {
    return undefined;
  }

  const partnerPath = pathname.replace(/^\/partner\/v1/, "");

  if (partnerPath === "/auth/ping") {
    return `${partnerDocsUrl}#authentication`;
  }

  if (partnerPath === "/facilities") {
    return `${partnerDocsUrl}#facilities-list`;
  }

  if (partnerPath === "/access-control/doors") {
    return `${partnerDocsUrl}#access-control-doors-list`;
  }

  if (
    method === "POST" &&
    /^\/access-control\/doors\/[^/]+\/unlock$/.test(partnerPath)
  ) {
    return `${partnerDocsUrl}#access-control-doors-unlock`;
  }

  if (
    method === "GET" &&
    /^\/access-control\/doors\/[^/]+$/.test(partnerPath)
  ) {
    return `${partnerDocsUrl}#access-control-doors-get`;
  }

  return `${partnerDocsUrl}#intro`;
}

function getRequestBodyApiBaseUrl(requestBody: unknown) {
  if (
    requestBody &&
    typeof requestBody === "object" &&
    "apiBaseUrl" in requestBody &&
    typeof requestBody.apiBaseUrl === "string"
  ) {
    return requestBody.apiBaseUrl;
  }

  return undefined;
}

function redactSecrets(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redactSecrets(item));
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entryValue]) => [
        key,
        key.toLowerCase().includes("key") ||
        key.toLowerCase().includes("secret")
          ? "sk_live_...redacted"
          : redactSecrets(entryValue)
      ])
    );
  }

  return value;
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unexpected error";
}

function formatTimestamp(timestamp?: string) {
  if (!timestamp) {
    return "unknown";
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(timestamp));
}

function formatRelayState(door: Door, countdownSeconds?: number) {
  if (countdownSeconds && countdownSeconds > 0) {
    return `Unlocked (${countdownSeconds}s)`;
  }

  return titleCase(door.relay_state || "unknown");
}

function titleCase(value: string) {
  return value
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}
