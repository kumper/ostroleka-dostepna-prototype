/**
 * Entrypoint dedykowanej podstrony Rejestratora (rejestrator.html).
 * Otwierana przez wolontariuszy po zeskanowaniu kodu QR z ulotki (?code=<registration_code>).
 */

import { repo } from './repository.js?v=10';
import { RegistrarAppView } from './registrarApp.js?v=10';
import { initAccessibilityControls, showToast } from './shared.js';

initAccessibilityControls();

const registrarView = new RegistrarAppView(document.getElementById('view-registrar'), {
  showToast,
});

const params = new URLSearchParams(window.location.search);
const codeParam = params.get('code') || params.get('qr');
if (codeParam) {
  registrarView.setPrefilledCode(codeParam);
  showToast(`Wczytano kod rejestracyjny z ulotki: ${codeParam}`);
}

repo.loadPublicPlaces();
registrarView.onShow();
