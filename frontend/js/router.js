/**
 * Simple hash-based view router.
 * Shows/hides view containers based on the current route.
 */

const ROUTES = {
  'chain-verification':  { title: 'Chain Verification' },
  'duplicate-paths':     { title: 'Duplicate Paths' },
  'publisher-density':   { title: 'Publisher Density' },
  'ssp-optimizer':       { title: 'SSP Optimizer' },
};

const DEFAULT_ROUTE = 'chain-verification';

/** Map of route key -> init function registered by views */
const viewInitializers = {};

let currentRoute = null;
let onRouteChange = null;

/**
 * Initialize the router.
 * @param {Function} [onChange] - Callback invoked with (newRoute, oldRoute) on navigation.
 */
export function initRouter(onChange) {
  onRouteChange = onChange;
  window.addEventListener('hashchange', handleHashChange);
  handleHashChange();
}

/**
 * Navigate to a named route.
 * @param {string} route - Route key (e.g. 'chain-verification').
 */
export function navigate(route) {
  window.location.hash = '#' + route;
}

/**
 * Get the current active route key.
 * @returns {string}
 */
export function getCurrentRoute() {
  return currentRoute || DEFAULT_ROUTE;
}

/**
 * Get the route configuration map.
 * @returns {Object}
 */
export function getRoutes() {
  return ROUTES;
}

/**
 * Register a view initializer. Called once when the view first becomes active.
 * @param {string} route - Route key.
 * @param {Function} initFn - Function to call to initialize the view.
 */
export function registerView(route, initFn) {
  viewInitializers[route] = { initFn, initialized: false };
}

/**
 * Destroy the router and clean up listeners.
 */
export function destroyRouter() {
  window.removeEventListener('hashchange', handleHashChange);
  onRouteChange = null;
  currentRoute = null;
}

/* --- Internal --- */

function handleHashChange() {
  const hash = window.location.hash.replace('#', '') || DEFAULT_ROUTE;
  const route = ROUTES[hash] ? hash : DEFAULT_ROUTE;

  if (route === currentRoute) return;

  const oldRoute = currentRoute;
  currentRoute = route;

  // Hide all view containers, show the active one
  const views = document.querySelectorAll('.view-container');
  views.forEach(view => {
    view.classList.toggle('active', view.dataset.view === currentRoute);
  });

  // Update active nav item
  const navItems = document.querySelectorAll('.nav-item');
  navItems.forEach(item => {
    item.classList.toggle('active', item.dataset.route === currentRoute);
  });

  // Lazy-init the view if a registered initializer exists
  const reg = viewInitializers[currentRoute];
  if (reg && !reg.initialized) {
    reg.initialized = true;
    reg.initFn();
  }

  if (onRouteChange) {
    onRouteChange(currentRoute, oldRoute);
  }
}
