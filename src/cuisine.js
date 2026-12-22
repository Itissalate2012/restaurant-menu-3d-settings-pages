import { openReceiptModal, buildConsolidatedTableOrder } from './utils/receipt.js';
import { fetchOrders as fetchStoreOrders, updateOrderStatus, settleTable } from './utils/orderStore.js';
import { requireStaffAuth } from './utils/staffAuth.js';

requireStaffAuth();

const tablesSummaryEl = document.getElementById('tables-summary');
const tablesSummaryListEl = document.getElementById('tables-summary-list');

const listNewEl = document.getElementById('list-new');
const listPrepEl = document.getElementById('list-prep');
const listReadyEl = document.getElementById('list-ready');

const countNewEl = document.getElementById('count-new');
const countPrepEl = document.getElementById('count-prep');
const countReadyEl = document.getElementById('count-ready');

let knownOrderIds = new Set();
let firstLoad = true;

function playBeep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {
    // AudioContext might require user gesture
  }
}

function formatElapsed(ts) {
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 60) return `il y a ${sec}s`;
  const min = Math.floor(sec / 60);
  return `il y a ${min} min`;
}

async function updateStatus(orderId, status) {
  await updateOrderStatus(orderId, status);
  await fetchOrders();
}

function renderTicket(order, actionLabel, actionClass, nextStatus) {
  const requester = order.customerName
    ? `Table ${order.table} • ${order.customerName}`
    : `Table ${order.table}`;

  return `
    <article class="ticket">
      <div class="ticket-top">
        <div>
          <div class="ticket-table">${requester}</div>
          <div class="ticket-meta">${order.id} • ${formatElapsed(order.createdAt)}</div>
        </div>
        <strong>${order.total} DH</strong>
      </div>

      <ul class="ticket-items">
        ${order.items
          .map((item) => `<li><span class="item-qty">${item.qty}×</span><span>${item.name}</span></li>`)
          .join('')}
      </ul>

      ${order.notes ? `<div class="ticket-notes">Note : ${order.notes}</div>` : ''}

      <div style="display:flex;gap:8px;">
        <button class="ticket-btn ${actionClass}" data-order-id="${order.id}" data-next="${nextStatus}" type="button">
          ${actionLabel}
        </button>
        <button class="ticket-btn" style="width:auto;padding:10px 14px;background:#2f2a24;color:#d4af37;border:1px solid rgba(212,175,55,0.35);" data-receipt-order="${order.id}" type="button" title="Ticket de paiement">
          🧾
        </button>
      </div>
    </article>
  `;
}

let lastOrders = [];

function renderColumn(container, orders, actionLabel, actionClass, nextStatus) {
  if (orders.length === 0) {
    container.innerHTML = '<p class="empty-col">Aucune commande</p>';
    return;
  }
  container.innerHTML = orders
    .map((o) => renderTicket(o, actionLabel, actionClass, nextStatus))
    .join('');

  container.querySelectorAll('[data-order-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      updateStatus(btn.dataset.orderId, btn.dataset.next);
    });
  });

  container.querySelectorAll('[data-receipt-order]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const found = lastOrders.find((o) => o.id === btn.dataset.receiptOrder);
      if (found) openReceiptModal(found);
    });
  });
}

async function fetchOrders() {
  try {
    const orders = await fetchStoreOrders();
    lastOrders = orders;

    if (!firstLoad) {
      const hasNew = orders.some((o) => o.status === 'nouvelle' && !knownOrderIds.has(o.id));
      if (hasNew) playBeep();
    }
    knownOrderIds = new Set(orders.map((o) => o.id));
    firstLoad = false;

    const nouvelles = orders.filter((o) => o.status === 'nouvelle');
    const enPrep = orders.filter((o) => o.status === 'en_preparation');
    const pretes = orders.filter((o) => o.status === 'prete');

    countNewEl.textContent = String(nouvelles.length);
    countPrepEl.textContent = String(enPrep.length);
    countReadyEl.textContent = String(pretes.length);

    renderColumn(listNewEl, nouvelles, 'Commencer la préparation', 'btn-start', 'en_preparation');
    renderColumn(listPrepEl, enPrep, 'Marquer prête à servir', 'btn-ready', 'prete');
    renderColumn(listReadyEl, pretes, 'Commande servie ✓', 'btn-served', 'servie');
    renderTablesSummary(orders);
  } catch {
    // Ignore transient network errors
  }
}

function renderTablesSummary(orders) {
  const byTable = new Map();
  for (const o of orders) {
    const t = String(o.table || 'Comptoir');
    if (!byTable.has(t)) byTable.set(t, []);
    byTable.get(t).push(o);
  }

  if (byTable.size === 0) {
    tablesSummaryEl.classList.add('hidden');
    return;
  }

  tablesSummaryEl.classList.remove('hidden');
  tablesSummaryListEl.innerHTML = Array.from(byTable.entries())
    .map(([tableName, tableOrders]) => {
      const total = tableOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);
      return `
        <div class="table-sum-pill">
          <span>Table <strong>${tableName}</strong> (${tableOrders.length} cmd) : <strong>${total} DH</strong></span>
          <button class="sum-btn sum-btn-receipt" data-table-receipt="${tableName}" type="button">🧾 Addition</button>
          <button class="sum-btn sum-btn-settle" data-table-settle="${tableName}" type="button">✓ Encaisser</button>
        </div>
      `;
    })
    .join('');

  tablesSummaryListEl.querySelectorAll('[data-table-receipt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = btn.dataset.tableReceipt;
      const tableOrders = byTable.get(t) || [];
      if (tableOrders.length > 0) {
        openReceiptModal(buildConsolidatedTableOrder(t, tableOrders));
      }
    });
  });

  tablesSummaryListEl.querySelectorAll('[data-table-settle]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const t = btn.dataset.tableSettle;
      await settleTable(t);
      await fetchOrders();
    });
  });
}

fetchOrders();
setInterval(fetchOrders, 2000);
