/**
 * SSP Optimizer Export Utilities
 * Functions for exporting SSP optimizer results to CSV/JSON.
 *
 * @module utils/sspOptimizerExport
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
 * Download SSP optimizer results as CSV.
 *
 * @param {import('../types/constants.js').OptimizerResult} result
 */
export function downloadOptimizerResults(result) {
  if (result.rankings.length === 0) return;

  /** @type {string[]} */
  const lines = [];

  // Section 1: SSP Rankings
  lines.push('SSP Rankings');
  const rankHeaders = ['SSP', 'Sites', 'DIRECT', 'RESELLER', 'Avg Hop', 'Coverage %'];
  lines.push(rankHeaders.map(csvEscape).join(','));

  for (const r of result.rankings) {
    lines.push([
      r.ssp,
      String(r.totalPublishers),
      String(r.directCount),
      String(r.resellerCount),
      String(r.avgHop),
      String(r.coveragePct),
    ].map(csvEscape).join(','));
  }

  lines.push('');

  // Section 2: Recommended Combination
  lines.push('Recommended Combination');
  const recHeaders = ['Order', 'SSP', 'New Sites', 'DIRECT', 'RESELLER', 'Cumulative Coverage', 'Cumulative %'];
  lines.push(recHeaders.map(csvEscape).join(','));

  result.recommendations.forEach((rec, i) => {
    lines.push([
      String(i + 1),
      rec.ssp,
      String(rec.newlyCovered),
      String(rec.directCount),
      String(rec.resellerCount),
      String(rec.cumulativeCoverage),
      String(rec.cumulativePct),
    ].map(csvEscape).join(','));
  });

  lines.push('');

  // Section 3: Per-SSP Publisher Detail
  lines.push('Per-SSP Publisher Detail');
  const detailHeaders = ['SSP', 'Publisher', 'Relationship', 'Hop', 'Seller ID'];
  lines.push(detailHeaders.map(csvEscape).join(','));

  for (const r of result.rankings) {
    for (const [pub, entry] of Object.entries(r.publishers)) {
      lines.push([
        r.ssp,
        pub,
        entry.relationship,
        String(entry.hop),
        entry.sellerId,
      ].map(csvEscape).join(','));
    }
  }

  const csv = lines.join('\n');
  const date = new Date().toISOString().split('T')[0];
  downloadCsv(`ssp-optimizer-${date}.csv`, csv);
}
