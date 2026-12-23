import { CATEGORIES, MENU_ITEMS } from './data/menu.js';
import { renderDishThumbnails } from './three/thumbnailRenderer.js';
import { Dish3DViewer } from './three/dishViewer.js';
import { openReceiptModal, buildConsolidatedTableOrder } from './utils/receipt.js';
import { createOrder, fetchOrders } from './utils/orderStore.js';
import { loadMenuItems } from './utils/catalogStore.js';

let activeCategory = 'all';
let currentDish = null;
let viewer = null;
const cart = new Map();

let menuItems = [...MENU_ITEMS];
// Generate crisp 3D-rendered dish photos for initial items
let thumbnails = renderDishThumbnails(menuItems);

const categoryTabsEl = document.getElementById('category-tabs');
const menuGridEl = document.getElementById('menu-grid');

// Modal elements
const modalEl = document.getElementById('viewer-modal');
const modalBackdropEl = document.getElementById('modal-backdrop');
const modalCloseEl = document.getElementById('modal-close');
const threeContainerEl = document.getElementById('three-container');
const modalTagsEl = document.getElementById('modal-tags');
const modalTitleEl = document.getElementById('modal-title');
const modalPriceEl = document.getElementById('modal-price');
const modalStatsEl = document.getElementById('modal-stats');
const modalDescEl = document.getElementById('modal-desc');
const modalIngredientsEl = document.getElementById('modal-ingredients');
const modalAddCartEl = document.getElementById('modal-add-cart');

const btnRotate = document.getElementById('btn-rotate');
const btnExplode = document.getElementById('btn-explode');
const btnCandle = document.getElementById('btn-candle');
const btnReset = document.getElementById('btn-reset');

// Cart & Requester elements
const tableBadgeEl = document.getElementById('table-badge');
const inputTableEl = document.getElementById('input-table');
const inputNameEl = document.getElementById('input-name');
const inputNotesEl = document.getElementById('input-notes');
const activeOrdersBoxEl = document.getElementById('active-orders-box');
const activeOrdersListEl = document.getElementById('active-orders-list');

const cartToggleEl = document.getElementById('cart-toggle');
const cartDrawerEl = document.getElementById('cart-drawer');
const drawerBackdropEl = document.getElementById('drawer-backdrop');
const cartCloseEl = document.getElementById('cart-close');
const cartItemsEl = document.getElementById('cart-items');
const cartCountEl = document.getElementById('cart-count');
const cartTotalEl = document.getElementById('cart-total');
const checkoutBtnEl = document.getElementById('checkout-btn');
const orderFeedbackEl = document.getElementById('order-feedback');

const STATUS_LABELS = {
  nouvelle: 'Reçue',
  en_preparation: 'En préparation',
  prete: 'Prête !',
  servie: 'Servie'
};

function getSessionId() {
  let sid = localStorage.getItem('atelier3d_session');
  if (!sid) {
    sid = 'cli_' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem('atelier3d_session', sid);
  }
  return sid;
}

const sessionId = getSessionId();

function initTableIdentity() {
  const params = new URLSearchParams(window.location.search);
  const urlTable = params.get('table');
  const savedTable = localStorage.getItem('atelier3d_table');
  const initialTable = urlTable || savedTable || '';
  if (initialTable) {
    inputTableEl.value = initialTable;
    localStorage.setItem('atelier3d_table', initialTable);
  }
  if (urlTable) {
    inputTableEl.readOnly = true;
    inputTableEl.title = 'Numéro de table verrouillé par QR code';
  }
  updateTableBadge();
}

function updateTableBadge() {
  const val = inputTableEl.value.trim();
  tableBadgeEl.textContent = val ? `Table : ${val}` : 'Table : Non définie';
}

inputTableEl.addEventListener('input', () => {
  const val = inputTableEl.value.trim();
  if (val) localStorage.setItem('atelier3d_table', val);
  else localStorage.removeItem('atelier3d_table');
  updateTableBadge();
});

function renderCategories() {
  categoryTabsEl.innerHTML = CATEGORIES.map(
    (cat) => `
      <button
        class="tab-btn ${cat.id === activeCategory ? 'active' : ''}"
        data-category="${cat.id}"
        type="button"
      >
        ${cat.label}
      </button>
    `
  ).join('');

  categoryTabsEl.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCategory = btn.dataset.category;
      renderCategories();
      renderMenu();
    });
  });
}

