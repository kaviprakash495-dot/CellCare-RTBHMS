
const DEFAULT_BATTERY_URL =
  import.meta.env.VITE_API_URL ||
  "http://127.0.0.1:8000/api/v1/battery-health/1";

const API_BASE_URL = (() => {
  try {
    const parsed = new URL(DEFAULT_BATTERY_URL);
    return `${parsed.origin}/api/v1`;
  } catch {
    return "http://127.0.0.1:8000/api/v1";
  }
})();

const TOKEN_KEY = "cellcare_token";

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

function getHeaders(customHeaders = {}, token = getStoredToken()) {
  const headers = {
    Accept: "application/json",
    ...customHeaders,
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return headers;
}

async function request(endpoint, options = {}) {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: getHeaders(options.headers, options.token),
  });

  const contentType = response.headers.get("content-type");

  const data = contentType?.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const error = new Error(
      typeof data === "object"
        ? data?.detail || data?.message || "API request failed"
        : data || "API request failed"
    );

    error.status = response.status;
    throw error;
  }

  return data;
}

function get(endpoint, options = {}) {
  return request(endpoint, { ...options, method: "GET" });
}

function post(endpoint, body, options = {}) {
  return request(endpoint, {
    ...options,
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
    body: JSON.stringify(body),
  });
}

// Authentication

export function loginWithEmail(credentials) {
  return post("/auth/login", credentials, { token: null });
}

export function registerOwnerAccount(payload) {
  return post("/auth/register", payload, { token: null });
}

export function fetchAuthenticatedProfile(token = getStoredToken()) {
  return get("/auth/me", { token });
}

export function logoutSession(token = getStoredToken()) {
  return post("/auth/logout", {}, { token });
}

// Battery health

export function fetchBatteryHealth(vehicleId) {
  return get(`/battery-health/${encodeURIComponent(vehicleId)}`);
}

export function fetchBatteryAnalytics(vehicleId, filters = {}) {
  const params = new URLSearchParams();

  if (filters.limit != null) {
    params.set("limit", String(filters.limit));
  }

  if (filters.startDate) {
    params.set("start_date", filters.startDate);
  }

  if (filters.endDate) {
    params.set("end_date", filters.endDate);
  }

  const query = params.toString();

  return get(
    `/battery-health/${encodeURIComponent(vehicleId)}/analytics${
      query ? `?${query}` : ""
    }`
  );
}


// Telemetry

export function fetchTelemetryHistory(vehicleId, limit = 100) {
  const params = new URLSearchParams({ limit: String(limit) });

  return get(
    `/telemetry/${encodeURIComponent(vehicleId)}?${params.toString()}`
  );
}

export function saveTelemetry(payload) {
  return post("/telemetry/", payload);
}


// Predictions

export function fetchVehiclePredictions(vehicleId) {
  return get(`/predictions/${encodeURIComponent(vehicleId)}`);
}

export function fetchModelInfo() {
  return get("/predictions/model-info");
}

export function predictLabCellSoh(payload) {
  return post("/predictions/soh-lab", payload, { token: null });
}

// Advanced intelligence

export function fetchAdvancedIntelligence(vehicleId, limit = 200) {
  const params = new URLSearchParams({ limit: String(limit) });

  return get(
    `/intelligence/${encodeURIComponent(vehicleId)}?${params.toString()}`
  );
}

// Dealership

export function fetchDealershipOverview() {
  return get("/dealership/overview");
}

export function fetchDealershipVehicles(filters = {}) {
  const params = new URLSearchParams();

  if (filters.search) {
    params.set("search", filters.search);
  }

  if (filters.status_filter) {
    params.set("status_filter", filters.status_filter);
  }

  const query = params.toString();

  return get(`/dealership/vehicles${query ? `?${query}` : ""}`);
}

export function fetchDealershipVehicleDetail(vehicleId) {
  return get(`/dealership/vehicles/${encodeURIComponent(vehicleId)}`);
}

export function registerDealershipVehicle(payload) {
  return post("/dealership/vehicles", payload);
}

// Generic API interface

export const api = {
  get,
  post,
  put: (endpoint, body, options = {}) =>
    request(endpoint, {
      ...options,
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
      body: JSON.stringify(body),
    }),
  delete: (endpoint, options = {}) =>
    request(endpoint, { ...options, method: "DELETE" }),
};

export { API_BASE_URL, DEFAULT_BATTERY_URL };
