import { MENU_ITEMS } from '../data/menu.js';
import { SUPABASE_CONFIG } from '../config/supabase.js';

const LOCAL_MENU_KEY = 'atelier3d_custom_menu';
const LOCAL_WAITERS_KEY = 'atelier3d_custom_waiters';

export const DEFAULT_WAITERS = ['Karim', 'Sara', 'Amine', 'Salma'];

export const MODEL_OPTIONS = [
  { id: 'burger-wagyu', label: 'Burger & Frites 3D' },
  { id: 'entrecote-poivre', label: 'Viande / Grillade 3D' },
  { id: 'tagliatelles-truffe', label: 'Pâtes / Plat en sauce 3D' },
  { id: 'sushi-omakase', label: 'Assortiment / Ardoise 3D' },
  { id: 'burrata-figues', label: 'Salade / Entrée fraîche 3D' },
  { id: 'tarte-citron', label: 'Tarte / Pâtisserie 3D' },
  { id: 'fondant-chocolat', label: 'Fondant & Glace 3D' },
  { id: 'cocktail-passion', label: 'Boisson / Cocktail 3D' }
];

function isSupabaseEnabled() {
  return Boolean(SUPABASE_CONFIG.url && SUPABASE_CONFIG.anonKey);
}

function isLocalServer() {
  const h = window.location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h.startsWith('192.168.') || h.endsWith('.lhr.life');
}

function supabaseConfigUrl() {
  return `${SUPABASE_CONFIG.url.replace(/\/$/, '')}/rest/v1/restaurant_config`;
}

function supabaseHeaders(extra = {}) {
  return {
    apikey: SUPABASE_CONFIG.anonKey,
    Authorization: `Bearer ${SUPABASE_CONFIG.anonKey}`,
    'Content-Type': 'application/json',
    ...extra
  };
}

async function fetchRemoteConfig() {
  if (isSupabaseEnabled()) {
    try {
      const res = await fetch(`${supabaseConfigUrl()}?id=eq.main&select=menu_json,waiters_json`, {
        headers: supabaseHeaders()
      });
      if (res.ok) {
        const rows = await res.json();
        if (rows && rows.length > 0) {
          return {
            menu: rows[0].menu_json || null,
            waiters: rows[0].waiters_json || null
          };
        }
      }
    } catch {
      // Fallback to localStorage
    }
  } else if (isLocalServer()) {
    try {
      const res = await fetch('/api/config');
      if (res.ok) return await res.json();
    } catch {
      // Fallback to localStorage
    }
  }
  return null;
}

async function saveRemoteConfig(menu, waiters) {
  if (isSupabaseEnabled()) {
    try {
      await fetch(supabaseConfigUrl(), {
        method: 'POST',
        headers: supabaseHeaders({ Prefer: 'resolution=merge-duplicates' }),
        body: JSON.stringify({
          id: 'main',
          menu_json: menu,
          waiters_json: waiters
        })
      });
    } catch {
      // Kept in localStorage
    }
  } else if (isLocalServer()) {
    try {
      await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ menu, waiters })
      });
    } catch {
      // Kept in localStorage
    }
  }
}

export async function loadMenuItems() {
  const remote = await fetchRemoteConfig();
  if (remote && Array.isArray(remote.menu) && remote.menu.length > 0) {
    localStorage.setItem(LOCAL_MENU_KEY, JSON.stringify(remote.menu));
    return remote.menu;
  }
  try {
    const saved = JSON.parse(localStorage.getItem(LOCAL_MENU_KEY) || 'null');
    if (Array.isArray(saved) && saved.length > 0) return saved;
  } catch {
    // Ignore parse error
  }
  return structuredClone(MENU_ITEMS);
}

export async function saveMenuItems(items) {
  localStorage.setItem(LOCAL_MENU_KEY, JSON.stringify(items));
  const waiters = await loadWaiters();
  await saveRemoteConfig(items, waiters);
}

export async function loadWaiters() {
  const remote = await fetchRemoteConfig();
  if (remote && Array.isArray(remote.waiters) && remote.waiters.length > 0) {
    localStorage.setItem(LOCAL_WAITERS_KEY, JSON.stringify(remote.waiters));
    return remote.waiters;
  }
  try {
    const saved = JSON.parse(localStorage.getItem(LOCAL_WAITERS_KEY) || 'null');
    if (Array.isArray(saved) && saved.length > 0) return saved;
  } catch {
    // Ignore parse error
  }
  return [...DEFAULT_WAITERS];
}

export async function saveWaiters(waiters) {
  localStorage.setItem(LOCAL_WAITERS_KEY, JSON.stringify(waiters));
  const menu = await loadMenuItems();
  await saveRemoteConfig(menu, waiters);
}
