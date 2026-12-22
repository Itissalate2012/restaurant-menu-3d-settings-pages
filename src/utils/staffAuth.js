const STAFF_PIN = '1234';
const AUTH_KEY = 'atelier3d_staff_unlocked';

export function requireStaffAuth() {
  if (sessionStorage.getItem(AUTH_KEY) === '1') return;

  const overlay = document.createElement('div');
  overlay.id = 'staff-lock-overlay';
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:9999;background:#0e0d0b;display:grid;place-items:center;padding:20px;font-family:"Plus Jakarta Sans",system-ui,sans-serif;color:#f5efe6;';

  overlay.innerHTML = `
    <form id="staff-lock-form" style="width:min(360px,100%);background:#181613;border:1px solid rgba(212,175,55,0.3);border-radius:18px;padding:28px 24px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.6);">
      <div style="font-size:28px;margin-bottom:8px;">🔒</div>
      <h2 style="font-family:'Cormorant Garamond',Georgia,serif;font-size:1.65rem;margin-bottom:6px;color:#d4af37;">Accès Personnel</h2>
      <p style="font-size:0.85rem;color:#a99f91;margin-bottom:18px;">Entrez le code PIN pour accéder à cet espace.</p>
      <input id="staff-pin-input" type="password" inputmode="numeric" maxlength="10" placeholder="Code PIN (ex: 1234)" autocomplete="off"
        style="width:100%;padding:12px;border-radius:10px;border:1px solid rgba(212,175,55,0.3);background:#221f1b;color:#f5efe6;font-size:1.1rem;text-align:center;letter-spacing:0.2em;margin-bottom:12px;" />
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

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (input.value.trim() === STAFF_PIN) {
      sessionStorage.setItem(AUTH_KEY, '1');
      overlay.remove();
    } else {
      errEl.textContent = 'Code PIN incorrect';
      input.value = '';
      input.focus();
    }
  });
}
