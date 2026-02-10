/**
 * Chain Analysis Utilities
 * Functions for analyzing supply chain paths and identifying issues.
 *
 * @module utils/chainAnalysis
 */

/**
 * @typedef {'green' | 'yellow' | 'orange' | 'red'} StatusColor
 */

/** @type {Object.<string, StatusColor>} */
export const STATUS_COLOR_MAP = Object.freeze({
  VALID: 'green',
  UNVERIFIED: 'yellow',
  WARNING: 'orange',
  ISSUE: 'red',
});

/**
 * @typedef {Object} StatusCounts
 * @property {number} green
 * @property {number} yellow
 * @property {number} orange
 * @property {number} red
 */

/**
 * @typedef {Object} ChainEdge
 * @property {import('../types/constants.js').SupplyEdge} edge
 * @property {number} hop
 * @property {import('../types/constants.js').SupplyNode} [fromNode]
 * @property {import('../types/constants.js').SupplyNode} [toNode]
 */

/**
 * @typedef {Object} HopSummary
 * @property {number} hop
 * @property {number} totalCount
 * @property {StatusCounts} statusCounts
 * @property {import('../types/constants.js').SupplyEdge[]} edges
 */

/**
 * @typedef {Object} ChainAnalysis
 * @property {import('../types/constants.js').NodeId} publisherId
 * @property {number} totalChains
 * @property {StatusCounts} statusCounts
 * @property {HopSummary[]} hops
 * @property {ChainEdge[]} flatEdges
 * @property {HopSummary[]} [upstreamHops]
 * @property {HopSummary[]} [downstreamHops]
 */

/**
 * @typedef {Object} PublisherOption
 * @property {import('../types/constants.js').NodeId} id
 * @property {string} label
 * @property {string} sublabel
 * @property {number} chainCount
 */

/**
 * @returns {StatusCounts}
 */
function emptyStatusCounts() {
  return { green: 0, yellow: 0, orange: 0, red: 0 };
}

/**
 * Analyze chains from a root node.
 *
 * @param {import('../types/constants.js').NodeId} rootId
 * @param {Map<import('../types/constants.js').NodeId, import('../types/constants.js').SupplyNode>} nodes
 * @param {Map<import('../types/constants.js').NodeId, import('../types/constants.js').EdgeList>} edges
 * @param {boolean} [isSspMode=false]
 * @param {number} [maxHops=5]
 * @returns {ChainAnalysis}
 */
export function analyzeChains(rootId, nodes, edges, isSspMode = false, maxHops = 5) {
  if (isSspMode) {
    return analyzeSspChains(rootId, nodes, edges);
  }

  /** @type {Map<number, import('../types/constants.js').SupplyEdge[]>} */
  const pathsByHop = new Map();
  const visited = new Set();
  const queue = [{ nodeId: rootId, bfsHop: 0 }];

  while (queue.length > 0) {
    const { nodeId, bfsHop } = queue.shift();
    if (bfsHop >= maxHops) continue;

    const nodeEdges = edges.get(nodeId);
    if (!nodeEdges) continue;

    for (const edge of nodeEdges.outgoing) {
      if (visited.has(edge.id)) continue;
      visited.add(edge.id);

      const edgeHop = edge.chainHop ?? (bfsHop + 1);
      const hopEdges = pathsByHop.get(edgeHop) || [];
      hopEdges.push(edge);
      pathsByHop.set(edgeHop, hopEdges);

      queue.push({ nodeId: edge.to, bfsHop: bfsHop + 1 });
    }
  }

  const totalStatusCounts = emptyStatusCounts();
  /** @type {ChainEdge[]} */
  const flatEdges = [];
  let totalChains = 0;

  /** @type {HopSummary[]} */
  const hops = [];
  const sortedHops = Array.from(pathsByHop.keys()).sort((a, b) => a - b);

  for (const h of sortedHops) {
    const hopEdges = pathsByHop.get(h) || [];
    if (hopEdges.length === 0) continue;

    const countedEdges = hopEdges.filter((e) => e.status !== 'UNVERIFIED');
    if (countedEdges.length === 0) continue;

    const statusCounts = emptyStatusCounts();
    for (const edge of countedEdges) {
      const color = STATUS_COLOR_MAP[edge.status];
      statusCounts[color]++;
      totalStatusCounts[color]++;
      totalChains++;

      flatEdges.push({
        edge,
        hop: h,
        fromNode: nodes.get(edge.from),
        toNode: nodes.get(edge.to),
      });
    }

    hops.push({
      hop: h,
      totalCount: countedEdges.length,
      statusCounts,
      edges: countedEdges,
    });
  }

  return {
    publisherId: rootId,
    totalChains,
    statusCounts: totalStatusCounts,
    hops,
    flatEdges,
  };
}

