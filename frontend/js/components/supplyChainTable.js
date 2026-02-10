/**
 * Supply Chain Table Component
 * Vanilla JS sortable/filterable/paginated table, replacing TanStack React Table.
 *
 * @module components/supplyChainTable
 */

import { createColumnBrowser } from './columnBrowser.js';

/**
 * @typedef {Object} TableColumn
 * @property {string} id - Unique column key (also used as the data accessor)
 * @property {string} header - Display header text
 * @property {boolean} [sortable=true] - Whether this column is sortable
 * @property {boolean} [visible=true] - Initial visibility
 * @property {number} [width] - Optional fixed width in px
 * @property {'text'|'number'|'custom'} [type='text'] - Data type for sorting
 * @property {(value: any, row: Object) => string|HTMLElement} [render] - Custom cell renderer
 */

/**
 * Create a fully-featured supply chain data table.
 *
 * @param {Object} opts
 * @param {TableColumn[]} opts.columns - Column definitions
 * @param {Object[]} opts.data - Row data array
 * @param {(selectedRows: Object[]) => void} [opts.onRowSelect] - Selection callback
 * @param {boolean} [opts.selectable=false] - Enable row checkboxes
 * @param {number} [opts.pageSize=25] - Initial page size
 * @param {number[]} [opts.pageSizes=[25,50,100]] - Available page sizes
 * @param {boolean} [opts.expandable=false] - Enable row expansion
 * @param {(row: Object) => HTMLElement} [opts.renderExpanded] - Render expanded content
 * @returns {{
 *   element: HTMLElement,
 *   setData(data: Object[]): void,
 *   getSelectedRows(): Object[],
 *   destroy(): void
 * }}
 */
