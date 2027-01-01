/**
 * Główny moduł startowy prototypu „Ostrołęka Dostępna”
 * Obsługuje przełączanie 3 ról, deep-linki ?qr=KOD z wydrukowanych ulotek,
 * ułatwienia WCAG (kontrast, powiększenie A/A+/A++) oraz okna modalne.
 */

import { repo } from './repository.js';
import { PublicMapView } from './publicMap.js';
import { RegistrarAppView } from './registrarApp.js';
import { CoordinatorPanelView } from './coordinatorPanel.js';

const A11Y_KEY = 'ostroleka_dostepna_a11y_v1';

let activeRole = 'public';
let lastFocusedBeforeModal = null;

const modalRoot = document.getElementById('modal-root');
const modalCard = document.getElementById('modal-card');
const toastContainer = document.getElementById('toast-container');
const pendingBadge = document.getElementById('pending-badge');

function showToast(message) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3600);
}

function openModal(html) {
  lastFocusedBeforeModal = document.activeElement;
  modalCard.innerHTML = html;
  modalRoot.classList.remove('hidden');
  const firstFocusable = modalCard.querySelector('button, input, select, textarea, a');
  if (firstFocusable) firstFocusable.focus();
  return modalCard;
}

function closeModal() {
  modalRoot.classList.add('hidden');
  modalCard.innerHTML = '';
  if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
    lastFocusedBeforeModal.focus();
  }
}

modalRoot.addEventListener('click', (e) => {
  if (e.target === modalRoot) closeModal();
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !modalRoot.classList.contains('hidden')) {
    closeModal();
  }
});

// Initialize views
const publicView = new PublicMapView(document.getElementById('view-public'), {
  openModal,
  closeModal,
  showToast,
});

const registrarView = new RegistrarAppView(document.getElementById('view-registrar'), {
  showToast,
});

const coordinatorView = new CoordinatorPanelView(document.getElementById('view-coordinator'), {
  showToast,
  onSimulateQrScan: (code) => {
    registrarView.setPrefilledQr(code);
    switchRole('registrar');
    showToast(`Otwarto formularz aktywacji dla kodu QR: ${code}`);
  },
});

function switchRole(role) {
  activeRole = role;
  document.querySelectorAll('.role-btn').forEach((btn) => {
    const isCurrent = btn.dataset.role === role;
    btn.classList.toggle('active', isCurrent);
    btn.setAttribute('aria-pressed', String(isCurrent));
  });

  document.getElementById('view-public').classList.toggle('hidden', role !== 'public');
  document.getElementById('view-registrar').classList.toggle('hidden', role !== 'registrar');
  document.getElementById('view-coordinator').classList.toggle('hidden', role !== 'coordinator');

  if (role === 'public') publicView.onShow();
  else if (role === 'registrar') registrarView.onShow();
  else coordinatorView.onShow();
}

document.querySelectorAll('.role-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchRole(btn.dataset.role));
});

function updateBadgesAndViews() {
  const count = repo.getPendingSubmissions().length;
  pendingBadge.textContent = String(count);
  pendingBadge.classList.toggle('hidden', count === 0);

  publicView.refresh();
  if (activeRole === 'coordinator') coordinatorView.refresh();
}

repo.subscribe(updateBadgesAndViews);

// WCAG Accessibility Controls (High Contrast + Font Scale)
function loadA11y() {
  try {
    return JSON.parse(localStorage.getItem(A11Y_KEY)) || { contrast: 'normal', scale: '1' };
  } catch {
    return { contrast: 'normal', scale: '1' };
  }
}

function applyA11y(prefs) {
  document.documentElement.setAttribute('data-contrast', prefs.contrast);
  document.documentElement.setAttribute('data-font-scale', prefs.scale);

  const contrastBtn = document.getElementById('btn-contrast');
  const isHigh = prefs.contrast === 'high';
  contrastBtn.setAttribute('aria-pressed', String(isHigh));
  contrastBtn.classList.toggle('active', isHigh);

  document.querySelectorAll('.font-btn').forEach((btn) => {
    const active = btn.dataset.scale === prefs.scale;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  try {
    localStorage.setItem(A11Y_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

const a11yPrefs = loadA11y();
applyA11y(a11yPrefs);

document.getElementById('btn-contrast').addEventListener('click', () => {
  a11yPrefs.contrast = a11yPrefs.contrast === 'high' ? 'normal' : 'high';
  applyA11y(a11yPrefs);
});

document.querySelectorAll('.font-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    a11yPrefs.scale = btn.dataset.scale;
    applyA11y(a11yPrefs);
  });
});

// Check ?qr=CODE deep link from printed volunteer leaflet
const params = new URLSearchParams(window.location.search);
const qrParam = params.get('qr');
updateBadgesAndViews();

if (qrParam) {
  registrarView.setPrefilledQr(qrParam);
  switchRole('registrar');
  showToast(`Zeskanowano kod QR z ulotki: ${qrParam}`);
} else {
  switchRole('public');
}