/**
 * Analyze SSP chains by separating upstream and downstream based on edge direction.
 *
 * @param {import('../types/constants.js').NodeId} rootId
 * @param {Map<import('../types/constants.js').NodeId, import('../types/constants.js').SupplyNode>} nodes
 * @param {Map<import('../types/constants.js').NodeId, import('../types/constants.js').EdgeList>} edges
 * @returns {ChainAnalysis}
 */
function analyzeSspChains(rootId, nodes, edges) {
  /** @type {Map<number, import('../types/constants.js').SupplyEdge[]>} */
  const upstreamByHop = new Map();
  /** @type {Map<number, import('../types/constants.js').SupplyEdge[]>} */
  const downstreamByHop = new Map();
  const totalStatusCounts = emptyStatusCounts();
  /** @type {ChainEdge[]} */
  const flatEdges = [];
  let totalChains = 0;

  /** @type {import('../types/constants.js').SupplyEdge[]} */
  const allEdges = [];

  for (const [_nodeId, edgeList] of edges) {
    for (const edge of [...edgeList.outgoing, ...edgeList.incoming]) {
      if (!allEdges.some((e) => e.id === edge.id)) {
        allEdges.push(edge);
      }
    }
  }

  for (const edge of allEdges) {
    const hop = edge.chainHop ?? 1;

    if (edge.direction === 'upstream') {
      const hopEdges = upstreamByHop.get(hop) || [];
      hopEdges.push(edge);
      upstreamByHop.set(hop, hopEdges);
    } else if (edge.direction === 'downstream') {
      const hopEdges = downstreamByHop.get(hop) || [];
      hopEdges.push(edge);
      downstreamByHop.set(hop, hopEdges);
    } else {
      const fromNode = nodes.get(edge.from);
      const toNode = nodes.get(edge.to);

      if (fromNode?.type === 'PUBLISHER') {
        const hopEdges = upstreamByHop.get(hop) || [];
        hopEdges.push(edge);
        upstreamByHop.set(hop, hopEdges);
      } else if (fromNode?.type === 'SSP' && toNode?.type === 'INTERMEDIARY') {
        const hopEdges = downstreamByHop.get(hop) || [];
        hopEdges.push(edge);
        downstreamByHop.set(hop, hopEdges);
      } else {
        const hopEdges = downstreamByHop.get(hop) || [];
        hopEdges.push(edge);
        downstreamByHop.set(hop, hopEdges);
      }
    }
  }

  /**
   * @param {Map<number, import('../types/constants.js').SupplyEdge[]>} byHop
   * @returns {HopSummary[]}
   */
  function buildHopSummaries(byHop) {
    /** @type {HopSummary[]} */
    const summaries = [];
    const sortedHops = Array.from(byHop.keys()).sort((a, b) => a - b);

    for (const h of sortedHops) {
      const hopEdges = byHop.get(h) || [];
      if (hopEdges.length === 0) continue;

      const countedEdges = hopEdges.filter((e) => e.status !== 'UNVERIFIED');
      if (countedEdges.length === 0) continue;

      const statusCounts = emptyStatusCounts();
      for (const edge of countedEdges) {
        const color = STATUS_COLOR_MAP[edge.status];
        statusCounts[color]++;
        totalStatusCounts[color]++;
        totalChains++;

        flatEdges.push({
          edge,
          hop: h,
          fromNode: nodes.get(edge.from),
          toNode: nodes.get(edge.to),
        });
      }

      summaries.push({
        hop: h,
        totalCount: countedEdges.length,
        statusCounts,
        edges: countedEdges,
      });
    }

    return summaries;
  }

  const upstreamHops = buildHopSummaries(upstreamByHop);
  const downstreamHops = buildHopSummaries(downstreamByHop);
  const hops = [...upstreamHops, ...downstreamHops];

  return {
    publisherId: rootId,
    totalChains,
    statusCounts: totalStatusCounts,
    hops,
    flatEdges,
    upstreamHops,
    downstreamHops,
  };
}

/**
 * Returns publisher list with name/domain/chainCount for autosuggest dropdown.
 *
 * @param {Map<import('../types/constants.js').NodeId, import('../types/constants.js').SupplyNode>} nodes
 * @param {{ byType: Map<string, Set<import('../types/constants.js').NodeId>> }} index
 * @param {Map<import('../types/constants.js').NodeId, import('../types/constants.js').EdgeList>} edges
 * @returns {PublisherOption[]}
 */
export function getPublisherOptions(nodes, index, edges) {
  const publisherIds = index.byType.get('PUBLISHER');
  if (!publisherIds) return [];

  /** @type {PublisherOption[]} */
  const options = [];

  for (const id of publisherIds) {
    const node = nodes.get(id);
    if (!node) continue;

    const edgeList = edges.get(id);
    const chainCount = edgeList ? edgeList.outgoing.length : 0;

    options.push({
      id,
      label: node.name || node.domain,
      sublabel: node.domain,
      chainCount,
    });
  }

  options.sort((a, b) => b.chainCount - a.chainCount || a.label.localeCompare(b.label));

  return options;
}
