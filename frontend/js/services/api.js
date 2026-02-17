/**
 * API Service
 * Central API client for backend communication.
 *
 * Resolves API paths to direct .php files (works without mod_rewrite).
 *
 * @module services/api
 */

const API_BASE = '/backend/public/api';

/** Map API path → .php file (direct file access, no mod_rewrite needed) */
const PATH_TO_FILE = {
  '/health': '/health.php',
  '/density': '/density.php',
  '/density/url': '/density-url.php',
  '/density/urls': '/density-urls.php',
  '/chain-walker/trace': '/chain-walker-trace.php',
  '/duplicate-paths/analyze': '/duplicate-paths-analyze.php',
  '/ssp-optimizer/analyze': '/ssp-optimizer-analyze.php',
  '/validation/ads-txt': '/validation-ads-txt.php',
  '/validation/sellers-json': '/validation-sellers-json.php',
  '/validation/cross-reference': '/validation-cross-reference.php',
  '/validation/schain': '/validation-schain.php',
};

/** Path patterns with dynamic segments → [file, paramKey] */
const PATH_PATTERNS = [
  [/^\/density\/url\/(.+)$/, ['/density-url.php', 'url']],
  [/^\/ssp-optimizer\/ssp\/([^/]+)$/, ['/ssp-optimizer-ssp.php', 'ssp']],
];

/**
 * Resolve API path to direct .php file and merge path params into query.
 * @param {string} path - API path (e.g. '/density', '/density/url/example.com').
 * @param {Record<string, string>} [queryParams] - Query params to merge.
 * @returns {{ path: string, params: Record<string, string> }}
 */
function resolveApiPath(path, queryParams = {}) {
  const normalized = path.replace(/\/$/, '') || '/';
  const params = { ...queryParams };

  const exact = PATH_TO_FILE[normalized];
  if (exact) {
    return { path: exact, params };
  }

  for (const [re, [file, paramKey]] of PATH_PATTERNS) {
    const m = normalized.match(re);
    if (m) {
      params[paramKey] = decodeURIComponent(m[1]);
      return { path: file, params };
    }
  }

  // Fallback: convert /a/b/c to a-b-c.php
  const fallback = '/' + normalized.slice(1).replace(/\//g, '-') + '.php';
  return { path: fallback, params };
}

/**
 * Make a GET request to the backend API.
 * @param {string} path - API endpoint path (e.g. '/density', '/ssp-optimizer/ssp/google.com').
 * @param {Record<string, string>} [params] - Query parameters.
 * @returns {Promise<Object>} Parsed JSON response.
 */
export async function apiGet(path, params = {}) {
  const { path: resolvedPath, params: mergedParams } = resolveApiPath(path, params);
  const url = new URL(`${API_BASE}${resolvedPath}`, window.location.origin);
  for (const [key, value] of Object.entries(mergedParams)) {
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
  const { path: resolvedPath } = resolveApiPath(path);
  const res = await fetch(`${API_BASE}${resolvedPath}`, {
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
