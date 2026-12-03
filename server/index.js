// Must come first: it populates process.env for every module below.
import './env.js';

import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import multer from 'multer';

import {
  SESSION_COOKIE,
  SESSION_TTL_MS,
  csrfTokenForSession,
  createSession,
  destroySession,
  readSession,
  requireAuth,
  requireCsrf,
  verifyPassword,
} from './auth.js';
import {
  UPLOADS_DIR,
  addUpload,
  addEventEntry,
  getAdmin,
  getContent,
  listUploads,
  listEventEntries,
  removeEventEntry,
  updateEventPayment,
  savePushSubscription,
  removePushSubscription,
  removeUpload,
  setContent,
} from './store.js';
import { normaliseContent, normaliseGuestCount } from './validate.js';
import {
  googleAllowlistEmpty,
  googleClientId,
  googleConfigured,
  verifyGoogleCredential,
} from './google.js';
import { isR2Configured, uploadToR2, deleteFromR2 } from './r2.js';
import {
  additionalSecurityHeaders,
  apiLimiter,
  authLimiter,
  corsOptions,
  eventLimiter,
  pageSecurityHeaders,
  rejectUntrustedWrites,
  securityHeaders,
  uploadLimiter,
} from './security.js';
import { removeLocalUpload, uploadedFileMatchesMime } from './upload-security.js';
import { eventNotificationConfig, notifyNewEvent } from './event-notifications.js';
import { REGISTRATION_HEADERS, eventRegistrationExport, googleSheetsConfigured, googleSheetsUrl, retryPendingSheetSync, retryPaymentRowUpdate } from './google-sheets.js';
import { strToU8, zipSync } from 'fflate';
import { LEGACY_EVENT_TYPES, PUBLIC_EVENT_TYPES } from '../shared/venue-config.js';
import { DEFAULT_CONTENT, getActiveUpcomingEvents, todayInVenueZone } from '../shared/content-defaults.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(here, '..', 'dist');
const PORT = Number(process.env.PORT) || 3000;

function sessionCookieOptions(req) {
  const host = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
  const isAiStudioPreview =
    host.endsWith('.run.app') ||
    (process.env.APP_URL || '').startsWith('https://');

  if (isAiStudioPreview) {
    return {
      sameSite: 'none',
      secure: true,
      partitioned: true,
      path: '/',
    };
  }

  return {
    sameSite: process.env.NODE_ENV === 'production' && process.env.CROSS_SITE_COOKIES === 'true' ? 'none' : 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  };
}

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => (req.path.startsWith('/api') ? securityHeaders : pageSecurityHeaders)(req, res, next));
app.use(additionalSecurityHeaders);
app.use(rejectUntrustedWrites);
app.use(cors(corsOptions));
app.use('/api', apiLimiter);
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

/* ------------------------------------------------------------ event enquiries -- */

const EVENT_TYPES = new Set([...PUBLIC_EVENT_TYPES, ...LEGACY_EVENT_TYPES]);
const fieldText = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

