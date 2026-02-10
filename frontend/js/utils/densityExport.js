/**
 * Density Export Utilities
 * Functions for exporting publisher density data to CSV/JSON.
 *
 * @module utils/densityExport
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
 * Download density results as CSV.
 *
 * @param {import('../types/constants.js').DensityResult[]} results
 */
export function downloadDensityResults(results) {
  const successful = results.filter((r) => r.status === 'success' && r.score);
  if (successful.length === 0) {
    alert('No data to export');
    return;
  }

  const headers = [
    'Domain',
    'Density Score',
    'Tier',
    'Total Entries',
    'DIRECT',
    'RESELLER',
    'Direct %',
    'Unique SSPs',
  ];

  const sorted = [...successful].sort((a, b) => (b.score?.score ?? 0) - (a.score?.score ?? 0));

  const rows = sorted.map((r) => {
    const s = r.score;
    return [
      s.domain,
      String(s.score),
      s.tier,
      String(s.metrics.totalEntries),
      String(s.metrics.directCount),
      String(s.metrics.resellerCount),
      String(s.metrics.directPct),
      String(s.metrics.uniqueSSPs),
    ];
  });

  const csv = [
    headers.map(csvEscape).join(','),
    ...rows.map((r) => r.map(csvEscape).join(',')),
  ].join('\n');

  const date = new Date().toISOString().split('T')[0];
  downloadCsv(`publisher-density-${date}.csv`, csv);
}
