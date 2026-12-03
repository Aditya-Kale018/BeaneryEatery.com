import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cloneDefaults, DISTRICT_RESERVATION_URL } from '../shared/content-defaults.js';
import { getDb, isDbConfigured, initDb } from './db.js';

/**
 * Persistence for content, admin account, and uploads.
 * If DATABASE_URL is set, stores in Neon Postgres.
 * Otherwise, falls back to JSON file storage in server/data/content.json.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.join(here, 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DATA_FILE = path.join(DATA_DIR, 'content.json');
const SEED_FILE = path.join(DATA_DIR, 'seed.json');
const LEGACY_RESERVATION_URL = 'https://www.google.com/maps/reserve/v/dine/c/pclcfD0uASk';

function migrateContent(content) {
  if (content?.site?.reserveUrl !== LEGACY_RESERVATION_URL) return content;
  return { ...content, site: { ...content.site, reserveUrl: DISTRICT_RESERVATION_URL } };
}

function emptyDb() {
  return { admin: null, content: cloneDefaults(), uploads: [], events: [] };
}

function loadSeed() {
  if (!fs.existsSync(SEED_FILE)) return emptyDb();
  try {
    const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
    return {
      ...emptyDb(),
      content: seed.content || cloneDefaults(),
      uploads: Array.isArray(seed.uploads) ? seed.uploads : [],
    };
  } catch (err) {
    console.error(`seed.json is unreadable (${err.message}); using built-in defaults`);
    return emptyDb();
  }
}

export async function addEventEntry(entry) {
  if (isDbConfigured()) {
    await initDb();
    const sql = getDb();
    const rows = await sql`
      INSERT INTO beanery_event_entries (id, name, phone, email, event_type, guest_count, preferred_date, preferred_time, message, submitted_at, ticket_category, ticket_quantity, total_amount, payment_status, transaction_id)
      VALUES (${entry.id}, ${entry.name}, ${entry.phone}, ${entry.email}, ${entry.eventType}, ${entry.guestCount}, ${entry.preferredDate}, ${entry.preferredTime}, ${entry.message}, ${entry.submittedAt}, ${entry.ticketCategory || ''}, ${entry.ticketQuantity || 0}, ${entry.totalAmount || 0}, ${entry.paymentStatus || 'Not recorded'}, ${entry.transactionId || ''})
      RETURNING *
    `;
    return eventFromRow(rows[0]);
  }
  const db = loadFromFile();
  db.events.unshift(entry);
  saveToFile();
  return entry;
}

function normalizeEventRecord(record) {
  const oldTicket = /Ticket: (.*?); quantity: (\d+); total: (?:₹|Free)?([\d,]*)/.exec(record.message || '');
  return {
    ...record,
    ticketCategory: record.ticketCategory || oldTicket?.[1] || '',
    ticketQuantity: Number(record.ticketQuantity || oldTicket?.[2] || 0),
    totalAmount: Number(record.totalAmount || oldTicket?.[3]?.replaceAll(',', '') || 0),
    paymentStatus: record.paymentStatus || (oldTicket?.[3] ? (Number(oldTicket[3].replaceAll(',', '')) ? 'Pending' : 'Not required') : 'Not recorded'),
  };
}

function eventFromRow(row) {
  return normalizeEventRecord({
    id: row.id, name: row.name, phone: row.phone, email: row.email,
    eventType: row.event_type,
    guestCount: row.guest_count == null ? null : Number(row.guest_count),
    preferredDate: row.preferred_date,
    preferredTime: row.preferred_time, message: row.message,
    submittedAt: row.submitted_at instanceof Date ? row.submitted_at.toISOString() : row.submitted_at,
    ticketCategory: row.ticket_category || '',
    ticketQuantity: Number(row.ticket_quantity || 0),
    totalAmount: Number(row.total_amount || 0),
    paymentStatus: row.payment_status || '',
    transactionId: row.transaction_id || '',
    sheetsSyncedAt: row.sheets_synced_at instanceof Date ? row.sheets_synced_at.toISOString() : row.sheets_synced_at || '',
  });
}

export async function listEventEntries() {
  if (isDbConfigured()) {
    await initDb();
    const sql = getDb();
    const rows = await sql`SELECT * FROM beanery_event_entries ORDER BY submitted_at DESC`;
    return rows.map(eventFromRow);
  }
  return (loadFromFile().events || []).map(normalizeEventRecord);
}

export async function listUnsyncedEventEntries() {
  if (isDbConfigured()) {
    await initDb();
    return (await getDb()`SELECT * FROM beanery_event_entries WHERE sheets_synced_at IS NULL AND (ticket_category <> '' OR message LIKE 'Ticket: %') ORDER BY submitted_at ASC LIMIT 100`).map(eventFromRow);
  }
  return (loadFromFile().events || []).filter((entry) => !entry.sheetsSyncedAt && (entry.ticketCategory || /^Ticket: /.test(entry.message || ''))).slice(-100).map(normalizeEventRecord);
}

export async function markEventSheetsSynced(id) {
  const syncedAt = new Date().toISOString();
  if (isDbConfigured()) {
    await initDb();
    await getDb()`UPDATE beanery_event_entries SET sheets_synced_at = ${syncedAt} WHERE id = ${id}`;
    return;
  }
  const db = loadFromFile();
  const entry = db.events.find((row) => row.id === id);
  if (entry) entry.sheetsSyncedAt = syncedAt;
  saveToFile();
}

export async function updateEventPayment(id, paymentStatus, transactionId) {
  if (isDbConfigured()) {
    await initDb();
    const rows = await getDb()`UPDATE beanery_event_entries SET payment_status = ${paymentStatus}, transaction_id = ${transactionId}, sheets_synced_at = NULL WHERE id = ${id} RETURNING *`;
    return rows[0] ? eventFromRow(rows[0]) : null;
  }
  const db = loadFromFile();
  const entry = db.events.find((row) => row.id === id);
  if (!entry) return null;
  entry.paymentStatus = paymentStatus;
  entry.transactionId = transactionId;
  entry.sheetsSyncedAt = '';
  saveToFile();
  return entry;
}

export async function removeEventEntry(id) {
  if (isDbConfigured()) {
    await initDb();
    const sql = getDb();
    const rows = await sql`
      DELETE FROM beanery_event_entries
      WHERE id = ${id}
      RETURNING id
    `;
    return rows.length > 0;
  }
  const db = loadFromFile();
  const remaining = (db.events || []).filter((entry) => entry.id !== id);
  if (remaining.length === (db.events || []).length) return false;
  db.events = remaining;
  saveToFile();
  return true;
}

export async function savePushSubscription(subscription) {
  if (!isDbConfigured()) throw new Error('Push notifications require the configured database.');
  await initDb();
  const sql = getDb();
  await sql`
    INSERT INTO beanery_push_subscriptions (endpoint, subscription, updated_at)
    VALUES (${subscription.endpoint}, ${JSON.stringify(subscription)}, NOW())
    ON CONFLICT (endpoint) DO UPDATE
    SET subscription = EXCLUDED.subscription, updated_at = NOW()
  `;
}

export async function listPushSubscriptions() {
  if (!isDbConfigured()) return [];
  await initDb();
  const sql = getDb();
  const rows = await sql`SELECT subscription FROM beanery_push_subscriptions`;
  return rows.map((row) => typeof row.subscription === 'string' ? JSON.parse(row.subscription) : row.subscription);
}

export async function removePushSubscription(endpoint) {
  if (!isDbConfigured()) return;
  await initDb();
  const sql = getDb();
  await sql`DELETE FROM beanery_push_subscriptions WHERE endpoint = ${endpoint}`;
}

function ensureDirs() {
  try {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  } catch {}
}

let fileDb = null;
let loadedMtimeMs = 0;

function changedOnDisk() {
  try {
    return fs.statSync(DATA_FILE).mtimeMs !== loadedMtimeMs;
  } catch {
    return true;
  }
}

function loadFromFile() {
  if (fileDb && !changedOnDisk()) return fileDb;
  ensureDirs();
  if (fs.existsSync(DATA_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
      fileDb = { ...emptyDb(), ...parsed };
      loadedMtimeMs = fs.statSync(DATA_FILE).mtimeMs;
    } catch (err) {
      const backup = `${DATA_FILE}.corrupt-${Date.now()}`;
      try {
        fs.renameSync(DATA_FILE, backup);
      } catch {}
      console.error(`content.json was unreadable (${err.message}); moved to ${backup}`);
      fileDb = loadSeed();
      saveToFile();
    }
  } else {
    fileDb = loadSeed();
    saveToFile();
  }
  return fileDb;
}

function saveToFile() {
  ensureDirs();
  const tmp = `${DATA_FILE}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(fileDb, null, 2));
    fs.renameSync(tmp, DATA_FILE);
    loadedMtimeMs = fs.statSync(DATA_FILE).mtimeMs;
  } catch (err) {
    console.error('Error saving to local content.json:', err.message);
  }
}

export async function getContent() {
  if (isDbConfigured()) {
    await initDb();
    const sql = getDb();
    const rows = await sql`SELECT value FROM beanery_content WHERE key = 'main'`;
    if (rows.length > 0) {
      const content = typeof rows[0].value === 'string' ? JSON.parse(rows[0].value) : rows[0].value;
      return migrateContent(content);
    }
    return cloneDefaults();
  }
  return migrateContent(loadFromFile().content);
}

export async function setContent(content) {
  if (isDbConfigured()) {
    await initDb();
    const sql = getDb();
    await sql`
      INSERT INTO beanery_content (key, value, updated_at)
      VALUES ('main', ${JSON.stringify(content)}, NOW())
      ON CONFLICT (key) DO UPDATE
      SET value = EXCLUDED.value, updated_at = NOW()
    `;
    return content;
  }
  loadFromFile().content = content;
  saveToFile();
  return content;
}

export async function getAdmin() {
  if (isDbConfigured()) {
    await initDb();
    const sql = getDb();
    const rows = await sql`SELECT username, salt, key FROM beanery_admin LIMIT 1`;
    if (rows.length > 0) {
      return {
        username: rows[0].username,
        salt: rows[0].salt,
        key: rows[0].key,
      };
    }
    return null;
  }
  return loadFromFile().admin;
}

export async function setAdmin(admin) {
  if (isDbConfigured()) {
    await initDb();
    const sql = getDb();
    if (!admin) {
      await sql`DELETE FROM beanery_admin`;
      return null;
    }
    await sql`
      INSERT INTO beanery_admin (username, salt, key)
      VALUES (${admin.username}, ${admin.salt}, ${admin.key})
      ON CONFLICT (username) DO UPDATE
      SET salt = EXCLUDED.salt, key = EXCLUDED.key
    `;
    return admin;
  }
  loadFromFile().admin = admin;
  saveToFile();
  return admin;
}

export async function listUploads() {
  if (isDbConfigured()) {
    await initDb();
    const sql = getDb();
    const rows = await sql`
      SELECT id, url, name, size, uploaded_at as "uploadedAt"
      FROM beanery_uploads
      ORDER BY uploaded_at DESC
    `;
    return rows.map((r) => ({
      ...r,
      size: Number(r.size),
      uploadedAt: new Date(r.uploadedAt).toISOString(),
    }));
  }
  return loadFromFile().uploads;
}

export async function addUpload(entry) {
  if (isDbConfigured()) {
    await initDb();
    const sql = getDb();
    await sql`
      INSERT INTO beanery_uploads (id, url, name, size, uploaded_at)
      VALUES (${entry.id}, ${entry.url}, ${entry.name}, ${entry.size}, ${entry.uploadedAt})
      ON CONFLICT (id) DO UPDATE
      SET url = EXCLUDED.url, name = EXCLUDED.name, size = EXCLUDED.size, uploaded_at = EXCLUDED.uploaded_at
    `;
    return entry;
  }
  loadFromFile().uploads.unshift(entry);
  saveToFile();
  return entry;
}

export async function removeUpload(id) {
  if (isDbConfigured()) {
    await initDb();
    const sql = getDb();
    const rows = await sql`
      DELETE FROM beanery_uploads
      WHERE id = ${id}
      RETURNING id, url, name, size, uploaded_at as "uploadedAt"
    `;
    return rows[0] || null;
  }
  const data = loadFromFile();
  const index = data.uploads.findIndex((u) => u.id === id);
  if (index === -1) return null;
  const [entry] = data.uploads.splice(index, 1);
  saveToFile();
  return entry;
}
