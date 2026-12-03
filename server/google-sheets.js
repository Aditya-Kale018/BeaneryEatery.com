import { GoogleAuth } from 'google-auth-library';
import { listUnsyncedEventEntries, listEventEntries, markEventSheetsSynced } from './store.js';

const SHEET_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
export const REGISTRATION_HEADERS = [
  'Registration ID', 'Customer Name', 'Mobile Number', 'Email Address', 'Event Name',
  'Ticket Category', 'Ticket Quantity', 'Total Amount', 'Payment Status', 'Transaction ID',
  'Registration Date', 'Registration Time',
];
let authClientPromise;

export function googleSheetsConfigured() {
  return Boolean(process.env.GOOGLE_SHEETS_SPREADSHEET_ID && process.env.GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON);
}

export function googleSheetsUrl() {
  const id = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  return id ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/edit` : '';
}

async function client() {
  if (!authClientPromise) {
    authClientPromise = (async () => {
      const credentials = JSON.parse(process.env.GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON);
      if (!credentials.client_email || !credentials.private_key) throw new Error('Google Sheets service account credentials are incomplete.');
      return new GoogleAuth({ credentials, scopes: [SHEET_SCOPE] }).getClient();
    })().catch((error) => { authClientPromise = null; throw error; });
  }
  return authClientPromise;
}

function apiUrl(id, suffix = '') {
  return `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}${suffix}`;
}

function tabTitle(eventName) {
  const title = String(eventName || 'Event').replace(/[\[\]*?/\\:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
  return title && title !== 'All Registrations' ? title : 'Event registrations';
}

async function getSheetMap(api, id) {
  const response = await api.request({ url: apiUrl(id, '?fields=sheets.properties(sheetId,title)'), method: 'GET', timeout: 12000 });
  return new Map((response.data.sheets || []).map((sheet) => [sheet.properties.title, sheet.properties.sheetId]));
}

async function ensureTabs(api, id, titles) {
  let sheets = await getSheetMap(api, id);
  const needed = [...new Set(['All Registrations', ...titles])].filter((title) => !sheets.has(title));
  if (needed.length) {
    await api.request({
      url: apiUrl(id, ':batchUpdate'), method: 'POST', timeout: 12000,
      data: { requests: needed.map((title) => ({ addSheet: { properties: { title } } })) },
    });
    sheets = await getSheetMap(api, id);
  }
  for (const title of new Set(['All Registrations', ...titles])) {
    const escaped = title.replaceAll("'", "''");
    const existing = await api.request({ url: apiUrl(id, `/values/'${encodeURIComponent(escaped)}'!A1:L1`), method: 'GET', timeout: 10000 });
    if (!existing.data?.values?.length) {
      await api.request({
        url: `${apiUrl(id, `/values/'${encodeURIComponent(escaped)}'!A1:L1`)}?valueInputOption=RAW`,
        method: 'PUT', timeout: 10000, data: { majorDimension: 'ROWS', values: [REGISTRATION_HEADERS] },
      });
    }
  }
  return sheets;
}

function rowFor(entry) {
  const date = new Date(entry.submittedAt || Date.now());
  return [
    entry.id, entry.name, entry.phone, entry.email || '', entry.eventType,
    entry.ticketCategory || '', entry.ticketQuantity || entry.guestCount || '', Number(entry.totalAmount || 0),
    entry.paymentStatus || 'Not recorded', entry.transactionId || '',
    date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
    date.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  ];
}

async function upsertRow(api, id, title, entry) {
  const escaped = title.replaceAll("'", "''");
  const range = `'${encodeURIComponent(escaped)}'!A:A`;
  const response = await api.request({ url: apiUrl(id, `/values/${range}`), method: 'GET', timeout: 12000 });
  const rows = response.data.values || [];
  const existingIndex = rows.findIndex((row, index) => index > 0 && row[0] === entry.id);
  const values = [rowFor(entry)];
  if (existingIndex >= 0) {
    const rowNum = existingIndex + 1;
    await api.request({
      url: `${apiUrl(id, `/values/'${encodeURIComponent(escaped)}'!A${rowNum}:L${rowNum}`)}?valueInputOption=RAW`,
      method: 'PUT', timeout: 12000, data: { majorDimension: 'ROWS', values },
    });
  } else {
    await api.request({
      url: `${apiUrl(id, `/values/'${encodeURIComponent(escaped)}'!A:L:append`)}?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      method: 'POST', timeout: 12000, data: { majorDimension: 'ROWS', values },
    });
  }
}

export async function syncEventRegistration(entry) {
  if (!googleSheetsConfigured()) return false;
  if (!entry.ticketCategory) return false;
  const id = process.env.GOOGLE_SHEETS_SPREADSHEET_ID.trim();
  const api = await client();
  const eventTab = tabTitle(entry.eventType);
  await ensureTabs(api, id, [eventTab]);
  // Upserting by the unique database ID makes retries safe even if only one tab was updated.
  await upsertRow(api, id, 'All Registrations', entry);
  if (eventTab !== 'All Registrations') await upsertRow(api, id, eventTab, entry);
  await markEventSheetsSynced(entry.id);
  return true;
}

export async function retryPendingSheetSync(limit = 100) {
  if (!googleSheetsConfigured()) return { configured: false, synced: 0, failed: 0 };
  const pending = (await listUnsyncedEventEntries()).slice(0, limit);
  let synced = 0;
  let failed = 0;
  for (const entry of pending) {
    try { await syncEventRegistration(entry); synced += 1; }
    catch (error) { failed += 1; console.error(`Google Sheets sync failed for registration ${entry.id}:`, error.message); }
  }
  return { configured: true, synced, failed };
}

export async function retryPaymentRowUpdate(entry) {
  return syncEventRegistration(entry);
}

export async function eventRegistrationExport(filters = {}) {
  const rows = await listEventEntries();
  return rows.filter((entry) => {
    if (!entry.ticketCategory) return false;
    if (filters.event && entry.eventType !== filters.event) return false;
    const day = String(entry.submittedAt || '').slice(0, 10);
    if (filters.from && day < filters.from) return false;
    if (filters.to && day > filters.to) return false;
    if (filters.paymentStatus && entry.paymentStatus !== filters.paymentStatus) return false;
    return true;
  }).map((entry) => rowFor(entry));
}
