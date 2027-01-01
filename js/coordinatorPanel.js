/**
 * Widok 3: Panel Koordynatora
 * - KPI: aktywne urządzenia Rejestratorów, punkty na mapie, oczekujące zgłoszenia, łącznie kodów QR
 * - Zakładka 1: Kolejka „Do zatwierdzenia” (diff przy aktualizacjach + checkboxy RODO przy zdjęciach)
 * - Zakładka 2: Kody QR i Rejestratorzy (generator unikalnych QR, wydruk ulotki, statystyki wkładu, unieważnianie)
 * - Zakładka 3: Historia rewizji i reset danych demonstracyjnych
 */

import {
  CATEGORIES,
  CATEGORY_MAP,
  ACCESSIBILITY_FEATURES,
  formatFeatureValue,
} from './schema.js';
import { repo } from './repository.js';
import { buildQrActivationUrl, renderQrSvg } from './qr.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class CoordinatorPanelView {
  constructor(container, { showToast, onSimulateQrScan }) {
    this.container = container;
    this.showToast = showToast;
    this.onSimulateQrScan = onSimulateQrScan;
    this.activeTab = 'queue'; // 'queue' | 'qr' | 'history'
  }

  onShow() {
    this.render();
  }

  refresh() {
    if (!this.container.classList.contains('hidden')) {
      this.render();
    }
  }

  render() {
    const places = repo.getPlaces();
    const pending = repo.getPendingSubmissions();
    const devices = repo.getQrDevices();
    const activeDevices = devices.filter((d) => d.status === 'active');

    this.container.innerHTML = `
      <div class="coordinator-shell">
        <div class="kpi-grid" aria-label="Podsumowanie systemu">
          <div class="kpi-card">
            <div class="kpi-value">${activeDevices.length}</div>
            <div class="kpi-label">Aktywne urządzenia Rejestratorów</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-value">${pending.length}</div>
            <div class="kpi-label">Zgłoszenia do zatwierdzenia</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-value">${places.length}</div>
            <div class="kpi-label">Opublikowane punkty w Ostrołęce</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-value">${devices.length}</div>
            <div class="kpi-label">Wygenerowane unikalne kody QR</div>
          </div>
        </div>

        <div class="tab-bar" role="tablist" aria-label="Sekcje panelu koordynatora">
          <button type="button" class="tab-btn ${this.activeTab === 'queue' ? 'active' : ''}" data-tab="queue" role="tab" aria-selected="${this.activeTab === 'queue'}">
            📥 Kolejka do zatwierdzenia (${pending.length})
          </button>
          <button type="button" class="tab-btn ${this.activeTab === 'qr' ? 'active' : ''}" data-tab="qr" role="tab" aria-selected="${this.activeTab === 'qr'}">
            🖨️ Kody QR i Rejestratorzy (${activeDevices.length} akt.)
          </button>
          <button type="button" class="tab-btn ${this.activeTab === 'history' ? 'active' : ''}" data-tab="history" role="tab" aria-selected="${this.activeTab === 'history'}">
            🕒 Historia i ustawienia prototypu
          </button>
        </div>

        <div id="coord-tab-body"></div>
        <div id="print-leaflet-host" class="print-leaflet" aria-hidden="true"></div>
      </div>
    `;

    this.container.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab;
        this.render();
      });
    });

    const body = this.container.querySelector('#coord-tab-body');
    if (this.activeTab === 'queue') this._renderQueueTab(body, pending);
    else if (this.activeTab === 'qr') this._renderQrTab(body, devices);
    else this._renderHistoryTab(body, places);
  }

  _renderQueueTab(body, pending) {
    if (!pending.length) {
      body.innerHTML = `
        <div class="card">
          <h2 style="margin:0 0 6px; font-size:1.05rem;">Brak oczekujących zgłoszeń</h2>
          <p class="field-hint" style="margin:0;">
            Dodaj punkt jako <strong>Rejestrator</strong> lub wyślij <strong>Zgłoszenie społeczności</strong> na Mapie publicznej, aby przetestować weryfikację i publikację.
          </p>
        </div>
      `;
      return;
    }

    body.innerHTML = pending
      .map((sub) => {
        const cat = CATEGORY_MAP[sub.payload.category] || CATEGORIES[0];
        const existing = sub.action === 'update' && sub.targetPlaceId ? repo.getPlaceById(sub.targetPlaceId) : null;
        const sourceBadge =
          sub.source === 'registrar'
            ? `<span class="status-pill status-verified">📍 Rejestrator: ${escapeHtml(sub.authorName)}</span>`
            : `<span class="status-pill status-community">👥 Społeczność: ${escapeHtml(sub.authorName)}</span>`;

        const photosHtml = (sub.payload.photos || []).length
          ? `<div style="margin-top:10px;">
               <strong>Zdjęcia do weryfikacji RODO (zaznacz, które pokazać publicznie):</strong>
               <div class="rodo-photo-list">
                 ${sub.payload.photos
                   .map(
                     (ph) => `
                       <label class="rodo-photo-item">
                         <img src="${ph.dataUrl}" alt="Zdjęcie do weryfikacji RODO" />
                         <span style="display:flex; align-items:center; gap:6px; font-size:0.8rem;">
                           <input type="checkbox" class="rodo-check" data-sub-id="${sub.id}" value="${ph.id}" checked />
                           OK (bez twarzy / RODO)
                         </span>
                       </label>`
                   )
                   .join('')}
               </div>
             </div>`
          : '';

        const diffHtml = existing
          ? this._renderDiffTable(existing, sub.payload)
          : `
            <div class="feature-mini-list" style="margin-top:8px;">
              ${ACCESSIBILITY_FEATURES.map(
                (f) => `<span class="feature-mini ${sub.payload.features?.[f.id] === 'yes' ? 'yes' : ''}">${f.icon} ${f.shortLabel}: ${formatFeatureValue(sub.payload.features?.[f.id])}</span>`
              ).join('')}
              ${
                sub.payload.measurements?.passageWidthCm
                  ? `<span class="feature-mini yes">📏 Szerokość: ${escapeHtml(sub.payload.measurements.passageWidthCm)} cm</span>`
                  : ''
              }
            </div>
          `;

        return `
          <article class="card" style="margin-bottom:14px;">
            <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:8px; align-items:center;">
              <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
                ${sourceBadge}
                <span class="status-pill status-pending">${existing ? '🔄 Aktualizacja punktu' : '➕ Nowy punkt'}</span>
                <span class="field-hint">Wysłano: ${escapeHtml(sub.submittedAt)}</span>
              </div>
              <span class="category-tag" style="background:${cat.color}">${cat.icon} ${cat.label}</span>
            </div>

            <h3 style="margin:10px 0 2px; font-size:1.1rem;">${escapeHtml(sub.payload.name)}</h3>
            <p class="field-hint" style="margin:0 0 6px;">${escapeHtml(sub.payload.address)} • GPS: ${sub.payload.lat.toFixed(5)}, ${sub.payload.lng.toFixed(5)}</p>
            ${sub.payload.notes ? `<p style="margin:6px 0; font-size:0.9rem;">${escapeHtml(sub.payload.notes)}</p>` : ''}

            ${diffHtml}
            ${photosHtml}

            <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:14px;">
              <button type="button" class="btn btn-success" data-approve="${sub.id}">✅ Zatwierdź i opublikuj na mapie</button>
              <button type="button" class="btn btn-danger" data-reject="${sub.id}">✕ Odrzuć</button>
            </div>
          </article>
        `;
      })
      .join('');

    body.querySelectorAll('[data-approve]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const subId = btn.dataset.approve;
        const checkedPhotos = [...body.querySelectorAll(`.rodo-check[data-sub-id="${subId}"]:checked`)].map(
          (el) => el.value
        );
        const published = repo.approveSubmission(subId, checkedPhotos);
        if (published) {
          this.showToast(`Opublikowano na mapie: ${published.name}`);
          this.render();
        }
      });
    });

    body.querySelectorAll('[data-reject]').forEach((btn) => {
      btn.addEventListener('click', () => {
        repo.rejectSubmission(btn.dataset.reject);
        this.showToast('Zgłoszenie zostało odrzucone.');
        this.render();
      });
    });
  }

  _renderDiffTable(oldPlace, nextPayload) {
    const rows = [
      { label: 'Nazwa', prev: oldPlace.name, next: nextPayload.name },
      { label: 'Adres', prev: oldPlace.address, next: nextPayload.address },
      {
        label: 'Szerokość przejścia (cm)',
        prev: oldPlace.measurements?.passageWidthCm || '—',
        next: nextPayload.measurements?.passageWidthCm || '—',
      },
      ...ACCESSIBILITY_FEATURES.map((f) => ({
        label: f.shortLabel,
        prev: formatFeatureValue(oldPlace.features?.[f.id]),
        next: formatFeatureValue(nextPayload.features?.[f.id]),
      })),
    ];

    return `
      <table class="diff-table">
        <thead>
          <tr><th>Pole</th><th>Obecnie na mapie</th><th>Nowa propozycja</th></tr>
        </thead>
        <tbody>
          ${rows
            .map((r) => {
              const changed = String(r.prev) !== String(r.next);
              return `<tr class="${changed ? 'diff-changed' : ''}"><td>${escapeHtml(r.label)}</td><td>${escapeHtml(r.prev)}</td><td>${escapeHtml(r.next)}</td></tr>`;
            })
            .join('')}
        </tbody>
      </table>
    `;
  }

  _renderQrTab(body, devices) {
    body.innerHTML = `
      <div class="card" style="margin-bottom:14px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px;">
        <div>
          <h2 style="margin:0; font-size:1.05rem;">Unikalne ulotki QR dla Rejestratorów</h2>
          <p class="field-hint" style="margin:4px 0 0;">
            Każdy wolontariusz dostaje własną wydrukowaną ulotkę z unikalnym kodem QR. Widzisz liczbę aktywnych urządzeń oraz wkład każdego wolontariusza w mapę.
          </p>
        </div>
        <button type="button" id="btn-gen-qr" class="btn btn-primary">+ Generuj nowy kod QR</button>
      </div>

      <div class="qr-grid">
        ${devices
          .map((d) => {
            const url = buildQrActivationUrl(d.code);
            const svg = renderQrSvg(url);
            const statusMap = {
              active: '<span class="status-pill status-verified">● Aktywne urządzenie</span>',
              unused: '<span class="status-pill status-pending">○ Oczekuje na skan</span>',
              revoked: '<span class="status-pill status-revoked">✕ Unieważniony</span>',
            };

            return `
              <article class="card qr-card">
                <div class="qr-card-top">
                  <div class="qr-box">${svg}</div>
                  <div style="min-width:0; flex:1;">
                    <div style="margin-bottom:6px;">${statusMap[d.status] || ''}</div>
                    <div style="font-weight:800; font-size:1rem;">${escapeHtml(d.volunteerName || 'Nieaktywowana ulotka')}</div>
                    <div class="field-hint">Kod: <strong>${escapeHtml(d.code)}</strong></div>
                    <div class="field-hint">Utworzono: ${escapeHtml(d.createdAt)}${d.activatedAt ? ` • Aktyw.: ${escapeHtml(d.activatedAt)}` : ''}</div>
                    <div style="margin-top:6px; font-size:0.84rem;">
                      Wkład: <strong>${d.submittedCount || 0}</strong> zgłoszeń (<strong>${d.approvedCount || 0}</strong> opublikowanych)
                    </div>
                  </div>
                </div>

                <div style="display:flex; flex-wrap:wrap; gap:6px;">
                  <button type="button" class="btn btn-sm btn-ghost" data-print-qr="${d.id}">🖨️ Drukuj ulotkę</button>
                  ${
                    d.status === 'unused'
                      ? `<button type="button" class="btn btn-sm btn-primary" data-test-qr="${d.code}">📱 Symuluj skan</button>`
                      : ''
                  }
                  ${
                    d.status !== 'revoked'
                      ? `<button type="button" class="btn btn-sm btn-danger" data-revoke-qr="${d.id}">Unieważnij</button>`
                      : ''
                  }
                </div>
              </article>
            `;
          })
          .join('')}
      </div>
    `;

    body.querySelector('#btn-gen-qr').addEventListener('click', () => {
      const created = repo.generateQrDevice();
      this.showToast(`Wygenerowano unikalny kod QR: ${created.code}`);
      this.render();
    });

    body.querySelectorAll('[data-test-qr]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.onSimulateQrScan(btn.dataset.testQr);
      });
    });

    body.querySelectorAll('[data-revoke-qr]').forEach((btn) => {
      btn.addEventListener('click', () => {
        repo.revokeQrDevice(btn.dataset.revokeQr);
        this.showToast('Kod QR został unieważniony.');
        this.render();
      });
    });

    body.querySelectorAll('[data-print-qr]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dev = repo.getQrDevices().find((d) => d.id === btn.dataset.printQr);
        if (!dev) return;
        const url = buildQrActivationUrl(dev.code);
        const host = this.container.querySelector('#print-leaflet-host');
        host.innerHTML = `
          <div class="print-leaflet-box">
            <h2 style="margin:0 0 6px;">Ostrołęka Dostępna</h2>
            <p style="margin:0 0 12px; font-size:14px;">Ulotka aktywacyjna Rejestratora • Projekt NIEOGRANICZENI</p>
            <div class="print-leaflet-qr">${renderQrSvg(url)}</div>
            <p style="font-size:18px; font-weight:800; margin:8px 0;">${escapeHtml(dev.code)}</p>
            <p style="font-size:13px; margin:8px 0 0;">
              1. Zeskanuj kod QR aparatem w telefonie.<br/>
              2. Wpisz swoje imię lub nazwę zespołu.<br/>
              3. Rejestruj punkty dostępności podczas misji terenowej!
            </p>
            <p style="font-size:10px; color:#555; margin-top:18px;">ekreator.com.pl</p>
          </div>
        `;
        window.print();
      });
    });
  }

  _renderHistoryTab(body, places) {
    const placesWithHistory = places.filter((p) => (p.revisions || []).length > 0);
    body.innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <h2 style="margin:0 0 6px; font-size:1.05rem;">Historia aktualizacji punktów</h2>
        ${
          placesWithHistory.length
            ? placesWithHistory
                .map(
                  (p) => `
                    <div style="border-top:1px solid var(--border); padding-top:10px; margin-top:10px;">
                      <strong>${escapeHtml(p.name)}</strong> (aktualna weryfikacja: ${escapeHtml(p.verifiedAt)})
                      <ul style="margin:6px 0 0; padding-left:18px; font-size:0.86rem;">
                        ${p.revisions
                          .map(
                            (r) => `<li>Archiwalna wersja z ${escapeHtml(r.verifiedAt)} (zastąpiona ${escapeHtml(r.archivedAt)}) — ${escapeHtml(r.registrarName || 'brak podpisu')}</li>`
                          )
                          .join('')}
                      </ul>
                    </div>`
                )
                .join('')
            : '<p class="field-hint" style="margin:0;">Brak jeszcze archiwalnych wersji — pojawią się tutaj po zatwierdzeniu aktualizacji istniejącego punktu.</p>'
        }
      </div>

      <div class="card">
        <h2 style="margin:0 0 6px; font-size:1.05rem;">Dane demonstracyjne prototypu</h2>
        <p class="field-hint" style="margin:0 0 12px;">
          Prototyp działa bez backendu (zapis w <code>localStorage</code> przeglądarki). W każdej chwili możesz przywrócić stan początkowy z 5 punktami w Ostrołęce.
        </p>
        <button type="button" id="btn-reset-demo" class="btn btn-danger">🔄 Przywróć 5 startowych punktów Ostrołęki</button>
      </div>
    `;

    body.querySelector('#btn-reset-demo').addEventListener('click', () => {
      repo.resetDemoData();
      this.showToast('Przywrócono stan początkowy prototypu (5 punktów w Ostrołęce).');
      this.render();
    });
  }
}
