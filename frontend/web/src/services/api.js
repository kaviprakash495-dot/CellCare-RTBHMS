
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

function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

function getHeaders(customHeaders = {}) {
  const headers = {
    Accept: "application/json",
    ...customHeaders,
  };

  const token = getToken();

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return headers;
}

async function request(endpoint, options = {}) {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: getHeaders(options.headers),
  });

  const contentType = response.headers.get("content-type");
  const data = contentType?.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    throw new Error(
      typeof data === "object"
        ? data.detail || data.message || "API request failed"
        : data || "API request failed"
    );
  }

  return data;
}

export const api = {
  get: (endpoint, options = {}) =>
    request(endpoint, { ...options, method: "GET" }),

  post: (endpoint, body, options = {}) =>
    request(endpoint, {
      ...options,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
      body: JSON.stringify(body),
    }),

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
