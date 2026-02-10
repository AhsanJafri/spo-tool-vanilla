/**
 * Ads.txt Parser
 * Parses raw ads.txt file content into structured entries.
 *
 * @module parsers/adsTxtParser
 */

/**
 * Parse an ads.txt file into structured entries and variables.
 * Handles BOM, \r\n line endings, comments, and variable declarations.
 * Seller IDs are preserved as-is (case-sensitive). Domains and relationships are normalized.
 *
 * @param {string} rawText
 * @param {string} sourceUrl
 * @returns {import('../types/constants.js').AdsTxtResult}
 */
export function parseAdsTxt(rawText, sourceUrl) {
  /** @type {import('../types/constants.js').AdsTxtEntry[]} */
  const entries = [];
  /** @type {import('../types/constants.js').AdsTxtVariables} */
  const variables = {};
  /** @type {string[]} */
  const errors = [];

  // Strip BOM
  const text = rawText.replace(/^\uFEFF/, '');

  // Detect HTML responses (proxy returning error page or redirect)
  const trimmed = text.trimStart();
  if (trimmed.startsWith('<!') || trimmed.startsWith('<html') || trimmed.startsWith('<HTML')) {
    errors.push('Response appears to be HTML, not ads.txt');
    return { entries, variables, errors, fetchedUrl: sourceUrl, fetchedAt: Date.now() };
  }

  const lines = text.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    const rawLine = lines[i];

    // Strip comments
    const line = rawLine.split('#')[0].trim();
    if (!line) continue;

    // Check for variable declarations
    const varMatch = line.match(/^([A-Za-z_]+)\s*=\s*(.+)$/);
    if (varMatch) {
      const key = varMatch[1].toUpperCase();
      const value = varMatch[2].trim();
      if (key === 'OWNERDOMAIN') {
        variables.ownerDomain = value.toLowerCase();
      } else if (key === 'MANAGERDOMAIN') {
        variables.managerDomain = value.toLowerCase();
      }
      continue;
    }

    // Parse data line: domain, seller_id, relationship[, cert_authority_id]
    const parts = line.split(',').map((p) => p.trim());
    if (parts.length < 3) {
      errors.push(`Line ${lineNumber}: Expected at least 3 comma-separated fields, got ${parts.length}`);
      continue;
    }

    const domain = parts[0].toLowerCase();
    const sellerId = parts[1]; // Case-sensitive
    const relationshipRaw = parts[2].toUpperCase();
    const certAuthorityId = parts[3]?.trim() || undefined;

    if (relationshipRaw !== 'DIRECT' && relationshipRaw !== 'RESELLER') {
      errors.push(`Line ${lineNumber}: Invalid relationship "${parts[2]}", expected DIRECT or RESELLER`);
      continue;
    }

    entries.push({
      domain,
      sellerId,
      relationship: relationshipRaw,
      certAuthorityId,
      rawLine,
      lineNumber,
    });
  }

  return {
    entries,
    variables,
    errors,
    fetchedUrl: sourceUrl,
    fetchedAt: Date.now(),
  };
}
