import { fetchOrders } from './utils/orderStore.js';
import { openReceiptModal } from './utils/receipt.js';
import {
  requireAdminAuth,
  logoutAdmin,
  setCustomStaffPin,
  setCustomAdminPassword
} from './utils/staffAuth.js';
import {
  loadMenuItems,
  saveMenuItems,
  loadWaiters,
  saveWaiters,
  MODEL_OPTIONS
} from './utils/catalogStore.js';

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

const formAddDish = document.getElementById('form-add-dish');
const dishNameEl = document.getElementById('dish-name');
const dishCategoryEl = document.getElementById('dish-category');
const dishPriceEl = document.getElementById('dish-price');
const dishModelEl = document.getElementById('dish-model');
const dishDescEl = document.getElementById('dish-desc');
const dishModelUrlEl = document.getElementById('dish-model-url');
const dishPhotoFileEl = document.getElementById('dish-photo-file');
const menuFeedbackEl = document.getElementById('menu-feedback');
const adminMenuTbodyEl = document.getElementById('admin-menu-tbody');

let pendingNewDishPhoto = '';

const formAddWaiter = document.getElementById('form-add-waiter');
const newWaiterInput = document.getElementById('new-waiter-input');
const adminWaitersListEl = document.getElementById('admin-waiters-list');

let adminMenu = [];
let adminWaiters = [];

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
    // Group each table sitting separately: open orders stay together, each settled sitting (paidAt) is its own record
    const passageKey =
      order.status === 'payee'
        ? `${t}__PAID__${order.paidAt || order.id}`
        : `${t}__OPEN`;
    const prevT = tableMap.get(passageKey) || {
      table: t,
      isOpen: order.status !== 'payee',
      count: 0,
      total: 0,
      ts: Number(order.paidAt || order.createdAt || Date.now()),
      paymentMethod: order.paymentMethod || '',
      paidBy: order.paidBy || ''
    };
    prevT.count += 1;
    prevT.total += Number(order.total || 0);
    if (Number(order.createdAt || 0) < prevT.ts && prevT.isOpen) {
      prevT.ts = Number(order.createdAt);
    }
    tableMap.set(passageKey, prevT);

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

  // Sort chronologically per table to assign passage numbers (#1, #2, ...)
  const passageCounter = new Map();
  const tablesChrono = Array.from(tableMap.values()).sort((a, b) => a.ts - b.ts);
  for (const p of tablesChrono) {
    const num = (passageCounter.get(p.table) || 0) + 1;
    passageCounter.set(p.table, num);
    p.passageNum = num;
  }

  const tablesArr = tablesChrono.reverse(); // most recent first
  const maxTableTotal = tablesArr.length > 0 ? Math.max(...tablesArr.map((p) => p.total), 1) : 1;
  tablesRecapListEl.innerHTML =
    tablesArr.length === 0
      ? '<p class="empty-msg">Aucune table active sur cette période.</p>'
      : tablesArr
          .map((stat) => {
            const timeStr = new Date(stat.ts).toLocaleTimeString('fr-FR', {
              hour: '2-digit',
              minute: '2-digit'
            });
            const statusLabel = stat.isOpen
              ? 'En cours'
              : `Payé${stat.paymentMethod ? ` • ${stat.paymentMethod}` : ''}`;
            return `
          <div class="top-row">
            <div class="top-row-head">
              <strong>Table ${stat.table} • Passage #${stat.passageNum} <span style="font-weight:400;color:#a99f91;font-size:0.78rem;">(${timeStr} • ${stat.count} cmd • ${statusLabel})</span></strong>
              <span>${stat.total} DH</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${Math.round((stat.total / (maxTableTotal || 1)) * 100)}%"></div>
            </div>
          </div>
        `;
          })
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

function compressImageFile(file, maxWidth = 520) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

dishPhotoFileEl.addEventListener('change', async () => {
  const file = dishPhotoFileEl.files?.[0];
  if (!file) return;
  pendingNewDishPhoto = await compressImageFile(file);
  menuFeedbackEl.textContent = `Photo prête (${file.name}). Cliquez sur "+ Ajouter au menu".`;
});

