/**
 * Graph Helper Utilities
 * Shared helper functions for graph traversal and manipulation.
 *
 * @module utils/graphHelpers
 */

/**
 * Normalize domain for consistent lookups.
 * - Lowercase
 * - Remove trailing dots
 * - Remove www. prefix
 *
 * @param {string} domain
 * @returns {string}
 */
export function normalizedDomain(domain) {
  return domain
    .toLowerCase()
    .replace(/\.+$/, '')
    .replace(/^www\./, '');
}

/**
 * Count issues by severity type from an edge list.
 *
 * @param {import('../types/constants.js').EdgeList} edges
 * @returns {{ critical: number, warning: number, info: number }}
 */
export function countIssues(edges) {
  const counts = { critical: 0, warning: 0, info: 0 };

  const allEdges = [...edges.outgoing, ...edges.incoming];

  for (const edge of allEdges) {
    switch (edge.status) {
      case 'ISSUE':
        counts.critical++;
        break;
      case 'WARNING':
        counts.warning++;
        break;
      case 'UNVERIFIED':
        counts.info++;
        break;
      // VALID edges don't count as issues
    }
  }

  return counts;
}

/**
 * Calculate node status based on its edges.
 * - critical: has any ISSUE edges
 * - warning: has any WARNING edges (but no ISSUE)
 * - healthy: all edges are VALID or UNVERIFIED (info-level)
 *
 * @param {import('../types/constants.js').EdgeList} edges
 * @returns {import('../types/constants.js').NodeStatus}
 */
export function calculateNodeStatus(edges) {
  const allEdges = [...edges.outgoing, ...edges.incoming];

  let hasIssue = false;
  let hasWarning = false;

  for (const edge of allEdges) {
    if (edge.status === 'ISSUE') {
      hasIssue = true;
      break; // Critical found, no need to continue
    }
    if (edge.status === 'WARNING') {
      hasWarning = true;
    }
  }

  if (hasIssue) return 'critical';
  if (hasWarning) return 'warning';
  return 'healthy';
}

/**
 * Check if two nodes have mutual authorization.
 * Node1 must have an outgoing edge to Node2, AND Node2 must have an outgoing edge to Node1.
 *
 * @param {import('../types/constants.js').EdgeList} node1Edges
 * @param {import('../types/constants.js').NodeId} node2Id
 * @param {Map<import('../types/constants.js').NodeId, import('../types/constants.js').EdgeList>} allEdges
 * @returns {boolean}
 */
export function hasMutualAuth(node1Edges, node2Id, allEdges) {
  const node1AuthorizesNode2 = node1Edges.outgoing.some((edge) => edge.to === node2Id);

  if (!node1AuthorizesNode2) {
    return false;
  }

  const node2EdgeList = allEdges.get(node2Id);
  if (!node2EdgeList) {
    return false;
  }

  const edgeToNode2 = node1Edges.outgoing.find((edge) => edge.to === node2Id);
  if (!edgeToNode2) {
    return false;
  }

  const node1Id = edgeToNode2.from;
  const node2AuthorizesNode1 = node2EdgeList.outgoing.some((edge) => edge.to === node1Id);

  return node2AuthorizesNode1;
}

/**
 * Get the total connection count from an edge list (unique connected nodes).
 *
 * @param {import('../types/constants.js').EdgeList} edges
 * @returns {number}
 */
export function getConnectionCount(edges) {
  const connectedNodes = new Set();

  for (const edge of edges.outgoing) {
    connectedNodes.add(edge.to);
  }

  for (const edge of edges.incoming) {
    connectedNodes.add(edge.from);
  }

  return connectedNodes.size;
}

/**
 * Get the issue count from an edge list (edges with status != VALID).
 *
 * @param {import('../types/constants.js').EdgeList} edges
 * @returns {number}
 */
export function getIssueCount(edges) {
  const { critical, warning, info } = countIssues(edges);
  return critical + warning + info;
}
