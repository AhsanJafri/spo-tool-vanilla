/**
 * Type Constants
 * Shared constants for status types, validation results, etc.
 *
 * @module types/constants
 */

/** Chain verification status types */
export const VERIFICATION_STATUS = {
  VALID: 'VALID',
  MISSING_IN_SELLERS_JSON: 'MISSING_IN_SELLERS_JSON',
  SELLERS_JSON_UNAVAILABLE: 'SELLERS_JSON_UNAVAILABLE',
  RELATIONSHIP_MISMATCH: 'RELATIONSHIP_MISMATCH',
  DOMAIN_MISMATCH: 'DOMAIN_MISMATCH',
};

/** Seller types from sellers.json */
export const SELLER_TYPE = {
  PUBLISHER: 'PUBLISHER',
  INTERMEDIARY: 'INTERMEDIARY',
  BOTH: 'BOTH',
};

/** Ads.txt relationship types */
export const RELATIONSHIP = {
  DIRECT: 'DIRECT',
  RESELLER: 'RESELLER',
};

/** View route keys */
export const VIEWS = {
  CHAIN_VERIFICATION: 'chain-verification',
  DUPLICATE_PATHS: 'duplicate-paths',
  PUBLISHER_DENSITY: 'publisher-density',
  SSP_OPTIMIZER: 'ssp-optimizer',
};

// ============================================================
// types/index.ts
// ============================================================

/**
 * @typedef {'broken-connections' | 'duplicate-paths' | 'publisher-density' | 'ssp-optimizer'} SPOView
 */

// ============================================================
// types/graph.ts
// ============================================================

/**
 * NodeId format: "{domain}:{sellerId}" or "{domain}" for publishers
 * @typedef {string} NodeId
 */

/**
 * @typedef {'PUBLISHER' | 'SSP' | 'INTERMEDIARY'} NodeType
 */

/**
 * @typedef {'PUBLISHER' | 'INTERMEDIARY' | 'BOTH'} SellerType
 */

/**
 * @typedef {'DIRECT' | 'RESELLER'} Relationship
 */

/**
 * @typedef {'VALID' | 'ISSUE' | 'WARNING' | 'UNVERIFIED'} EdgeStatus
 */

/**
 * @typedef {'VALID' | 'MISSING_IN_SELLERS_JSON' | 'MISSING_IN_ADS_TXT' | 'RELATIONSHIP_MISMATCH' | 'DOMAIN_MISMATCH' | 'CONFIDENTIAL' | 'SELLERS_JSON_UNAVAILABLE' | 'CHAIN_BROKEN'} BreakType
 */

/**
 * Map a BreakType to an EdgeStatus.
 * @param {BreakType} bt
 * @returns {EdgeStatus}
 */
export function breakTypeToEdgeStatus(bt) {
  switch (bt) {
    case 'VALID':
      return 'VALID';
    case 'MISSING_IN_SELLERS_JSON':
    case 'MISSING_IN_ADS_TXT':
    case 'CHAIN_BROKEN':
      return 'ISSUE';
    case 'RELATIONSHIP_MISMATCH':
    case 'DOMAIN_MISMATCH':
    case 'CONFIDENTIAL':
      return 'WARNING';
    case 'SELLERS_JSON_UNAVAILABLE':
      return 'UNVERIFIED';
  }
}

/**
 * @typedef {'healthy' | 'warning' | 'critical'} NodeStatus
 */

/**
 * @typedef {Object} SupplyNode
 * @property {NodeId} id
 * @property {string} domain
 * @property {string} [sellerId]
 * @property {NodeType} type
 * @property {string} [name]
 * @property {SellerType} [sellerType]
 * @property {boolean} isConfidential
 * @property {number} connectionCount
 * @property {number} issueCount
 * @property {NodeStatus} status
 */

/**
 * @typedef {Object} SupplyEdge
 * @property {string} id - "{from}->{to}"
 * @property {NodeId} from
 * @property {NodeId} to
 * @property {Relationship} relationship
 * @property {EdgeStatus} status
 * @property {'ADS_TXT' | 'SELLERS_JSON' | 'SCHAIN'} source
 * @property {BreakType} [breakType]
 * @property {number} [chainHop]
 * @property {string} [sellerId]
 * @property {'upstream' | 'downstream'} [direction]
 * @property {string[]} [intermediaryPath]
 */

/**
 * @typedef {Object} EdgeList
 * @property {SupplyEdge[]} outgoing - Who this node authorizes
 * @property {SupplyEdge[]} incoming - Who authorizes this node
 */

