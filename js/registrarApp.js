/**
 * Widok 2: Aplikacja Rejestratora (Mobile-first — dla młodzieży i seniorów w terenie)
 * - Aktywacja unikalnym kodem QR z wydrukowanej ulotki + wpisanie imienia/zespołu
 * - Prosty kreator 5-krokowy z dużymi przyciskami dotykowymi
 * - GPS + korekta pinezki na mapie, 8 kategorii, 9 parametrów (8 cech + szerokość w cm)
 * - 0–3 zdjęcia (kompresowane lokalnie) z komunikatem RODO
 * - Tryb Offline (zapis na telefonie + synchronizacja po powrocie zasięgu)
 */

import {
  OSTROLEKA_CENTER,
  CATEGORIES,
  CATEGORY_MAP,
  ACCESSIBILITY_FEATURES,
  createEmptyFeatures,
  formatFeatureValue,
} from './schema.js';
import { repo } from './repository.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function compressImageToDataUrl(file, maxWidth = 720, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Nie udało się odczytać zdjęcia.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Nieprawidłowy format zdjęcia.'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export class RegistrarAppView {
  constructor(container, { showToast }) {
    this.container = container;
    this.showToast = showToast;
    this.prefilledQrCode = '';
    this.simulateOffline = false;
    this.step = 1; // 1..5
    this.miniMap = null;
    this.miniMarker = null;
    this.draft = this._createEmptyDraft();
  }

  _createEmptyDraft() {
    return {
      action: 'create', // 'create' | 'update'
      targetPlaceId: '',
      lat: OSTROLEKA_CENTER[0],
      lng: OSTROLEKA_CENTER[1],
      name: '',
      address: '',
      category: 'instytucja',
      features: createEmptyFeatures(),
      passageWidthCm: '',
      notes: '',
      photos: [], // [{ id, dataUrl, name }]
    };
  }

  setPrefilledQr(code) {
    this.prefilledQrCode = (code || '').trim().toUpperCase();
  }

  onShow() {
    this.render();
  }

  refresh() {
    if (!this.container.classList.contains('hidden')) {
      this.render();
    }
  }

  _destroyMiniMap() {
    if (this.miniMap) {
      this.miniMap.remove();
      this.miniMap = null;
      this.miniMarker = null;
    }
  }

  render() {
    this._destroyMiniMap();
    const device = repo.getCurrentDevice();
    if (!device) {
      this._renderActivationScreen();
      return;
    }
    this._renderWizard(device);
  }

  _renderActivationScreen() {
    const unusedDevices = repo.getQrDevices().filter((d) => d.status === 'unused');
    const demoCode = this.prefilledQrCode || unusedDevices[0]?.code || '';

    this.container.innerHTML = `
      <div class="registrar-shell">
        <div class="wizard-card">
          <p class="status-pill status-pending" style="margin:0 0 10px;">📱 Tryb terenowy (mobile-first)</p>
          <h2 class="wizard-title">Aktywacja telefonu Rejestratora</h2>
          <p class="wizard-subtitle">
            Zeskanuj swój unikalny kod QR z ulotki od koordynatora, wpisz swoje imię lub nazwę zespołu i zacznij rejestrować punkty w Ostrołęce.
          </p>

          <form id="qr-activate-form">
            <div class="field">
              <label for="qr-code-input">Unikalny kod z ulotki QR *</label>
              <input
                id="qr-code-input"
                class="input"
                required
                value="${escapeHtml(demoCode)}"
                placeholder="np. OST-2026-NOWY1"
                autocomplete="off"
              />
              <span class="field-hint">
                ${
                  unusedDevices.length
                    ? `Dostępny wolny kod demo: <strong>${escapeHtml(unusedDevices[0].code)}</strong> (możesz też wygenerować nowy w Panelu Koordynatora).`
                    : 'Brak wolnych kodów QR — wygeneruj nową ulotkę w Panelu Koordynatora.'
                }
              </span>
            </div>

            <div class="field">
              <label for="volunteer-name-input">Twoje imię lub nazwa zespołu *</label>
              <input
                id="volunteer-name-input"
                class="input"
                required
                placeholder="np. Pani Maria i Kuba (Zespół 2)"
              />
              <span class="field-hint">Koordynator zobaczy ten podpis przy Twoim wkładzie w mapę.</span>
            </div>

            <button type="submit" class="btn btn-primary btn-lg">
              ✅ Aktywuj telefon jako Rejestrator
            </button>
          </form>
        </div>
      </div>
    `;

    this.container.querySelector('#qr-activate-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = this.container.querySelector('#qr-code-input').value;
      const name = this.container.querySelector('#volunteer-name-input').value;
      try {
        const activated = repo.activateQrDevice(code, name);
        this.prefilledQrCode = '';
        this.step = 1;
        this.showToast(`Witaj, ${activated.volunteerName}! Telefon jest aktywny.`);
        this.render();
      } catch (err) {
        this.showToast(err.message);
      }
    });
  }

  _renderWizard(device) {
    const offlineQueue = repo.getOfflineQueue();
    const isOffline = this.simulateOffline || !navigator.onLine;

    this.container.innerHTML = `
      <div class="registrar-shell">
        <div class="registrar-banner">
          <div>
            <div style="font-weight:800; font-size:0.96rem;">👤 ${escapeHtml(device.volunteerName)}</div>
            <div class="field-hint">
              Kod: <strong>${escapeHtml(device.code)}</strong> • Zarejestrowane: <strong>${device.submittedCount || 0}</strong> (zatwierdzone: ${device.approvedCount || 0})
            </div>
          </div>
          <div style="display:flex; gap:6px; align-items:center;">
            <button type="button" id="btn-toggle-offline" class="btn btn-sm ${isOffline ? 'btn-danger' : 'btn-ghost'}">
              ${isOffline ? '✈️ Tryb Offline' : '📶 Online'}
            </button>
            <button type="button" id="btn-logout-device" class="btn btn-sm btn-ghost" title="Wyloguj to urządzenie">Wyloguj</button>
          </div>
        </div>

        ${
          offlineQueue.length > 0
            ? `<div class="offline-bar" role="status">
                 <span>📥 W kolejce offline na telefonie: <strong>${offlineQueue.length}</strong> ${offlineQueue.length === 1 ? 'punkt' : 'punkty'}</span>
                 <button type="button" id="btn-sync-offline" class="btn btn-sm btn-primary" ${isOffline ? 'disabled' : ''}>
                   ${isOffline ? 'Włącz Online, aby wysłać' : '🔄 Wyślij kolejkę teraz'}
                 </button>
               </div>`
            : ''
        }

        <div class="wizard-steps" aria-label="Postęp: krok ${this.step} z 5">
          ${[1, 2, 3, 4, 5]
            .map(
              (n) => `<div class="wizard-step-dot ${n < this.step ? 'done' : n === this.step ? 'active' : ''}"></div>`
            )
            .join('')}
        </div>

        <div class="wizard-card" id="wizard-body"></div>
      </div>
    `;

    this.container.querySelector('#btn-toggle-offline').addEventListener('click', () => {
      this.simulateOffline = !this.simulateOffline;
      this.showToast(
        this.simulateOffline
          ? 'Symulacja trybu Offline włączona — punkty zapiszą się lokalnie na telefonie.'
          : 'Tryb Online włączony — możesz wysyłać punkty do koordynatora.'
      );
      this.render();
    });

    this.container.querySelector('#btn-logout-device').addEventListener('click', () => {
      repo.logoutCurrentDevice();
      this.showToast('Wylogowano urządzenie Rejestratora.');
      this.render();
    });

    const syncBtn = this.container.querySelector('#btn-sync-offline');
    if (syncBtn) {
      syncBtn.addEventListener('click', () => {
        const count = repo.syncOfflineQueue();
        this.showToast(`Zsynchronizowano ${count} ${count === 1 ? 'punkt' : 'punkty'} do kolejki Koordynatora!`);
        this.render();
      });
    }

    const body = this.container.querySelector('#wizard-body');
    if (this.step === 1) this._renderStep1Location(body);
    else if (this.step === 2) this._renderStep2Basic(body);
    else if (this.step === 3) this._renderStep3Features(body);
    else if (this.step === 4) this._renderStep4Photos(body);
    else this._renderStep5Summary(body, device, isOffline);
  }

  _renderStep1Location(body) {
    const places = repo.getPlaces();
    body.innerHTML = `
      <h2 class="wizard-title">Krok 1 z 5: Lokalizacja punktu</h2>
      <p class="wizard-subtitle">Wybierz, czy dodajesz nowe miejsce, czy aktualizujesz istniejące. Następnie ustaw pinezkę na mapie.</p>

      <div class="tri-buttons" style="grid-template-columns: 1fr 1fr; margin-bottom:14px;">
        <button type="button" class="tri-btn ${this.draft.action === 'create' ? 'active-na' : ''}" data-act="create">
          ➕ Nowy punkt
        </button>
        <button type="button" class="tri-btn ${this.draft.action === 'update' ? 'active-na' : ''}" data-act="update">
          🔄 Aktualizuj istniejący
        </button>
      </div>

      ${
        this.draft.action === 'update'
          ? `<div class="field">
               <label for="reg-target-place">Wybierz miejsce do aktualizacji</label>
               <select id="reg-target-place" class="select">
                 <option value="">-- wybierz z listy --</option>
                 ${places
                   .map(
                     (p) => `<option value="${p.id}" ${this.draft.targetPlaceId === p.id ? 'selected' : ''}>${escapeHtml(p.name)} (${escapeHtml(p.address)})</option>`
                   )
                   .join('')}
               </select>
             </div>`
          : ''
      }

      <button type="button" id="btn-get-gps" class="btn btn-primary btn-lg" style="margin-bottom:8px;">
        📡 Pobierz moją lokalizację GPS
      </button>
      <p class="field-hint" id="gps-coords-label" style="margin:0 0 6px;">
        Współrzędne: <strong>${this.draft.lat.toFixed(5)}, ${this.draft.lng.toFixed(5)}</strong> (dotknij mapę lub przesuń pinezkę, aby skorygować)
      </p>

      <div id="registrar-map" role="application" aria-label="Mapa wyboru lokalizacji punktu"></div>

      <div class="wizard-actions">
        <button type="button" id="step1-next" class="btn btn-primary">Dalej →</button>
      </div>
    `;

    body.querySelectorAll('[data-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.draft.action = btn.dataset.act;
        if (this.draft.action === 'create') {
          this.draft.targetPlaceId = '';
        }
        this.render();
      });
    });

    const targetSel = body.querySelector('#reg-target-place');
    if (targetSel) {
      targetSel.addEventListener('change', (e) => {
        const place = repo.getPlaceById(e.target.value);
        this.draft.targetPlaceId = e.target.value;
        if (place) {
          this.draft.name = place.name;
          this.draft.address = place.address;
          this.draft.category = place.category;
          this.draft.lat = place.lat;
          this.draft.lng = place.lng;
          this.draft.features = { ...place.features };
          this.draft.passageWidthCm = place.measurements?.passageWidthCm || '';
          this.draft.notes = place.notes || '';
          this.showToast(`Wczytano obecne dane dla: ${place.name}`);
          this.render();
        }
      });
    }

    body.querySelector('#btn-get-gps').addEventListener('click', () => {
      if (!navigator.geolocation) {
        this.showToast('Przeglądarka nie obsługuje GPS — ustaw pinezkę ręcznie na mapie.');
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          this.draft.lat = Number(pos.coords.latitude.toFixed(5));
          this.draft.lng = Number(pos.coords.longitude.toFixed(5));
          if (this.miniMap && this.miniMarker) {
            this.miniMap.setView([this.draft.lat, this.draft.lng], 16);
            this.miniMarker.setLatLng([this.draft.lat, this.draft.lng]);
          }
          const lbl = body.querySelector('#gps-coords-label');
          if (lbl) {
            lbl.innerHTML = `Współrzędne GPS: <strong>${this.draft.lat.toFixed(5)}, ${this.draft.lng.toFixed(5)}</strong> (możesz skorygować pinezkę)`;
          }
          this.showToast('Pobrano lokalizację GPS!');
        },
        () => {
          this.showToast('Brak zgody na GPS — użyto centrum Ostrołęki. Przesuń pinezkę ręcznie.');
        },
        { enableHighAccuracy: true, timeout: 6000 }
      );
    });

    this._initMiniMap(body);

    body.querySelector('#step1-next').addEventListener('click', () => {
      if (this.draft.action === 'update' && !this.draft.targetPlaceId) {
        this.showToast('Wybierz miejsce do aktualizacji albo przełącz na „Nowy punkt”.');
        return;
      }
      this.step = 2;
      this.render();
    });
  }

  _initMiniMap(body) {
    if (typeof window.L === 'undefined') return;
    const el = body.querySelector('#registrar-map');
    if (!el) return;

    this.miniMap = window.L.map(el, {
      center: [this.draft.lat, this.draft.lng],
      zoom: 15,
    });

    window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OSM',
    }).addTo(this.miniMap);

    this.miniMarker = window.L.marker([this.draft.lat, this.draft.lng], { draggable: true }).addTo(this.miniMap);

    const updateCoords = (latlng) => {
      this.draft.lat = Number(latlng.lat.toFixed(5));
      this.draft.lng = Number(latlng.lng.toFixed(5));
      const lbl = body.querySelector('#gps-coords-label');
      if (lbl) {
        lbl.innerHTML = `Współrzędne: <strong>${this.draft.lat.toFixed(5)}, ${this.draft.lng.toFixed(5)}</strong>`;
      }
    };

    this.miniMarker.on('dragend', () => updateCoords(this.miniMarker.getLatLng()));
    this.miniMap.on('click', (e) => {
      this.miniMarker.setLatLng(e.latlng);
      updateCoords(e.latlng);
    });

    setTimeout(() => this.miniMap && this.miniMap.invalidateSize(), 100);
  }

  _renderStep2Basic(body) {
    body.innerHTML = `
      <h2 class="wizard-title">Krok 2 z 5: Podstawowe dane</h2>
      <p class="wizard-subtitle">Podaj nazwę, adres i wybierz typ punktu z zamkniętej listy.</p>

      <div class="field">
        <label for="reg-name">Nazwa miejsca *</label>
        <input id="reg-name" class="input" value="${escapeHtml(this.draft.name)}" placeholder="np. Przychodnia nr 1 / Kawiarnia..." />
      </div>

      <div class="field">
        <label for="reg-address">Adres (ulica i numer) *</label>
        <input id="reg-address" class="input" value="${escapeHtml(this.draft.address)}" placeholder="np. ul. Kościuszki 15, Ostrołęka" />
      </div>

      <div class="field">
        <label>Typ punktu (wybierz 1 z 8) *</label>
        <div class="category-grid">
          ${CATEGORIES.map(
            (c) => `
              <button type="button" class="category-tile ${this.draft.category === c.id ? 'selected' : ''}" data-cat="${c.id}">
                <span style="font-size:1.35rem;" aria-hidden="true">${c.icon}</span>
                <span>${c.label}</span>
              </button>`
          ).join('')}
        </div>
      </div>

      <div class="wizard-actions">
        <button type="button" id="step2-prev" class="btn btn-ghost">← Wstecz</button>
        <button type="button" id="step2-next" class="btn btn-primary">Dalej →</button>
      </div>
    `;

    body.querySelectorAll('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.draft.category = btn.dataset.cat;
        body.querySelectorAll('[data-cat]').forEach((b) => b.classList.toggle('selected', b === btn));
      });
    });

    const saveInputs = () => {
      this.draft.name = body.querySelector('#reg-name').value.trim();
      this.draft.address = body.querySelector('#reg-address').value.trim();
    };

    body.querySelector('#step2-prev').addEventListener('click', () => {
      saveInputs();
      this.step = 1;
      this.render();
    });

    body.querySelector('#step2-next').addEventListener('click', () => {
      saveInputs();
      if (!this.draft.name || !this.draft.address) {
        this.showToast('Wpisz nazwę miejsca oraz adres.');
        return;
      }
      this.step = 3;
      this.render();
    });
  }

  _renderStep3Features(body) {
    body.innerHTML = `
      <h2 class="wizard-title">Krok 3 z 5: Parametry dostępności</h2>
      <p class="wizard-subtitle">Zaznacz duże przyciski Tak / Nie / Nie dotyczy dla 8 cech oraz wpisz opcjonalnie szerokość przejścia.</p>

      ${ACCESSIBILITY_FEATURES.map((f) => {
        const val = this.draft.features[f.id] || 'na';
        return `
          <div class="tri-row">
            <span class="tri-label">${f.icon} ${f.label}</span>
            <div class="tri-buttons" role="group" aria-label="${f.label}">
              <button type="button" class="tri-btn ${val === 'yes' ? 'active-yes' : ''}" data-fid="${f.id}" data-val="yes">Tak</button>
              <button type="button" class="tri-btn ${val === 'no' ? 'active-no' : ''}" data-fid="${f.id}" data-val="no">Nie</button>
              <button type="button" class="tri-btn ${val === 'na' ? 'active-na' : ''}" data-fid="${f.id}" data-val="na">Nie dot.</button>
            </div>
          </div>
        `;
      }).join('')}

      <div class="tri-row">
        <div class="field" style="margin-bottom:0;">
          <label for="reg-width">📏 Szerokość przejścia w cm (opcjonalnie)</label>
          <input id="reg-width" type="number" min="40" max="400" inputmode="numeric" class="input" value="${escapeHtml(this.draft.passageWidthCm)}" placeholder="np. 95" />
          <span class="field-hint">Podpowiedź: min. 90 cm pozwala swobodnie przejechać wózkiem. Zostaw puste, jeśli nie masz miarki.</span>
        </div>
      </div>

      <div class="wizard-actions">
        <button type="button" id="step3-prev" class="btn btn-ghost">← Wstecz</button>
        <button type="button" id="step3-next" class="btn btn-primary">Dalej →</button>
      </div>
    `;

    body.querySelectorAll('[data-fid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fid = btn.dataset.fid;
        const val = btn.dataset.val;
        this.draft.features[fid] = val;
        const row = btn.closest('.tri-buttons');
        row.querySelectorAll('.tri-btn').forEach((b) => {
          b.className = 'tri-btn';
          if (b.dataset.val === val) {
            b.classList.add(val === 'yes' ? 'active-yes' : val === 'no' ? 'active-no' : 'active-na');
          }
        });
      });
    });

    const saveWidth = () => {
      const raw = body.querySelector('#reg-width').value.trim();
      this.draft.passageWidthCm = raw ? Number(raw) : '';
    };

    body.querySelector('#step3-prev').addEventListener('click', () => {
      saveWidth();
      this.step = 2;
      this.render();
    });

    body.querySelector('#step3-next').addEventListener('click', () => {
      saveWidth();
      this.step = 4;
      this.render();
    });
  }

  _renderStep4Photos(body) {
    body.innerHTML = `
      <h2 class="wizard-title">Krok 4 z 5: Zdjęcia i uwagi</h2>
      <p class="wizard-subtitle">Dodaj do 3 zdjęć jako dowód weryfikacji (wejście, podjazd, bariera). Zdjęcia zobaczy najpierw koordynator pod kątem RODO.</p>

      <div class="offline-bar" style="margin-bottom:14px;">
        <span>🛡️ <strong>Wskazówka RODO:</strong> fotografuj wejścia, schody i podjazdy — unikaj twarzy przechodniów i tablic rejestracyjnych.</span>
      </div>

      <div class="field">
        <label for="reg-photo-input" class="btn btn-primary btn-lg" style="cursor:pointer;">
          📷 Zrób lub wybierz zdjęcie (${this.draft.photos.length}/3)
        </label>
        <input
          id="reg-photo-input"
          type="file"
          accept="image/*"
          capture="environment"
          class="sr-only"
          ${this.draft.photos.length >= 3 ? 'disabled' : ''}
        />
      </div>

      ${
        this.draft.photos.length
          ? `<div class="photo-grid">
               ${this.draft.photos
                 .map(
                   (ph) => `
                     <div class="photo-thumb">
                       <img src="${ph.dataUrl}" alt="Podgląd zdjęcia terenowego" />
                       <button type="button" class="photo-remove" data-remove-photo="${ph.id}" aria-label="Usuń zdjęcie">✕</button>
                     </div>`
                 )
                 .join('')}
             </div>`
          : ''
      }

      <div class="field" style="margin-top:14px;">
        <label for="reg-notes">Krótka notatka z terenu (opcjonalnie)</label>
        <textarea id="reg-notes" class="textarea" placeholder="np. Wejście boczne ma dzwonek przywoławczy, brak progów...">${escapeHtml(this.draft.notes)}</textarea>
      </div>

      <div class="wizard-actions">
        <button type="button" id="step4-prev" class="btn btn-ghost">← Wstecz</button>
        <button type="button" id="step4-next" class="btn btn-primary">Podsumowanie →</button>
      </div>
    `;

    const fileInput = body.querySelector('#reg-photo-input');
    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (this.draft.photos.length >= 3) {
        this.showToast('Możesz dodać maksymalnie 3 zdjęcia.');
        return;
      }
      try {
        const dataUrl = await compressImageToDataUrl(file);
        this.draft.photos.push({
          id: `ph-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          dataUrl,
          name: file.name,
        });
        this.render();
      } catch (err) {
        this.showToast(err.message);
      }
    });

    body.querySelectorAll('[data-remove-photo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.draft.photos = this.draft.photos.filter((p) => p.id !== btn.dataset.removePhoto);
        this.render();
      });
    });

    const saveNotes = () => {
      this.draft.notes = body.querySelector('#reg-notes').value.trim();
    };

    body.querySelector('#step4-prev').addEventListener('click', () => {
      saveNotes();
      this.step = 3;
      this.render();
    });

    body.querySelector('#step4-next').addEventListener('click', () => {
      saveNotes();
      this.step = 5;
      this.render();
    });
  }

  _renderStep5Summary(body, device, isOffline) {
    const cat = CATEGORY_MAP[this.draft.category] || CATEGORIES[0];
    body.innerHTML = `
      <h2 class="wizard-title">Krok 5 z 5: Podsumowanie i wysyłka</h2>
      <p class="wizard-subtitle">Sprawdź zebrane informacje przed wysłaniem do Koordynatora.</p>

      <div class="card" style="background:var(--surface-alt); margin-bottom:12px;">
        <div style="display:flex; justify-content:space-between; gap:8px; align-items:center;">
          <strong>${escapeHtml(this.draft.name)}</strong>
          <span class="category-tag" style="background:${cat.color}">${cat.icon} ${cat.label}</span>
        </div>
        <p class="field-hint" style="margin:4px 0;">${escapeHtml(this.draft.address)}</p>
        <p class="field-hint" style="margin:4px 0;">
          Tryb: <strong>${this.draft.action === 'update' ? 'Aktualizacja istniejącego punktu' : 'Nowy punkt'}</strong> • GPS: ${this.draft.lat.toFixed(5)}, ${this.draft.lng.toFixed(5)}
        </p>
        <p class="field-hint" style="margin:4px 0;">
          Szerokość przejścia: <strong>${this.draft.passageWidthCm ? `${this.draft.passageWidthCm} cm` : 'Nie podano'}</strong> • Zdjęcia: <strong>${this.draft.photos.length}</strong>
        </p>
        <div class="feature-mini-list" style="margin-top:8px;">
          ${ACCESSIBILITY_FEATURES.map(
            (f) => `<span class="feature-mini ${this.draft.features[f.id] === 'yes' ? 'yes' : ''}">${f.icon} ${f.shortLabel}: ${formatFeatureValue(this.draft.features[f.id])}</span>`
          ).join('')}
        </div>
        ${this.draft.notes ? `<p style="margin:8px 0 0; font-size:0.86rem;"><em>„${escapeHtml(this.draft.notes)}”</em></p>` : ''}
      </div>

      <div class="wizard-actions">
        <button type="button" id="step5-prev" class="btn btn-ghost">← Popraw</button>
        <button type="button" id="step5-submit" class="btn btn-success">
          ${isOffline ? '📥 Zapisz w kolejce Offline' : '✅ Wyślij do Koordynatora'}
        </button>
      </div>
    `;

    body.querySelector('#step5-prev').addEventListener('click', () => {
      this.step = 4;
      this.render();
    });

    body.querySelector('#step5-submit').addEventListener('click', () => {
      const payload = {
        name: this.draft.name,
        address: this.draft.address,
        category: this.draft.category,
        lat: this.draft.lat,
        lng: this.draft.lng,
        features: { ...this.draft.features },
        measurements: {
          passageWidthCm: this.draft.passageWidthCm ? Number(this.draft.passageWidthCm) : null,
        },
        notes: this.draft.notes,
        photos: this.draft.photos.map((ph) => ({ ...ph, approvedPublic: false })),
      };

      const item = {
        source: 'registrar',
        action: this.draft.action,
        targetPlaceId: this.draft.action === 'update' ? this.draft.targetPlaceId : null,
        registrarDeviceId: device.id,
        authorName: device.volunteerName,
        payload,
      };

      try {
        if (isOffline) {
          repo.enqueueOfflineSubmission(item);
          this.showToast('Zapisano w kolejce Offline na telefonie. Wyślesz po powrocie zasięgu!');
        } else {
          repo.submitPoint(item);
          this.showToast('Wysłano do kolejki Koordynatora! Dziękujemy za Twój wkład.');
        }
        this.draft = this._createEmptyDraft();
        this.step = 1;
        this.render();
      } catch (err) {
        this.showToast(err.message);
      }
    });
  }
}