app.post('/api/events', eventLimiter, async (req, res) => {
  // Quietly accept honeypot submissions without storing them or notifying staff.
  if (fieldText(req.body?.website, 200)) {
    res.status(202).json({ ok: true });
    return;
  }
  const name = fieldText(req.body?.name, 100);
  const phone = fieldText(req.body?.phone, 40);
  const email = fieldText(req.body?.email, 160);
  const eventType = fieldText(req.body?.eventType, 140);
  const upcomingEventId = fieldText(req.body?.upcomingEventId, 80);
  const guestCount = normaliseGuestCount(req.body?.guestCount);
  const preferredDate = fieldText(req.body?.preferredDate, 10);
  const preferredTime = fieldText(req.body?.preferredTime, 80);
  const message = fieldText(req.body?.message, 2000);

  let matchedUpcoming = null;
  try {
    const content = await getContent();
    const upcomingList = Array.isArray(content?.upcomingEvents)
      ? content.upcomingEvents
      : DEFAULT_CONTENT.upcomingEvents;
    const activeUpcoming = getActiveUpcomingEvents(upcomingList);
    matchedUpcoming = activeUpcoming.find(
      (ev) => (upcomingEventId && ev.id === upcomingEventId) || ev.title === eventType,
    ) || null;
  } catch (err) {
    console.error('Could not check upcoming events:', err);
  }

  const isLegacyUpcoming = eventType === 'Christmas Cake Mixing Ceremony' && EVENT_TYPES.has(eventType);
  if (!name || !phone || (!EVENT_TYPES.has(eventType) && !matchedUpcoming) || !guestCount) {
    res.status(400).json({ error: 'Please include your name, phone number, event type and number of guests.' });
    return;
  }
  if (matchedUpcoming) {
    const maxAllowed = Math.max(1, Math.min(50, Number(matchedUpcoming.maxGuests) || 6));
    if (guestCount < 1 || guestCount > maxAllowed) {
      res.status(400).json({ error: `Registrations for this event allow 1 to ${maxAllowed} guests.` });
      return;
    }
  } else if (!isLegacyUpcoming && guestCount < 25) {
    res.status(400).json({ error: 'Event bookings are available for groups of 25 or more guests.' });
    return;
  }
  const phoneDigits = phone.replace(/\D/g, '');
  if (phoneDigits.length < 7 || phoneDigits.length > 15) {
    res.status(400).json({ error: 'Please enter a phone number with 7 to 15 digits, including the country code if needed.' });
    return;
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (preferredDate && !/^\d{4}-\d{2}-\d{2}$/.test(preferredDate)) {
    res.status(400).json({ error: 'Please choose a valid preferred date.' });
    return;
  }
  const todayYmd = todayInVenueZone();
  if (preferredDate) {
    const parsedDate = new Date(`${preferredDate}T00:00:00.000Z`);
    const validCalendarDate = !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === preferredDate;
    const allowedOngoingDate = matchedUpcoming && preferredDate === matchedUpcoming.date;
    if (!validCalendarDate || (!allowedOngoingDate && preferredDate < todayYmd)) {
      res.status(400).json({ error: 'Please choose a valid date today or later.' });
      return;
    }
  }
  try {
    const storedEventType = matchedUpcoming ? matchedUpcoming.title : eventType;
    const entry = await addEventEntry({
      id: crypto.randomUUID(),
      name,
      phone,
      email,
      eventType: storedEventType,
      upcomingEventId: matchedUpcoming?.id || '',
      guestCount,
      preferredDate,
      preferredTime,
      message,
      ticketCategory: (() => { const found = /Ticket: (.*?); quantity:/.exec(message); return found?.[1] || ''; })(),
      ticketQuantity: Number(/quantity: (\d+)/.exec(message)?.[1] || 0),
      totalAmount: Number(/total: (?:₹|Free)?([\d,]+)/.exec(message)?.[1]?.replaceAll(',', '') || 0),
      paymentStatus: Number(/total: (?:₹|Free)?([\d,]+)/.exec(message)?.[1]?.replaceAll(',', '') || 0) > 0 ? 'Pending' : 'Not required',
      transactionId: '',
      submittedAt: new Date().toISOString(),
    });
    await notifyNewEvent(entry);
    res.status(201).json({ ok: true, id: entry.id });
  } catch (err) {
    console.error('Could not store event enquiry:', err);
    res.status(500).json({ error: 'We could not send your enquiry just now. Please try again.' });
  }
});

app.get('/api/notifications/config', requireAuth, (req, res) => {
  res.json(eventNotificationConfig());
});

app.post('/api/notifications/subscriptions', requireAuth, requireCsrf, async (req, res) => {
  const subscription = req.body?.subscription;
  const endpoint = subscription?.endpoint;
  const keys = subscription?.keys;
  try {
    const parsedEndpoint = new URL(endpoint);
    if (parsedEndpoint.protocol !== 'https:' || endpoint.length > 2048 ||
        typeof keys?.p256dh !== 'string' || keys.p256dh.length > 256 ||
        typeof keys?.auth !== 'string' || keys.auth.length > 128) {
      res.status(400).json({ error: 'Invalid device notification subscription.' });
      return;
    }
  } catch {
    res.status(400).json({ error: 'Invalid device notification subscription.' });
    return;
  }
  try {
    await savePushSubscription(subscription);
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error('Could not save device notification subscription.');
    res.status(503).json({ error: 'Could not enable device notifications right now.' });
  }
});

app.delete('/api/notifications/subscriptions', requireAuth, requireCsrf, async (req, res) => {
  const endpoint = req.body?.endpoint;
  if (typeof endpoint !== 'string' || endpoint.length > 2048) {
    res.status(400).json({ error: 'Invalid device notification subscription.' });
    return;
  }
  try {
    await removePushSubscription(endpoint);
    res.json({ ok: true });
  } catch {
    res.status(503).json({ error: 'Could not disable device notifications right now.' });
  }
});

app.get('/api/events', requireAuth, async (req, res) => {
  try {
    res.json(await listEventEntries());
  } catch (err) {
    res.status(500).json({ error: 'Could not load event enquiries.' });
  }
});

app.delete('/api/events/:id', requireAuth, requireCsrf, async (req, res) => {
  try {
    const deleted = await removeEventEntry(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'No such event enquiry.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Could not delete event enquiry.');
    res.status(500).json({ error: 'Could not delete that event enquiry.' });
  }
});

app.patch('/api/events/:id/payment', requireAuth, requireCsrf, async (req, res) => {
  const allowed = new Set(['Pending', 'Paid', 'Failed', 'Refunded', 'Not required']);
  const paymentStatus = fieldText(req.body?.paymentStatus, 40);
  const transactionId = fieldText(req.body?.transactionId, 120);
  if (!allowed.has(paymentStatus)) return res.status(400).json({ error: 'Choose a valid payment status.' });
  try {
    const entry = await updateEventPayment(req.params.id, paymentStatus, transactionId);
    if (!entry) return res.status(404).json({ error: 'No such registration.' });
    retryPaymentRowUpdate(entry).catch((error) => console.error('Payment update could not sync to Google Sheets:', error.message));
    return res.json({ ok: true, entry });
  } catch (error) {
    console.error('Could not update registration payment status:', error.message);
    return res.status(500).json({ error: 'Could not update payment status.' });
  }
});

app.get('/api/admin/integrations/google-sheets', requireAuth, (req, res) => {
  res.json({ configured: googleSheetsConfigured(), url: googleSheetsUrl() });
});

app.post('/api/admin/integrations/google-sheets/retry', requireAuth, requireCsrf, async (req, res) => {
  try { res.json(await retryPendingSheetSync()); }
  catch (error) { res.status(503).json({ error: 'Google Sheets retry could not be completed.' }); }
});

app.get('/api/admin/registrations/export', requireAuth, async (req, res) => {
  try {
    const filters = {
      event: fieldText(req.query.event, 140), from: fieldText(req.query.from, 10),
      to: fieldText(req.query.to, 10), paymentStatus: fieldText(req.query.paymentStatus, 40),
    };
    const rows = await eventRegistrationExport(filters);
    const format = req.query.format === 'xlsx' ? 'xlsx' : 'csv';
    if (format === 'csv') {
      const csv = [REGISTRATION_HEADERS, ...rows].map((row) => row.map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(',')).join('\r\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="beanery-registrations.csv"');
      return res.send(`\ufeff${csv}`);
    }
    const escapeXml = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
    const excelRows = [REGISTRATION_HEADERS, ...rows].map((row, rowIndex) => `<row r="${rowIndex + 1}">${row.map((value, col) => `<c r="${String.fromCharCode(65 + col)}${rowIndex + 1}" t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`).join('')}</row>`).join('');
    const files = {
      '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
      '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Registrations" sheetId="1" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      'xl/worksheets/sheet1.xml': `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${excelRows}</sheetData></worksheet>`,
    };
    const archive = zipSync(Object.fromEntries(Object.entries(files).map(([name, value]) => [name, strToU8(value)])));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="beanery-registrations.xlsx"');
    return res.send(Buffer.from(archive));
  } catch (error) {
    console.error('Could not export registrations:', error.message);
    return res.status(500).json({ error: 'Could not export registrations.' });
  }
});

app.get('/api/cron/google-sheets-sync', async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.get('authorization') !== `Bearer ${secret}`) return res.sendStatus(401);
  try { return res.json(await retryPendingSheetSync()); }
  catch { return res.status(503).json({ error: 'Google Sheets retry failed.' }); }
});