/**
 * @typedef {Object} SupplyChainGraph
 * @property {Map<NodeId, SupplyNode>} nodes
 * @property {Map<NodeId, EdgeList>} edges
 * @property {{ byDomain: Map<string, NodeId[]>, bySellerId: Map<string, NodeId[]>, byType: Map<NodeType, Set<NodeId>> }} index
 */

/**
 * Create a NodeId from domain and optional sellerId.
 * @param {string} domain
 * @param {string} [sellerId]
 * @returns {NodeId}
 */
export function createNodeId(domain, sellerId) {
  if (sellerId) {
    return `${domain}:${sellerId}`;
  }
  return domain;
}

/**
 * Parse a NodeId into its components.
 * @param {NodeId} nodeId
 * @returns {{ domain: string, sellerId?: string }}
 */
export function parseNodeId(nodeId) {
  const colonIndex = nodeId.indexOf(':');
  if (colonIndex === -1) {
    return { domain: nodeId };
  }
  return {
    domain: nodeId.substring(0, colonIndex),
    sellerId: nodeId.substring(colonIndex + 1),
  };
}

/**
 * Create an edge ID from source and target NodeIds.
 * @param {NodeId} from
 * @param {NodeId} to
 * @returns {string}
 */
export function createEdgeId(from, to) {
  return `${from}->${to}`;
}

/**
 * @typedef {'Critical' | 'Warning' | 'Info'} Severity
 */

/**
 * @typedef {'Publisher Action Required' | 'SSP Action Required' | 'External'} Responsibility
 */

/**
 * @typedef {Object} EdgeDiagnosis
 * @property {SupplyEdge} edge
 * @property {Severity} severity
 * @property {string} message
 * @property {Responsibility} responsibility
 * @property {string} category
 */

// ============================================================
// types/adsTxt.ts
// ============================================================

/**
 * @typedef {Object} AdsTxtEntry
 * @property {string} domain
 * @property {string} sellerId
 * @property {Relationship} relationship
 * @property {string} [certAuthorityId]
 * @property {string} rawLine
 * @property {number} lineNumber
 */

/**
 * @typedef {Object} AdsTxtVariables
 * @property {string} [ownerDomain]
 * @property {string} [managerDomain]
 */

/**
 * @typedef {Object} AdsTxtResult
 * @property {AdsTxtEntry[]} entries
 * @property {AdsTxtVariables} variables
 * @property {string[]} errors
 * @property {string} fetchedUrl
 * @property {number} fetchedAt
 */

// ============================================================
// types/chainWalker.ts
// ============================================================

/**
 * @typedef {Object} ChainHop
 * @property {number} hop
 * @property {string} fromDomain
 * @property {string} toDomain
 * @property {string} sellerId
 * @property {Relationship} adsTxtRelationship
 * @property {SellerType} [sellersJsonSellerType]
 * @property {BreakType} breakType
 * @property {boolean} isConfidential
 */

/**
 * @typedef {Object} FetchStats
 * @property {number} adsTxtFetched
 * @property {number} sellersJsonFetched
 * @property {number} cacheHits
 * @property {number} errors
 */

/**
 * @typedef {Object} ChainWalkerResult
 * @property {string} publisherDomain
 * @property {string} [ownerDomain]
 * @property {ChainHop[]} hops
 * @property {string[]} errors
 * @property {FetchStats} fetchStats
 */

/**
 * @typedef {'idle' | 'fetching' | 'complete' | 'error'} FetchStatus
 */

// ============================================================
// types/density.ts
// ============================================================

/**
 * @typedef {'lean' | 'moderate' | 'dense' | 'heavy' | 'extreme'} DensityTier
 */

/**
 * @typedef {Object} DensityTierConfig
 * @property {DensityTier} tier
 * @property {string} label
 * @property {string} color
 * @property {string} bgColor
 * @property {string} barColor
 * @property {number} min
 * @property {number} max
 */

