import { renderBarcodeSVG, renderQRCodeSVG } from './utils/codes.js';
import { requireStaffAuth } from './utils/staffAuth.js';

requireStaffAuth();

const startInput = document.getElementById('table-start');
const endInput = document.getElementById('table-end');
const baseUrlInput = document.getElementById('base-url');
const generateBtn = document.getElementById('generate-btn');
const printBtn = document.getElementById('print-tables-btn');
const gridEl = document.getElementById('tables-grid');

baseUrlInput.value = new URL('./index.html', window.location.href).href;

async function initBaseUrl() {
  if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    try {
      const res = await fetch('/api/network-info');
      if (res.ok) {
        const { lanIp, port } = await res.json();
        if (lanIp && lanIp !== '127.0.0.1') {
          baseUrlInput.value = `http://${lanIp}:${port}/index.html`;
        }
      }
    } catch {
      // Keep default origin if offline
    }
  }
  await renderTables();
}

async function renderTables() {
  const start = Math.max(1, parseInt(startInput.value, 10) || 1);
  const end = Math.min(200, Math.max(start, parseInt(endInput.value, 10) || start));
  const baseUrl = baseUrlInput.value.trim() || `${window.location.origin}/index.html`;

  gridEl.innerHTML = '';

  for (let n = start; n <= end; n++) {
    const tableUrl = `${baseUrl}?table=${n}`;
    const barcodeValue = `MENU-T${String(n).padStart(2, '0')}`;
    const qrSvg = await renderQRCodeSVG(tableUrl, 140);
    const barcodeSvg = renderBarcodeSVG(barcodeValue, { height: 42, barWidth: 2, showText: true });

    const card = document.createElement('article');
    card.className = 'table-card';
    card.innerHTML = `
      <div class="table-brand">L'ATELIER 3D</div>
      <div class="table-num">TABLE ${n}</div>
      <div class="table-scan-hint">Scannez pour voir le menu en 3D</div>
      <div class="qr-box">${qrSvg}</div>
      <div class="barcode-box">${barcodeSvg}</div>
      <a class="table-link no-print" href="./index.html?table=${n}" target="_blank">Ouvrir ?table=${n}</a>
    `;
    gridEl.appendChild(card);
  }
}

generateBtn.addEventListener('click', renderTables);
printBtn.addEventListener('click', () => window.print());

initBaseUrl();
