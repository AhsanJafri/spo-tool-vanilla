/**
 * Sellers.json Parser
 * Parses sellers.json response data into structured seller entries.
 *
 * @module parsers/sellersJsonParser
 */

import { normalizedDomain } from '../utils/graphHelpers.js';

/**
 * Parse a sellers.json response into structured data with a fast seller_id lookup map.
 * Normalizes seller_type to uppercase and domains via normalizedDomain().
 *
 * @param {string} rawText
 * @param {string} sourceUrl
 * @returns {import('../types/constants.js').SellersJsonResult}
 */
export function parseSellersJson(rawText, sourceUrl) {
  const parsed = JSON.parse(rawText);

  /** @type {import('../types/constants.js').SellerEntry[]} */
  const sellers = [];
  /** @type {Map<string, import('../types/constants.js').SellerEntry>} */
  const sellerLookup = new Map();

  const rawSellers = parsed.sellers ?? [];

  for (const raw of rawSellers) {
    const sellerId = String(raw.seller_id ?? '');
    if (!sellerId) continue;

    const sellerTypeRaw = String(raw.seller_type ?? '').toUpperCase();
    /** @type {import('../types/constants.js').SellerType} */
    let sellerType;
    if (sellerTypeRaw === 'PUBLISHER') {
      sellerType = 'PUBLISHER';
    } else if (sellerTypeRaw === 'INTERMEDIARY') {
      sellerType = 'INTERMEDIARY';
    } else if (sellerTypeRaw === 'BOTH') {
      sellerType = 'BOTH';
    } else {
      // Default to PUBLISHER for unknown types
      sellerType = 'PUBLISHER';
    }

    /** @type {import('../types/constants.js').SellerEntry} */
    const entry = {
      sellerId,
      name: raw.name || undefined,
      domain: raw.domain ? normalizedDomain(raw.domain) : undefined,
      sellerType,
      isConfidential: raw.is_confidential === 1 || raw.is_confidential === true,
      isPassthrough: raw.is_passthrough === 1 || raw.is_passthrough === true,
    };

    sellers.push(entry);

    // First entry wins for duplicate seller_ids
    if (!sellerLookup.has(sellerId)) {
      sellerLookup.set(sellerId, entry);
    }
  }

  return {
    contactEmail: parsed.contact_email || undefined,
    version: parsed.version ? String(parsed.version) : undefined,
    sellers,
    sellerLookup,
    fetchedUrl: sourceUrl,
    fetchedAt: Date.now(),
  };
}