function renderMenu() {
  const visibleItems = menuItems.filter((item) => item.available !== false);
  const items =
    activeCategory === 'all'
      ? visibleItems
      : visibleItems.filter((item) => item.category === activeCategory);

  menuGridEl.innerHTML = items
    .map(
      (dish) => `
      <article class="dish-card">
        <button
          class="dish-photo-btn"
          data-open-3d="${dish.id}"
          type="button"
          aria-label="Voir ${dish.name} en 3D"
        >
          <img src="${dish.photoUrl || thumbnails[dish.id]}" alt="${dish.name}" />
          <span class="badge-3d">✦ Voir en 3D</span>
        </button>

        <div class="dish-body">
          <div class="dish-tags">
            ${dish.tags.map((tag) => `<span class="tag">${tag}</span>`).join('')}
          </div>

          <div class="dish-header">
            <h3 class="dish-title">${dish.name}</h3>
            <span class="dish-price">${dish.price} DH</span>
          </div>

          <p class="dish-desc">${dish.description}</p>

          <div class="dish-actions">
            <button class="btn-outline" data-open-3d="${dish.id}" type="button">
              Inspecter en 3D
            </button>
            <button class="btn-add" data-add-cart="${dish.id}" type="button">
              + Ajouter
            </button>
          </div>
        </div>
      </article>
    `
    )
    .join('');

  menuGridEl.querySelectorAll('[data-open-3d]').forEach((el) => {
    el.addEventListener('click', () => open3DModal(el.getAttribute('data-open-3d')));
  });

  menuGridEl.querySelectorAll('[data-add-cart]').forEach((el) => {
    el.addEventListener('click', () => addToCart(el.getAttribute('data-add-cart')));
  });
}

function open3DModal(dishId) {
  const dish = menuItems.find((item) => item.id === dishId);
  if (!dish) return;
  currentDish = dish;

  modalTagsEl.innerHTML = dish.tags.map((tag) => `<span class="tag">${tag}</span>`).join('');
  modalTitleEl.textContent = dish.name;
  modalPriceEl.textContent = `${dish.price} DH`;
  modalStatsEl.textContent = `${dish.prepTime} • ${dish.calories}`;
  modalDescEl.textContent = dish.description;
  modalIngredientsEl.innerHTML = dish.ingredients
    .map(
      (ing) => `
      <li>
        <strong>${ing.name}</strong>
        <span>${ing.detail}</span>
      </li>
    `
    )
    .join('');

  modalEl.classList.remove('hidden');
  document.body.style.overflow = 'hidden';

  if (!viewer) {
    viewer = new Dish3DViewer(threeContainerEl);
  }

  // Reset control states
  btnRotate.classList.add('active');
  btnExplode.classList.remove('active');
  btnCandle.classList.remove('active');
  viewer.setAutoRotate(true);
  viewer.setExploded(false);
  viewer.setCandleMode(false);

  viewer.loadDish(dish);
  viewer.handleResize();
}

function close3DModal() {
  modalEl.classList.add('hidden');
  document.body.style.overflow = '';
}

function addToCart(dishId) {
  const dish = menuItems.find((item) => item.id === dishId);
  if (!dish) return;
  const existing = cart.get(dishId);
  if (existing) {
    existing.qty += 1;
  } else {
    cart.set(dishId, { dish, qty: 1 });
  }
  orderFeedbackEl.classList.add('hidden');
  renderCart();
}

function updateQty(dishId, delta) {
  const entry = cart.get(dishId);
  if (!entry) return;
  entry.qty += delta;
  if (entry.qty <= 0) {
    cart.delete(dishId);
  }
  renderCart();
}

function renderCart() {
  let totalCount = 0;
  let totalPrice = 0;

  if (cart.size === 0) {
    cartItemsEl.innerHTML = '<p class="cart-empty">Votre panier est vide.</p>';
  } else {
    cartItemsEl.innerHTML = Array.from(cart.values())
      .map(({ dish, qty }) => {
        totalCount += qty;
        totalPrice += dish.price * qty;
        return `
          <div class="cart-item">
            <div class="cart-item-info">
              <strong>${dish.name}</strong>
              <span>${dish.price * qty} DH</span>
            </div>
            <div class="qty-controls">
              <button class="qty-btn" data-qty-minus="${dish.id}" type="button">-</button>
              <span>${qty}</span>
              <button class="qty-btn" data-qty-plus="${dish.id}" type="button">+</button>
            </div>
          </div>
        `;
      })
      .join('');

    cartItemsEl.querySelectorAll('[data-qty-minus]').forEach((btn) => {
      btn.addEventListener('click', () => updateQty(btn.dataset.qtyMinus, -1));
    });
    cartItemsEl.querySelectorAll('[data-qty-plus]').forEach((btn) => {
      btn.addEventListener('click', () => updateQty(btn.dataset.qtyPlus, 1));
    });
  }

  cartCountEl.textContent = String(totalCount);
  cartTotalEl.textContent = `${totalPrice} DH`;
}

// Modal Listeners
modalBackdropEl.addEventListener('click', close3DModal);
modalCloseEl.addEventListener('click', close3DModal);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !modalEl.classList.contains('hidden')) {
    close3DModal();
  }
});

