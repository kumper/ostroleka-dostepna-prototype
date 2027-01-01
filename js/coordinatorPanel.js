/**
 * Widok 3: Panel Koordynatora (chroniony Firebase Auth — Google Sign-In)
 * - Pierwsze zalogowane konto Google zostaje głównym administratorem i może dopisywać kolejne e-maile
 * - Kolejka „Do zatwierdzenia” z podglądem zmian (diff) oraz weryfikacją RODO chronionych zdjęć (/api/media/{id})
 * - Generator unikalnych kodów rejestracyjnych (registration_code) z wydrukiem ulotki QR (?code=...) i statystykami wkładu
 */

import {
  CATEGORIES,
  CATEGORY_MAP,
  ACCESSIBILITY_FEATURES,
  formatFeatureValue,
} from './schema.js';
import { repo } from './repository.js?v=10';
import { buildRegistrationUrl, renderQrSvg } from './qr.js';
import {
  getCurrentFirebaseUser,
  signInCoordinatorWithGoogle,
  signOutCoordinator,
} from './firebaseAuth.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class CoordinatorPanelView {
  constructor(container, { showToast, onSimulateScan }) {
    this.container = container;
    this.showToast = showToast;
    this.onSimulateScan = onSimulateScan;
    this.activeTab = 'queue'; // 'queue' | 'registrars' | 'coordinators'
  }

  async onShow() {
    if (getCurrentFirebaseUser()) {
      await repo.loadCoordinatorData();
    }
    this.render();
  }

  refresh() {
    if (!this.container.classList.contains('hidden')) {
      this.render();
    }
  }

  render() {
    const fbUser = getCurrentFirebaseUser();
    const profile = repo.getCoordinatorProfile();
    const coordError = repo.getCoordinatorError();

    if (!fbUser) {
      this._renderLoginGate();
      return;
    }

    if (!profile) {
      this._renderUnauthorizedState(fbUser, coordError);
      return;
    }

    const places = repo.getPlaces();
    const pending = repo.getPendingSubmissions();
    const registrars = repo.getRegistrars();
    const coordinators = repo.getCoordinators();
    const activeDevices = registrars.filter((d) => d.status === 'active');

    this.container.innerHTML = `
      <div class="coordinator-shell">
        <div class="registrar-banner">
          <div>
            <strong>🛡️ Koordynator: ${escapeHtml(profile.displayName)}</strong>
            <div class="field-hint">${escapeHtml(profile.email)} ${profile.isPrimaryAdmin ? '• Główny administrator' : ''}</div>
          </div>
          <button type="button" id="btn-coord-signout" class="btn btn-sm btn-ghost">Wyloguj z Google</button>
        </div>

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
            <div class="kpi-value">${registrars.length}</div>
            <div class="kpi-label">Wygenerowane kody rejestracyjne</div>
          </div>
        </div>

        <div class="tab-bar" role="tablist" aria-label="Sekcje panelu koordynatora">
          <button type="button" class="tab-btn ${this.activeTab === 'queue' ? 'active' : ''}" data-tab="queue" role="tab">
            📥 Kolejka do zatwierdzenia (${pending.length})
          </button>
          <button type="button" class="tab-btn ${this.activeTab === 'registrars' ? 'active' : ''}" data-tab="registrars" role="tab">
            🖨️ Ulotki QR i Rejestratorzy (${activeDevices.length} akt.)
          </button>
          <button type="button" class="tab-btn ${this.activeTab === 'coordinators' ? 'active' : ''}" data-tab="coordinators" role="tab">
            👥 Koordynatorzy (${coordinators.length}) i historia
          </button>
        </div>

        <div id="coord-tab-body"></div>
        <div id="print-leaflet-host" class="print-leaflet" aria-hidden="true"></div>
      </div>
    `;

    this.container.querySelector('#btn-coord-signout').addEventListener('click', async () => {
      await signOutCoordinator();
      repo.clearCoordinatorState();
      this.showToast('Wylogowano z Panelu Koordynatora.');
      this.render();
    });

    this.container.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab;
        this.render();
      });
    });

    const body = this.container.querySelector('#coord-tab-body');
    if (this.activeTab === 'queue') this._renderQueueTab(body, pending);
    else if (this.activeTab === 'registrars') this._renderRegistrarsTab(body, registrars);
    else this._renderCoordinatorsAndHistoryTab(body, coordinators, places);
  }

  _renderLoginGate() {
    this.container.innerHTML = `
      <div class="registrar-shell">
        <div class="wizard-card" style="text-align:center;">
          <p class="status-pill status-pending" style="margin:0 0 10px;">🛡️ Firebase Auth (Google Sign-In)</p>
          <h2 class="wizard-title">Panel Koordynatora</h2>
          <p class="wizard-subtitle">
            Zaloguj się kontem Google, aby zarządzać kolejką zgłoszeń, weryfikować zdjęcia (RODO) i generować ulotki QR dla Rejestratorów.
            Pierwsze zalogowane konto Google zostaje głównym administratorem.
          </p>
          <button type="button" id="btn-google-login" class="btn btn-primary btn-lg">
            🔐 Zaloguj się przez Google
          </button>
        </div>
      </div>
    `;

    this.container.querySelector('#btn-google-login').addEventListener('click', async () => {
      try {
        await signInCoordinatorWithGoogle();
        await repo.loadCoordinatorData();
        this.showToast('Zalogowano do Panelu Koordynatora!');
        this.render();
      } catch (err) {
        this.showToast(`Logowanie nie powiodło się: ${err.message}`);
      }
    });
  }

  _renderUnauthorizedState(fbUser, coordError) {
    this.container.innerHTML = `
      <div class="registrar-shell">
        <div class="wizard-card">
          <h2 class="wizard-title">Brak uprawnień Koordynatora</h2>
          <p class="wizard-subtitle">Zalogowano jako <strong>${escapeHtml(fbUser.email)}</strong>.</p>
          <p style="color:var(--danger); font-size:0.9rem;">${escapeHtml(coordError || 'Ładowanie profilu koordynatora...')}</p>
          <div style="display:flex; gap:8px; margin-top:12px;">
            <button type="button" id="btn-retry-coord" class="btn btn-primary">Spróbuj ponownie</button>
            <button type="button" id="btn-logout-unauth" class="btn btn-ghost">Wyloguj</button>
          </div>
        </div>
      </div>
    `;
    this.container.querySelector('#btn-retry-coord').addEventListener('click', async () => {
      await repo.loadCoordinatorData();
      this.render();
    });
    this.container.querySelector('#btn-logout-unauth').addEventListener('click', async () => {
      await signOutCoordinator();
      repo.clearCoordinatorState();
      this.render();
    });
  }

  _renderQueueTab(body, pending) {
    if (!pending.length) {
      body.innerHTML = `
        <div class="card">
          <h2 style="margin:0 0 6px; font-size:1.05rem;">Brak oczekujących zgłoszeń</h2>
          <p class="field-hint" style="margin:0;">
            Dodaj punkt jako <strong>Rejestrator</strong> lub wyślij <strong>Zgłoszenie społeczności</strong> na Mapie publicznej.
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

        const photoIds = sub.payload.photoIds || [];
        const photosHtml = photoIds.length
          ? `<div style="margin-top:10px;">
               <strong>Zdjęcia do weryfikacji RODO (pobierane z tokenem Koordynatora):</strong>
               <div class="rodo-photo-list">
                 ${photoIds
                   .map(
                     (pid) => `
                       <label class="rodo-photo-item">
                         <img data-protected-media="${escapeHtml(pid)}" alt="Zdjęcie oczekujące na weryfikację RODO" />
                         <span style="display:flex; align-items:center; gap:6px; font-size:0.8rem;">
                           <input type="checkbox" class="rodo-check" data-sub-id="${sub.id}" value="${escapeHtml(pid)}" checked />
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

    // Załaduj chronione miniaturki zdjęć z nagłówkiem Authorization Koordynatora
    body.querySelectorAll('[data-protected-media]').forEach(async (img) => {
      const pid = img.dataset.protectedMedia;
      try {
        img.src = await repo.fetchProtectedMediaObjectUrl(pid);
      } catch {
        img.alt = 'Nie udało się załadować podglądu zdjęcia';
      }
    });

    body.querySelectorAll('[data-approve]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const subId = btn.dataset.approve;
        const checkedPhotos = [...body.querySelectorAll(`.rodo-check[data-sub-id="${subId}"]:checked`)].map(
          (el) => el.value
        );
        btn.disabled = true;
        try {
          const published = await repo.approveSubmission(subId, checkedPhotos);
          this.showToast(`Opublikowano na mapie: ${published.name}`);
          this.render();
        } catch (err) {
          this.showToast(err.message);
          btn.disabled = false;
        }
      });
    });

    body.querySelectorAll('[data-reject]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          await repo.rejectSubmission(btn.dataset.reject);
          this.showToast('Zgłoszenie zostało odrzucone.');
          this.render();
        } catch (err) {
          this.showToast(err.message);
          btn.disabled = false;
        }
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

  _renderRegistrarsTab(body, registrars) {
    body.innerHTML = `
      <div class="card" style="margin-bottom:14px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px;">
        <div>
          <h2 style="margin:0; font-size:1.05rem;">Ulotki QR i kody rejestracyjne wolontariuszy</h2>
          <p class="field-hint" style="margin:4px 0 0;">
            Każdy kod QR na wydrukowanej ulotce to gotowy link z zaszytym unikalnym <code>registration_code</code>.
          </p>
        </div>
        <button type="button" id="btn-gen-code" class="btn btn-primary">+ Generuj nowy kod rejestracyjny</button>
      </div>

      <div class="qr-grid">
        ${registrars
          .map((d) => {
            const url = buildRegistrationUrl(d.registrationCode);
            const svg = renderQrSvg(url);
            const statusMap = {
              active: '<span class="status-pill status-verified">● Aktywne urządzenie</span>',
              unused: '<span class="status-pill status-pending">○ Oczekuje na skan</span>',
              revoked: '<span class="status-pill status-revoked">✕ Unieważniony</span>',
            };

            const di = d.deviceInfo || {};
            const hasTech = Boolean(di.osName || di.browserName || di.registeredIp || di.lastSeenAt);
            const deviceIcon = di.deviceType === 'tablet' ? '📲' : di.deviceType === 'desktop' ? '💻' : '📱';
            const lastSeenFmt = di.lastSeenAt
              ? new Date(di.lastSeenAt).toLocaleString('pl-PL', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '—';
            const consentFmt = di.consentAcceptedAt
              ? new Date(di.consentAcceptedAt).toLocaleString('pl-PL', {
                  year: 'numeric',
                  month: '2-digit',
                  day: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '—';

            const techHtml = hasTech
              ? `<div style="font-size:0.8rem; color:var(--text-muted); background:var(--surface-alt); border:1px solid var(--border); border-radius:8px; padding:8px 10px;">
                   <div>${deviceIcon} <strong>${escapeHtml(di.osName || 'Nieznany OS')}</strong> • ${escapeHtml(di.browserName || 'Nieznana przeglądarka')} • IP: <code>${escapeHtml(di.lastIp || di.registeredIp || '—')}</code> • ostatnio: <strong>${escapeHtml(lastSeenFmt)}</strong></div>
                   <details style="margin-top:6px;">
                     <summary style="cursor:pointer; font-weight:700; color:var(--primary);">🔍 Szczegóły techniczne</summary>
                     <div style="margin-top:6px; display:grid; gap:3px; font-size:0.78rem; word-break:break-word;">
                       <div><strong>IP rejestracji:</strong> <code>${escapeHtml(di.registeredIp || '—')}</code> | <strong>Ostatnie IP:</strong> <code>${escapeHtml(di.lastIp || '—')}</code></div>
                       <div><strong>Ekran:</strong> ${escapeHtml(di.screen || '—')} | <strong>Język:</strong> ${escapeHtml(di.language || '—')} | <strong>Strefa:</strong> ${escapeHtml(di.timezone || '—')}</div>
                       <div><strong>GPS:</strong> ${di.hasGeolocation === true ? 'Tak' : di.hasGeolocation === false ? 'Nie' : '—'} | <strong>PWA:</strong> ${di.isStandalonePwa === true ? 'Tak' : di.isStandalonePwa === false ? 'Nie' : '—'} | <strong>Zgoda RODO:</strong> ${escapeHtml(consentFmt)}</div>
                       <div><strong>User-Agent:</strong> <span style="opacity:0.85;">${escapeHtml(di.userAgent || '—')}</span></div>
                     </div>
                   </details>
                 </div>`
              : '';

            return `
              <article class="card qr-card">
                <div class="qr-card-top">
                  <div class="qr-box">${svg}</div>
                  <div style="min-width:0; flex:1;">
                    <div style="margin-bottom:6px;">${statusMap[d.status] || ''}</div>
                    <div style="font-weight:800; font-size:1rem;">${escapeHtml(d.volunteerName || 'Nieaktywowana ulotka')}</div>
                    <div class="field-hint">Kod rejestracyjny: <strong>${escapeHtml(d.registrationCode)}</strong></div>
                    <div class="field-hint">Utworzono: ${escapeHtml(d.createdAt)}${d.activatedAt ? ` • Aktyw.: ${escapeHtml(d.activatedAt)}` : ''}</div>
                    <div style="margin-top:6px; font-size:0.84rem;">
                      Wkład: <strong>${d.submittedCount || 0}</strong> zgłoszeń (<strong>${d.approvedCount || 0}</strong> opublikowanych)
                    </div>
                  </div>
                </div>

                ${techHtml}

                <div style="display:flex; flex-wrap:wrap; gap:6px;">
                  ${
                    d.status !== 'revoked'
                      ? `<button type="button" class="btn btn-sm btn-primary" data-share-reg="${d.id}">📤 Udostępnij</button>
                         <a class="btn btn-sm btn-success" href="https://wa.me/?text=${encodeURIComponent(this._buildInviteMessage(d.registrationCode, url))}" target="_blank" rel="noopener noreferrer">💬 WhatsApp</a>`
                      : ''
                  }
                  <button type="button" class="btn btn-sm btn-ghost" data-print-reg="${d.id}">🖨️ Drukuj / PDF</button>
                  ${
                    d.status === 'unused'
                      ? `<button type="button" class="btn btn-sm btn-ghost" data-test-reg="${d.registrationCode}">📱 Otwórz link</button>`
                      : ''
                  }
                  ${
                    d.status !== 'revoked'
                      ? `<button type="button" class="btn btn-sm btn-danger" data-revoke-reg="${d.id}">Unieważnij</button>`
                      : ''
                  }
                </div>
              </article>
            `;
          })
          .join('')}
      </div>
    `;

    body.querySelector('#btn-gen-code').addEventListener('click', async () => {
      try {
        const created = await repo.generateRegistrationCode();
        this.showToast(`Wygenerowano kod rejestracyjny: ${created.registrationCode}`);
        this.render();
      } catch (err) {
        this.showToast(err.message);
      }
    });

    body.querySelectorAll('[data-share-reg]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const dev = repo.getRegistrars().find((d) => d.id === btn.dataset.shareReg);
        if (!dev) return;
        const url = buildRegistrationUrl(dev.registrationCode);
        const text = this._buildInviteMessage(dev.registrationCode, url);

        if (navigator.share) {
          try {
            await navigator.share({
              title: 'Zaproszenie dla Wolontariusza — Ostrołęka Dostępna',
              text,
              url,
            });
            return;
          } catch (err) {
            if (err && err.name === 'AbortError') return;
          }
        }

        try {
          await navigator.clipboard.writeText(text);
          this.showToast('Skopiowano zaproszenie z linkiem do schowka!');
        } catch {
          window.prompt('Skopiuj zaproszenie i wyślij wolontariuszowi:', text);
        }
      });
    });

    body.querySelectorAll('[data-test-reg]').forEach((btn) => {
      btn.addEventListener('click', () => this.onSimulateScan(btn.dataset.testReg));
    });

    body.querySelectorAll('[data-revoke-reg]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await repo.revokeRegistrar(btn.dataset.revokeReg);
          this.showToast('Urządzenie zostało unieważnione.');
          this.render();
        } catch (err) {
          this.showToast(err.message);
        }
      });
    });

    body.querySelectorAll('[data-print-reg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dev = repo.getRegistrars().find((d) => d.id === btn.dataset.printReg);
        if (!dev) return;
        const url = buildRegistrationUrl(dev.registrationCode);
        const portal = document.getElementById('print-leaflet-portal');
        if (!portal) return;

        portal.innerHTML = `
          <div class="leaflet-sheet">
            <div class="leaflet-header">
              <span class="leaflet-badge">Ostrołęka Dostępna • Wolontariat</span>
              <span class="leaflet-project">Projekt społeczny „Więcej niż możliwe”</span>
            </div>

            <h1 class="leaflet-title">Witaj, Wolontariuszu!</h1>
            <p class="leaflet-lead">
              Dziękujemy, że jesteś z nami i wspólnie tworzysz mapę dostępności Ostrołęki.
              Twoje obserwacje w terenie pomogą osobom z niepełnosprawnościami i seniorom
              łatwiej oraz bezpieczniej poruszać się po naszym mieście.
            </p>

            <div class="leaflet-main-grid">
              <div class="leaflet-qr-wrap">
                <div class="leaflet-qr-svg">${renderQrSvg(url)}</div>
                <p class="leaflet-code-label">Twój indywidualny kod</p>
                <p class="leaflet-code-value">${escapeHtml(dev.registrationCode)}</p>
              </div>

              <div>
                <h2 class="leaflet-steps-title">Jak zacząć w 3 prostych krokach?</h2>
                <ol class="leaflet-steps">
                  <li>
                    <span class="leaflet-step-num">1</span>
                    <span><strong>Zeskanuj kod QR</strong> aparatem w telefonie — otworzy się strona Rejestratora z już wpisanym Twoim kodem.</span>
                  </li>
                  <li>
                    <span class="leaflet-step-num">2</span>
                    <span><strong>Wpisz swoje imię lub nazwę zespołu</strong> i kliknij „Aktywuj telefon” (bez zakładania konta i haseł).</span>
                  </li>
                  <li>
                    <span class="leaflet-step-num">3</span>
                    <span><strong>Rejestruj miejsca i bariery</strong> podczas spaceru — aplikacja działa także bez internetu (tryb Offline).</span>
                  </li>
                </ol>
              </div>
            </div>

            <div class="leaflet-url-box">
              <span><strong>Link bezpośredni:</strong> ${escapeHtml(url)}</span>
              <span class="leaflet-credit">ekreator.com.pl</span>
            </div>
          </div>
        `;
        window.print();
      });
    });
  }

  _buildInviteMessage(registrationCode, url) {
    return (
      `Witaj Wolontariuszu! Dziękujemy, że jesteś z nami w projekcie „Ostrołęka Dostępna” (Więcej niż możliwe).\n\n` +
      `Kliknij ten link na swoim telefonie, aby aktywować aplikację Rejestratora:\n${url}\n\n` +
      `Twój indywidualny kod rejestracyjny: ${registrationCode}`
    );
  }

  _renderCoordinatorsAndHistoryTab(body, coordinators, places) {
    const placesWithHistory = places.filter((p) => (p.revisions || []).length > 0);
    body.innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <h2 style="margin:0 0 6px; font-size:1.05rem;">Uprawnione konta Google Koordynatorów</h2>
        <p class="field-hint" style="margin:0 0 12px;">Dodaj adresy e-mail Google osób z zespołu, które mogą zatwierdzać punkty i generować ulotki QR.</p>

        <form id="add-coord-form" style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:14px;">
          <input id="coord-email-input" type="email" required class="input" style="flex:1; min-width:220px;" placeholder="adres.koordynatora@gmail.com" />
          <button type="submit" class="btn btn-primary">+ Dodaj koordynatora</button>
        </form>

        <div style="display:flex; flex-direction:column; gap:8px;">
          ${coordinators
            .map(
              (c) => `
                <div class="detail-item">
                  <span><strong>${escapeHtml(c.email)}</strong> ${c.isPrimaryAdmin ? '<span class="status-pill status-verified">Administrator</span>' : ''}</span>
                  ${
                    c.isPrimaryAdmin
                      ? ''
                      : `<button type="button" class="btn btn-sm btn-danger" data-del-coord="${c.id}">Usuń</button>`
                  }
                </div>`
            )
            .join('')}
        </div>
      </div>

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
            : '<p class="field-hint" style="margin:0;">Brak archiwalnych wersji — pojawią się tutaj po zatwierdzeniu pierwszej aktualizacji punktu.</p>'
        }
      </div>

      ${
        repo.getCoordinatorProfile()?.isPrimaryAdmin
          ? `<div class="card" style="border-color: var(--danger);">
               <h2 style="margin:0 0 6px; font-size:1.05rem; color: var(--danger);">🧹 Czyszczenie środowiska testowego</h2>
               <p class="field-hint" style="margin:0 0 12px;">
                 Trwale usuwa wszystkie kody rejestracyjne (QR), zarejestrowane urządzenia, zgłoszenia, zdjęcia oraz historię zmian, a na mapie zostawia wyłącznie <strong>5 oryginalnych punktów startowych Ostrołęki</strong>. Lista koordynatorów pozostaje bez zmian.
               </p>
               <button type="button" id="btn-reset-env" class="btn btn-danger">🧹 Wyczyść środowisko do 5 punktów</button>
             </div>`
          : ''
      }
    `;

    body.querySelector('#add-coord-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = body.querySelector('#coord-email-input');
      try {
        await repo.addCoordinator(input.value);
        input.value = '';
        this.showToast('Dodano nowego koordynatora.');
        this.render();
      } catch (err) {
        this.showToast(err.message);
      }
    });

    body.querySelectorAll('[data-del-coord]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await repo.removeCoordinator(btn.dataset.delCoord);
          this.showToast('Usunięto koordynatora.');
          this.render();
        } catch (err) {
          this.showToast(err.message);
        }
      });
    });

    const resetBtn = body.querySelector('#btn-reset-env');
    if (resetBtn) {
      resetBtn.addEventListener('click', async () => {
        const confirmed = window.confirm(
          'Czy na pewno chcesz wyczyścić środowisko?\n\nUsunięte zostaną wszystkie kody QR, urządzenia Rejestratorów, zgłoszenia i zdjęcia, a na mapie zostanie dokładnie 5 punktów startowych Ostrołęki.'
        );
        if (!confirmed) return;
        resetBtn.disabled = true;
        resetBtn.textContent = 'Czyszczenie...';
        try {
          await repo.resetDemoEnvironment();
          this.showToast('Środowisko wyczyszczone! Zostało dokładnie 5 punktów startowych Ostrołęki.');
          this.render();
        } catch (err) {
          this.showToast(err.message);
          resetBtn.disabled = false;
          resetBtn.textContent = '🧹 Wyczyść środowisko do 5 punktów';
        }
      });
    }
  }
}
