/**
 * Duplicate Export Utilities
 * Functions for exporting duplicate path data to CSV/JSON.
 *
 * @module utils/duplicateExport
 */

/**
 * @param {string} value
 * @returns {string}
 */
function csvEscape(value) {
  if (value.includes('"') || value.includes(',') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * @param {string} filename
 * @param {string} content
 */
function downloadCsv(filename, content) {
  const BOM = '\uFEFF';
  const blob = new Blob([BOM + content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * @param {import('../types/constants.js').DuplicatePath} path
 * @returns {string}
 */
function pathChain(path) {
  return path.pathDomains.join(' -> ');
}

/**
 * @param {import('../types/constants.js').DuplicatePath} path
 * @returns {string}
 */
function sellerIdChain(path) {
  if (!path.pathNodes) return '';
  return path.pathNodes
    .map((n) => n.sellerId)
    .filter(Boolean)
    .join(' -> ');
}

/**
 * @param {import('../types/constants.js').DuplicatePath} path
 * @returns {string}
 */
function pathRelationship(path) {
  if (!path.pathNodes || path.pathNodes.length < 2) return '';
  for (const node of path.pathNodes) {
    if (node.relationship) return node.relationship;
  }
  return '';
}

/**
 * @param {import('../types/constants.js').DuplicatePath} path
 * @returns {string}
 */
function pathBreakTypes(path) {
  if (!path.pathNodes) return '';
  const breaks = path.pathNodes
    .map((n) => n.breakType)
    .filter((b) => b && b !== 'VALID');
  return breaks.length > 0 ? breaks.join(', ') : 'VALID';
}

/**
 * @param {import('../types/constants.js').DuplicateEntity[]} duplicates
 * @returns {string}
 */
function buildCsv(duplicates) {
  const headers = [
    'Duplicate Domain',
    'Type',
    'Severity',
    'Path #',
    'Relationship',
    'Hop Count',
    'Shortest?',
    'Path (domain chain)',
    'Seller IDs (chain)',
    'Break Types',
    'Fault Entity',
    'Fault Reason',
  ];

  /** @type {string[][]} */
  const rows = [];

  for (const dup of duplicates) {
    dup.paths.forEach((path, idx) => {
      rows.push([
        dup.domain,
        dup.type,
        dup.severity,
        String(idx + 1),
        pathRelationship(path),
        String(path.hopCount),
        path.isShortestPath ? 'Yes' : 'No',
        pathChain(path),
        sellerIdChain(path),
        pathBreakTypes(path),
        dup.faultEntity?.domain ?? '',
        dup.faultEntity?.reason ?? '',
      ]);
    });
  }

  return [
    headers.map(csvEscape).join(','),
    ...rows.map((r) => r.map(csvEscape).join(',')),
  ].join('\n');
}

/**
 * @param {import('../types/constants.js').LiveDuplicateAnalysis} analysis
 * @returns {string}
 */
function filenamePrefix(analysis) {
  return analysis.mode === 'ssp'
    ? `${analysis.tracedDomain}-duplicates-ssp`
    : `${analysis.tracedDomain}-duplicates`;
}

/**
 * Download CSV with all duplicates.
 * @param {import('../types/constants.js').LiveDuplicateAnalysis} analysis
 */
export function downloadDuplicateAll(analysis) {
  if (analysis.duplicates.length === 0) {
    alert('No data to export');
    return;
  }
  const csv = buildCsv(analysis.duplicates);
  const date = new Date().toISOString().split('T')[0];
  downloadCsv(`${filenamePrefix(analysis)}-full-${date}.csv`, csv);
}
