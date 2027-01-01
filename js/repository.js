/**
 * Warstwa repozytorium danych połączona z backendem FastAPI (PostgreSQL + Cloud Run).
 * Zachowuje lokalną kolejkę offline (localStorage) dla aplikacji Rejestratora.
 */

import { API_BASE_URL } from './config.js';
import { INITIAL_PLACES } from './seedData.js';

const DEVICE_TOKEN_KEY = 'ostroleka_dostepna_registrar_token_v2';
const OFFLINE_QUEUE_KEY = 'ostroleka_dostepna_offline_queue_v2';

async function getCoordinatorTokenLazy() {
  const mod = await import('./firebaseAuth.js');
  return mod.getCoordinatorIdToken();
}

function dataUrlToBlob(dataUrl) {
  const [header, b64] = dataUrl.split(',');
  const mime = (header.match(/:(.*?);/) || [])[1] || 'image/jpeg';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

class ApiRepository {
  constructor() {
    this.listeners = new Set();
    this.places = structuredClone(INITIAL_PLACES);
    this.pendingSubmissions = [];
    this.registrars = [];
    this.coordinators = [];
    this.coordinatorProfile = null;
    this.coordinatorError = null;
    this.currentDevice = null;
    this.apiOnline = true;
    this.offlineQueue = this._loadOfflineQueue();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit() {
    for (const fn of this.listeners) fn();
  }

  _loadOfflineQueue() {
    try {
      const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  _saveOfflineQueue() {
    try {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(this.offlineQueue));
    } catch {
      throw new Error('Brak miejsca w pamięci przeglądarki na kolejkę offline.');
    }
    this._emit();
  }

  getRegistrarToken() {
    return localStorage.getItem(DEVICE_TOKEN_KEY) || null;
  }

  async _fetchJson(path, { method = 'GET', body = null, auth = 'none' } = {}) {
    const headers = { Accept: 'application/json' };
    if (body !== null && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }

    if (auth === 'registrar') {
      const tok = this.getRegistrarToken();
      if (!tok) throw new Error('Urządzenie Rejestratora nie jest aktywowane.');
      headers['X-Registrar-Token'] = tok;
    } else if (auth === 'coordinator') {
      const idToken = await getCoordinatorTokenLazy();
      if (!idToken) throw new Error('Wymagane logowanie kontem Google.');
      headers.Authorization = `Bearer ${idToken}`;
    }

    const res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body === null ? null : body instanceof FormData ? body : JSON.stringify(body),
    });

    if (res.status === 204) return null;

    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (!res.ok) {
      const detail = data?.detail || `Błąd serwera (${res.status})`;
      const err = new Error(typeof detail === 'string' ? detail : JSON.stringify(detail));
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // ---- Public ----
  getPlaces() {
    return this.places;
  }

  getPlaceById(id) {
    return this.places.find((p) => p.id === id) || null;
  }

  getPublicMediaUrl(mediaId) {
    return `${API_BASE_URL}/api/media/${encodeURIComponent(mediaId)}`;
  }

  async loadPublicPlaces() {
    try {
      const data = await this._fetchJson('/api/places');
      if (Array.isArray(data)) {
        this.places = data;
        this.apiOnline = true;
      }
    } catch (err) {
      console.warn('Fallback do lokalnych danych startowych:', err.message);
      this.apiOnline = false;
    }
    this._emit();
    return this.places;
  }

  async submitCommunityPoint({ action = 'create', targetPlaceId = null, authorName, payload }) {
    const res = await this._fetchJson('/api/submissions/community', {
      method: 'POST',
      body: {
        action,
        targetPlaceId,
        authorName: authorName || 'Mieszkaniec Ostrołęki',
        payload: {
          ...payload,
          photoIds: [],
        },
      },
    });
    return res;
  }

  // ---- Registrar ----
  getCurrentDevice() {
    return this.currentDevice;
  }

  getOfflineQueue() {
    return this.offlineQueue;
  }

  logoutCurrentDevice() {
    localStorage.removeItem(DEVICE_TOKEN_KEY);
    this.currentDevice = null;
    this._emit();
  }

  async loadCurrentRegistrar() {
    const tok = this.getRegistrarToken();
    if (!tok) {
      this.currentDevice = null;
      this._emit();
      return null;
    }
    try {
      this.currentDevice = await this._fetchJson('/api/registrars/me', { auth: 'registrar' });
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        localStorage.removeItem(DEVICE_TOKEN_KEY);
        this.currentDevice = null;
      }
    }
    this._emit();
    return this.currentDevice;
  }

  async activateRegistrar(registrationCode, volunteerName, consentAccepted = false, clientInfo = null) {
    const res = await this._fetchJson('/api/registrars/activate', {
      method: 'POST',
      body: {
        registrationCode: (registrationCode || '').trim().toUpperCase(),
        volunteerName: (volunteerName || '').trim(),
        consentAccepted: Boolean(consentAccepted),
        clientInfo,
      },
    });
    localStorage.setItem(DEVICE_TOKEN_KEY, res.deviceToken);
    this.currentDevice = res.device;
    this._emit();
    return this.currentDevice;
  }

  async uploadRegistrarPhoto(dataUrl, filename = 'photo.jpg') {
    const form = new FormData();
    form.append('file', dataUrlToBlob(dataUrl), filename);
    const res = await this._fetchJson('/api/media', {
      method: 'POST',
      body: form,
      auth: 'registrar',
    });
    return res.mediaId;
  }

  async submitRegistrarPoint({ action = 'create', targetPlaceId = null, payload, localPhotos = [] }) {
    const photoIds = [];
    for (const ph of localPhotos) {
      const mediaId = await this.uploadRegistrarPhoto(ph.dataUrl, ph.name || 'photo.jpg');
      photoIds.push(mediaId);
    }

    const res = await this._fetchJson('/api/submissions/registrar', {
      method: 'POST',
      auth: 'registrar',
      body: {
        action,
        targetPlaceId,
        payload: {
          ...payload,
          photoIds,
        },
      },
    });
    await this.loadCurrentRegistrar();
    return res;
  }

  enqueueOfflineSubmission(item) {
    this.offlineQueue.unshift({
      id: `off-${Date.now().toString(36)}`,
      queuedAt: new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }),
      ...structuredClone(item),
    });
    this._saveOfflineQueue();
  }

  async syncOfflineQueue() {
    const items = [...this.offlineQueue].reverse();
    let synced = 0;
    const remaining = [];

    for (const item of items) {
      try {
        await this.submitRegistrarPoint({
          action: item.action,
          targetPlaceId: item.targetPlaceId,
          payload: item.payload,
          localPhotos: item.localPhotos || [],
        });
        synced += 1;
      } catch (err) {
        console.error('Błąd synchronizacji elementu offline:', err);
        remaining.unshift(item);
      }
    }

    this.offlineQueue = remaining;
    this._saveOfflineQueue();
    return synced;
  }

  // ---- Coordinator ----
  getPendingSubmissions() {
    return this.pendingSubmissions;
  }

  getRegistrars() {
    return this.registrars;
  }

  getCoordinators() {
    return this.coordinators;
  }

  getCoordinatorProfile() {
    return this.coordinatorProfile;
  }

  getCoordinatorError() {
    return this.coordinatorError;
  }

  clearCoordinatorState() {
    this.coordinatorProfile = null;
    this.coordinatorError = null;
    this.pendingSubmissions = [];
    this.registrars = [];
    this.coordinators = [];
    this._emit();
  }

  async loadCoordinatorData() {
    this.coordinatorError = null;
    try {
      const profile = await this._fetchJson('/api/coordinator/me', { auth: 'coordinator' });
      this.coordinatorProfile = profile;
      const [subs, regs, coords] = await Promise.all([
        this._fetchJson('/api/coordinator/submissions', { auth: 'coordinator' }),
        this._fetchJson('/api/coordinator/registrars', { auth: 'coordinator' }),
        this._fetchJson('/api/coordinator/coordinators', { auth: 'coordinator' }),
      ]);
      this.pendingSubmissions = subs || [];
      this.registrars = regs || [];
      this.coordinators = coords || [];
    } catch (err) {
      this.coordinatorProfile = null;
      this.coordinatorError = err.message;
      this.pendingSubmissions = [];
      this.registrars = [];
      this.coordinators = [];
    }
    this._emit();
  }

  async fetchProtectedMediaObjectUrl(mediaId) {
    const idToken = await getCoordinatorTokenLazy();
    const res = await fetch(this.getPublicMediaUrl(mediaId), {
      headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
    });
    if (!res.ok) throw new Error('Nie udało się pobrać zdjęcia.');
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  }

  async approveSubmission(submissionId, approvedPhotoIds = []) {
    const published = await this._fetchJson(
      `/api/coordinator/submissions/${encodeURIComponent(submissionId)}/approve`,
      {
        method: 'POST',
        auth: 'coordinator',
        body: { approvedPhotoIds },
      }
    );
    await Promise.all([this.loadPublicPlaces(), this.loadCoordinatorData()]);
    return published;
  }

  async rejectSubmission(submissionId) {
    await this._fetchJson(
      `/api/coordinator/submissions/${encodeURIComponent(submissionId)}/reject`,
      {
        method: 'POST',
        auth: 'coordinator',
      }
    );
    await this.loadCoordinatorData();
  }

  async generateRegistrationCode() {
    const created = await this._fetchJson('/api/coordinator/registrars', {
      method: 'POST',
      auth: 'coordinator',
    });
    await this.loadCoordinatorData();
    return created;
  }

  async revokeRegistrar(deviceId) {
    await this._fetchJson(`/api/coordinator/registrars/${encodeURIComponent(deviceId)}/revoke`, {
      method: 'POST',
      auth: 'coordinator',
    });
    await this.loadCoordinatorData();
  }

  async addCoordinator(email, displayName = '') {
    const created = await this._fetchJson('/api/coordinator/coordinators', {
      method: 'POST',
      auth: 'coordinator',
      body: { email, displayName },
    });
    await this.loadCoordinatorData();
    return created;
  }

  async removeCoordinator(coordId) {
    await this._fetchJson(`/api/coordinator/coordinators/${encodeURIComponent(coordId)}`, {
      method: 'DELETE',
      auth: 'coordinator',
    });
    await this.loadCoordinatorData();
  }

  async resetDemoEnvironment() {
    const res = await this._fetchJson('/api/coordinator/reset-demo', {
      method: 'POST',
      auth: 'coordinator',
    });
    await Promise.all([this.loadPublicPlaces(), this.loadCoordinatorData()]);
    return res;
  }
}

export const repo = new ApiRepository();
