/**
 * Entrypoint głównej strony (index.html) — wyłącznie Publiczna mapa „Ostrołęka Dostępna”.
 * Jeśli ktoś wejdzie ze starym linkiem ?code=... lub ?qr=..., automatycznie przekieruje na rejestrator.html.
 */

import { repo } from './repository.js';
import { PublicMapView } from './publicMap.js';
import { initAccessibilityControls, initModal, showToast } from './shared.js';

const params = new URLSearchParams(window.location.search);
const codeParam = params.get('code') || params.get('qr');
if (codeParam) {
  window.location.replace(`./rejestrator.html?code=${encodeURIComponent(codeParam)}`);
} else {
  initAccessibilityControls();
  const { openModal, closeModal } = initModal();

  const publicView = new PublicMapView(document.getElementById('view-public'), {
    openModal,
    closeModal,
    showToast,
  });

  repo.subscribe(() => publicView.refresh());
  publicView.onShow();
  repo.loadPublicPlaces();
}
