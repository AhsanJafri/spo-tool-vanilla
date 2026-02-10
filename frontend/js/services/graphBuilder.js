/**
 * Graph Builder Service
 * Converts a ChainWalkerResult into graph nodes and edges compatible with the graph store.
 * Converted from TypeScript -- all business logic preserved exactly.
 *
 * @module services/graphBuilder
 */

import { createNodeId, createEdgeId, breakTypeToEdgeStatus } from '../types/constants.js';
import { normalizedDomain } from '../utils/graphHelpers.js';

/**
 * Convert a chain walker result into graph nodes and edges.
 *
 * Graph structure (matches chainWalker hop numbering):
 *   Hop 1: publisher -> SSP:sellerId (DIRECT ads.txt entries)
 *   Hop 2: publisher -> SSP:sellerId (RESELLER ads.txt entries)
 *   Hop 3: SSP:sellerId -> intermediary (connecting edge from sellers.json discovery)
 *   Hop 4+: intermediary -> intermediary (deeper intermediary chains)
 *
 * The key insight: hop 3 "from" nodes use SSP:sellerId to match the node created at hop 2.
 * Hop 4+ "from" nodes use domain-only to match the intermediary node created at prior hop.
 *
 * @param {Object} result - ChainWalkerResult
 * @param {string} result.publisherDomain
 * @param {Array<Object>} result.hops
 * @returns {{nodes: Array<Object>, edges: Array<Object>}}
 */
export function buildGraphFromChain(result) {
  /** @type {Map<string, Object>} */
  const nodeMap = new Map();
  /** @type {Array<Object>} */
  const edgeList = [];
  const edgeIds = new Set();

  // Track edges per node for stats computation
  /** @type {Map<string, {issueCount: number, connectionCount: Set<string>}>} */
  const nodeEdges = new Map();

  function ensureNodeStats(nodeId) {
    if (!nodeEdges.has(nodeId)) {
      nodeEdges.set(nodeId, { issueCount: 0, connectionCount: new Set() });
    }
    return nodeEdges.get(nodeId);
  }

  /**
   * @param {string} nodeId
   * @param {string} domain
   * @param {string} type - 'PUBLISHER' | 'SSP' | 'INTERMEDIARY'
   * @param {Object} [opts]
   * @param {string} [opts.sellerId]
   * @param {string} [opts.sellerType]
   * @param {boolean} [opts.isConfidential]
   */
  function ensureNode(nodeId, domain, type, opts) {
    if (!nodeMap.has(nodeId)) {
      nodeMap.set(nodeId, {
        id: nodeId,
        domain,
        sellerId: opts?.sellerId,
        type,
        name: domain,
        sellerType: opts?.sellerType,
        isConfidential: opts?.isConfidential ?? false,
        connectionCount: 0,
        issueCount: 0,
        status: 'healthy',
      });
      ensureNodeStats(nodeId);
    }
  }

  // Create publisher node
  const pubDomain = normalizedDomain(result.publisherDomain);
  const pubNodeId = createNodeId(pubDomain);
  ensureNode(pubNodeId, pubDomain, 'PUBLISHER');

  // Process each hop
  for (const hop of result.hops) {
    const fromDomain = normalizedDomain(hop.fromDomain);
    const toDomain = normalizedDomain(hop.toDomain);

    let fromNodeId;
    let toNodeId;

    if (hop.hop <= 2) {
      // Hop 1 (DIRECT) & Hop 2 (RESELLER): publisher -> SSP:sellerId
      fromNodeId = pubNodeId;
      toNodeId = createNodeId(toDomain, hop.sellerId);
      ensureNode(toNodeId, toDomain, 'SSP', {
        sellerId: hop.sellerId,
        sellerType: hop.sellersJsonSellerType,
        isConfidential: hop.isConfidential,
      });
    } else if (hop.hop === 3) {
      // Hop 3: SSP:sellerId -> intermediary (connecting edge)
      // "from" uses sellerId to match the SSP node created at hop 1/2
      fromNodeId = createNodeId(fromDomain, hop.sellerId);
      toNodeId = createNodeId(toDomain);

      ensureNode(fromNodeId, fromDomain, 'SSP', { sellerId: hop.sellerId });
      ensureNode(toNodeId, toDomain, 'INTERMEDIARY', {
        sellerType: hop.sellersJsonSellerType,
        isConfidential: hop.isConfidential,
      });
    } else {
      // Hop 4+: intermediary -> next intermediary
      // "from" is domain-only (matches the intermediary node created at prior hop)
      fromNodeId = createNodeId(fromDomain);
      toNodeId = createNodeId(toDomain);

      ensureNode(fromNodeId, fromDomain, 'INTERMEDIARY');
      ensureNode(toNodeId, toDomain, 'INTERMEDIARY', {
        sellerType: hop.sellersJsonSellerType,
        isConfidential: hop.isConfidential,
      });
    }

    // Create edge
    const edgeId = createEdgeId(fromNodeId, toNodeId);
    if (edgeIds.has(edgeId)) continue;
    edgeIds.add(edgeId);

    const edgeStatus = breakTypeToEdgeStatus(hop.breakType);

    edgeList.push({
      id: edgeId,
      from: fromNodeId,
      to: toNodeId,
      relationship: hop.adsTxtRelationship,
      status: edgeStatus,
      source: hop.hop <= 2 ? 'ADS_TXT' : 'SELLERS_JSON',
      breakType: hop.breakType,
      chainHop: hop.hop,
      sellerId: hop.sellerId,
    });

    // Update stats
    const fromStats = ensureNodeStats(fromNodeId);
    const toStats = ensureNodeStats(toNodeId);
    fromStats.connectionCount.add(toNodeId);
    toStats.connectionCount.add(fromNodeId);
    if (edgeStatus !== 'VALID') {
      fromStats.issueCount++;
      toStats.issueCount++;
    }
  }

  // Apply computed stats to nodes
  for (const [nodeId, node] of nodeMap) {
    const stats = nodeEdges.get(nodeId);
    if (stats) {
      node.connectionCount = stats.connectionCount.size;
      node.issueCount = stats.issueCount;
      node.status = stats.issueCount > 0 ? 'critical' : 'healthy';
    }
  }

  return {
    nodes: Array.from(nodeMap.values()),
    edges: edgeList,
  };
}
