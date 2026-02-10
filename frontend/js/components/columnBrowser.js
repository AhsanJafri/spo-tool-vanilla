/**
 * Column Browser Component
 * Dropdown panel for toggling column visibility in a table.
 *
 * @module components/columnBrowser
 */

/**
 * @typedef {Object} ColumnDef
 * @property {string} id
 * @property {string} label
 * @property {boolean} visible
 */

/**
 * Create a column browser dropdown.
 *
 * @param {Object} opts
 * @param {ColumnDef[]} opts.columns - Column definitions with visibility state
 * @param {(id: string, visible: boolean) => void} opts.onToggle - Called when a column is toggled
 * @param {(visible: boolean) => void} opts.onToggleAll - Called for show all / hide all
 * @returns {{ element: HTMLElement, updateColumns(cols: ColumnDef[]): void, destroy(): void }}
 */
export function createColumnBrowser({ columns, onToggle, onToggleAll }) {
  const container = document.createElement('div');
  container.className = 'column-browser';

  // Trigger button
  const trigger = document.createElement('button');
  trigger.className = 'column-browser__trigger';
  trigger.innerHTML = `
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/>
      <rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>
    </svg>
    Columns
  `;

  // Dropdown panel
  const panel = document.createElement('div');
  panel.className = 'column-browser__panel';

  // Actions row
  const actionsRow = document.createElement('div');
  actionsRow.className = 'column-browser__actions';

  const showAllBtn = document.createElement('button');
  showAllBtn.className = 'column-browser__action-btn';
  showAllBtn.textContent = 'Show All';
  showAllBtn.addEventListener('click', () => {
    onToggleAll(true);
  });

  const hideAllBtn = document.createElement('button');
  hideAllBtn.className = 'column-browser__action-btn';
  hideAllBtn.textContent = 'Hide All';
  hideAllBtn.addEventListener('click', () => {
    onToggleAll(false);
  });

  actionsRow.appendChild(showAllBtn);
  actionsRow.appendChild(hideAllBtn);
  panel.appendChild(actionsRow);

  // Column list container
  const listContainer = document.createElement('div');
  panel.appendChild(listContainer);

  container.appendChild(trigger);
  container.appendChild(panel);

  /** @type {ColumnDef[]} */
  let currentColumns = columns;

  function renderList() {
    listContainer.innerHTML = '';
    for (const col of currentColumns) {
      const item = document.createElement('div');
      item.className = 'column-browser__item';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = col.visible;
      checkbox.id = `col-vis-${col.id}`;
      checkbox.addEventListener('change', () => {
        onToggle(col.id, checkbox.checked);
      });

      const label = document.createElement('label');
      label.htmlFor = checkbox.id;
      label.textContent = col.label;

      item.appendChild(checkbox);
      item.appendChild(label);
      listContainer.appendChild(item);
    }
  }

  renderList();

  // Toggle panel open/close
  let isOpen = false;

  function togglePanel() {
    isOpen = !isOpen;
    panel.classList.toggle('column-browser__panel--open', isOpen);
  }

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePanel();
  });

  // Close on outside click
  function handleOutsideClick(e) {
    if (!container.contains(e.target)) {
      isOpen = false;
      panel.classList.remove('column-browser__panel--open');
    }
  }
  document.addEventListener('click', handleOutsideClick);

  return {
    element: container,

    /**
     * Update the columns list.
     * @param {ColumnDef[]} cols
     */
    updateColumns(cols) {
      currentColumns = cols;
      renderList();
    },

    destroy() {
      document.removeEventListener('click', handleOutsideClick);
    },
  };
}