/* ---------------------------------------------------------------- uploads -- */

const ALLOWED_TYPES = new Map([
  ['image/webp', '.webp'],
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/avif', '.avif'],
]);

const upload = multer({
  storage: isR2Configured()
    ? multer.memoryStorage()
    : multer.diskStorage({
        destination: (req, file, cb) => cb(null, UPLOADS_DIR),
        filename: (req, file, cb) =>
          cb(null, `${crypto.randomBytes(16).toString('hex')}${ALLOWED_TYPES.get(file.mimetype)}`),
      }),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_TYPES.has(file.mimetype)) {
      cb(new Error('Only WebP, JPEG, PNG or AVIF images are allowed'));
      return;
    }
    cb(null, true);
  },
});

if (fs.existsSync(UPLOADS_DIR)) {
  app.use('/uploads', express.static(UPLOADS_DIR, {
    dotfiles: 'deny',
    fallthrough: false,
    immutable: true,
    maxAge: '1y',
    setHeaders: (res) => {
      res.set('Content-Security-Policy', "default-src 'none'; sandbox");
      res.set('X-Content-Type-Options', 'nosniff');
    },
  }));
}

/* ------------------------------------------------------------------- auth -- */

async function issueSession(req, res, username) {
  const token = await createSession(username);
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    ...sessionCookieOptions(req),
    priority: 'high',
    maxAge: SESSION_TTL_MS,
  });
  res.set('X-CSRF-Token', csrfTokenForSession(token));
  return token;
}

