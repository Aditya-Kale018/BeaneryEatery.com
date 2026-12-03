// Production serves the website and API from separate Vercel deployments.
// Keep public form and admin requests on the same configured backend origin.
const isSameOriginHost =
  typeof window !== 'undefined' &&
  (window.location.hostname.endsWith('.run.app') ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1');

export const API_BASE = (
  import.meta.env.DEV || isSameOriginHost
    ? ''
    : import.meta.env.VITE_API_URL || 'https://beanery-eatery-com-backend.vercel.app'
).replace(/\/+$/, '');

