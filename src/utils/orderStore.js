import { FIREBASE_CONFIG } from '../config/firebase.js';
import { SUPABASE_CONFIG } from '../config/supabase.js';

const LOCAL_KEY = 'atelier3d_orders_fallback';

function isSupabaseEnabled() {
  return Boolean(SUPABASE_CONFIG.url && SUPABASE_CONFIG.anonKey);
}

function isFirebaseEnabled() {
  return Boolean(FIREBASE_CONFIG.projectId && FIREBASE_CONFIG.apiKey);
}

function isLocalServer() {
  const h = window.location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h.startsWith('192.168.') || h.endsWith('.lhr.life');
}

function supabaseHeaders(extra = {}) {
  return {
    apikey: SUPABASE_CONFIG.anonKey,
    Authorization: `Bearer ${SUPABASE_CONFIG.anonKey}`,
    'Content-Type': 'application/json',
    ...extra
  };
}

function supabaseOrdersUrl() {
  return `${SUPABASE_CONFIG.url.replace(/\/$/, '')}/rest/v1/orders`;
}

function firestoreBaseUrl() {
  return `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/orders`;
}

function toFirestoreFields(order) {
  return {
    fields: {
      id: { stringValue: String(order.id) },
      table: { stringValue: String(order.table) },
      customerName: { stringValue: String(order.customerName || '') },
      sessionId: { stringValue: String(order.sessionId || '') },
      itemsJson: { stringValue: JSON.stringify(order.items || []) },
      total: { doubleValue: Number(order.total || 0) },
      notes: { stringValue: String(order.notes || '') },
      status: { stringValue: String(order.status || 'nouvelle') },
      createdAt: { integerValue: String(order.createdAt || Date.now()) }
    }
  };
}

function fromFirestoreDoc(doc) {
  const f = doc.fields || {};
  return {
    id: f.id?.stringValue || doc.name.split('/').pop(),
    table: f.table?.stringValue || 'Comptoir',
    customerName: f.customerName?.stringValue || '',
    sessionId: f.sessionId?.stringValue || '',
    items: JSON.parse(f.itemsJson?.stringValue || '[]'),
    total: Number(f.total?.doubleValue ?? f.total?.integerValue ?? 0),
    notes: f.notes?.stringValue || '',
    status: f.status?.stringValue || 'nouvelle',
    createdAt: Number(f.createdAt?.integerValue || Date.now())
  };
}

function loadLocalOrders() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveLocalOrders(orders) {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(orders));
}

