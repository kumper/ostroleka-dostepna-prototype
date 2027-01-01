/**
 * Warstwa repozytorium danych (Prototyp: localStorage)
 * Zaprojektowana tak, aby w etapie 2 podmienić implementację na wywołania
 * własnego REST API (Node.js / Python + PostgreSQL / PostGIS) bez zmian w UI.
 */

import {
  INITIAL_PLACES,
  INITIAL_QR_DEVICES,
  INITIAL_PENDING_SUBMISSIONS,
} from './seedData.js';

const STORAGE_KEY = 'ostroleka_dostepna_proto_v1';
const DEVICE_SESSION_KEY = 'ostroleka_dostepna_device_v1';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function generateUniqueQrCode(existingCodes) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  do {
    let suffix = '';
    for (let i = 0; i < 5; i += 1) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
    code = `OST-2026-${suffix}`;
  } while (existingCodes.has(code));
  return code;
}

function createInitialState() {
  return {
    places: structuredClone(INITIAL_PLACES),
    qrDevices: structuredClone(INITIAL_QR_DEVICES),
    pendingSubmissions: structuredClone(INITIAL_PENDING_SUBMISSIONS),
    offlineQueue: [],
  };
}

class LocalStorageRepository {
  constructor() {
    this.listeners = new Set();
    this.state = this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.places) || !Array.isArray(parsed.qrDevices)) {
        return createInitialState();
      }
      return {
        places: parsed.places,
        qrDevices: parsed.qrDevices,
        pendingSubmissions: Array.isArray(parsed.pendingSubmissions) ? parsed.pendingSubmissions : [],
        offlineQueue: Array.isArray(parsed.offlineQueue) ? parsed.offlineQueue : [],
      };
    } catch {
      return createInitialState();
    }
  }

  _save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch (err) {
      console.error('Błąd zapisu do localStorage:', err);
      throw new Error('Brak miejsca w pamięci przeglądarki (spróbuj dodać mniejsze zdjęcia).');
    }
    this._emit();
  }

  _emit() {
    for (const fn of this.listeners) fn(this.state);
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  getPlaces() {
    return this.state.places;
  }

  getPlaceById(id) {
    return this.state.places.find((p) => p.id === id) || null;
  }

  getPendingSubmissions() {
    return this.state.pendingSubmissions;
  }

  getQrDevices() {
    return this.state.qrDevices;
  }

  getOfflineQueue() {
    return this.state.offlineQueue;
  }

  getCurrentDeviceId() {
    return localStorage.getItem(DEVICE_SESSION_KEY) || null;
  }

  getCurrentDevice() {
    const id = this.getCurrentDeviceId();
    if (!id) return null;
    const device = this.state.qrDevices.find((d) => d.id === id) || null;
    if (!device || device.status !== 'active') return null;
    return device;
  }

  logoutCurrentDevice() {
    localStorage.removeItem(DEVICE_SESSION_KEY);
    this._emit();
  }

  /** Koordynator: generuje nowy unikalny kod QR gotowy do wydruku na ulotce */
  generateQrDevice() {
    const existingCodes = new Set(this.state.qrDevices.map((d) => d.code));
    const device = {
      id: uid('qr'),
      code: generateUniqueQrCode(existingCodes),
      status: 'unused',
      volunteerName: '',
      createdAt: todayIso(),
      activatedAt: null,
      submittedCount: 0,
      approvedCount: 0,
    };
    this.state.qrDevices.unshift(device);
    this._save();
    return device;
  }

  /** Rejestrator: aktywuje telefon po zeskanowaniu unikalnego QR i podaniu imienia/zespołu */
  activateQrDevice(codeInput, volunteerName) {
    const code = (codeInput || '').trim().toUpperCase();
    const name = (volunteerName || '').trim();
    if (!code) throw new Error('Wpisz lub zeskanuj kod QR z ulotki.');
    if (name.length < 2) throw new Error('Podaj swoje imię lub nazwę zespołu (min. 2 znaki).');

    const device = this.state.qrDevices.find((d) => d.code.toUpperCase() === code);
    if (!device) {
      throw new Error('Nie znaleziono takiego kodu QR. Poproś koordynatora o ważną ulotkę.');
    }
    if (device.status === 'revoked') {
      throw new Error('Ten kod QR został unieważniony przez koordynatora.');
    }
    if (device.status === 'active' && this.getCurrentDeviceId() !== device.id) {
      throw new Error('Ten unikalny kod QR jest już używany na innym urządzeniu.');
    }

    device.status = 'active';
    device.volunteerName = name;
    device.activatedAt = device.activatedAt || todayIso();
    localStorage.setItem(DEVICE_SESSION_KEY, device.id);
    this._save();
    return device;
  }

  /** Koordynator: unieważnia aktywne urządzenie/QR */
  revokeQrDevice(deviceId) {
    const device = this.state.qrDevices.find((d) => d.id === deviceId);
    if (!device) return;
    device.status = 'revoked';
    if (this.getCurrentDeviceId() === deviceId) {
      localStorage.removeItem(DEVICE_SESSION_KEY);
    }
    this._save();
  }

  /** Wysłanie nowego punktu lub aktualizacji do kolejki Koordynatora */
  submitPoint({ source, action = 'create', targetPlaceId = null, payload, registrarDeviceId = null, authorName = '' }) {
    const device = registrarDeviceId
      ? this.state.qrDevices.find((d) => d.id === registrarDeviceId)
      : null;

    const submission = {
      id: uid('sub'),
      source, // 'registrar' | 'community'
      action, // 'create' | 'update'
      targetPlaceId,
      submittedAt: todayIso(),
      registrarDeviceId: device ? device.id : null,
      authorName: device ? device.volunteerName : authorName || 'Zgłoszenie społeczności',
      payload: structuredClone(payload),
    };

    this.state.pendingSubmissions.unshift(submission);
    if (device) {
      device.submittedCount = (device.submittedCount || 0) + 1;
    }
    this._save();
    return submission;
  }

  /** Rejestrator: zapis w kolejce offline na telefonie */
  enqueueOfflineSubmission(item) {
    const entry = {
      id: uid('off'),
      queuedAt: new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }),
      ...structuredClone(item),
    };
    this.state.offlineQueue.unshift(entry);
    this._save();
    return entry;
  }

  /** Rejestrator: synchronizacja kolejki offline do kolejki Koordynatora */
  syncOfflineQueue() {
    const items = [...this.state.offlineQueue];
    if (!items.length) return 0;
    this.state.offlineQueue = [];
    for (const item of items.reverse()) {
      this.submitPoint({
        source: 'registrar',
        action: item.action,
        targetPlaceId: item.targetPlaceId,
        payload: item.payload,
        registrarDeviceId: item.registrarDeviceId,
        authorName: item.authorName,
      });
    }
    return items.length;
  }

  /** Koordynator: zatwierdza zgłoszenie (z wyborem zdjęć zatwierdzonych pod kątem RODO) */
  approveSubmission(submissionId, approvedPhotoIds = []) {
    const idx = this.state.pendingSubmissions.findIndex((s) => s.id === submissionId);
    if (idx === -1) return null;

    const sub = this.state.pendingSubmissions[idx];
    const allowedSet = new Set(approvedPhotoIds);
    const approvedPhotos = (sub.payload.photos || [])
      .filter((ph) => allowedSet.has(ph.id))
      .map((ph) => ({ ...ph, approvedPublic: true }));

    const nowDate = todayIso();
    let resultPlace = null;

    if (sub.action === 'update' && sub.targetPlaceId) {
      const existing = this.state.places.find((p) => p.id === sub.targetPlaceId);
      if (existing) {
        const snapshot = {
          archivedAt: nowDate,
          verifiedAt: existing.verifiedAt,
          name: existing.name,
          address: existing.address,
          category: existing.category,
          features: structuredClone(existing.features),
          measurements: structuredClone(existing.measurements),
          notes: existing.notes,
          registrarName: existing.registrarName,
        };
        existing.revisions = [snapshot, ...(existing.revisions || [])];
        existing.name = sub.payload.name;
        existing.address = sub.payload.address;
        existing.category = sub.payload.category;
        existing.lat = sub.payload.lat;
        existing.lng = sub.payload.lng;
        existing.features = structuredClone(sub.payload.features);
        existing.measurements = structuredClone(sub.payload.measurements);
        existing.notes = sub.payload.notes;
        existing.status = sub.source === 'registrar' ? 'verified' : 'community';
        existing.verifiedAt = nowDate;
        existing.registrarDeviceId = sub.registrarDeviceId;
        existing.registrarName = sub.authorName;
        if (approvedPhotos.length > 0) {
          existing.photos = [...approvedPhotos, ...(existing.photos || [])].slice(0, 6);
        }
        resultPlace = existing;
      }
    }

    if (!resultPlace) {
      resultPlace = {
        id: uid('place'),
        name: sub.payload.name,
        address: sub.payload.address,
        category: sub.payload.category,
        lat: sub.payload.lat,
        lng: sub.payload.lng,
        status: sub.source === 'registrar' ? 'verified' : 'community',
        verifiedAt: nowDate,
        registrarDeviceId: sub.registrarDeviceId,
        registrarName: sub.authorName,
        features: structuredClone(sub.payload.features),
        measurements: structuredClone(sub.payload.measurements),
        notes: sub.payload.notes || '',
        photos: approvedPhotos,
        revisions: [],
      };
      this.state.places.unshift(resultPlace);
    }

    if (sub.registrarDeviceId) {
      const device = this.state.qrDevices.find((d) => d.id === sub.registrarDeviceId);
      if (device) {
        device.approvedCount = (device.approvedCount || 0) + 1;
      }
    }

    this.state.pendingSubmissions.splice(idx, 1);
    this._save();
    return resultPlace;
  }

  rejectSubmission(submissionId) {
    const idx = this.state.pendingSubmissions.findIndex((s) => s.id === submissionId);
    if (idx === -1) return;
    this.state.pendingSubmissions.splice(idx, 1);
    this._save();
  }

  resetDemoData() {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(DEVICE_SESSION_KEY);
    this.state = createInitialState();
    this._save();
  }
}

export const repo = new LocalStorageRepository();
