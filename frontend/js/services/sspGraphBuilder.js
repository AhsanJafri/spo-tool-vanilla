/**
 * SSP Graph Builder Service
 * Converts an SspChainResult into graph nodes and edges.
 * Converted from TypeScript -- all business logic preserved exactly.
 *
 * @module services/sspGraphBuilder
 */

import { createNodeId, createEdgeId, breakTypeToEdgeStatus } from '../types/constants.js';
import { normalizedDomain } from '../utils/graphHelpers.js';

/**
 * Convert an SSP chain result into graph nodes and edges.
 *
 * UPSTREAM (publishers -> SSP):
 *   Hop 1: publisher -> SSP (DIRECT - publisher is in SSP's sellers.json)
 *   Hop 2: publisher -> intermediary -> SSP (via 1 intermediary)
 *   Hop 3+: publisher -> int1 -> int2 -> ... -> SSP (deeper chains)
 *
 * DOWNSTREAM (SSP -> intermediaries):
 *   SSP -> intermediary (hop 1) -> intermediary2 (hop 2) -> ...
 *
 * @param {Object} result - SspChainResult
 * @param {string} result.sspDomain
 * @param {Array<Object>} result.upstream
 * @param {Array<Object>} result.downstream
 * @returns {{nodes: Array<Object>, edges: Array<Object>}}
 */
export function buildSspGraph(result) {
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

  /**
   * @param {string} fromNodeId
   * @param {string} toNodeId
   * @param {Object} opts
   */
  function addEdge(fromNodeId, toNodeId, opts) {
    // Create unique edge ID that includes direction to allow same nodes in both directions
    const edgeId = `${opts.direction}:${createEdgeId(fromNodeId, toNodeId)}`;
    if (edgeIds.has(edgeId)) return;

    edgeIds.add(edgeId);
    edgeList.push({
      id: edgeId,
      from: fromNodeId,
      to: toNodeId,
      relationship: opts.relationship,
      status: opts.status,
      source: opts.source,
      breakType: opts.breakType,
      chainHop: opts.chainHop,
      sellerId: opts.sellerId,
      direction: opts.direction,
      intermediaryPath: opts.intermediaryPath,
    });

    // Update stats
    const fromStats = ensureNodeStats(fromNodeId);
    const toStats = ensureNodeStats(toNodeId);
    fromStats.connectionCount.add(toNodeId);
    toStats.connectionCount.add(fromNodeId);
    if (opts.status !== 'VALID') {
      fromStats.issueCount++;
      toStats.issueCount++;
    }
  }

  // Create SSP node at center
  const sspDomain = normalizedDomain(result.sspDomain);
  const sspNodeId = createNodeId(sspDomain);
  ensureNode(sspNodeId, sspDomain, 'SSP');

  // --- Process UPSTREAM hops (publishers -> SSP) ---
  for (const hop of result.upstream) {
    const pubDomain = normalizedDomain(hop.publisherDomain);
    const pubNodeId = createNodeId(pubDomain);

    ensureNode(pubNodeId, pubDomain, 'PUBLISHER');

    // Create single edge: publisher -> SSP
    addEdge(pubNodeId, sspNodeId, {
      relationship: hop.relationship,
      status: breakTypeToEdgeStatus(hop.breakType),
      breakType: hop.breakType,
      chainHop: hop.hop,
      sellerId: hop.sellerId,
      source: 'SELLERS_JSON',
      direction: 'upstream',
      intermediaryPath: hop.intermediaryPath,
    });

    // Also create intermediary nodes (for reference, but not edges to them)
    if (hop.intermediaryPath) {
      for (const intDomain of hop.intermediaryPath) {
        const normIntDomain = normalizedDomain(intDomain);
        const intNodeId = createNodeId(normIntDomain);
        ensureNode(intNodeId, normIntDomain, 'INTERMEDIARY', {
          sellerType: 'INTERMEDIARY',
        });
      }
    }
  }

  // --- Process DOWNSTREAM hops (SSP -> intermediaries) ---
  for (const hop of result.downstream) {
    const fromDomain = normalizedDomain(hop.fromDomain);
    const toDomain = normalizedDomain(hop.toDomain);

    let fromNodeId;
    let toNodeId;

    if (hop.hop === 1) {
      // Hop 1: SSP -> first intermediary
      fromNodeId = sspNodeId;
      toNodeId = createNodeId(toDomain, hop.sellerId);
      ensureNode(toNodeId, toDomain, 'INTERMEDIARY', {
        sellerId: hop.sellerId,
        sellerType: hop.sellerType,
        isConfidential: hop.isConfidential,
      });
    } else {
      // Hop 2+: intermediary -> intermediary
      fromNodeId = createNodeId(fromDomain);
      toNodeId = createNodeId(toDomain);

      ensureNode(fromNodeId, fromDomain, 'INTERMEDIARY');
      ensureNode(toNodeId, toDomain, 'INTERMEDIARY', {
        sellerType: hop.sellerType,
        isConfidential: hop.isConfidential,
      });
    }

    addEdge(fromNodeId, toNodeId, {
      relationship: 'RESELLER',
      status: breakTypeToEdgeStatus(hop.breakType),
      breakType: hop.breakType,
      chainHop: hop.hop,
      sellerId: hop.sellerId,
      source: 'SELLERS_JSON',
      direction: 'downstream',
    });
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
