/**
 * Edge Diagnosis Utilities
 * Functions for diagnosing issues on supply chain graph edges.
 *
 * @module utils/edgeDiagnosis
 */

/**
 * Map EdgeStatus to severity classification.
 *
 * @param {import('../types/constants.js').EdgeStatus} status
 * @returns {import('../types/constants.js').Severity}
 */
export function getSeverityFromStatus(status) {
  switch (status) {
    case 'ISSUE':
      return 'Critical';
    case 'WARNING':
      return 'Warning';
    case 'UNVERIFIED':
      return 'Info';
    case 'VALID':
      return 'Info';
  }
}

/**
 * Determine responsibility based on edge source and status.
 *
 * @param {import('../types/constants.js').SupplyEdge} edge
 * @returns {import('../types/constants.js').Responsibility}
 */
export function getResponsibility(edge) {
  if (edge.source === 'ADS_TXT' && edge.status !== 'VALID') {
    return 'SSP Action Required';
  }

  if (edge.source === 'SELLERS_JSON' && edge.status !== 'VALID') {
    return 'Publisher Action Required';
  }

  if (edge.source === 'SCHAIN' || edge.status === 'WARNING') {
    return 'External';
  }

  return 'External';
}

/**
 * Diagnose an edge using its BreakType (for live chain-walked data).
 *
 * @param {import('../types/constants.js').SupplyEdge} edge
 * @param {import('../types/constants.js').BreakType} breakType
 * @returns {import('../types/constants.js').EdgeDiagnosis}
 */
function diagnoseFromBreakType(edge, breakType) {
  const severity = getSeverityFromStatus(edge.status);

  const BREAK_DIAGNOSIS = {
    VALID: {
      category: 'Valid',
      message: `Mutual authorization confirmed between ${edge.from} and ${edge.to}.`,
      responsibility: 'External',
    },
    MISSING_IN_SELLERS_JSON: {
      category: 'Missing in sellers.json',
      message: `Publisher ads.txt lists this SSP, but SSP's sellers.json has no matching seller_id for ${edge.to}.`,
      responsibility: 'SSP Action Required',
    },
    MISSING_IN_ADS_TXT: {
      category: 'Missing in ads.txt',
      message: `SSP lists entity in sellers.json, but publisher's ads.txt doesn't authorize ${edge.from}.`,
      responsibility: 'Publisher Action Required',
    },
    RELATIONSHIP_MISMATCH: {
      category: 'Relationship Mismatch',
      message: `ads.txt relationship (${edge.relationship}) conflicts with sellers.json seller_type for ${edge.to}.`,
      responsibility: 'SSP Action Required',
    },
    DOMAIN_MISMATCH: {
      category: 'Domain Mismatch',
      message: `sellers.json domain doesn't match publisher's OWNERDOMAIN for ${edge.to}.`,
      responsibility: 'Publisher Action Required',
    },
    CONFIDENTIAL: {
      category: 'Confidential',
      message: `Seller is marked confidential — identity cannot be verified for ${edge.to}.`,
      responsibility: 'External',
    },
    SELLERS_JSON_UNAVAILABLE: {
      category: 'sellers.json Unavailable',
      message: `Cannot fetch or parse sellers.json for ${edge.to}.`,
      responsibility: 'SSP Action Required',
    },
    CHAIN_BROKEN: {
      category: 'Chain Broken',
      message: `Intermediary hop unreachable or has no sellers.json at ${edge.to}.`,
      responsibility: 'External',
    },
  };

  const diag = BREAK_DIAGNOSIS[breakType];
  return {
    edge,
    severity,
    message: diag.message,
    responsibility: diag.responsibility,
    category: diag.category,
  };
}

/**
 * Generate full diagnosis for an edge.
 * Uses breakType path when available, falls back to legacy logic.
 *
 * @param {import('../types/constants.js').SupplyEdge} edge
 * @returns {import('../types/constants.js').EdgeDiagnosis}
 */
export function diagnoseEdge(edge) {
  if (edge.breakType) {
    return diagnoseFromBreakType(edge, edge.breakType);
  }

  const severity = getSeverityFromStatus(edge.status);
  const responsibility = getResponsibility(edge);

  let message = '';
  let category = '';

  if (edge.status === 'ISSUE') {
    if (edge.source === 'ADS_TXT') {
      message = `One-way authorization: Publisher ${edge.from} lists SSP in ads.txt, but SSP's sellers.json doesn't list this publisher back.`;
      category = 'Broken Authorization';
    } else if (edge.source === 'SELLERS_JSON') {
      message = `Missing authorization: SSP ${edge.from} lists ${edge.to} in sellers.json, but no corresponding ads.txt entry found.`;
      category = 'Missing Authorization';
    } else if (edge.source === 'SCHAIN') {
      message = `Supply chain validation failed for ${edge.from} to ${edge.to}.`;
      category = 'Chain Validation Failed';
    }
  } else if (edge.status === 'WARNING') {
    message = `Potential issue: Connection ${edge.from} to ${edge.to} flagged for review.`;
    category = 'Supply Path Concern';
  } else if (edge.status === 'UNVERIFIED') {
    message = `Pending verification: Connection ${edge.from} to ${edge.to} awaiting validation.`;
    category = 'Pending Validation';
  } else if (edge.status === 'VALID') {
    message = 'Connection is valid.';
    category = 'Valid';
  }

  return {
    edge,
    severity,
    message,
    responsibility,
    category,
  };
}
