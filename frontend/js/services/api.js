/**
 * API Service
 * Central API client for backend communication.
 *
 * @module services/api
 */

const API_BASE = '/api';

/**
 * Make a GET request to the backend API.
 * @param {string} path - API endpoint path (e.g. '/chain-walker/domain/example.com').
 * @param {Record<string, string>} [params] - Query parameters.
 * @returns {Promise<Object>} Parsed JSON response.
 */
export async function apiGet(path, params = {}) {
  const url = new URL(`${API_BASE}${path}`, window.location.origin);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: { 'Accept': 'application/json' },
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`API GET ${path} failed (${res.status}): ${text}`);
  }

  return res.json();
}

/**
 * Make a POST request to the backend API.
 * @param {string} path - API endpoint path (e.g. '/chain-walker/trace').
 * @param {Object} body - Request body (will be JSON-serialized).
 * @returns {Promise<Object>} Parsed JSON response.
 */
export async function apiPost(path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`API POST ${path} failed (${res.status}): ${text}`);
  }

  return res.json();
}
