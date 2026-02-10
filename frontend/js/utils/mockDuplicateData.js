/**
 * Mock Duplicate Data
 * Provides mock data for duplicate paths during development.
 *
 * @module utils/mockDuplicateData
 */

/**
 * Publisher mode mock: wooga.com
 * @returns {import('../types/constants.js').LiveDuplicateAnalysis}
 */
export function getMockPublisherAnalysis() {
  return {
    tracedDomain: 'wooga.com',
    mode: 'publisher',
    totalPaths: 14,
    duplicates: [
      {
        domain: 'openx.com',
        name: 'OpenX',
        type: 'SSP',
        severity: 'critical',
        duplicateCount: 3,
        hopsWithDuplicates: [1, 2],
        faultEntity: {
          domain: 'richaudience.com',
          name: 'Rich Audience',
          reason: 'SSP reachable both directly and via richaudience.com, pubmatic.com - potential double bidding',
        },
        paths: [
          {
            pathDomains: ['wooga.com', 'openx.com'],
            pathNodes: [
              { domain: 'wooga.com', sellerId: '541006752', relationship: 'DIRECT', breakType: 'VALID' },
              { domain: 'openx.com' },
            ],
            hopCount: 1,
            isShortestPath: true,
            duplicateAtHop: 1,
          },
          {
            pathDomains: ['wooga.com', 'richaudience.com', 'openx.com'],
            pathNodes: [
              { domain: 'wooga.com', sellerId: 'ra-wooga-19482', relationship: 'RESELLER', breakType: 'VALID' },
              { domain: 'richaudience.com', sellerId: '541006899', sellerType: 'INTERMEDIARY' },
              { domain: 'openx.com' },
            ],
            hopCount: 2,
            isShortestPath: false,
            duplicateAtHop: 2,
          },
          {
            pathDomains: ['wooga.com', 'pubmatic.com', 'openx.com'],
            pathNodes: [
              { domain: 'wooga.com', sellerId: '162047', relationship: 'RESELLER', breakType: 'VALID' },
              { domain: 'pubmatic.com', sellerId: '541007100', sellerType: 'BOTH' },
              { domain: 'openx.com' },
            ],
            hopCount: 2,
            isShortestPath: false,
            duplicateAtHop: 2,
          },
        ],
      },
      {
        domain: 'appnexus.com',
        name: 'Xandr (AppNexus)',
        type: 'SSP',
        severity: 'warning',
        duplicateCount: 2,
        hopsWithDuplicates: [2],
        faultEntity: {
          domain: 'flashbid.com',
          name: 'flashbid.com',
          reason: 'Multiple paths via intermediaries: flashbid.com, improvedigital.com',
        },
        paths: [
          {
            pathDomains: ['wooga.com', 'flashbid.com', 'appnexus.com'],
            pathNodes: [
              { domain: 'wooga.com', sellerId: 'fb-9123', relationship: 'RESELLER', breakType: 'VALID' },
              { domain: 'flashbid.com', sellerId: '10239', sellerType: 'INTERMEDIARY', breakType: 'VALID' },
              { domain: 'appnexus.com' },
            ],
            hopCount: 2,
            isShortestPath: true,
            duplicateAtHop: 2,
          },
          {
            pathDomains: ['wooga.com', 'improvedigital.com', 'appnexus.com'],
            pathNodes: [
              { domain: 'wooga.com', sellerId: 'id-2210', relationship: 'RESELLER', breakType: 'MISSING_IN_SELLERS_JSON' },
              { domain: 'improvedigital.com', sellerId: '1885', sellerType: 'INTERMEDIARY' },
              { domain: 'appnexus.com' },
            ],
            hopCount: 2,
            isShortestPath: false,
            duplicateAtHop: 2,
          },
        ],
      },
      {
        domain: 'rubiconproject.com',
        name: 'Magnite (Rubicon)',
        type: 'SSP',
        severity: 'warning',
        duplicateCount: 2,
        hopsWithDuplicates: [1, 2],
        faultEntity: {
          domain: 'conversantmedia.com',
          name: 'conversantmedia.com',
          reason: 'SSP reachable both directly and via conversantmedia.com - potential double bidding',
        },
        paths: [
          {
            pathDomains: ['wooga.com', 'rubiconproject.com'],
            pathNodes: [
              { domain: 'wooga.com', sellerId: '18694', relationship: 'DIRECT', breakType: 'VALID' },
              { domain: 'rubiconproject.com' },
            ],
            hopCount: 1,
            isShortestPath: true,
            duplicateAtHop: 1,
          },
          {
            pathDomains: ['wooga.com', 'conversantmedia.com', 'rubiconproject.com'],
            pathNodes: [
              { domain: 'wooga.com', sellerId: 'cvrt-44012', relationship: 'RESELLER', breakType: 'CONFIDENTIAL' },
              { domain: 'conversantmedia.com', sellerId: '18694-r', sellerType: 'BOTH' },
              { domain: 'rubiconproject.com' },
            ],
            hopCount: 2,
            isShortestPath: false,
            duplicateAtHop: 2,
          },
        ],
      },
      {
        domain: 'google.com',
        name: 'Google AdX',
        type: 'SSP',
        severity: 'info',
        duplicateCount: 2,
        hopsWithDuplicates: [2, 3],
        faultEntity: {
          domain: 'pubmatic.com',
          name: 'pubmatic.com',
          reason: 'Multiple paths via intermediaries: pubmatic.com',
        },
        paths: [
          {
            pathDomains: ['wooga.com', 'pubmatic.com', 'google.com'],
            pathNodes: [
              { domain: 'wooga.com', sellerId: '162047', relationship: 'RESELLER', breakType: 'VALID' },
              { domain: 'pubmatic.com', sellerId: 'pub-3672', sellerType: 'BOTH' },
              { domain: 'google.com' },
            ],
            hopCount: 2,
            isShortestPath: true,
            duplicateAtHop: 2,
          },
          {
            pathDomains: ['wooga.com', 'pubmatic.com', 'adform.com', 'google.com'],
            pathNodes: [
              { domain: 'wooga.com', sellerId: '162047', relationship: 'RESELLER', breakType: 'VALID' },
              { domain: 'pubmatic.com', sellerId: 'adf-1190', sellerType: 'BOTH' },
              { domain: 'adform.com', sellerId: 'pub-5522109371', sellerType: 'INTERMEDIARY', breakType: 'SELLERS_JSON_UNAVAILABLE' },
              { domain: 'google.com' },
            ],
            hopCount: 3,
            isShortestPath: false,
            duplicateAtHop: 3,
          },
        ],
      },
    ],
  };
}