export function createSupplyChainTable({
  columns: initialColumns,
  data: initialData,
  onRowSelect,
  selectable = false,
  pageSize: initialPageSize = 25,
  pageSizes = [25, 50, 100],
  expandable = false,
  renderExpanded,
}) {
  // ── Internal state ──────────────────────────────────────────────
  let allData = initialData || [];
  let sortCol = null;
  let sortDir = 'asc'; // 'asc' | 'desc'
  let page = 0;
  let pageSize = initialPageSize;
  const selected = new Set(); // Set of row indices (in sorted data)
  const expanded = new Set(); // Set of row indices
  let colVisibility = new Map(
    initialColumns.map((c) => [c.id, c.visible !== false])
  );

  const container = document.createElement('div');
  container.className = 'supply-chain-table';

  // ── Sorting ─────────────────────────────────────────────────────
  function getSortedData() {
    if (!sortCol) return allData;
    const col = initialColumns.find((c) => c.id === sortCol);
    if (!col) return allData;
    const type = col.type || 'text';

    return [...allData].sort((a, b) => {
      let va = a[sortCol];
      let vb = b[sortCol];
      let cmp = 0;

      if (type === 'number') {
        va = Number(va) || 0;
        vb = Number(vb) || 0;
        cmp = va - vb;
      } else {
        va = String(va ?? '');
        vb = String(vb ?? '');
        cmp = va.localeCompare(vb);
      }

      return sortDir === 'asc' ? cmp : -cmp;
    });
  }

  function getPageData() {
    const sorted = getSortedData();
    const start = page * pageSize;
    return sorted.slice(start, start + pageSize);
  }

  function getTotalPages() {
    return Math.max(1, Math.ceil(allData.length / pageSize));
  }

  // ── Column visibility ──────────────────────────────────────────
  function getVisibleColumns() {
    return initialColumns.filter((c) => colVisibility.get(c.id));
  }

  // ── Column browser ─────────────────────────────────────────────
  const columnBrowser = createColumnBrowser({
    columns: initialColumns.map((c) => ({
      id: c.id,
      label: c.header,
      visible: colVisibility.get(c.id),
    })),
    onToggle(id, visible) {
      colVisibility.set(id, visible);
      columnBrowser.updateColumns(
        initialColumns.map((c) => ({
          id: c.id,
          label: c.header,
          visible: colVisibility.get(c.id),
        }))
      );
      render();
    },
    onToggleAll(visible) {
      for (const c of initialColumns) {
        colVisibility.set(c.id, visible);
      }
      columnBrowser.updateColumns(
        initialColumns.map((c) => ({
          id: c.id,
          label: c.header,
          visible: colVisibility.get(c.id),
        }))
      );
      render();
    },
  });

  // ── Render ──────────────────────────────────────────────────────
  function render() {
    container.innerHTML = '';
    const visCols = getVisibleColumns();
    const pageData = getPageData();
    const totalPages = getTotalPages();
    const totalColSpan = visCols.length + (selectable ? 1 : 0) + (expandable ? 1 : 0);

    // Toolbar
    const toolbar = document.createElement('div');
    toolbar.className = 'supply-chain-table__toolbar';

    const leftTools = document.createElement('div');
    leftTools.className = 'flex items-center gap-2';
    if (selectable) {
      const selCount = document.createElement('span');
      selCount.className = 'text-xs';
      selCount.style.color = 'var(--text-muted)';
      selCount.textContent = selected.size > 0 ? `${selected.size} selected` : '';
      leftTools.appendChild(selCount);
    }
    toolbar.appendChild(leftTools);

    const rightTools = document.createElement('div');
    rightTools.className = 'flex items-center gap-3';
    rightTools.appendChild(columnBrowser.element);
    toolbar.appendChild(rightTools);

    container.appendChild(toolbar);

    // Scrollable area
    const scrollWrap = document.createElement('div');
    scrollWrap.className = 'supply-chain-table__scroll';

    const table = document.createElement('table');
    table.className = 'supply-chain-table__table';

    // ── Thead ──
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');

    if (expandable) {
      const th = document.createElement('th');
      th.style.width = '2.5rem';
      th.textContent = '';
      headerRow.appendChild(th);
    }

    if (selectable) {
      const th = document.createElement('th');
      th.className = 'cell-checkbox';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = selected.size === allData.length && allData.length > 0;
      cb.addEventListener('change', () => {
        if (cb.checked) {
          for (let i = 0; i < allData.length; i++) selected.add(i);
        } else {
          selected.clear();
        }
        render();
        if (onRowSelect) onRowSelect(getSelectedRows());
      });
      th.appendChild(cb);
      headerRow.appendChild(th);
    }

    for (const col of visCols) {
      const th = document.createElement('th');
      if (col.width) th.style.width = `${col.width}px`;

      const sortable = col.sortable !== false;
      th.textContent = col.header;

      if (sortable) {
        const arrow = document.createElement('span');
        if (sortCol === col.id) {
          arrow.className = 'sort-indicator sort-indicator--' + sortDir;
          arrow.textContent = sortDir === 'asc' ? ' \u25B2' : ' \u25BC';
        } else {
          arrow.className = 'sort-indicator';
          arrow.textContent = ' \u25B2';
        }
        th.appendChild(arrow);

        th.addEventListener('click', () => {
          if (sortCol === col.id) {
            sortDir = sortDir === 'asc' ? 'desc' : 'asc';
          } else {
            sortCol = col.id;
            sortDir = 'asc';
          }
          page = 0;
          expanded.clear();
          render();
        });
      } else {
        th.style.cursor = 'default';
      }

      headerRow.appendChild(th);
    }

    thead.appendChild(headerRow);
    table.appendChild(thead);

    // ── Tbody ──
    const tbody = document.createElement('tbody');

    if (pageData.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = totalColSpan;
      td.className = 'supply-chain-table__empty';
      td.textContent = 'No data to display';
      tr.appendChild(td);
      tbody.appendChild(tr);
    } else {
      const sorted = getSortedData();
      const startIdx = page * pageSize;

      pageData.forEach((row, localIdx) => {
        const globalIdx = startIdx + localIdx;
        const isExpanded = expanded.has(globalIdx);
        const tr = document.createElement('tr');

        if (expandable) {
          const td = document.createElement('td');
          td.style.width = '2.5rem';
          td.style.cursor = 'pointer';
          td.innerHTML = isExpanded
            ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>'
            : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>';
          td.style.color = 'var(--neutral-400)';
          td.addEventListener('click', (e) => {
            e.stopPropagation();
            if (expanded.has(globalIdx)) {
              expanded.delete(globalIdx);
            } else {
              expanded.add(globalIdx);
            }
            render();
          });
          tr.appendChild(td);
        }

        if (selectable) {
          const td = document.createElement('td');
          td.className = 'cell-checkbox';
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = selected.has(globalIdx);
          cb.addEventListener('change', (e) => {
            e.stopPropagation();
            if (cb.checked) {
              selected.add(globalIdx);
            } else {
              selected.delete(globalIdx);
            }
            render();
            if (onRowSelect) onRowSelect(getSelectedRows());
          });
          td.appendChild(cb);
          tr.appendChild(td);
        }

        for (const col of visCols) {
          const td = document.createElement('td');
          const value = row[col.id];

          if (col.render) {
            const rendered = col.render(value, row);
            if (typeof rendered === 'string') {
              td.innerHTML = rendered;
            } else if (rendered instanceof HTMLElement) {
              td.appendChild(rendered);
            } else {
              td.textContent = String(value ?? '');
            }
          } else {
            td.textContent = String(value ?? '');
          }

          tr.appendChild(td);
        }

        // Expandable row click handler
        if (expandable) {
          tr.style.cursor = 'pointer';
          tr.addEventListener('click', () => {
            if (expanded.has(globalIdx)) {
              expanded.delete(globalIdx);
            } else {
              expanded.add(globalIdx);
            }
            render();
          });
        }

        tbody.appendChild(tr);

        // Expanded content row
        if (isExpanded && expandable && renderExpanded) {
          const expandedTr = document.createElement('tr');
          const expandedTd = document.createElement('td');
          expandedTd.colSpan = totalColSpan;
          expandedTd.style.padding = '0';
          expandedTd.appendChild(renderExpanded(row));
          expandedTr.appendChild(expandedTd);
          tbody.appendChild(expandedTr);
        }
      });
    }

    table.appendChild(tbody);
    scrollWrap.appendChild(table);
    container.appendChild(scrollWrap);

    // ── Footer / Pagination ──
    if (allData.length > 0) {
      const footer = document.createElement('div');
      footer.className = 'supply-chain-table__footer';

      const info = document.createElement('span');
      const start = page * pageSize + 1;
      const end = Math.min((page + 1) * pageSize, allData.length);
      info.textContent = `Showing ${start}-${end} of ${allData.length}`;
      footer.appendChild(info);

      const controls = document.createElement('div');
      controls.className = 'supply-chain-table__page-controls';

      // Page size selector
      for (const ps of pageSizes) {
        const btn = document.createElement('button');
        btn.className = 'ssp-optimizer__page-btn' + (pageSize === ps ? ' ssp-optimizer__page-btn--active' : '');
        btn.textContent = String(ps);
        btn.addEventListener('click', () => {
          pageSize = ps;
          page = 0;
          expanded.clear();
          render();
        });
        controls.appendChild(btn);
      }

      // Separator
      const sep = document.createElement('span');
      sep.style.width = '1px';
      sep.style.height = '1rem';
      sep.style.background = 'var(--neutral-200)';
      sep.style.margin = '0 var(--space-2)';
      controls.appendChild(sep);

      // Prev
      const prevBtn = document.createElement('button');
      prevBtn.className = 'ssp-optimizer__page-btn';
      prevBtn.textContent = '\u2190';
      prevBtn.disabled = page === 0;
      prevBtn.addEventListener('click', () => {
        if (page > 0) { page--; expanded.clear(); render(); }
      });
      controls.appendChild(prevBtn);

      // Page numbers
      for (let i = 0; i < totalPages && i < 7; i++) {
        const pNum = totalPages <= 7 ? i : calculatePageNumber(i, page, totalPages);
        const pageBtn = document.createElement('button');
        pageBtn.className = 'ssp-optimizer__page-btn' + (page === pNum ? ' ssp-optimizer__page-btn--active' : '');
        pageBtn.textContent = String(pNum + 1);
        pageBtn.addEventListener('click', () => {
          page = pNum;
          expanded.clear();
          render();
        });
        controls.appendChild(pageBtn);
      }

      // Next
      const nextBtn = document.createElement('button');
      nextBtn.className = 'ssp-optimizer__page-btn';
      nextBtn.textContent = '\u2192';
      nextBtn.disabled = page >= totalPages - 1;
      nextBtn.addEventListener('click', () => {
        if (page < totalPages - 1) { page++; expanded.clear(); render(); }
      });
      controls.appendChild(nextBtn);

      footer.appendChild(controls);
      container.appendChild(footer);
    }
  }

  /**
   * Calculate which page number to show at position i in a truncated pagination.
   * @param {number} i
   * @param {number} current
   * @param {number} total
   * @returns {number}
   */
  function calculatePageNumber(i, current, total) {
    if (total <= 7) return i;
    if (i === 0) return 0;
    if (i === 6) return total - 1;
    // Show pages around current
    const start = Math.max(1, Math.min(current - 2, total - 6));
    return start + i - 1;
  }

  // ── Public API ──────────────────────────────────────────────────
  function getSelectedRows() {
    const sorted = getSortedData();
    const rows = [];
    for (const idx of selected) {
      if (idx < sorted.length) rows.push(sorted[idx]);
    }
    return rows;
  }

  // Initial render
  render();

  return {
    element: container,

    /**
     * Replace all data and re-render.
     * @param {Object[]} newData
     */
    setData(newData) {
      allData = newData || [];
      page = 0;
      selected.clear();
      expanded.clear();
      render();
    },

    /**
     * Get currently selected rows.
     * @returns {Object[]}
     */
    getSelectedRows,

    /**
     * Set sort column and direction externally.
     * @param {string} colId
     * @param {'asc'|'desc'} dir
     */
    setSort(colId, dir) {
      sortCol = colId;
      sortDir = dir;
      page = 0;
      expanded.clear();
      render();
    },

    destroy() {
      columnBrowser.destroy();
      container.innerHTML = '';
    },
  };
}
