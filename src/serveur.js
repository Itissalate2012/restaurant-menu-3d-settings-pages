import { fetchOrders, updateOrderStatus, settleTable } from './utils/orderStore.js';
import { openReceiptModal, buildConsolidatedTableOrder } from './utils/receipt.js';
import { requireStaffAuth } from './utils/staffAuth.js';
import { loadWaiters, DEFAULT_WAITERS } from './utils/catalogStore.js';

requireStaffAuth();

const waiterInput = document.getElementById('waiter-name');
const quickWaitersEl = document.querySelector('.quick-waiters');
const listReadyEl = document.getElementById('list-ready');
const listTablesEl = document.getElementById('list-tables');
const countReadyEl = document.getElementById('count-ready');
const countTablesEl = document.getElementById('count-tables');
const selectedPayMethods = new Map();

const WAITER_KEY = 'atelier3d_waiter_name';
waiterInput.value = localStorage.getItem(WAITER_KEY) || DEFAULT_WAITERS[0];

function syncWaiterChips() {
  const current = waiterInput.value.trim().toLowerCase();
  quickWaitersEl.querySelectorAll('.chip-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.waiter.toLowerCase() === current);
  });
}

function renderWaiterChips(waiters) {
  quickWaitersEl.innerHTML = waiters
    .map((w) => `<button class="chip-btn" data-waiter="${w}" type="button">${w}</button>`)
    .join('');

  quickWaitersEl.querySelectorAll('.chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      waiterInput.value = btn.dataset.waiter;
      localStorage.setItem(WAITER_KEY, btn.dataset.waiter);
      syncWaiterChips();
    });
  });
  syncWaiterChips();
}

waiterInput.addEventListener('input', () => {
  localStorage.setItem(WAITER_KEY, waiterInput.value.trim());
  syncWaiterChips();
});

renderWaiterChips(DEFAULT_WAITERS);
loadWaiters().then((waiters) => {
  if (waiters && waiters.length > 0) {
    if (!localStorage.getItem(WAITER_KEY)) waiterInput.value = waiters[0];
    renderWaiterChips(waiters);
  }
});

function getActiveWaiter() {
  return waiterInput.value.trim() || 'Serveur';
}

function formatElapsed(ts) {
  const sec = Math.max(0, Math.floor((Date.now() - Number(ts || Date.now())) / 1000));
  if (sec < 60) return `il y a ${sec}s`;
  return `il y a ${Math.floor(sec / 60)} min`;
}

async function refresh() {
  const orders = await fetchOrders();
  const readyOrders = orders.filter((o) => o.status === 'prete');

  countReadyEl.textContent = String(readyOrders.length);
  if (readyOrders.length === 0) {
    listReadyEl.innerHTML = '<p class="empty-msg">Aucun plat prêt en attente de service.</p>';
  } else {
    listReadyEl.innerHTML = readyOrders
      .map(
        (o) => `
        <article class="srv-card">
          <div class="srv-card-top">
            <div>
              <div class="srv-table">Table ${o.table}${o.customerName ? ` • ${o.customerName}` : ''}</div>
              <div class="srv-meta">${o.id} • ${formatElapsed(o.createdAt)}</div>
            </div>
            <strong>${o.total} DH</strong>
          </div>
          <ul class="srv-items">
            ${(o.items || []).map((i) => `<li><strong>${i.qty}×</strong> ${i.name}</li>`).join('')}
          </ul>
          <button class="btn-serve" data-serve-id="${o.id}" type="button">
            ✓ Servir la commande (${getActiveWaiter()})
          </button>
        </article>
      `
      )
      .join('');

    listReadyEl.querySelectorAll('[data-serve-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await updateOrderStatus(btn.dataset.serveId, 'servie', {
          servedBy: getActiveWaiter(),
          servedAt: Date.now()
        });
        await refresh();
      });
    });
  }

  // Group all open orders by table for billing
  const byTable = new Map();
  for (const o of orders) {
    const t = String(o.table || 'Comptoir');
    if (!byTable.has(t)) byTable.set(t, []);
    byTable.get(t).push(o);
  }

  countTablesEl.textContent = String(byTable.size);
  if (byTable.size === 0) {
    listTablesEl.innerHTML = '<p class="empty-msg">Aucune table ouverte à encaisser.</p>';
  } else {
    listTablesEl.innerHTML = Array.from(byTable.entries())
      .map(([tableName, tableOrders]) => {
        const total = tableOrders.reduce((s, o) => s + Number(o.total || 0), 0);
        const waiters = Array.from(new Set(tableOrders.map((o) => o.servedBy).filter(Boolean))).join(', ');
        const servedCount = tableOrders.filter((o) => o.status === 'servie').length;
        return `
          <article class="srv-card">
            <div class="srv-card-top">
              <div>
                <div class="srv-table">Table ${tableName}</div>
                <div class="srv-meta">${tableOrders.length} commande(s) (${servedCount} servie(s))${waiters ? ` • Servi par : ${waiters}` : ''}</div>
              </div>
              <strong style="font-size:1.15rem;color:#d4af37;">${total} DH</strong>
            </div>
            <div class="pay-controls">
              <select class="pay-select" data-pay-method="${tableName}" aria-label="Mode de paiement">
                <option value="Carte Bancaire" ${(selectedPayMethods.get(tableName) || 'Carte Bancaire') === 'Carte Bancaire' ? 'selected' : ''}>💳 Carte Bancaire</option>
                <option value="Espèces" ${selectedPayMethods.get(tableName) === 'Espèces' ? 'selected' : ''}>💵 Espèces</option>
                <option value="Apple Pay" ${selectedPayMethods.get(tableName) === 'Apple Pay' ? 'selected' : ''}>📱 Apple Pay</option>
              </select>
              <button class="btn-receipt" data-table-receipt="${tableName}" type="button">🧾 Addition</button>
              <button class="btn-settle" data-table-settle="${tableName}" type="button">✓ Encaisser</button>
            </div>
          </article>
        `;
      })
      .join('');

    listTablesEl.querySelectorAll('[data-pay-method]').forEach((sel) => {
      sel.addEventListener('change', () => {
        selectedPayMethods.set(sel.dataset.payMethod, sel.value);
      });
    });

    listTablesEl.querySelectorAll('[data-table-receipt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.tableReceipt;
        const tableOrders = byTable.get(t) || [];
        if (tableOrders.length > 0) {
          openReceiptModal(buildConsolidatedTableOrder(t, tableOrders));
        }
      });
    });

    listTablesEl.querySelectorAll('[data-table-settle]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const t = btn.dataset.tableSettle;
        const selectEl = listTablesEl.querySelector(`[data-pay-method="${CSS.escape(t)}"]`);
        const paymentMethod = selectEl ? selectEl.value : 'Carte Bancaire';
        await settleTable(t, { paidBy: getActiveWaiter(), paymentMethod });
        await refresh();
      });
    });
  }
}

refresh();
setInterval(refresh, 2500);