app.post('/api/auth/google', authLimiter, async (req, res) => {
  if (!googleConfigured()) {
    res.status(503).json({ error: 'Google sign-in is not configured on this server' });
    return;
  }
  try {
    const user = await verifyGoogleCredential(req.body?.credential);
    await issueSession(req, res, user.username);
    res.json(user);
  } catch (err) {
    res.status(401).json({ error: err.message });
  }
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  if (googleConfigured()) {
    res.status(403).json({ error: 'This site uses Google sign-in.' });
    return;
  }

  const { username, password } = req.body ?? {};
  const admin = await getAdmin();

  if (!admin) {
    res.status(503).json({ error: 'No admin account yet. Run: npm run admin:password' });
    return;
  }
  if (typeof username !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Username and password are required' });
    return;
  }
  // Always perform the expensive password check so response timing does not
  // reveal whether a submitted username exists.
  const passwordMatches = verifyPassword(password, admin);
  if (username !== admin.username || !passwordMatches) {
    res.status(401).json({ error: 'Incorrect username or password' });
    return;
  }

  await issueSession(req, res, admin.username);
  res.json({ username: admin.username });
});

app.post('/api/auth/logout', requireAuth, requireCsrf, async (req, res) => {
  await destroySession(req.cookies?.[SESSION_COOKIE]);
  res.clearCookie(SESSION_COOKIE, sessionCookieOptions(req));
  res.json({ ok: true });
});

app.get('/api/auth/me', async (req, res) => {
  const sessionToken = req.cookies?.[SESSION_COOKIE];
  const session = await readSession(sessionToken);
  const google = googleConfigured();
  const admin = await getAdmin();
  if (session) res.set('X-CSRF-Token', csrfTokenForSession(sessionToken));
  res.json({
    user: session ? { username: session.username } : null,
    authMode: google ? 'google' : 'password',
    googleClientId: google ? googleClientId() : '',
    googleAllowlistEmpty: google ? googleAllowlistEmpty() : false,
    hasAdmin: Boolean(admin),
  });
});

/* ---------------------------------------------------------------- content -- */

app.get('/api/content', async (req, res) => {
  try {
    const content = await getContent();
    res.json(content);
  } catch (err) {
    console.error('Could not load content:', err);
    res.status(500).json({ error: 'Could not load site content.' });
  }
});

app.put('/api/content', requireAuth, requireCsrf, async (req, res) => {
  try {
    const uploads = await listUploads();
    const uploadUrls = new Set(uploads.map((u) => u.url));
    const current = await getContent();
    const normalised = normaliseContent(req.body, current, uploadUrls);
    const updated = await setContent(normalised);
    res.json(updated);
  } catch (err) {
    console.error('Could not save content:', err);
    res.status(500).json({ error: 'Could not save site content.' });
  }
});