modalAddCartEl.addEventListener('click', () => {
  if (currentDish) {
    addToCart(currentDish.id);
    close3DModal();
    cartDrawerEl.classList.remove('hidden');
  }
});

btnRotate.addEventListener('click', () => {
  if (!viewer) return;
  const next = !btnRotate.classList.contains('active');
  btnRotate.classList.toggle('active', next);
  viewer.setAutoRotate(next);
});

btnExplode.addEventListener('click', () => {
  if (!viewer) return;
  const next = !btnExplode.classList.contains('active');
  btnExplode.classList.toggle('active', next);
  viewer.setExploded(next);
});

btnCandle.addEventListener('click', () => {
  if (!viewer) return;
  const next = !btnCandle.classList.contains('active');
  btnCandle.classList.toggle('active', next);
  viewer.setCandleMode(next);
});

btnReset.addEventListener('click', () => {
  if (viewer) viewer.resetCamera();
});

// Cart Drawer Listeners
cartToggleEl.addEventListener('click', () => cartDrawerEl.classList.remove('hidden'));
cartCloseEl.addEventListener('click', () => cartDrawerEl.classList.add('hidden'));
drawerBackdropEl.addEventListener('click', () => cartDrawerEl.classList.add('hidden'));

checkoutBtnEl.addEventListener('click', async () => {
  if (cart.size === 0) return;

  const table = inputTableEl.value.trim();
  const customerName = inputNameEl.value.trim();
  const notes = inputNotesEl.value.trim();

  if (!table && !customerName) {
    orderFeedbackEl.textContent = 'Indiquez un numéro de table ou votre nom.';
    orderFeedbackEl.classList.remove('hidden');
    return;
  }

  let total = 0;
  const items = Array.from(cart.values()).map(({ dish, qty }) => {
    total += dish.price * qty;
    return { id: dish.id, name: dish.name, qty, price: dish.price };
  });

  checkoutBtnEl.disabled = true;
  try {
    const order = await createOrder({ table, customerName, sessionId, items, total, notes });

    cart.clear();
    inputNotesEl.value = '';
    renderCart();
    orderFeedbackEl.textContent = `Commande ${order.id} envoyée en cuisine !`;
    orderFeedbackEl.classList.remove('hidden');
    await refreshMyOrders();
  } catch (err) {
    orderFeedbackEl.textContent = `Erreur : ${err.message}`;
    orderFeedbackEl.classList.remove('hidden');
  } finally {
    checkoutBtnEl.disabled = false;
  }
});

async function refreshMyOrders() {
  try {
    const tableVal = inputTableEl.value.trim();
    const orders = await fetchOrders(tableVal ? { table: tableVal } : { sessionId });
    if (!orders || orders.length === 0) {
      activeOrdersBoxEl.classList.add('hidden');
      return;
    }

    const tableTotal = orders.reduce((sum, o) => sum + Number(o.total || 0), 0);
    const titleEl = activeOrdersBoxEl.querySelector('h4');
    if (titleEl) {
      titleEl.innerHTML = `
        <span style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span>${tableVal ? `Table ${tableVal}` : 'Suivi'} • Total : <strong>${tableTotal} DH</strong></span>
          <button id="btn-table-receipt" class="qty-btn" style="width:auto;padding:3px 10px;font-size:0.74rem;" type="button">
            🧾 Addition totale
          </button>
        </span>
      `;
    }

    activeOrdersBoxEl.classList.remove('hidden');
    activeOrdersListEl.innerHTML = orders
      .slice(0, 8)
      .map(
        (o) => `
        <div class="status-card">
          <div>
            <strong>${o.id}</strong> • ${o.total} DH
            <div style="font-size:0.75rem;color:#a99f91">${o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="status-pill status-${o.status}">${STATUS_LABELS[o.status] || o.status}</span>
            <button class="qty-btn" data-receipt-id="${o.id}" title="Ticket de cette commande" type="button">🧾</button>
          </div>
        </div>
      `
      )
      .join('');

    const totalReceiptBtn = document.getElementById('btn-table-receipt');
    if (totalReceiptBtn) {
      totalReceiptBtn.addEventListener('click', () => {
        openReceiptModal(buildConsolidatedTableOrder(tableVal || 'Client', orders));
      });
    }

    activeOrdersListEl.querySelectorAll('[data-receipt-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const order = orders.find((o) => o.id === btn.dataset.receiptId);
        if (order) openReceiptModal(order);
      });
    });
  } catch {
    // Ignore polling errors when offline
  }
}

// Init
initTableIdentity();
renderCategories();
renderMenu();
renderCart();
refreshMyOrders();
setInterval(refreshMyOrders, 3000);

loadMenuItems().then((loaded) => {
  if (loaded && loaded.length > 0) {
    menuItems = loaded;
    thumbnails = renderDishThumbnails(menuItems);
    renderMenu();
  }
});
