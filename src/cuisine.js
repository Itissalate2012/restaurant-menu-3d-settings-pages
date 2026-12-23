import { fetchOrders as fetchStoreOrders, updateOrderStatus } from './utils/orderStore.js';
import { requireStaffAuth } from './utils/staffAuth.js';

requireStaffAuth();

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
      </div>
    </article>
  `;
}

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
}

async function fetchOrders() {
  try {
    const orders = await fetchStoreOrders();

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
  } catch {
    // Ignore transient network errors
  }
}

fetchOrders();
setInterval(fetchOrders, 2000);
