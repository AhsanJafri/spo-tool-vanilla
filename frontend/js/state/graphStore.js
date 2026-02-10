/**
 * Graph Store
 * Vanilla JS port of the Zustand graphStore with nodesSlice, edgesSlice, and indexSlice.
 * Manages a directed graph of SupplyNodes and SupplyEdges with index lookups.
 *
 * @module state/graphStore
 */

import { createStore } from './store.js';

// ── Helper functions (ported from types/graph.ts) ──────────────────────

/**
 * Parse a NodeId into its components.
 * Format: "{domain}:{sellerId}" or "{domain}" for publishers.
 * @param {string} nodeId
 * @returns {{ domain: string, sellerId?: string }}
 */
function parseNodeId(nodeId) {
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
 * @param {string} from
 * @param {string} to
 * @returns {string}
 */
function createEdgeId(from, to) {
  return `${from}->${to}`;
}

/**
 * Create an empty graph index.
 * @returns {{ byDomain: Map, bySellerId: Map, byType: Map }}
 */
function createEmptyIndex() {
  return {
    byDomain: new Map(),
    bySellerId: new Map(),
    byType: new Map([
      ['PUBLISHER', new Set()],
      ['SSP', new Set()],
      ['INTERMEDIARY', new Set()],
    ]),
  };
}

// ── Initial state ──────────────────────────────────────────────────────

const INITIAL_STATE = {
  nodes: new Map(),   // Map<NodeId, SupplyNode>
  edges: new Map(),   // Map<NodeId, { outgoing: SupplyEdge[], incoming: SupplyEdge[] }>
  index: createEmptyIndex(),
};

// ── Singleton store ────────────────────────────────────────────────────

const store = createStore(INITIAL_STATE);

// ── Index management ───────────────────────────────────────────────────

/**
 * Rebuild the index from a nodes map.
 * @param {Map} nodes
 */
function rebuildIndex(nodes) {
  const newIndex = createEmptyIndex();

  for (const [nodeId, node] of nodes) {
    const { domain, sellerId } = parseNodeId(nodeId);

    // Index by domain
    const domainNodes = newIndex.byDomain.get(domain) || [];
    newIndex.byDomain.set(domain, [...domainNodes, nodeId]);

    // Index by sellerId if present
    if (sellerId) {
      const sellerNodes = newIndex.bySellerId.get(sellerId) || [];
      newIndex.bySellerId.set(sellerId, [...sellerNodes, nodeId]);
    }

    // Index by type
    const typeSet = newIndex.byType.get(node.type);
    if (typeSet) {
      typeSet.add(nodeId);
    }
  }

  store.setState({ index: newIndex });
}

// ── Node operations ────────────────────────────────────────────────────

/**
 * Get a single node by ID.
 * @param {string} id
 * @returns {Object|undefined}
 */
export function getNode(id) {
  return store.getState().nodes.get(id);
}

/**
 * Add a node to the graph.
 * @param {Object} node
 */
export function addNode(node) {
  const newNodes = new Map(store.getState().nodes);
  newNodes.set(node.id, node);
  store.setState({ nodes: newNodes });
}

/**
 * Update a node by ID with partial updates.
 * @param {string} id
 * @param {Object} updates
 */
export function updateNode(id, updates) {
  const { nodes } = store.getState();
  const existingNode = nodes.get(id);
  if (!existingNode) return;

  const newNodes = new Map(nodes);
  newNodes.set(id, { ...existingNode, ...updates });
  store.setState({ nodes: newNodes });
}

/**
 * Remove a node by ID.
 * @param {string} id
 */
export function removeNode(id) {
  const { nodes } = store.getState();
  if (!nodes.has(id)) return;

  const newNodes = new Map(nodes);
  newNodes.delete(id);
  store.setState({ nodes: newNodes });
}

/**
 * Get all nodes of a given type.
 * @param {string} type - 'PUBLISHER' | 'SSP' | 'INTERMEDIARY'
 * @returns {Object[]}
 */
export function getNodesByType(type) {
  const result = [];
  for (const node of store.getState().nodes.values()) {
    if (node.type === type) {
      result.push(node);
    }
  }
  return result;
}

/**
 * Clear all nodes.
 */
export function clearNodes() {
  store.setState({ nodes: new Map() });
}

// ── Edge operations ────────────────────────────────────────────────────

/**
 * Get the edge list for a node.
 * @param {string} nodeId
 * @returns {{ outgoing: Object[], incoming: Object[] }|undefined}
 */
export function getEdges(nodeId) {
  return store.getState().edges.get(nodeId);
}

/**
 * Add an edge (updates both from and to nodes bidirectionally).
 * @param {Object} edge
 */
export function addEdge(edge) {
  const newEdges = new Map(store.getState().edges);

  // Update outgoing for 'from' node
  const fromEdgeList = newEdges.get(edge.from) || { outgoing: [], incoming: [] };
  newEdges.set(edge.from, {
    outgoing: [...fromEdgeList.outgoing, edge],
    incoming: fromEdgeList.incoming,
  });

  // Update incoming for 'to' node
  const toEdgeList = newEdges.get(edge.to) || { outgoing: [], incoming: [] };
  newEdges.set(edge.to, {
    outgoing: toEdgeList.outgoing,
    incoming: [...toEdgeList.incoming, edge],
  });

  store.setState({ edges: newEdges });
}

/**
 * Remove an edge between two nodes.
 * @param {string} from
 * @param {string} to
 */
export function removeEdge(from, to) {
  const edgeId = createEdgeId(from, to);
  const newEdges = new Map(store.getState().edges);

  // Remove from 'from' node's outgoing
  const fromEdgeList = newEdges.get(from);
  if (fromEdgeList) {
    newEdges.set(from, {
      outgoing: fromEdgeList.outgoing.filter((e) => e.id !== edgeId),
      incoming: fromEdgeList.incoming,
    });
  }

  // Remove from 'to' node's incoming
  const toEdgeList = newEdges.get(to);
  if (toEdgeList) {
    newEdges.set(to, {
      outgoing: toEdgeList.outgoing,
      incoming: toEdgeList.incoming.filter((e) => e.id !== edgeId),
    });
  }

  store.setState({ edges: newEdges });
}

/**
 * Get outgoing edges for a node.
 * @param {string} nodeId
 * @returns {Object[]}
 */
export function getOutgoingEdges(nodeId) {
  const edgeList = store.getState().edges.get(nodeId);
  return edgeList?.outgoing ?? [];
}

/**
 * Get incoming edges for a node.
 * @param {string} nodeId
 * @returns {Object[]}
 */
export function getIncomingEdges(nodeId) {
  const edgeList = store.getState().edges.get(nodeId);
  return edgeList?.incoming ?? [];
}

/**
 * Clear all edges.
 */
export function clearEdges() {
  store.setState({ edges: new Map() });
}

// ── Index queries ──────────────────────────────────────────────────────

/**
 * Get node IDs by domain.
 * @param {string} domain
 * @returns {string[]}
 */
export function getNodesByDomain(domain) {
  return store.getState().index.byDomain.get(domain) ?? [];
}

/**
 * Get node IDs by seller ID.
 * @param {string} sellerId
 * @returns {string[]}
 */
export function getNodesBySellerId(sellerId) {
  return store.getState().index.bySellerId.get(sellerId) ?? [];
}

/**
 * Get node IDs by type from the index.
 * @param {string} type
 * @returns {Set<string>}
 */
export function getNodeIdsByType(type) {
  return store.getState().index.byType.get(type) ?? new Set();
}

/**
 * Clear the index.
 */
export function clearIndex() {
  store.setState({ index: createEmptyIndex() });
}

// ── Bulk operations ────────────────────────────────────────────────────

/**
 * Load a full graph of nodes and edges atomically, then rebuild the index.
 * @param {Object[]} nodes - Array of SupplyNode objects
 * @param {Object[]} edges - Array of SupplyEdge objects
 */
export function loadGraph(nodes, edges) {
  // Load all nodes
  const nodeMap = new Map();
  for (const node of nodes) {
    nodeMap.set(node.id, node);
  }

  // Load all edges with bidirectional updates
  const edgeMap = new Map();
  for (const edge of edges) {
    // Update outgoing for 'from' node
    const fromEdgeList = edgeMap.get(edge.from) || { outgoing: [], incoming: [] };
    edgeMap.set(edge.from, {
      outgoing: [...fromEdgeList.outgoing, edge],
      incoming: fromEdgeList.incoming,
    });

    // Update incoming for 'to' node
    const toEdgeList = edgeMap.get(edge.to) || { outgoing: [], incoming: [] };
    edgeMap.set(edge.to, {
      outgoing: toEdgeList.outgoing,
      incoming: [...toEdgeList.incoming, edge],
    });
  }

  // Set state atomically
  store.setState({ nodes: nodeMap, edges: edgeMap });

  // Rebuild index after bulk load
  rebuildIndex(nodeMap);
}

/**
 * Clear all graph data (nodes, edges, index).
 */
export function clearGraph() {
  clearNodes();
  clearEdges();
  clearIndex();
}

/**
 * Filter nodes by criteria using the index for fast lookups.
 * @param {{ type?: string, domain?: string, status?: string }} filter
 * @returns {Object[]}
 */
export function getFilteredNodes(filter) {
  const { nodes, index } = store.getState();
  let candidateIds = null;

  // Filter by type using index (fast)
  if (filter.type) {
    candidateIds = index.byType.get(filter.type) ?? new Set();
  }

  // Filter by domain using index (fast)
  if (filter.domain) {
    const domainNodeIds = new Set(index.byDomain.get(filter.domain) ?? []);
    if (candidateIds) {
      // Intersect with existing candidates
      candidateIds = new Set([...candidateIds].filter((id) => domainNodeIds.has(id)));
    } else {
      candidateIds = domainNodeIds;
    }
  }

  // Get candidate nodes
  const candidates = [];
  if (candidateIds) {
    for (const id of candidateIds) {
      const node = nodes.get(id);
      if (node) candidates.push(node);
    }
  } else {
    // No index filter, iterate all nodes
    for (const node of nodes.values()) {
      candidates.push(node);
    }
  }

  // Filter by status (not indexed, requires iteration)
  if (filter.status) {
    return candidates.filter((node) => node.status === filter.status);
  }

  return candidates;
}

// ── Subscriptions ──────────────────────────────────────────────────────

/**
 * Subscribe to node changes.
 * @param {Function} fn - Callback receiving (newNodes, oldNodes).
 * @returns {Function} Unsubscribe function.
 */
export function subscribeNodes(fn) {
  return store.subscribe('nodes', fn);
}

/**
 * Subscribe to edge changes.
 * @param {Function} fn - Callback receiving (newEdges, oldEdges).
 * @returns {Function} Unsubscribe function.
 */
export function subscribeEdges(fn) {
  return store.subscribe('edges', fn);
}

/**
 * Subscribe to index changes.
 * @param {Function} fn - Callback receiving (newIndex, oldIndex).
 * @returns {Function} Unsubscribe function.
 */
export function subscribeIndex(fn) {
  return store.subscribe('index', fn);
}

/**
 * Get the raw store for advanced usage.
 * @returns {Object}
 */
export function getGraphStore() {
  return store;
}
