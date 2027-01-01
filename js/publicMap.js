/**
 * Widok 1: Publiczna mapa „Ostrołęka Dostępna”
 * - Responsywny układ: Desktop (panel boczny + mapa) / Telefon (przełącznik Mapa ↔ Lista WCAG)
 * - Filtry kategorii (8 typów) oraz parametrów dostępności (9 pól)
 * - Karta szczegółów punktu + prosty formularz „Zgłoszenie społeczności”
 */

import {
  OSTROLEKA_CENTER,
  DEFAULT_ZOOM,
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

export class PublicMapView {
  constructor(container, { openModal, closeModal, showToast }) {
    this.container = container;
    this.openModal = openModal;
    this.closeModal = closeModal;
    this.showToast = showToast;

    this.map = null;
    this.markersLayer = null;
    this.mobileTab = 'map'; // 'map' | 'list'
    this.selectedPlaceId = null;
    this.filters = {
      query: '',
      category: 'all',
      features: new Set(),
      widePassage: false,
    };

    this._renderShell();
  }

  _renderShell() {
    this.container.innerHTML = `
      <div class="public-layout">
        <div class="public-mobile-tabs" role="tablist" aria-label="Przełącznik widoku mapa lub lista">
          <button type="button" class="floating-tab-btn active" data-mobile-tab="map" role="tab" aria-selected="true">
            🗺️ Mapa
          </button>
          <button type="button" class="floating-tab-btn" data-mobile-tab="list" role="tab" aria-selected="false">
            📋 Lista i filtry
          </button>
        </div>

        <aside class="public-sidebar" id="public-sidebar" aria-label="Filtry i lista dostępnych miejsc">
          <div class="field" style="margin-bottom: 0; padding-right: 76px;">
            <label for="public-search" class="sr-only">Szukaj miejsca lub ulicy w Ostrołęce</label>
            <input
              id="public-search"
              type="search"
              class="input"
              placeholder="Szukaj miejsca lub ulicy w Ostrołęce..."
            />
          </div>

          <div>
            <p class="filter-section-title">Typ punktu</p>
            <div class="chip-row" id="category-chips" role="group" aria-label="Filtruj po typie punktu"></div>
          </div>

          <div>
            <p class="filter-section-title">Udogodnienia</p>
            <div class="chip-row" id="feature-chips" role="group" aria-label="Filtruj po udogodnieniach"></div>
          </div>

          <div class="results-bar">
            <span id="results-count" aria-live="polite">Ładowanie...</span>
            <button type="button" id="btn-reset-filters" class="btn btn-sm btn-ghost hidden">Wyczyść filtry</button>
          </div>

          <div id="places-list" class="places-list" aria-label="Lista miejsc spełniających kryteria"></div>

          <div class="public-cta-box">
            <strong>Znasz miejsce lub barierę w Ostrołęce?</strong>
            <span class="field-hint">Zgłoszenia społeczności trafiają do weryfikacji przez koordynatora projektu.</span>
            <button type="button" id="btn-community-report" class="btn btn-primary">
              + Zgłoś nowe miejsce lub barierę
            </button>
          </div>
        </aside>

        <div class="public-map-wrap" id="public-map-wrap">
          <div id="public-map" role="application" aria-label="Interaktywna mapa dostępności Ostrołęki"></div>
        </div>
      </div>
    `;

    this._bindEvents();
    this._renderFilterChips();
    this._applyMobileTab();
  }

  _bindEvents() {
    this.container.querySelectorAll('[data-mobile-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.mobileTab = btn.dataset.mobileTab;
        this._applyMobileTab();
      });
    });

    const searchInput = this.container.querySelector('#public-search');
    searchInput.addEventListener('input', (e) => {
      this.filters.query = e.target.value.trim().toLowerCase();
      this.refresh();
    });

    this.container.querySelector('#btn-reset-filters').addEventListener('click', () => {
      this.filters.query = '';
      this.filters.category = 'all';
      this.filters.features.clear();
      this.filters.widePassage = false;
      searchInput.value = '';
      this._renderFilterChips();
      this.refresh();
    });

    this.container.querySelector('#btn-community-report').addEventListener('click', () => {
      this._openCommunityModal(null);
    });
  }

  _applyMobileTab() {
    const isDesktop = window.matchMedia('(min-width: 960px)').matches;
    const sidebar = this.container.querySelector('#public-sidebar');
    const mapWrap = this.container.querySelector('#public-map-wrap');

    this.container.querySelectorAll('[data-mobile-tab]').forEach((btn) => {
      const active = btn.dataset.mobileTab === this.mobileTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    if (isDesktop) {
      sidebar.classList.remove('hidden');
      mapWrap.classList.remove('hidden');
    } else {
      sidebar.classList.toggle('hidden', this.mobileTab !== 'list');
      mapWrap.classList.toggle('hidden', this.mobileTab !== 'map');
    }

    if (this.map && (!mapWrap.classList.contains('hidden'))) {
      setTimeout(() => this.map.invalidateSize(), 60);
    }
  }

  _renderFilterChips() {
    const catWrap = this.container.querySelector('#category-chips');
    catWrap.innerHTML = [
      `<button type="button" class="chip ${this.filters.category === 'all' ? 'active' : ''}" data-cat="all">Wszystkie</button>`,
      ...CATEGORIES.map(
        (c) => `<button type="button" class="chip ${this.filters.category === c.id ? 'active' : ''}" data-cat="${c.id}">${c.icon} ${c.label}</button>`
      ),
    ].join('');

    catWrap.querySelectorAll('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.filters.category = btn.dataset.cat;
        this._renderFilterChips();
        this.refresh();
      });
    });

    const featWrap = this.container.querySelector('#feature-chips');
    featWrap.innerHTML = [
      ...ACCESSIBILITY_FEATURES.map(
        (f) => `<button type="button" class="chip ${this.filters.features.has(f.id) ? 'active' : ''}" data-feat="${f.id}">${f.icon} ${f.shortLabel}</button>`
      ),
      `<button type="button" class="chip ${this.filters.widePassage ? 'active' : ''}" data-wide="1">📏 Przejście ≥ 90 cm</button>`,
    ].join('');

    featWrap.querySelectorAll('[data-feat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.feat;
        if (this.filters.features.has(id)) this.filters.features.delete(id);
        else this.filters.features.add(id);
        this._renderFilterChips();
        this.refresh();
      });
    });

    featWrap.querySelector('[data-wide]').addEventListener('click', () => {
      this.filters.widePassage = !this.filters.widePassage;
      this._renderFilterChips();
      this.refresh();
    });
  }

  initMapIfNeeded() {
    if (this.map || typeof window.L === 'undefined') return;
    const mapEl = this.container.querySelector('#public-map');
    if (!mapEl) return;

    this.map = window.L.map(mapEl, {
      center: OSTROLEKA_CENTER,
      zoom: DEFAULT_ZOOM,
    });

    window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(this.map);

    this.markersLayer = window.L.layerGroup().addTo(this.map);
    window.addEventListener('resize', () => this._applyMobileTab());
  }

  onShow() {
    this._applyMobileTab();
    this.initMapIfNeeded();
    this.refresh();
    if (this.map) {
      requestAnimationFrame(() => this.map && this.map.invalidateSize());
      setTimeout(() => this.map && this.map.invalidateSize(), 250);
    }
  }

  _getFilteredPlaces() {
    return repo.getPlaces().filter((p) => {
      if (this.filters.category !== 'all' && p.category !== this.filters.category) {
        return false;
      }
      if (this.filters.query) {
        const hay = `${p.name} ${p.address} ${p.notes || ''}`.toLowerCase();
        if (!hay.includes(this.filters.query)) return false;
      }
      for (const fId of this.filters.features) {
        if (p.features?.[fId] !== 'yes') return false;
      }
      if (this.filters.widePassage) {
        const w = Number(p.measurements?.passageWidthCm);
        if (!w || w < 90) return false;
      }
      return true;
    });
  }

  refresh() {
    const places = this._getFilteredPlaces();
    const total = repo.getPlaces().length;
    const hasFilter =
      this.filters.category !== 'all' ||
      Boolean(this.filters.query) ||
      this.filters.features.size > 0 ||
      this.filters.widePassage;

    const countEl = this.container.querySelector('#results-count');
    countEl.textContent = `Wyświetlono ${places.length} z ${total} miejsc`;
    this.container.querySelector('#btn-reset-filters').classList.toggle('hidden', !hasFilter);

    this._renderList(places);
    this._renderMarkers(places);
  }

  _renderList(places) {
    const listEl = this.container.querySelector('#places-list');
    if (!places.length) {
      listEl.innerHTML = `<div class="card"><p style="margin:0;">Brak miejsc spełniających wybrane filtry.</p></div>`;
      return;
    }

    listEl.innerHTML = places
      .map((p) => {
        const cat = CATEGORY_MAP[p.category] || CATEGORIES[0];
        const statusLabel = p.status === 'verified' ? '✓ Zweryfikowane' : '👥 Zgłoszenie społeczności';
        const statusClass = p.status === 'verified' ? 'status-verified' : 'status-community';
        const yesFeatures = ACCESSIBILITY_FEATURES.filter((f) => p.features?.[f.id] === 'yes').slice(0, 4);
        const widthTag = p.measurements?.passageWidthCm
          ? `<span class="feature-mini yes">📏 ${escapeHtml(p.measurements.passageWidthCm)} cm</span>`
          : '';

        return `
          <article class="place-card ${this.selectedPlaceId === p.id ? 'selected' : ''}" tabindex="0" role="button" data-place-id="${p.id}" aria-label="${escapeHtml(p.name)}, ${escapeHtml(cat.label)}, ${escapeHtml(p.address)}">
            <div class="place-card-top">
              <h2 class="place-card-title">${escapeHtml(p.name)}</h2>
              <span class="category-tag" style="background:${cat.color}">${cat.icon} ${cat.label}</span>
            </div>
            <p class="place-card-address">${escapeHtml(p.address)}</p>
            <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
              <span class="status-pill ${statusClass}">${statusLabel}</span>
              <span class="field-hint">Weryfikacja: ${escapeHtml(p.verifiedAt || '—')}</span>
            </div>
            <div class="feature-mini-list">
              ${yesFeatures.map((f) => `<span class="feature-mini yes">${f.icon} ${f.shortLabel}</span>`).join('')}
              ${widthTag}
            </div>
          </article>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-place-id]').forEach((card) => {
      const open = () => {
        const place = repo.getPlaceById(card.dataset.placeId);
        if (!place) return;
        this.selectedPlaceId = place.id;
        if (this.map) {
          this.map.setView([place.lat, place.lng], 16, { animate: true });
        }
        this._openDetailModal(place);
      };
      card.addEventListener('click', open);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      });
    });
  }

  _renderMarkers(places) {
    if (!this.map || !this.markersLayer || typeof window.L === 'undefined') return;
    this.markersLayer.clearLayers();

    for (const p of places) {
      const cat = CATEGORY_MAP[p.category] || CATEGORIES[0];
      const icon = window.L.divIcon({
        className: 'leaflet-div-icon-clean',
        html: `<div class="custom-marker" style="background:${cat.color}" title="${escapeHtml(p.name)}"><span>${cat.icon}</span></div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 34],
        popupAnchor: [0, -34],
      });

      const marker = window.L.marker([p.lat, p.lng], { icon }).addTo(this.markersLayer);
      marker.on('click', () => {
        this.selectedPlaceId = p.id;
        this._openDetailModal(p);
      });
      marker.bindTooltip(`${p.name} (${cat.label})`, { direction: 'top', offset: [0, -28] });
    }
  }

  _openDetailModal(place) {
    const cat = CATEGORY_MAP[place.category] || CATEGORIES[0];
    const statusLabel = place.status === 'verified' ? '✓ Zweryfikowane' : '👥 Zgłoszenie społeczności';
    const statusClass = place.status === 'verified' ? 'status-verified' : 'status-community';
    const widthText = place.measurements?.passageWidthCm
      ? `${place.measurements.passageWidthCm} cm ${place.measurements.passageWidthCm >= 90 ? '(wygodne dla wózka)' : '(wąskie przejście)'}`
      : 'Nie zmierzono';

    const photoIds = place.photoIds || [];

    const html = `
      <div class="modal-header">
        <div>
          <span class="category-tag" style="background:${cat.color}; margin-bottom:6px;">${cat.icon} ${cat.label}</span>
          <h2 id="modal-title" style="margin:6px 0 4px; font-size:1.2rem;">${escapeHtml(place.name)}</h2>
          <p class="field-hint" style="margin:0;">${escapeHtml(place.address)}</p>
        </div>
        <button type="button" class="modal-close" id="modal-close-btn" aria-label="Zamknij okno">✕</button>
      </div>

      <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:12px;">
        <span class="status-pill ${statusClass}">${statusLabel}</span>
        <span class="field-hint">Data weryfikacji: <strong>${escapeHtml(place.verifiedAt || '—')}</strong></span>
        ${place.registrarName ? `<span class="field-hint">• ${escapeHtml(place.registrarName)}</span>` : ''}
      </div>

      ${place.notes ? `<p style="margin:0 0 12px;">${escapeHtml(place.notes)}</p>` : ''}

      <div class="detail-item" style="margin-bottom:10px;">
        <span>📏 <strong>Szerokość przejścia</strong></span>
        <strong>${escapeHtml(widthText)}</strong>
      </div>

      <h3 style="margin:12px 0 6px; font-size:0.95rem;">Parametry dostępności</h3>
      <div class="detail-grid">
        ${ACCESSIBILITY_FEATURES.map((f) => {
          const val = place.features?.[f.id] || 'na';
          const badge =
            val === 'yes'
              ? '<span class="status-pill status-verified">Tak</span>'
              : val === 'no'
                ? '<span class="status-pill status-revoked">Nie</span>'
                : '<span class="field-hint">Nie dotyczy</span>';
          return `<div class="detail-item"><span>${f.icon} ${f.label}</span>${badge}</div>`;
        }).join('')}
      </div>

      ${
        photoIds.length
          ? `<h3 style="margin:14px 0 6px; font-size:0.95rem;">Zdjęcia miejsca (zweryfikowane RODO)</h3>
             <div class="photo-grid">${photoIds
               .map((pid) => `<div class="photo-thumb"><img src="${repo.getPublicMediaUrl(pid)}" alt="Zdjęcie: ${escapeHtml(place.name)}" loading="lazy" /></div>`)
               .join('')}</div>`
          : ''
      }

      <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:16px;">
        <button type="button" class="btn btn-primary" id="btn-suggest-update">✏️ Zgłoś aktualizację informacji</button>
        <button type="button" class="btn btn-ghost" id="btn-close-footer">Zamknij</button>
      </div>
    `;

    const card = this.openModal(html);
    card.querySelector('#modal-close-btn').addEventListener('click', this.closeModal);
    card.querySelector('#btn-close-footer').addEventListener('click', this.closeModal);
    card.querySelector('#btn-suggest-update').addEventListener('click', () => {
      this._openCommunityModal(place);
    });
  }

  _openCommunityModal(existingPlace) {
    const isUpdate = Boolean(existingPlace);
    const initFeatures = existingPlace ? { ...existingPlace.features } : createEmptyFeatures();

    const html = `
      <div class="modal-header">
        <div>
          <h2 id="modal-title" style="margin:0; font-size:1.15rem;">
            ${isUpdate ? 'Zgłoś aktualizację punktu' : 'Zgłoś nowe miejsce lub barierę'}
          </h2>
          <p class="field-hint" style="margin:4px 0 0;">Zgłoszenie trafi do kolejki Koordynatora projektu „Ostrołęka Dostępna”.</p>
        </div>
        <button type="button" class="modal-close" id="modal-close-btn" aria-label="Zamknij formularz">✕</button>
      </div>

      <form id="community-form">
        <div class="field">
          <label for="comm-name">Nazwa miejsca *</label>
          <input id="comm-name" class="input" required value="${escapeHtml(existingPlace?.name || '')}" placeholder="np. Przychodnia / Kawiarnia / Przejście przy ul. ..." />
        </div>
        <div class="field">
          <label for="comm-address">Adres w Ostrołęce *</label>
          <input id="comm-address" class="input" required value="${escapeHtml(existingPlace?.address || '')}" placeholder="np. ul. Generała Gorbatowa 10, Ostrołęka" />
        </div>
        <div class="field">
          <label for="comm-cat">Typ punktu *</label>
          <select id="comm-cat" class="select">
            ${CATEGORIES.map(
              (c) => `<option value="${c.id}" ${existingPlace?.category === c.id ? 'selected' : ''}>${c.icon} ${c.label}</option>`
            ).join('')}
          </select>
        </div>
        <div class="field">
          <label for="comm-width">Szerokość przejścia w cm (opcjonalnie)</label>
          <input id="comm-width" type="number" min="40" max="400" class="input" value="${escapeHtml(existingPlace?.measurements?.passageWidthCm || '')}" placeholder="np. 95" />
        </div>
        <div class="field">
          <label>Zaznacz znane udogodnienia (Tak)</label>
          <div class="chip-row" style="margin-top:4px;">
            ${ACCESSIBILITY_FEATURES.map(
              (f) => `
                <label class="chip" style="cursor:pointer;">
                  <input type="checkbox" name="feat-${f.id}" ${initFeatures[f.id] === 'yes' ? 'checked' : ''} />
                  ${f.icon} ${f.shortLabel}
                </label>`
            ).join('')}
          </div>
        </div>
        <div class="field">
          <label for="comm-notes">Krótki opis / zauważone bariery</label>
          <textarea id="comm-notes" class="textarea" placeholder="Opisz wejście, schody, podjazd lub inne ważne uwagi...">${escapeHtml(existingPlace?.notes || '')}</textarea>
        </div>
        <div class="field">
          <label for="comm-author">Twoje imię / podpis (opcjonalnie)</label>
          <input id="comm-author" class="input" placeholder="np. Anna K. (mieszkaniec)" />
        </div>

        <div style="display:flex; gap:8px; margin-top:14px;">
          <button type="submit" class="btn btn-primary" style="flex:1;">Wyślij zgłoszenie do weryfikacji</button>
          <button type="button" class="btn btn-ghost" id="comm-cancel">Anuluj</button>
        </div>
      </form>
    `;

    const card = this.openModal(html);
    card.querySelector('#modal-close-btn').addEventListener('click', this.closeModal);
    card.querySelector('#comm-cancel').addEventListener('click', this.closeModal);

    card.querySelector('#community-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = card.querySelector('button[type="submit"]');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Wysyłanie...';

      const features = createEmptyFeatures();
      for (const f of ACCESSIBILITY_FEATURES) {
        const checked = card.querySelector(`[name="feat-${f.id}"]`).checked;
        features[f.id] = checked ? 'yes' : (existingPlace?.features?.[f.id] || 'na');
      }
      const widthRaw = card.querySelector('#comm-width').value.trim();
      const lat = existingPlace ? existingPlace.lat : OSTROLEKA_CENTER[0] + (Math.random() - 0.5) * 0.008;
      const lng = existingPlace ? existingPlace.lng : OSTROLEKA_CENTER[1] + (Math.random() - 0.5) * 0.012;

      try {
        await repo.submitCommunityPoint({
          action: isUpdate ? 'update' : 'create',
          targetPlaceId: existingPlace?.id || null,
          authorName: card.querySelector('#comm-author').value.trim() || 'Mieszkaniec Ostrołęki',
          payload: {
            name: card.querySelector('#comm-name').value.trim(),
            address: card.querySelector('#comm-address').value.trim(),
            category: card.querySelector('#comm-cat').value,
            lat: Number(lat.toFixed(5)),
            lng: Number(lng.toFixed(5)),
            features,
            measurements: {
              passageWidthCm: widthRaw ? Number(widthRaw) : null,
            },
            notes: card.querySelector('#comm-notes').value.trim(),
          },
        });
        this.closeModal();
        this.showToast('Dziękujemy! Zgłoszenie trafiło do kolejki Koordynatora.');
      } catch (err) {
        this.showToast(err.message);
        submitBtn.disabled = false;
        submitBtn.textContent = 'Wyślij zgłoszenie do weryfikacji';
      }
    });
  }
}
