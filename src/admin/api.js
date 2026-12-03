import { API_BASE } from '../lib/apiBase';

/** Thin wrapper over the CMS API. Cookies carry the session, so every call
 *  sends credentials and treats a 401 as "signed out". */
let csrfToken = '';

async function request(path, options = {}) {
  const url = path.startsWith('http') ? path : `${API_BASE}${path}`;
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfToken) {
    headers.set('X-CSRF-Token', csrfToken);
  }

  const res = await fetch(url, { credentials: 'include', ...options, headers });
  const refreshedToken = res.headers.get('X-CSRF-Token');
  if (refreshedToken) csrfToken = refreshedToken;

  // A 401 from login means the submitted credentials were rejected; preserve
  // that server message. Treat 401s on authenticated requests as expired
  // sessions so the editor can return to the sign-in screen.
  const isSignIn = path === '/api/auth/login' || path === '/api/auth/google';
  if (res.status === 401 && !isSignIn) {
    csrfToken = '';
    const err = new Error('Your session has expired. Please sign in again.');
    err.unauthorised = true;
    throw err;
  }

  const isJson = res.headers.get('content-type')?.includes('application/json');
  const body = isJson ? await res.json() : null;

  if (!isJson) {
    throw new Error('The admin API returned a webpage instead of data. Check the production API URL.');
  }
  if (!res.ok) throw new Error(body?.error || `Request failed (${res.status})`);
  return body;
}

const json = (method, url, data) =>
  request(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });

export const api = {
  me: () => request('/api/auth/me'),
  login: (username, password) => json('POST', '/api/auth/login', { username, password }),
  google: (credential) => json('POST', '/api/auth/google', { credential }),
  logout: () => request('/api/auth/logout', { method: 'POST' }).finally(() => { csrfToken = ''; }),

  getContent: () => request('/api/content'),
  saveContent: (content) => json('PUT', '/api/content', content),

  listUploads: () => request('/api/uploads'),
  listEvents: () => request('/api/events'),
  deleteEvent: (id) => request(`/api/events/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  updateEventPayment: (id, paymentStatus, transactionId) => json('PATCH', `/api/events/${encodeURIComponent(id)}/payment`, { paymentStatus, transactionId }),
  googleSheets: () => request('/api/admin/integrations/google-sheets'),
  retrySheetSync: () => json('POST', '/api/admin/integrations/google-sheets/retry', {}),
  downloadRegistrations: async (filters, format) => {
    const query = new URLSearchParams({ ...filters, format });
    const response = await fetch(`${API_BASE}/api/admin/registrations/export?${query}`, { credentials: 'include' });
    if (!response.ok) throw new Error(response.status === 401 ? 'Your session has expired. Please sign in again.' : 'Could not download the export.');
    const blob = await response.blob();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = format === 'xlsx' ? 'beanery-registrations.xlsx' : 'beanery-registrations.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  },
  getNotificationConfig: () => request('/api/notifications/config'),
  savePushSubscription: (subscription) => json('POST', '/api/notifications/subscriptions', { subscription }),
  removePushSubscription: (endpoint) => json('DELETE', '/api/notifications/subscriptions', { endpoint }),
  deleteUpload: (id) => request(`/api/uploads/${id}`, { method: 'DELETE' }),
  uploadImage: (file) => {
    const form = new FormData();
    form.append('image', file);
    return request('/api/uploads', { method: 'POST', body: form });
  },
};