/** @type {Object.<string, DensityTierConfig>} */
export const DENSITY_TIER_CONFIG = Object.freeze({
  lean: Object.freeze({
    tier: 'lean',
    label: 'Lean',
    color: 'text-emerald-700',
    bgColor: 'bg-emerald-100',
    barColor: 'bg-emerald-500',
    min: 0,
    max: 20,
  }),
  moderate: Object.freeze({
    tier: 'moderate',
    label: 'Moderate',
    color: 'text-blue-700',
    bgColor: 'bg-blue-100',
    barColor: 'bg-blue-500',
    min: 21,
    max: 40,
  }),
  dense: Object.freeze({
    tier: 'dense',
    label: 'Dense',
    color: 'text-amber-700',
    bgColor: 'bg-amber-100',
    barColor: 'bg-amber-500',
    min: 41,
    max: 60,
  }),
  heavy: Object.freeze({
    tier: 'heavy',
    label: 'Heavy',
    color: 'text-orange-700',
    bgColor: 'bg-orange-100',
    barColor: 'bg-orange-500',
    min: 61,
    max: 80,
  }),
  extreme: Object.freeze({
    tier: 'extreme',
    label: 'Extreme',
    color: 'text-red-700',
    bgColor: 'bg-red-100',
    barColor: 'bg-red-500',
    min: 81,
    max: 100,
  }),
});

/**
 * @param {number} score
 * @returns {DensityTier}
 */
export function getDensityTier(score) {
  if (score <= 20) return 'lean';
  if (score <= 40) return 'moderate';
  if (score <= 60) return 'dense';
  if (score <= 80) return 'heavy';
  return 'extreme';
}

/**
 * @typedef {Object} DensityMetrics
 * @property {number} totalEntries
 * @property {number} directCount
 * @property {number} resellerCount
 * @property {number} directPct
 * @property {number} uniqueSSPs
 * @property {string[]} directDomains
 * @property {string[]} resellerDomains
 */

/**
 * @typedef {Object} DensityScore
 * @property {string} domain
 * @property {number} score
 * @property {DensityTier} tier
 * @property {DensityMetrics} metrics
 */

/**
 * @typedef {Object} DensityResult
 * @property {string} domain
 * @property {'success' | 'error'} status
 * @property {DensityScore} [score]
 * @property {string} [error]
 */

// ============================================================
// types/duplicate.ts
// ============================================================

/**
 * @typedef {'critical' | 'warning' | 'info'} DuplicateSeverity
 */

/**
 * @typedef {Object} GraphPathHop
 * @property {NodeId} nodeId
 * @property {string} domain
 * @property {string} [outgoingSellerId]
 * @property {number} [chainHop]
 * @property {Relationship} [relationship]
 * @property {BreakType} [breakType]
 * @property {NodeType} nodeType
 */

/**
 * @typedef {Object} GraphEnumeratedPath
 * @property {GraphPathHop[]} hops
 * @property {string} destinationDomain
 * @property {number} hopCount
 * @property {boolean} hasIssues
 * @property {BreakType[]} breakTypes
 */

/**
 * @typedef {'publisher' | 'ssp'} DuplicateAnalysisMode
 */

/**
 * @typedef {Object} PathNode
 * @property {string} domain
 * @property {string} [sellerId]
 * @property {'DIRECT' | 'RESELLER'} [relationship]
 * @property {BreakType} [breakType]
 * @property {'PUBLISHER' | 'INTERMEDIARY' | 'BOTH'} [sellerType]
 */

/**
 * @typedef {Object} DuplicatePath
 * @property {string[]} pathDomains
 * @property {PathNode[]} [pathNodes]
 * @property {number} hopCount
 * @property {boolean} isShortestPath
 * @property {number} duplicateAtHop
 */

/**
 * @typedef {Object} FaultEntity
 * @property {string} domain
 * @property {string} name
 * @property {string} reason
 */

/**
 * @typedef {Object} DuplicateEntity
 * @property {string} domain
 * @property {string} name
 * @property {'SSP' | 'PUBLISHER'} type
 * @property {DuplicatePath[]} paths
 * @property {number} duplicateCount
 * @property {number[]} hopsWithDuplicates
 * @property {FaultEntity} [faultEntity]
 * @property {DuplicateSeverity} severity
 */

/**
 * @typedef {Object} LiveDuplicateAnalysis
 * @property {string} tracedDomain
 * @property {DuplicateAnalysisMode} mode
 * @property {DuplicateEntity[]} duplicates
 * @property {number} totalPaths
 */

/**
 * @typedef {Object} EnumeratedPath
 * @property {NodeId} publisherId
 * @property {NodeId} sspId
 * @property {NodeId[]} path
 * @property {number} hopCount
 * @property {NodeId[]} intermediaries
 * @property {EdgeStatus[]} edgeStatuses
 */

/**
 * @typedef {Object} DoubleBidRisk
 * @property {string} sspDomain
 * @property {string} sspName
 * @property {number} pathsInvolved
 * @property {string} description
 */

