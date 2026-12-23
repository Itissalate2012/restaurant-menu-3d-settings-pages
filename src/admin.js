import { fetchOrders } from './utils/orderStore.js';
import { openReceiptModal } from './utils/receipt.js';
import {
  requireAdminAuth,
  logoutAdmin,
  setCustomStaffPin,
  setCustomAdminPassword
} from './utils/staffAuth.js';

const filterDateEl = document.getElementById('filter-date');
const btnToday = document.getElementById('btn-today');
const btnAllDates = document.getElementById('btn-all-dates');
const btnRefresh = document.getElementById('btn-refresh');
const btnExportCsv = document.getElementById('btn-export-csv');
const btnPrintReport = document.getElementById('btn-print-report');
const btnLogout = document.getElementById('btn-logout');

const periodLabelEl = document.getElementById('report-period-label');
const kpiTotalCaEl = document.getElementById('kpi-total-ca');
const kpiOrdersCountEl = document.getElementById('kpi-orders-count');
const kpiPaidCaEl = document.getElementById('kpi-paid-ca');
const kpiPaidCountEl = document.getElementById('kpi-paid-count');
const kpiPendingCaEl = document.getElementById('kpi-pending-ca');
const kpiPendingCountEl = document.getElementById('kpi-pending-count');
const kpiAvgTicketEl = document.getElementById('kpi-avg-ticket');
const kpiTopDishEl = document.getElementById('kpi-top-dish');

const topDishesListEl = document.getElementById('top-dishes-list');
const tablesRecapListEl = document.getElementById('tables-recap-list');
const waitersRecapListEl = document.getElementById('waiters-recap-list');
const paymentMethodsListEl = document.getElementById('payment-methods-list');
const ordersTbodyEl = document.getElementById('orders-tbody');

const formChangePin = document.getElementById('form-change-pin');
const newPinInput = document.getElementById('new-pin-input');
const pinFeedback = document.getElementById('pin-feedback');

const formChangePass = document.getElementById('form-change-pass');
const newPassInput = document.getElementById('new-pass-input');
const passFeedback = document.getElementById('pass-feedback');

const STATUS_LABELS = {
  nouvelle: 'Nouvelle',
  en_preparation: 'En préparation',
  prete: 'Prête',
  servie: 'Servie',
  payee: 'Payée'
};

let allOrders = [];
let filteredOrders = [];

function todayLocalISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function orderLocalISO(ts) {
  const d = new Date(Number(ts || Date.now()));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function renderReport() {
  const selectedDate = filterDateEl.value;
  filteredOrders = selectedDate
    ? allOrders.filter((o) => orderLocalISO(o.createdAt) === selectedDate)
    : allOrders;

  periodLabelEl.textContent = selectedDate
    ? `Récapitulatif du ${new Date(selectedDate + 'T00:00:00').toLocaleDateString('fr-FR', { dateStyle: 'full' })}`
    : 'Récapitulatif complet (tout l’historique)';

  const totalCA = filteredOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  const paidOrders = filteredOrders.filter((o) => o.status === 'payee');
  const pendingOrders = filteredOrders.filter((o) => o.status !== 'payee');
  const paidCA = paidOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  const pendingCA = pendingOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  const avgTicket = filteredOrders.length > 0 ? totalCA / filteredOrders.length : 0;

  kpiTotalCaEl.textContent = `${totalCA.toFixed(0)} DH`;
  kpiOrdersCountEl.textContent = `${filteredOrders.length} commande(s)`;
  kpiPaidCaEl.textContent = `${paidCA.toFixed(0)} DH`;
  kpiPaidCountEl.textContent = `${paidOrders.length} commande(s)`;
  kpiPendingCaEl.textContent = `${pendingCA.toFixed(0)} DH`;
  kpiPendingCountEl.textContent = `${pendingOrders.length} commande(s)`;
  kpiAvgTicketEl.textContent = `${avgTicket.toFixed(1)} DH`;

  // Top dishes, tables, waiters & payment methods aggregation
  const dishMap = new Map();
  const tableMap = new Map();
  const waiterMap = new Map();
  const payMap = new Map();

  for (const order of filteredOrders) {
    const t = String(order.table || 'Comptoir');
    const prevT = tableMap.get(t) || { count: 0, total: 0 };
    prevT.count += 1;
    prevT.total += Number(order.total || 0);
    tableMap.set(t, prevT);

    if (order.servedBy) {
      const w = waiterMap.get(order.servedBy) || { served: 0, collected: 0 };
      w.served += 1;
      waiterMap.set(order.servedBy, w);
    }
    if (order.status === 'payee') {
      const collector = order.paidBy || order.servedBy || 'Caisse';
      const w = waiterMap.get(collector) || { served: 0, collected: 0 };
      w.collected += Number(order.total || 0);
      waiterMap.set(collector, w);

      const pm = order.paymentMethod || 'Carte Bancaire';
      const prevP = payMap.get(pm) || { count: 0, total: 0 };
      prevP.count += 1;
      prevP.total += Number(order.total || 0);
      payMap.set(pm, prevP);
    }

    for (const item of order.items || []) {
      const name = item.name || item.id;
      const prevD = dishMap.get(name) || { qty: 0, revenue: 0 };
      const qty = Number(item.qty || 1);
      prevD.qty += qty;
      prevD.revenue += qty * Number(item.price || 0);
      dishMap.set(name, prevD);
    }
  }

  const topDishes = Array.from(dishMap.entries()).sort((a, b) => b[1].qty - a[1].qty);
  kpiTopDishEl.textContent = topDishes.length > 0 ? `Star : ${topDishes[0][0]} (${topDishes[0][1].qty})` : 'Star : —';

  const maxQty = topDishes.length > 0 ? topDishes[0][1].qty : 1;
  topDishesListEl.innerHTML =
    topDishes.length === 0
      ? '<p class="empty-msg">Aucune vente enregistrée sur cette période.</p>'
      : topDishes
          .map(
            ([name, stat]) => `
          <div class="top-row">
            <div class="top-row-head">
              <strong>${stat.qty}× ${name}</strong>
              <span>${stat.revenue} DH</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${Math.round((stat.qty / maxQty) * 100)}%"></div>
            </div>
          </div>
        `
          )
          .join('');

  const tablesArr = Array.from(tableMap.entries()).sort((a, b) => b[1].total - a[1].total);
  const maxTableTotal = tablesArr.length > 0 ? tablesArr[0][1].total : 1;
  tablesRecapListEl.innerHTML =
    tablesArr.length === 0
      ? '<p class="empty-msg">Aucune table active sur cette période.</p>'
      : tablesArr
          .map(
            ([t, stat]) => `
          <div class="top-row">
            <div class="top-row-head">
              <strong>Table ${t} (${stat.count} cmd)</strong>
              <span>${stat.total} DH</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${Math.round((stat.total / (maxTableTotal || 1)) * 100)}%"></div>
            </div>
          </div>
        `
          )
          .join('');

  const waitersArr = Array.from(waiterMap.entries()).sort((a, b) => b[1].collected - a[1].collected);
  const maxWaiter = waitersArr.length > 0 ? Math.max(...waitersArr.map((w) => w[1].collected), 1) : 1;
  waitersRecapListEl.innerHTML =
    waitersArr.length === 0
      ? '<p class="empty-msg">Aucun service ou encaissement enregistré.</p>'
      : waitersArr
          .map(
            ([name, stat]) => `
          <div class="top-row">
            <div class="top-row-head">
              <strong>${name} (${stat.served} servie(s))</strong>
              <span>${stat.collected} DH encaissés</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${Math.round((stat.collected / maxWaiter) * 100)}%"></div>
            </div>
          </div>
        `
          )
          .join('');

  const payArr = Array.from(payMap.entries()).sort((a, b) => b[1].total - a[1].total);
  const maxPay = payArr.length > 0 ? payArr[0][1].total : 1;
  paymentMethodsListEl.innerHTML =
    payArr.length === 0
      ? '<p class="empty-msg">Aucun encaissement enregistré.</p>'
      : payArr
          .map(
            ([method, stat]) => `
          <div class="top-row">
            <div class="top-row-head">
              <strong>${method} (${stat.count} cmd)</strong>
              <span>${stat.total} DH</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${Math.round((stat.total / (maxPay || 1)) * 100)}%"></div>
            </div>
          </div>
        `
          )
          .join('');

  ordersTbodyEl.innerHTML =
    filteredOrders.length === 0
      ? '<tr><td colspan="8" class="empty-msg">Aucune commande trouvée.</td></tr>'
      : filteredOrders
          .map((o) => {
            const timeStr = new Date(Number(o.createdAt || Date.now())).toLocaleTimeString('fr-FR', {
              hour: '2-digit',
              minute: '2-digit'
            });
            const itemsStr = (o.items || []).map((i) => `${i.qty}× ${i.name}`).join(', ');
            const who = o.customerName ? `Table ${o.table} (${o.customerName})` : `Table ${o.table}`;
            const circuitParts = [];
            if (o.servedBy) circuitParts.push(`Servi : ${o.servedBy}`);
            if (o.status === 'payee') {
              circuitParts.push(`Payé (${o.paymentMethod || 'CB'}${o.paidBy ? ` • ${o.paidBy}` : ''})`);
            }
            const circuitStr = circuitParts.length > 0 ? circuitParts.join(' → ') : 'En attente';
            return `
            <tr>
              <td>${timeStr}</td>
              <td><strong>${o.id}</strong></td>
              <td>${who}</td>
              <td>${itemsStr}</td>
              <td style="font-size:0.78rem;color:#a99f91;">${circuitStr}</td>
              <td><strong>${o.total} DH</strong></td>
              <td><span class="status-badge st-${o.status}">${STATUS_LABELS[o.status] || o.status}</span></td>
              <td class="no-print"><button class="btn-secondary" data-receipt="${o.id}" type="button">🧾</button></td>
            </tr>
          `;
          })
          .join('');

  ordersTbodyEl.querySelectorAll('[data-receipt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const order = filteredOrders.find((o) => o.id === btn.dataset.receipt);
      if (order) openReceiptModal(order);
    });
  });
}

