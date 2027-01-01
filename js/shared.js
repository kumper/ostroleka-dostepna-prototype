/**
 * Wspólne narzędzia UI (toasty, modale, przyciski WCAG Kontrast / Czcionka)
 * współdzielone przez 3 niezależne podstrony: index.html, rejestrator.html, admin.html.
 */

const A11Y_KEY = 'ostroleka_dostepna_a11y_v1';

const FONT_SCALES = [
  { value: '1', label: 'A' },
  { value: '1.15', label: 'A+' },
  { value: '1.3', label: 'A++' },
];

let lastFocusedBeforeModal = null;

export function showToast(message) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

export function initModal() {
  const modalRoot = document.getElementById('modal-root');
  const modalCard = document.getElementById('modal-card');
  if (!modalRoot || !modalCard) {
    return { openModal: () => null, closeModal: () => {} };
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

  return { openModal, closeModal };
}

export function initAccessibilityControls() {
  let prefs = { contrast: 'normal', scale: '1' };
  try {
    prefs = JSON.parse(localStorage.getItem(A11Y_KEY)) || prefs;
  } catch {
    // ignore
  }

  const contrastBtn = document.getElementById('btn-contrast');
  const fontBtn = document.getElementById('btn-font-cycle');

  function apply() {
    document.documentElement.setAttribute('data-contrast', prefs.contrast);
    document.documentElement.setAttribute('data-font-scale', prefs.scale);

    if (contrastBtn) {
      const isHigh = prefs.contrast === 'high';
      contrastBtn.setAttribute('aria-pressed', String(isHigh));
      contrastBtn.classList.toggle('active', isHigh);
    }

    if (fontBtn) {
      const current = FONT_SCALES.find((s) => s.value === prefs.scale) || FONT_SCALES[0];
      fontBtn.textContent = current.label;
      fontBtn.classList.toggle('active', prefs.scale !== '1');
    }

    try {
      localStorage.setItem(A11Y_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }

  apply();

  if (contrastBtn) {
    contrastBtn.addEventListener('click', () => {
      prefs.contrast = prefs.contrast === 'high' ? 'normal' : 'high';
      apply();
    });
  }

  if (fontBtn) {
    fontBtn.addEventListener('click', () => {
      const idx = FONT_SCALES.findIndex((s) => s.value === prefs.scale);
      prefs.scale = FONT_SCALES[(idx + 1) % FONT_SCALES.length].value;
      apply();
    });
  }
}
