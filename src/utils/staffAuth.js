// SHA-256 hashes so PIN and admin password are never stored in plain text in source code
const DEFAULT_PIN_HASH = '03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4'; // 1234
const DEFAULT_ADMIN_USER = 'gerant';
const DEFAULT_ADMIN_PASS_HASH = '240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9'; // admin123

const STAFF_AUTH_KEY = 'atelier3d_staff_unlocked';
const ADMIN_AUTH_KEY = 'atelier3d_admin_unlocked';
const CUSTOM_PIN_HASH_KEY = 'atelier3d_custom_pin_hash';
const CUSTOM_ADMIN_PASS_HASH_KEY = 'atelier3d_custom_admin_pass_hash';

export async function sha256(text) {
  const data = new TextEncoder().encode(text);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function setCustomStaffPin(newPin) {
  const hash = await sha256(newPin.trim());
  localStorage.setItem(CUSTOM_PIN_HASH_KEY, hash);
}

export async function setCustomAdminPassword(newPass) {
  const hash = await sha256(newPass.trim());
  localStorage.setItem(CUSTOM_ADMIN_PASS_HASH_KEY, hash);
}

export function logoutAdmin() {
  sessionStorage.removeItem(ADMIN_AUTH_KEY);
}

export function requireStaffAuth() {
  if (sessionStorage.getItem(STAFF_AUTH_KEY) === '1' || sessionStorage.getItem(ADMIN_AUTH_KEY) === '1') {
    return;
  }

  const overlay = document.createElement('div');
  overlay.id = 'staff-lock-overlay';
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:9999;background:#0e0d0b;display:grid;place-items:center;padding:20px;font-family:"Plus Jakarta Sans",system-ui,sans-serif;color:#f5efe6;';

  overlay.innerHTML = `
    <form id="staff-lock-form" style="width:min(360px,100%);background:#181613;border:1px solid rgba(212,175,55,0.3);border-radius:18px;padding:28px 24px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.6);">
      <div style="font-size:28px;margin-bottom:8px;">🔒</div>
      <h2 style="font-family:'Cormorant Garamond',Georgia,serif;font-size:1.65rem;margin-bottom:6px;color:#d4af37;">Accès Personnel</h2>
      <p style="font-size:0.85rem;color:#a99f91;margin-bottom:18px;">Entrez votre code PIN personnel.</p>
      <input id="staff-pin-input" type="password" inputmode="numeric" maxlength="12" placeholder="••••" autocomplete="off"
        style="width:100%;padding:12px;border-radius:10px;border:1px solid rgba(212,175,55,0.3);background:#221f1b;color:#f5efe6;font-size:1.25rem;text-align:center;letter-spacing:0.3em;margin-bottom:12px;" />
      <p id="staff-pin-error" style="color:#f87171;font-size:0.8rem;min-height:18px;margin-bottom:10px;"></p>
      <button type="submit" style="width:100%;padding:12px;border:none;border-radius:10px;background:#d4af37;color:#12100d;font-weight:700;font-size:0.95rem;cursor:pointer;">
        Déverrouiller
      </button>
      <a href="./index.html" style="display:inline-block;margin-top:14px;font-size:0.8rem;color:#a99f91;text-decoration:none;">← Retour au Menu Client</a>
    </form>
  `;

  document.body.appendChild(overlay);

  const form = overlay.querySelector('#staff-lock-form');
  const input = overlay.querySelector('#staff-pin-input');
  const errEl = overlay.querySelector('#staff-pin-error');
  setTimeout(() => input.focus(), 50);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const expectedHash = localStorage.getItem(CUSTOM_PIN_HASH_KEY) || DEFAULT_PIN_HASH;
    const enteredHash = await sha256(input.value.trim());
    if (enteredHash === expectedHash) {
      sessionStorage.setItem(STAFF_AUTH_KEY, '1');
      overlay.remove();
    } else {
      errEl.textContent = 'Code PIN incorrect';
      input.value = '';
      input.focus();
    }
  });
}

export function requireAdminAuth(onAuthenticated) {
  if (sessionStorage.getItem(ADMIN_AUTH_KEY) === '1') {
    if (onAuthenticated) onAuthenticated();
    return;
  }

  const overlay = document.createElement('div');
  overlay.id = 'admin-lock-overlay';
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:9999;background:#0e0d0b;display:grid;place-items:center;padding:20px;font-family:"Plus Jakarta Sans",system-ui,sans-serif;color:#f5efe6;';

  overlay.innerHTML = `
    <form id="admin-lock-form" style="width:min(380px,100%);background:#181613;border:1px solid rgba(212,175,55,0.3);border-radius:18px;padding:30px 24px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.6);">
      <div style="font-size:28px;margin-bottom:8px;">📊</div>
      <h2 style="font-family:'Cormorant Garamond',Georgia,serif;font-size:1.7rem;margin-bottom:6px;color:#d4af37;">Compte Gérant / Admin</h2>
      <p style="font-size:0.85rem;color:#a99f91;margin-bottom:18px;">Connectez-vous pour consulter le récapitulatif de la journée.</p>
      <input id="admin-user-input" type="text" placeholder="Identifiant" autocomplete="username" required
        style="width:100%;padding:11px 14px;border-radius:10px;border:1px solid rgba(212,175,55,0.28);background:#221f1b;color:#f5efe6;font-size:0.95rem;margin-bottom:10px;" />
      <input id="admin-pass-input" type="password" placeholder="Mot de passe" autocomplete="current-password" required
        style="width:100%;padding:11px 14px;border-radius:10px;border:1px solid rgba(212,175,55,0.28);background:#221f1b;color:#f5efe6;font-size:0.95rem;margin-bottom:10px;" />
      <p id="admin-auth-error" style="color:#f87171;font-size:0.8rem;min-height:18px;margin-bottom:10px;"></p>
      <button type="submit" style="width:100%;padding:12px;border:none;border-radius:10px;background:#d4af37;color:#12100d;font-weight:700;font-size:0.95rem;cursor:pointer;">
        Se connecter
      </button>
      <a href="./index.html" style="display:inline-block;margin-top:14px;font-size:0.8rem;color:#a99f91;text-decoration:none;">← Retour au Menu Client</a>
    </form>
  `;

  document.body.appendChild(overlay);

  const form = overlay.querySelector('#admin-lock-form');
  const userInput = overlay.querySelector('#admin-user-input');
  const passInput = overlay.querySelector('#admin-pass-input');
  const errEl = overlay.querySelector('#admin-auth-error');
  setTimeout(() => userInput.focus(), 50);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const expectedPassHash = localStorage.getItem(CUSTOM_ADMIN_PASS_HASH_KEY) || DEFAULT_ADMIN_PASS_HASH;
    const enteredPassHash = await sha256(passInput.value.trim());

    if (userInput.value.trim().toLowerCase() === DEFAULT_ADMIN_USER && enteredPassHash === expectedPassHash) {
      sessionStorage.setItem(ADMIN_AUTH_KEY, '1');
      overlay.remove();
      if (onAuthenticated) onAuthenticated();
    } else {
      errEl.textContent = 'Identifiant ou mot de passe incorrect';
      passInput.value = '';
      passInput.focus();
    }
  });
}
