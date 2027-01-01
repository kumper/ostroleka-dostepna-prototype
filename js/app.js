/**
 * Główny moduł startowy „Ostrołęka Dostępna”
 * Obsługuje przełączanie 3 ról, deep-linki ?code=KOD z wydrukowanych ulotek QR,
 * logowanie Google (Firebase Auth), ułatwienia WCAG oraz połączenie z FastAPI.
 */

import { repo } from './repository.js';
import { onCoordinatorAuthChange } from './firebaseAuth.js';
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
  setTimeout(() => el.remove(), 4000);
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
  onSimulateScan: (code) => {
    registrarView.setPrefilledCode(code);
    switchRole('registrar');
    showToast(`Otwarto aktywację dla kodu rejestracyjnego: ${code}`);
  },
});

function switchRole(role) {
  activeRole = role;
  document.body.dataset.activeRole = role;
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

onCoordinatorAuthChange(async (user) => {
  if (user) {
    await repo.loadCoordinatorData();
  } else {
    repo.clearCoordinatorState();
  }
  if (activeRole === 'coordinator') coordinatorView.refresh();
});

// WCAG Accessibility Controls (compact floating pills)
const FONT_SCALES = [
  { value: '1', label: 'A' },
  { value: '1.15', label: 'A+' },
  { value: '1.3', label: 'A++' },
];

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

  const fontBtn = document.getElementById('btn-font-cycle');
  const current = FONT_SCALES.find((s) => s.value === prefs.scale) || FONT_SCALES[0];
  fontBtn.textContent = current.label;
  fontBtn.classList.toggle('active', prefs.scale !== '1');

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

document.getElementById('btn-font-cycle').addEventListener('click', () => {
  const idx = FONT_SCALES.findIndex((s) => s.value === a11yPrefs.scale);
  const next = FONT_SCALES[(idx + 1) % FONT_SCALES.length];
  a11yPrefs.scale = next.value;
  applyA11y(a11yPrefs);
});

// Obsługa ?code=KOD (oraz wstecznie ?qr=KOD) z wydrukowanej ulotki QR
const params = new URLSearchParams(window.location.search);
const codeParam = params.get('code') || params.get('qr');

repo.loadPublicPlaces();
repo.loadCurrentRegistrar();

if (codeParam) {
  registrarView.setPrefilledCode(codeParam);
  switchRole('registrar');
  showToast(`Wczytano kod rejestracyjny z linku QR: ${codeParam}`);
} else {
  switchRole('public');
}