/* ------------------------------------------------------------ upload CRUD -- */

app.get('/api/uploads', requireAuth, async (req, res) => {
  try {
    const uploads = await listUploads();
    res.json(uploads);
  } catch (err) {
    console.error('Could not list uploads:', err);
    res.status(500).json({ error: 'Could not load uploaded images.' });
  }
});

app.post(
  '/api/uploads',
  requireAuth,
  requireCsrf,
  uploadLimiter,
  upload.single('image'),
  async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'No image received' });
      return;
    }

    let fileUrl = '';
    try {
      if (!(await uploadedFileMatchesMime(req.file))) {
        await removeLocalUpload(req.file);
        res.status(400).json({ error: 'The uploaded file contents do not match a supported image type.' });
        return;
      }

      const ext = ALLOWED_TYPES.get(req.file.mimetype);
      const id = crypto.randomBytes(16).toString('hex');

      if (isR2Configured()) {
        const filename = `${id}${ext}`;
        fileUrl = await uploadToR2(filename, req.file.buffer, req.file.mimetype);
      } else {
        fileUrl = `/uploads/${req.file.filename}`;
      }

      const entry = await addUpload({
        id,
        url: fileUrl,
        name: String(req.file.originalname || '').slice(0, 120),
        size: req.file.size,
        uploadedAt: new Date().toISOString(),
      });

      res.status(201).json(entry);
    } catch (err) {
      await removeLocalUpload(req.file);
      if (isR2Configured() && fileUrl) await deleteFromR2(path.basename(fileUrl));
      console.error('Could not store upload:', err);
      res.status(500).json({ error: 'Could not store that image.' });
    }
  },
);

app.delete('/api/uploads/:id', requireAuth, requireCsrf, async (req, res) => {
  try {
    const entry = await removeUpload(req.params.id);
    if (!entry) {
      res.status(404).json({ error: 'No such upload' });
      return;
    }

    const content = await getContent();
    const images = Object.fromEntries(
      Object.entries(content.images || {}).filter(([, url]) => url !== entry.url),
    );
    const upcomingEvents = Array.isArray(content.upcomingEvents)
      ? content.upcomingEvents.map((ev) => (ev.image === entry.url ? { ...ev, image: '' } : ev))
      : undefined;
    await setContent({ ...content, images, ...(upcomingEvents ? { upcomingEvents } : {}) });

    if (isR2Configured()) {
      const filename = path.basename(entry.url);
      await deleteFromR2(filename);
    } else {
      fs.rm(path.join(UPLOADS_DIR, path.basename(entry.url)), { force: true }, () => {});
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('Could not delete upload:', err);
    res.status(500).json({ error: 'Could not delete that image.' });
  }
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

/* -------------------------------------------------------- built site (prod) */

if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^\/admin\/?$/, (req, res) => res.sendFile(path.join(distDir, 'admin.html')));
  app.use((req, res, next) => {
    const passThrough =
      req.method !== 'GET' || req.path.startsWith('/api/') || req.path.startsWith('/uploads/');
    if (passThrough) {
      next();
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Error handling
app.use((err, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err?.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ error: 'Images must be 8 MB or smaller.' });
    return;
  }
  if (err?.message === 'Only WebP, JPEG, PNG or AVIF images are allowed') {
    res.status(400).json({ error: err.message });
    return;
  }
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }
  console.error('Unhandled request error:', err);
  res.status(500).json({ error: 'Request failed.' });
});

// Standalone server start (when not running as a Vercel serverless function)
if (!process.env.VERCEL && !process.env.NOW_REGION) {
  app.listen(PORT, '0.0.0.0', async () => {
    console.log(`Beanery API on http://localhost:${PORT}`);
    if (googleConfigured()) {
      console.log('Sign-in: Google');
      if (googleAllowlistEmpty()) {
        console.log('  WARNING: ADMIN_EMAILS is empty, so nobody can sign in yet.');
      }
    } else {
      console.log('Sign-in: username and password (set GOOGLE_CLIENT_ID for Google)');
      const admin = await getAdmin();
      if (!admin) {
        console.log('  No admin account yet - create one with: npm run admin:password');
      }
    }
  });
}

export default app;