/**
 * SSP mode mock: openx.com
 * @returns {import('../types/constants.js').LiveDuplicateAnalysis}
 */
export function getMockSSPAnalysis() {
  return {
    tracedDomain: 'openx.com',
    mode: 'ssp',
    totalPaths: 11,
    duplicates: [
      {
        domain: 'wooga.com',
        name: 'Wooga GmbH',
        type: 'PUBLISHER',
        severity: 'critical',
        duplicateCount: 3,
        hopsWithDuplicates: [1, 2],
        faultEntity: {
          domain: 'richaudience.com',
          name: 'Rich Audience',
          reason: 'Publisher reachable directly and via richaudience.com, pubmatic.com',
        },
        paths: [
          {
            pathDomains: ['wooga.com', 'openx.com'],
            pathNodes: [
              { domain: 'wooga.com', sellerId: '541006752', relationship: 'DIRECT', breakType: 'VALID' },
              { domain: 'openx.com' },
            ],
            hopCount: 1,
            isShortestPath: true,
            duplicateAtHop: 1,
          },
          {
            pathDomains: ['wooga.com', 'richaudience.com', 'openx.com'],
            pathNodes: [
              { domain: 'wooga.com', sellerId: 'ra-wooga-19482', relationship: 'RESELLER', breakType: 'VALID' },
              { domain: 'richaudience.com', sellerId: '541006899', sellerType: 'INTERMEDIARY' },
              { domain: 'openx.com' },
            ],
            hopCount: 2,
            isShortestPath: false,
            duplicateAtHop: 2,
          },
          {
            pathDomains: ['wooga.com', 'pubmatic.com', 'openx.com'],
            pathNodes: [
              { domain: 'wooga.com', sellerId: '162047', relationship: 'RESELLER', breakType: 'VALID' },
              { domain: 'pubmatic.com', sellerId: '541007100', sellerType: 'BOTH' },
              { domain: 'openx.com' },
            ],
            hopCount: 2,
            isShortestPath: false,
            duplicateAtHop: 2,
          },
        ],
      },
      {
        domain: 'shemedia.com',
        name: 'SHE Media',
        type: 'PUBLISHER',
        severity: 'warning',
        duplicateCount: 2,
        hopsWithDuplicates: [2],
        faultEntity: {
          domain: 'cafemedia.com',
          name: 'cafemedia.com',
          reason: 'Multiple paths via: cafemedia.com, sovrn.com',
        },
        paths: [
          {
            pathDomains: ['shemedia.com', 'cafemedia.com', 'openx.com'],
            pathNodes: [
              { domain: 'shemedia.com', sellerId: 'cm-she-4401', relationship: 'RESELLER', breakType: 'VALID' },
              { domain: 'cafemedia.com', sellerId: '540804929', sellerType: 'INTERMEDIARY' },
              { domain: 'openx.com' },
            ],
            hopCount: 2,
            isShortestPath: true,
            duplicateAtHop: 2,
          },
          {
            pathDomains: ['shemedia.com', 'sovrn.com', 'openx.com'],
            pathNodes: [
              { domain: 'shemedia.com', sellerId: 'sov-8827', relationship: 'RESELLER', breakType: 'DOMAIN_MISMATCH' },
              { domain: 'sovrn.com', sellerId: '540811001', sellerType: 'INTERMEDIARY' },
              { domain: 'openx.com' },
            ],
            hopCount: 2,
            isShortestPath: false,
            duplicateAtHop: 2,
          },
        ],
      },
      {
        domain: 'cnn.com',
        name: 'CNN Digital',
        type: 'PUBLISHER',
        severity: 'warning',
        duplicateCount: 2,
        hopsWithDuplicates: [1, 2],
        faultEntity: {
          domain: 'freewheel.com',
          name: 'freewheel.com',
          reason: 'Publisher reachable directly and via freewheel.com',
        },
        paths: [
          {
            pathDomains: ['cnn.com', 'openx.com'],
            pathNodes: [
              { domain: 'cnn.com', sellerId: '540191398', relationship: 'DIRECT', breakType: 'VALID' },
              { domain: 'openx.com' },
            ],
            hopCount: 1,
            isShortestPath: true,
            duplicateAtHop: 1,
          },
          {
            pathDomains: ['cnn.com', 'freewheel.com', 'openx.com'],
            pathNodes: [
              { domain: 'cnn.com', sellerId: 'fw-cnn-7710', relationship: 'RESELLER', breakType: 'CONFIDENTIAL' },
              { domain: 'freewheel.com', sellerId: '540199002', sellerType: 'BOTH' },
              { domain: 'openx.com' },
            ],
            hopCount: 2,
            isShortestPath: false,
            duplicateAtHop: 2,
          },
        ],
      },
      {
        domain: 'dailymail.co.uk',
        name: 'Daily Mail',
        type: 'PUBLISHER',
        severity: 'info',
        duplicateCount: 2,
        hopsWithDuplicates: [2],
        faultEntity: {
          domain: 'indexexchange.com',
          name: 'indexexchange.com',
          reason: 'Multiple paths via: indexexchange.com',
        },
        paths: [
          {
            pathDomains: ['dailymail.co.uk', 'indexexchange.com', 'openx.com'],
            pathNodes: [
              { domain: 'dailymail.co.uk', sellerId: 'ix-dm-19001', relationship: 'RESELLER', breakType: 'VALID' },
              { domain: 'indexexchange.com', sellerId: '540680112', sellerType: 'INTERMEDIARY' },
              { domain: 'openx.com' },
            ],
            hopCount: 2,
            isShortestPath: true,
            duplicateAtHop: 2,
          },
          {
            pathDomains: ['dailymail.co.uk', 'indexexchange.com', 'triplelift.com', 'openx.com'],
            pathNodes: [
              { domain: 'dailymail.co.uk', sellerId: 'ix-dm-19001', relationship: 'RESELLER', breakType: 'VALID' },
              { domain: 'indexexchange.com', sellerId: 'tl-44092', sellerType: 'INTERMEDIARY' },
              { domain: 'triplelift.com', sellerId: '540680115', sellerType: 'INTERMEDIARY', breakType: 'SELLERS_JSON_UNAVAILABLE' },
              { domain: 'openx.com' },
            ],
            hopCount: 3,
            isShortestPath: false,
            duplicateAtHop: 3,
          },
        ],
      },
    ],
  };
}