/**
 * @typedef {Object} DuplicateSeller
 * @property {NodeId} publisherId
 * @property {string} publisherDomain
 * @property {string} publisherName
 * @property {EnumeratedPath[]} paths
 * @property {number} pathCount
 * @property {number} shortestHops
 * @property {number} longestHops
 * @property {number} hopVariance
 * @property {string[]} uniqueSSPs
 * @property {DoubleBidRisk[]} doubleBidRisk
 * @property {DuplicateSeverity} severity
 */

// ============================================================
// types/sellersJson.ts
// ============================================================

/**
 * @typedef {Object} SellerEntry
 * @property {string} sellerId
 * @property {string} [name]
 * @property {string} [domain]
 * @property {SellerType} sellerType
 * @property {boolean} isConfidential
 * @property {boolean} [isPassthrough]
 */

/**
 * @typedef {Object} SellersJsonResult
 * @property {string} [contactEmail]
 * @property {string} [version]
 * @property {SellerEntry[]} sellers
 * @property {Map<string, SellerEntry>} sellerLookup
 * @property {string} fetchedUrl
 * @property {number} fetchedAt
 */

// ============================================================
// types/sspChainWalker.ts
// ============================================================

/**
 * @typedef {'upstream' | 'downstream' | 'all'} ChainDirection
 */

/**
 * @typedef {Object} UpstreamHop
 * @property {number} hop
 * @property {string} publisherDomain
 * @property {string} sspDomain
 * @property {string} sellerId
 * @property {Relationship} relationship
 * @property {BreakType} breakType
 * @property {Date} [verifiedAt]
 * @property {string[]} [intermediaryPath]
 * @property {string} [intermediary]
 * @property {string} [sourceComment]
 */

/**
 * @typedef {Object} DownstreamHop
 * @property {number} hop
 * @property {string} fromDomain
 * @property {string} toDomain
 * @property {string} sellerId
 * @property {SellerType} sellerType
 * @property {BreakType} breakType
 * @property {boolean} isConfidential
 */

/**
 * @typedef {Object} SspFetchStats
 * @property {number} adsTxtFetched
 * @property {number} sellersJsonFetched
 * @property {number} cacheHits
 * @property {number} errors
 */

/**
 * @typedef {Object} SspPositionDistribution
 * @property {number} hop
 * @property {number} count
 */

/**
 * @typedef {Object} SspChainResult
 * @property {string} sspDomain
 * @property {UpstreamHop[]} upstream
 * @property {DownstreamHop[]} downstream
 * @property {string[]} errors
 * @property {SspFetchStats} fetchStats
 * @property {SspPositionDistribution[]} sspPositionDistribution
 * @property {number} uniquePublisherCount
 */

/**
 * @typedef {Object} SspWalkProgress
 * @property {'sellers.json' | 'upstream' | 'downstream' | 'intermediary'} phase
 * @property {number} hop
 * @property {string} detail
 */

// ============================================================
// types/sspOptimizer.ts
// ============================================================

/**
 * @typedef {Object} CoverageEntry
 * @property {Relationship} relationship
 * @property {string} sellerId
 * @property {1 | 2} hop
 */

/**
 * @typedef {Object} SSPCoverageMatrix
 * @property {string} generatedAt
 * @property {string[]} publishers
 * @property {Object.<string, Object.<string, CoverageEntry>>} matrix
 */

/**
 * @typedef {Object} SSPRanking
 * @property {string} ssp
 * @property {number} totalPublishers
 * @property {number} directCount
 * @property {number} resellerCount
 * @property {number} avgHop
 * @property {number} coveragePct
 * @property {Object.<string, CoverageEntry>} publishers
 * @property {'open' | 'walled' | 'semi-walled'} accessType
 */

/**
 * @typedef {Object} SSPRecommendation
 * @property {string} ssp
 * @property {number} newlyCovered
 * @property {number} directCount
 * @property {number} resellerCount
 * @property {number} cumulativeCoverage
 * @property {number} cumulativePct
 */

/**
 * @typedef {Object} UncoverablePublisher
 * @property {string} domain
 * @property {'no-ads-txt' | 'fetch-error' | 'parse-error' | 'empty'} reason
 * @property {string} [detail]
 */

/**
 * @typedef {Object} OptimizerResult
 * @property {number} publisherCount
 * @property {number} sspCount
 * @property {SSPRanking[]} rankings
 * @property {SSPRecommendation[]} recommendations
 * @property {string[]} publishers
 * @property {UncoverablePublisher[]} uncoverable
 */