export async function createOrder(payload) {
  const newOrder = {
    id: `CMD-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    table: payload.table || 'Comptoir',
    customerName: payload.customerName || '',
    sessionId: payload.sessionId || '',
    items: payload.items || [],
    total: Number(payload.total || 0),
    notes: payload.notes || '',
    status: 'nouvelle',
    createdAt: Date.now()
  };

  if (isSupabaseEnabled()) {
    const res = await fetch(supabaseOrdersUrl(), {
      method: 'POST',
      headers: supabaseHeaders({ Prefer: 'return=representation' }),
      body: JSON.stringify({
        id: newOrder.id,
        table_num: String(newOrder.table),
        customer_name: newOrder.customerName,
        session_id: newOrder.sessionId,
        items: newOrder.items,
        total: newOrder.total,
        notes: newOrder.notes,
        status: newOrder.status,
        created_at: newOrder.createdAt
      })
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Erreur Supabase: ${errText}`);
    }
    return newOrder;
  }

  if (isFirebaseEnabled()) {
    const res = await fetch(`${firestoreBaseUrl()}/${newOrder.id}?key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(toFirestoreFields(newOrder))
    });
    if (!res.ok) throw new Error('Erreur Firestore lors de l’envoi');
    return newOrder;
  }

  if (isLocalServer()) {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erreur serveur');
    return data.order;
  }

  const all = loadLocalOrders();
  all.unshift(newOrder);
  saveLocalOrders(all);
  return newOrder;
}

export async function fetchOrders({ table, sessionId, includePaid = false } = {}) {
  let orders = [];

  if (isSupabaseEnabled()) {
    const filter = includePaid ? '' : 'status=neq.payee&';
    const res = await fetch(`${supabaseOrdersUrl()}?${filter}order=created_at.desc`, {
      headers: supabaseHeaders()
    });
    if (!res.ok) return [];
    const rows = await res.json();
    orders = rows.map((r) => ({
      id: r.id,
      table: r.table_num,
      customerName: r.customer_name || '',
      sessionId: r.session_id || '',
      items: r.items || [],
      total: Number(r.total || 0),
      notes: r.notes || '',
      status: r.status || 'nouvelle',
      createdAt: Number(r.created_at || Date.now()),
      servedBy: r.served_by || '',
      servedAt: r.served_at ? Number(r.served_at) : null,
      paidBy: r.paid_by || '',
      paidAt: r.paid_at ? Number(r.paid_at) : null,
      paymentMethod: r.payment_method || ''
    }));
  } else if (isFirebaseEnabled()) {
    const res = await fetch(`${firestoreBaseUrl()}?pageSize=200&key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`);
    if (!res.ok) return [];
    const data = await res.json();
    orders = (data.documents || []).map(fromFirestoreDoc).sort((a, b) => b.createdAt - a.createdAt);
  } else if (isLocalServer()) {
    const params = new URLSearchParams();
    if (includePaid) params.set('includePaid', '1');
    if (table) params.set('table', table);
    else if (sessionId) params.set('sessionId', sessionId);
    const res = await fetch(`/api/orders?${params.toString()}`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.orders || [];
  } else {
    orders = loadLocalOrders();
  }

  if (!includePaid) {
    orders = orders.filter((o) => o.status !== 'payee');
  }
  if (table) {
    return orders.filter((o) => String(o.table || '').toLowerCase() === String(table).trim().toLowerCase());
  }
  if (sessionId) {
    return orders.filter((o) => o.sessionId === sessionId);
  }
  return orders;
}

export async function updateOrderStatus(orderId, status, extra = {}) {
  if (isSupabaseEnabled()) {
    const body = { status };
    if (extra.servedBy !== undefined) body.served_by = extra.servedBy;
    if (extra.servedAt !== undefined) body.served_at = extra.servedAt;
    if (extra.paidBy !== undefined) body.paid_by = extra.paidBy;
    if (extra.paidAt !== undefined) body.paid_at = extra.paidAt;
    if (extra.paymentMethod !== undefined) body.payment_method = extra.paymentMethod;

    const res = await fetch(`${supabaseOrdersUrl()}?id=eq.${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      headers: supabaseHeaders(),
      body: JSON.stringify(body)
    });
    if (!res.ok && Object.keys(body).length > 1) {
      await fetch(`${supabaseOrdersUrl()}?id=eq.${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        headers: supabaseHeaders(),
        body: JSON.stringify({ status })
      });
    }
    return;
  }

  if (isFirebaseEnabled()) {
    const url = `${firestoreBaseUrl()}/${encodeURIComponent(orderId)}?updateMask.fieldPaths=status&key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`;
    await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { status: { stringValue: status } } })
    });
    return;
  }

  if (isLocalServer()) {
    await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, ...extra })
    });
    return;
  }

  const all = loadLocalOrders();
  const target = all.find((o) => o.id === orderId);
  if (target) {
    target.status = status;
    Object.assign(target, extra);
  }
  saveLocalOrders(all);
}

export async function settleTable(tableName, { paidBy = '', paymentMethod = 'Carte Bancaire' } = {}) {
  const paidAt = Date.now();
  if (isSupabaseEnabled()) {
    const body = { status: 'payee', paid_by: paidBy, paid_at: paidAt, payment_method: paymentMethod };
    const res = await fetch(`${supabaseOrdersUrl()}?table_num=eq.${encodeURIComponent(tableName)}&status=neq.payee`, {
      method: 'PATCH',
      headers: supabaseHeaders(),
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      await fetch(`${supabaseOrdersUrl()}?table_num=eq.${encodeURIComponent(tableName)}&status=neq.payee`, {
        method: 'PATCH',
        headers: supabaseHeaders(),
        body: JSON.stringify({ status: 'payee' })
      });
    }
    return;
  }

  if (isFirebaseEnabled()) {
    const orders = await fetchOrders({ table: tableName });
    await Promise.all(orders.map((o) => updateOrderStatus(o.id, 'payee', { paidBy, paidAt, paymentMethod })));
    return;
  }

  if (isLocalServer()) {
    await fetch('/api/tables/settle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ table: tableName, paidBy, paymentMethod })
    });
    return;
  }

  const all = loadLocalOrders();
  for (const o of all) {
    if (String(o.table || '').toLowerCase() === String(tableName).trim().toLowerCase() && o.status !== 'payee') {
      o.status = 'payee';
      o.paidBy = paidBy;
      o.paidAt = paidAt;
      o.paymentMethod = paymentMethod;
    }
  }
  saveLocalOrders(all);
}
