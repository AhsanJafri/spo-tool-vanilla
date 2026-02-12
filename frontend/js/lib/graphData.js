/**
 * Graph Data Utility
 * Converts arrays of nodes and edges into Map structures
 * used by the chain analysis functions.
 *
 * This replaces the reactive graphStore.js with a simple, stateless utility.
 */

/**
 * Convert arrays of nodes and edges into indexed Map structures.
 *
 * @param {Object[]} nodesArray - Array of SupplyNode objects (each with .id)
 * @param {Object[]} edgesArray - Array of SupplyEdge objects (each with .from, .to)
 * @returns {{ nodes: Map, edges: Map }}
 *   - nodes: Map<NodeId, SupplyNode>
 *   - edges: Map<NodeId, { outgoing: SupplyEdge[], incoming: SupplyEdge[] }>
 */
export function buildGraphMaps(nodesArray, edgesArray) {
    const nodes = new Map();
    for (const node of nodesArray) {
        nodes.set(node.id, node);
    }

    const edges = new Map();
    for (const edge of edgesArray) {
        // Outgoing from source
        if (!edges.has(edge.from)) {
            edges.set(edge.from, { outgoing: [], incoming: [] });
        }
        edges.get(edge.from).outgoing.push(edge);

        // Incoming to target
        if (!edges.has(edge.to)) {
            edges.set(edge.to, { outgoing: [], incoming: [] });
        }
        edges.get(edge.to).incoming.push(edge);
    }

    return { nodes, edges };
}