function renderAdminCatalog() {
  dishModelEl.innerHTML = MODEL_OPTIONS.map((m) => `<option value="${m.id}">${m.label}</option>`).join('');

  adminMenuTbodyEl.innerHTML = adminMenu
    .map(
      (dish, idx) => `
      <tr>
        <td>
          <div class="admin-photo-cell">
            ${
              dish.photoUrl
                ? `<img class="admin-thumb" src="${dish.photoUrl}" alt="${dish.name}" />`
                : `<div class="admin-thumb-empty">3D</div>`
            }
            <label class="btn-secondary photo-upload-btn" style="padding:4px 8px;font-size:0.74rem;" title="Remplacer la photo">
              📷
              <input type="file" accept="image/*" data-replace-photo="${idx}" hidden />
            </label>
            ${
              dish.photoUrl
                ? `<button class="btn-secondary" style="padding:4px 7px;font-size:0.72rem;" data-reset-photo="${idx}" type="button" title="Revenir à la photo 3D">↺</button>`
                : ''
            }
          </div>
        </td>
        <td><input class="inline-input" data-edit-name="${idx}" value="${dish.name.replace(/"/g, '&quot;')}" /></td>
        <td>
          <select class="inline-input" data-edit-cat="${idx}">
            <option value="entrees" ${dish.category === 'entrees' ? 'selected' : ''}>Entrées</option>
            <option value="plats" ${dish.category === 'plats' ? 'selected' : ''}>Plats</option>
            <option value="desserts" ${dish.category === 'desserts' ? 'selected' : ''}>Desserts</option>
            <option value="boissons" ${dish.category === 'boissons' ? 'selected' : ''}>Boissons</option>
          </select>
        </td>
        <td>
          <select class="inline-input" data-edit-model="${idx}">
            ${MODEL_OPTIONS.map(
              (m) =>
                `<option value="${m.id}" ${(dish.modelId || dish.id) === m.id ? 'selected' : ''}>${m.label}</option>`
            ).join('')}
          </select>
        </td>
        <td><input class="inline-input price-input" type="number" min="1" data-edit-price="${idx}" value="${dish.price}" /></td>
        <td>
          <button class="btn-secondary" data-toggle-avail="${idx}" type="button">
            ${dish.available === false ? 'Masqué' : 'Visible'}
          </button>
        </td>
        <td style="display:flex;gap:6px;">
          <button class="btn-primary" data-save-dish="${idx}" type="button">✓</button>
          <button class="btn-secondary danger-pill" data-del-dish="${idx}" type="button">🗑</button>
        </td>
      </tr>
    `
    )
    .join('');

  adminMenuTbodyEl.querySelectorAll('[data-replace-photo]').forEach((input) => {
    input.addEventListener('change', async () => {
      const idx = Number(input.dataset.replacePhoto);
      const file = input.files?.[0];
      if (!file) return;
      adminMenu[idx].photoUrl = await compressImageFile(file);
      await saveMenuItems(adminMenu);
      renderAdminCatalog();
      menuFeedbackEl.textContent = `Photo de "${adminMenu[idx].name}" mise à jour.`;
    });
  });

  adminMenuTbodyEl.querySelectorAll('[data-reset-photo]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.resetPhoto);
      delete adminMenu[idx].photoUrl;
      await saveMenuItems(adminMenu);
      renderAdminCatalog();
      menuFeedbackEl.textContent = `Photo 3D par défaut restaurée pour "${adminMenu[idx].name}".`;
    });
  });

  adminMenuTbodyEl.querySelectorAll('[data-toggle-avail]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.toggleAvail);
      adminMenu[idx].available = adminMenu[idx].available === false;
      await saveMenuItems(adminMenu);
      renderAdminCatalog();
      menuFeedbackEl.textContent = 'Visibilité mise à jour.';
    });
  });

  adminMenuTbodyEl.querySelectorAll('[data-save-dish]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.saveDish);
      const nameVal = adminMenuTbodyEl.querySelector(`[data-edit-name="${idx}"]`).value.trim();
      const catVal = adminMenuTbodyEl.querySelector(`[data-edit-cat="${idx}"]`).value;
      const modelVal = adminMenuTbodyEl.querySelector(`[data-edit-model="${idx}"]`).value;
      const priceVal = Number(adminMenuTbodyEl.querySelector(`[data-edit-price="${idx}"]`).value);
      if (!nameVal || !priceVal) return;
      adminMenu[idx].name = nameVal;
      adminMenu[idx].category = catVal;
      adminMenu[idx].modelId = modelVal;
      adminMenu[idx].price = priceVal;
      await saveMenuItems(adminMenu);
      menuFeedbackEl.textContent = `Plat "${nameVal}" mis à jour (${priceVal} DH).`;
    });
  });

  adminMenuTbodyEl.querySelectorAll('[data-del-dish]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.delDish);
      const removed = adminMenu.splice(idx, 1);
      await saveMenuItems(adminMenu);
      renderAdminCatalog();
      menuFeedbackEl.textContent = `Plat "${removed[0]?.name}" supprimé.`;
    });
  });
}

