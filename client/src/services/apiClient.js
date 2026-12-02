import { auth } from '../firebase/config';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

async function getAuthHeaders() {
  const user = auth?.currentUser;
  if (!user) {
    throw Object.assign(new Error('You must be signed in to perform this action.'), {
      status: 401,
      code: 'UNAUTHENTICATED',
    });
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function request(path, options = {}, requiresAuth = true) {
  const headers = requiresAuth
    ? await getAuthHeaders()
    : { 'Content-Type': 'application/json' };

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...headers,
      ...(options.headers || {}),
    },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error || `Request failed (${response.status})`);
    err.status = response.status;
    err.code = data.code || 'API_ERROR';
    err.details = data.details;
    throw err;
  }
  return data;
}

export const documentApi = {
  list(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        qs.set(k, String(v));
      }
    });
    const queryStr = qs.toString();
    return request(`/api/documents${queryStr ? `?${queryStr}` : ''}`);
  },
  create(payload = {}) {
    return request('/api/documents', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  get(id) {
    return request(`/api/documents/${encodeURIComponent(id)}`);
  },
  update(id, payload) {
    return request(`/api/documents/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  delete(id, permanent = false) {
    return request(
      `/api/documents/${encodeURIComponent(id)}${permanent ? '?permanent=true' : ''}`,
      { method: 'DELETE' }
    );
  },
  duplicate(id) {
    return request(`/api/documents/${encodeURIComponent(id)}/duplicate`, {
      method: 'POST',
    });
  },
  restore(id) {
    return request(`/api/documents/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
    });
  },
};

export const collaborationApi = {
  health() {
    return request('/api/health', {}, false);
  },
  listRooms() {
    return request('/api/collaboration/rooms');
  },
  getPresence(documentId) {
    return request(`/api/collaboration/${encodeURIComponent(documentId)}/presence`);
  },
  shareDocument(documentId, payload) {
    return request(`/api/collaboration/${encodeURIComponent(documentId)}/share`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
};
