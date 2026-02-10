/**
 * SPO Tool - Main application entry point.
 * Initializes the store, renders the shell, and starts the router.
 */

import { createStore } from './state/store.js';
import { initRouter, navigate, registerView } from './router.js';
import { initBrokenConnectionsView } from './views/brokenConnections.js';
import { initDuplicatePathsView } from './views/duplicatePaths.js';
import { initPublisherDensityView } from './views/publisherDensity.js';
import { initSSPOptimizerView } from './views/sspOptimizer.js';

/** Global application store */
export const store = createStore({
  currentView: 'chain-verification',
  domain: 'wooga.com',
  loading: false,
  error: null,
  chainResults: null,
  duplicateResults: null,
  densityResults: null,
  sspResults: null,
  notifications: [],
});

/**
 * Set up click handlers on sidebar nav items.
 */
function setupNavHandlers() {
  const navItems = document.querySelectorAll('.nav-item[data-route]');
  navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const route = item.dataset.route;
      if (route) {
        navigate(route);
      }
    });
  });
}

/**
 * Boot the application.
 */
function init() {
  setupNavHandlers();

  // Register lazy-init view builders
  registerView('chain-verification', () => {
    const container = document.querySelector('.view-container[data-view="chain-verification"]');
    if (container) initBrokenConnectionsView(container);
  });

  registerView('duplicate-paths', () => {
    const container = document.querySelector('.view-container[data-view="duplicate-paths"]');
    if (container) initDuplicatePathsView(container);
  });

  registerView('publisher-density', () => {
    const container = document.querySelector('.view-container[data-view="publisher-density"]');
    if (container) initPublisherDensityView(container);
  });

  registerView('ssp-optimizer', () => {
    const container = document.querySelector('.view-container[data-view="ssp-optimizer"]');
    if (container) initSSPOptimizerView(container);
  });

  initRouter((newRoute) => {
    store.setState({ currentView: newRoute });
  });
}

// Start when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