function renderAdminWaiters() {
  adminWaitersListEl.innerHTML = adminWaiters
    .map(
      (w, idx) => `
      <span class="waiter-pill">
        <input class="waiter-edit-input" data-edit-waiter="${idx}" value="${w.replace(/"/g, '&quot;')}" />
        <button class="waiter-save" data-save-waiter="${idx}" type="button" title="Enregistrer le nom">✓</button>
        <button class="waiter-del" data-del-waiter="${idx}" type="button" title="Supprimer">✕</button>
      </span>
    `
    )
    .join('');

  adminWaitersListEl.querySelectorAll('[data-save-waiter]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.saveWaiter);
      const val = adminWaitersListEl.querySelector(`[data-edit-waiter="${idx}"]`).value.trim();
      if (!val) return;
      adminWaiters[idx] = val;
      await saveWaiters(adminWaiters);
      renderAdminWaiters();
    });
  });

  adminWaitersListEl.querySelectorAll('[data-del-waiter]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.delWaiter);
      adminWaiters.splice(idx, 1);
      await saveWaiters(adminWaiters);
      renderAdminWaiters();
    });
  });
}

async function loadCatalog() {
  adminMenu = await loadMenuItems();
  adminWaiters = await loadWaiters();
  renderAdminCatalog();
  renderAdminWaiters();
}

formAddDish.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = dishNameEl.value.trim();
  const category = dishCategoryEl.value;
  const price = Number(dishPriceEl.value);
  const modelId = dishModelEl.value;
  const description = dishDescEl.value.trim();
  const modelUrl = (dishModelUrlEl?.value || '').trim();
  if (!name || !price) return;

  const id = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') + '-' + Date.now().toString(36).slice(-3);

  adminMenu.unshift({
    id,
    modelId,
    modelUrl: modelUrl || undefined,
    category,
    name,
    price,
    photoUrl: pendingNewDishPhoto || undefined,
    prepTime: '15 min',
    calories: '—',
    tags: ['Chef'],
    isHot: category === 'plats',
    available: true,
    description,
    ingredients: [{ name, detail: description }]
  });

  pendingNewDishPhoto = '';
  await saveMenuItems(adminMenu);
  formAddDish.reset();
  renderAdminCatalog();
  menuFeedbackEl.textContent = `Plat "${name}" (${price} DH) ajouté au menu !`;
});

formAddWaiter.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = newWaiterInput.value.trim();
  if (!name) return;
  if (!adminWaiters.includes(name)) {
    adminWaiters.push(name);
    await saveWaiters(adminWaiters);
  }
  newWaiterInput.value = '';
  renderAdminWaiters();
});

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
  loadCatalog();
  setInterval(loadData, 10000);
});
