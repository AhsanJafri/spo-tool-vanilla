/**
 * SPO Tool - Common Utilities
 * Shared helper functions used across all pages.
 * Imported by each page's JS file.
 */

// ── API Helper ──────────────────────────────────────────────────────────

const API_BASE = '/api';

/**
 * GET request to the backend API.
 * @param {string} path - API endpoint path.
 * @param {Record<string, string>} [params] - Query parameters.
 * @returns {Promise<Object>}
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
 * POST request to the backend API.
 * @param {string} path - API endpoint path.
 * @param {Object} body - Request body.
 * @returns {Promise<Object>}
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

// ── DOM Helpers ─────────────────────────────────────────────────────────

/**
 * Shorthand for document.getElementById.
 * @param {string} id
 * @returns {HTMLElement|null}
 */
export function $(id) {
    return document.getElementById(id);
}

/**
 * Shorthand for document.querySelectorAll.
 * @param {string} selector
 * @param {HTMLElement} [parent]
 * @returns {NodeListOf<HTMLElement>}
 */
export function $$(selector, parent = document) {
    return parent.querySelectorAll(selector);
}

/**
 * Escape HTML special characters to prevent XSS.
 * @param {string} str
 * @returns {string}
 */
export function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

/**
 * Escape a string for use in HTML attributes.
 * @param {string} str
 * @returns {string}
 */
export function escapeAttr(str) {
    return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
              .replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ── Formatting Helpers ──────────────────────────────────────────────────

/**
 * Format a number with locale-aware commas.
 * @param {number} n
 * @returns {string}
 */
export function formatNumber(n) {
    return n.toLocaleString();
}

/**
 * Trigger a CSV file download.
 * @param {string} filename
 * @param {string} csvContent
 */
export function downloadCsv(filename, csvContent) {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

/**
 * Show an element by removing the 'hidden' class.
 * @param {HTMLElement} el
 */
export function show(el) {
    if (el) el.classList.remove('hidden');
}

/**
 * Hide an element by adding the 'hidden' class.
 * @param {HTMLElement} el
 */
export function hide(el) {
    if (el) el.classList.add('hidden');
}
