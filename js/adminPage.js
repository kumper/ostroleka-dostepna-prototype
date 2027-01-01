/**
 * Entrypoint dedykowanego Panelu Administratora / Koordynatora (admin.html).
 * Chroniony logowaniem Google (Firebase Auth).
 */

import { repo } from './repository.js?v=10';
import { onCoordinatorAuthChange } from './firebaseAuth.js';
import { CoordinatorPanelView } from './coordinatorPanel.js?v=10';
import { buildRegistrationUrl } from './qr.js';
import { initAccessibilityControls, showToast } from './shared.js';

initAccessibilityControls();

const coordinatorView = new CoordinatorPanelView(document.getElementById('view-coordinator'), {
  showToast,
  onSimulateScan: (code) => {
    window.open(buildRegistrationUrl(code), '_blank', 'noopener,noreferrer');
  },
});

repo.subscribe(() => coordinatorView.refresh());

onCoordinatorAuthChange(async (user) => {
  if (user) {
    await repo.loadCoordinatorData();
  } else {
    repo.clearCoordinatorState();
  }
  coordinatorView.refresh();
});

repo.loadPublicPlaces();
coordinatorView.onShow();