async function loadData() {
  allOrders = await fetchOrders({ includePaid: true });
  renderReport();
}

function exportCSV() {
  const header = ['Date', 'Heure', 'Ticket', 'Table', 'Client', 'Articles', 'Serveur', 'Encaisse par', 'Mode paiement', 'Total DH', 'Statut'];
  const rows = filteredOrders.map((o) => {
    const d = new Date(Number(o.createdAt || Date.now()));
    const itemsStr = (o.items || []).map((i) => `${i.qty}x ${i.name}`).join(' | ');
    return [
      d.toLocaleDateString('fr-FR'),
      d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      o.id,
      o.table,
      o.customerName || '',
      itemsStr,
      o.servedBy || '',
      o.paidBy || '',
      o.paymentMethod || '',
      o.total,
      STATUS_LABELS[o.status] || o.status
    ]
      .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
      .join(';');
  });

  const csvContent = '\uFEFF' + [header.join(';'), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `recap-atelier3d-${filterDateEl.value || 'complet'}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

filterDateEl.value = todayLocalISO();
filterDateEl.addEventListener('change', renderReport);
btnToday.addEventListener('click', () => {
  filterDateEl.value = todayLocalISO();
  renderReport();
});
btnAllDates.addEventListener('click', () => {
  filterDateEl.value = '';
  renderReport();
});
btnRefresh.addEventListener('click', loadData);
btnExportCsv.addEventListener('click', exportCSV);
btnPrintReport.addEventListener('click', () => window.print());
btnLogout.addEventListener('click', () => {
  logoutAdmin();
  window.location.reload();
});

formChangePin.addEventListener('submit', async (e) => {
  e.preventDefault();
  await setCustomStaffPin(newPinInput.value);
  newPinInput.value = '';
  pinFeedback.textContent = 'Code PIN mis à jour sur cet appareil.';
});

formChangePass.addEventListener('submit', async (e) => {
  e.preventDefault();
  await setCustomAdminPassword(newPassInput.value);
  newPassInput.value = '';
  passFeedback.textContent = 'Mot de passe Gérant mis à jour sur cet appareil.';
});

requireAdminAuth(() => {
  loadData();
  setInterval(loadData, 10000);
});
