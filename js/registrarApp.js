/**
 * Widok 2: Aplikacja Rejestratora (Mobile-first — dla młodzieży i seniorów w terenie)
 * - Aktywacja unikalnym kodem rejestracyjnym (registration_code) z linku w kodzie QR ulotki
 * - Wymiana kodu na tajny token urządzenia (X-Registrar-Token) po stronie FastAPI
 * - Kreator 5-krokowy + wysyłka zdjęć przez niezależny serwis /api/media + kolejka Offline
 */

import {
  OSTROLEKA_CENTER,
  CATEGORIES,
  CATEGORY_MAP,
  ACCESSIBILITY_FEATURES,
  createEmptyFeatures,
  formatFeatureValue,
} from './schema.js';
import { repo } from './repository.js?v=10';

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
    this.prefilledCode = '';
    this.simulateOffline = false;
    this.busy = false;
    this.step = 1;
    this.miniMap = null;
    this.miniMarker = null;
    this.draft = this._createEmptyDraft();
  }

  _createEmptyDraft() {
    return {
      action: 'create',
      targetPlaceId: '',
      lat: OSTROLEKA_CENTER[0],
      lng: OSTROLEKA_CENTER[1],
      name: '',
      address: '',
      category: 'instytucja',
      features: createEmptyFeatures(),
      passageWidthCm: '',
      notes: '',
      photos: [],
    };
  }

  setPrefilledCode(code) {
    this.prefilledCode = (code || '').trim().toUpperCase();
  }

  async onShow() {
    await repo.loadCurrentRegistrar();
    this.render();
  }

  refresh() {
    if (!this.container.classList.contains('hidden') && !this.busy) {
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
    const demoCode = this.prefilledCode || '';

    this.container.innerHTML = `
      <div class="registrar-shell">
        <div class="wizard-card">
          <p class="status-pill status-pending" style="margin:0 0 10px;">📱 Tryb terenowy (mobile-first)</p>
          <h2 class="wizard-title">Aktywacja telefonu Rejestratora</h2>
          <p class="wizard-subtitle">
            Zeskanuj kod QR z ulotki (kod rejestracyjny uzupełni się automatycznie z adresu URL), wpisz swoje imię lub nazwę zespołu i zacznij rejestrować punkty w Ostrołęce.
          </p>

          <form id="qr-activate-form">
            <div class="field">
              <label for="reg-code-input">Unikalny kod rejestracyjny z ulotki *</label>
              <input
                id="reg-code-input"
                class="input"
                required
                value="${escapeHtml(demoCode)}"
                placeholder="np. OST-2026-NOWY1"
                autocomplete="off"
              />
              <span class="field-hint">
                Gotowy kod startowy w bazie: <strong>OST-2026-NOWY1</strong> (nowe kody wygenerujesz w Panelu Koordynatora).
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

            <div class="card" style="background:var(--surface-alt); padding:12px; margin-bottom:14px; font-size:0.84rem;">
              <strong style="display:block; margin-bottom:6px;">ℹ️ Informacja o danych urządzenia (RODO)</strong>
              <p style="margin:0 0 6px;">
                Na potrzeby działania aplikacji, bezpieczeństwa i pomocy technicznej w projekcie
                <strong>„Ostrołęka Dostępna” („Więcej niż możliwe”)</strong> zapisujemy: Twój podpis,
                adres IP, podstawowe dane techniczne urządzenia (system, przeglądarka, rozdzielczość ekranu, obsługa GPS)
                oraz czas ostatniej aktywności.
              </p>
              <p style="margin:0 0 10px; color:var(--text-muted);">
                Dane widzi wyłącznie koordynator projektu; zostaną usunięte po zakończeniu projektu lub na Twoją prośbę.
              </p>
              <label style="display:flex; align-items:flex-start; gap:10px; cursor:pointer; font-weight:600; font-size:0.86rem;">
                <input
                  type="checkbox"
                  id="rodo-consent-checkbox"
                  required
                  style="width:20px; height:20px; margin-top:2px; flex-shrink:0;"
                />
                <span>Zapoznałem(-am) się z powyższą informacją i wyrażam zgodę na zapisanie danych technicznych urządzenia oraz adresu IP na potrzeby projektu „Ostrołęka Dostępna”. *</span>
              </label>
            </div>

            <button type="submit" id="btn-activate-submit" class="btn btn-primary btn-lg">
              ✅ Aktywuj telefon jako Rejestrator
            </button>
          </form>
        </div>
      </div>
    `;

    this.container.querySelector('#qr-activate-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = this.container.querySelector('#btn-activate-submit');
      const code = this.container.querySelector('#reg-code-input').value;
      const name = this.container.querySelector('#volunteer-name-input').value;
      const consentAccepted = this.container.querySelector('#rodo-consent-checkbox').checked;
      if (!consentAccepted) {
        this.showToast('Zaznacz zgodę RODO przed aktywacją urządzenia.');
        return;
      }

      const dpr = Math.round((window.devicePixelRatio || 1) * 10) / 10;
      const clientInfo = {
        screen: `${window.screen?.width || 0}×${window.screen?.height || 0} @${dpr}x`,
        language: navigator.language || '',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
        hasGeolocation: 'geolocation' in navigator,
        isStandalonePwa: Boolean(
          window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone
        ),
      };

      btn.disabled = true;
      btn.textContent = 'Aktywowanie...';
      try {
        const activated = await repo.activateRegistrar(code, name, consentAccepted, clientInfo);
        this.prefilledCode = '';
        this.step = 1;
        this.showToast(`Witaj, ${activated.volunteerName}! Telefon jest aktywny.`);
        this.render();
      } catch (err) {
        this.showToast(err.message);
        btn.disabled = false;
        btn.textContent = '✅ Aktywuj telefon jako Rejestrator';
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
              Kod: <strong>${escapeHtml(device.registrationCode)}</strong> • Zarejestrowane: <strong>${device.submittedCount || 0}</strong> (zatwierdzone: ${device.approvedCount || 0})
            </div>
          </div>
          <div style="display:flex; gap:6px; align-items:center;">
            <button type="button" id="btn-toggle-offline" class="btn btn-sm ${isOffline ? 'btn-danger' : 'btn-ghost'}">
              ${isOffline ? '✈️ Tryb Offline' : '📶 Online'}
            </button>
            <button type="button" id="btn-logout-device" class="btn btn-sm btn-ghost">Wyloguj</button>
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
          : 'Tryb Online włączony — możesz wysyłać punkty do bazy.'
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
      syncBtn.addEventListener('click', async () => {
        syncBtn.disabled = true;
        syncBtn.textContent = 'Wysyłanie...';
        const count = await repo.syncOfflineQueue();
        this.showToast(`Zsynchronizowano ${count} ${count === 1 ? 'punkt' : 'punkty'} do bazy!`);
        this.render();
      });
    }

    const body = this.container.querySelector('#wizard-body');
    if (this.step === 1) this._renderStep1Location(body);
    else if (this.step === 2) this._renderStep2Basic(body);
    else if (this.step === 3) this._renderStep3Features(body);
    else if (this.step === 4) this._renderStep4Photos(body);
    else this._renderStep5Summary(body, isOffline);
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
        Współrzędne: <strong>${this.draft.lat.toFixed(5)}, ${this.draft.lng.toFixed(5)}</strong> (dotknij mapę lub przesuń pinezkę)
      </p>

      <div id="registrar-map" role="application" aria-label="Mapa wyboru lokalizacji punktu"></div>

      <div class="wizard-actions">
        <button type="button" id="step1-next" class="btn btn-primary">Dalej →</button>
      </div>
    `;

    body.querySelectorAll('[data-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.draft.action = btn.dataset.act;
        if (this.draft.action === 'create') this.draft.targetPlaceId = '';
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
            lbl.innerHTML = `Współrzędne GPS: <strong>${this.draft.lat.toFixed(5)}, ${this.draft.lng.toFixed(5)}</strong>`;
          }
          this.showToast('Pobrano lokalizację GPS!');
        },
        () => this.showToast('Brak zgody na GPS — przesuń pinezkę ręcznie na mapie.'),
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
          <span class="field-hint">Podpowiedź: min. 90 cm pozwala swobodnie przejechać wózkiem.</span>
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
      <p class="wizard-subtitle">Dodaj do 3 zdjęć jako dowód weryfikacji. Zdjęcia trafiają do niezależnego serwisu mediów jako niepubliczne do czasu akceptacji RODO.</p>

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
          name: file.name || 'photo.jpg',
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

  _renderStep5Summary(body, isOffline) {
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

    const submitBtn = body.querySelector('#step5-submit');
    submitBtn.addEventListener('click', async () => {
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
      };

      try {
        if (isOffline) {
          repo.enqueueOfflineSubmission({
            action: this.draft.action,
            targetPlaceId: this.draft.action === 'update' ? this.draft.targetPlaceId : null,
            payload,
            localPhotos: this.draft.photos,
          });
          this.showToast('Zapisano w kolejce Offline na telefonie.');
        } else {
          this.busy = true;
          submitBtn.disabled = true;
          submitBtn.textContent = 'Wysyłanie...';
          await repo.submitRegistrarPoint({
            action: this.draft.action,
            targetPlaceId: this.draft.action === 'update' ? this.draft.targetPlaceId : null,
            payload,
            localPhotos: this.draft.photos,
          });
          this.showToast('Wysłano do kolejki Koordynatora! Dziękujemy za Twój wkład.');
        }
        this.draft = this._createEmptyDraft();
        this.step = 1;
      } catch (err) {
        this.showToast(err.message);
      } finally {
        this.busy = false;
        this.render();
      }
    });
  }
}
