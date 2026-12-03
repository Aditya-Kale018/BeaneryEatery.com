import { DEFAULT_CONTENT, DIETS } from '../shared/content-defaults.js';

/**
 * Normalises whatever the admin UI posts into the exact shape the site renders.
 *
 * This is deliberately a whitelist rather than a schema check: unknown keys are
 * dropped and missing ones fall back to the current value, so a stale or partial
 * payload can never leave the site with a hole in it.
 */

const MAX_TEXT = 4000;

export function normaliseGuestCount(value) {
  const count = Number(value);
  return Number.isInteger(count) && count >= 1 && count <= 500 ? count : null;
}

function text(value, fallback = '') {
  if (typeof value !== 'string') return fallback;
  return value.replace(/\r\n/g, '\n').slice(0, MAX_TEXT);
}

function url(value, fallback = '') {
  const raw = text(value, fallback).trim().slice(0, 2048);
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    const localHttp = parsed.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
    if ((parsed.protocol !== 'https:' && !localHttp) || parsed.username || parsed.password) {
      return fallback;
    }
    return raw;
  } catch {
    return fallback;
  }
}

function slug(value, fallback) {
  const raw = text(value, '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
  return raw || fallback;
}

function menuItem(raw) {
  return {
    name: text(raw?.name).trim(),
    description: text(raw?.description).trim(),
    price: text(raw?.price, '').trim().slice(0, 40),
    diet: DIETS.includes(raw?.diet) ? raw.diet : 'V',
  };
}

function menuGroup(raw, index) {
  const items = Array.isArray(raw?.items) ? raw.items : [];
  return {
    id: slug(raw?.id, `group-${index + 1}`),
    number: text(raw?.number, String(index + 1).padStart(2, '0')).trim().slice(0, 8),
    title: text(raw?.title).trim(),
    note: text(raw?.note).trim(),
    // An item with no name has nothing to render, so drop it rather than
    // leaving a blank row on the menu.
    items: items.map(menuItem).filter((i) => i.name),
  };
}

function page(raw, fallback) {
  const out = {};
  for (const key of Object.keys(fallback)) {
    out[key] = text(raw?.[key], fallback[key]);
  }
  return out;
}

function images(raw, uploadUrls) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [slotId, value] of Object.entries(raw)) {
    if (typeof value !== 'string' || !value) continue;
    const source = value.trim().slice(0, 2048);

    // Uploaded files may be relative server URLs. An admin may also paste a
    // public image link, but never persist executable or local-file schemes.
    if (uploadUrls.has(source)) {
      out[slotId] = source;
      continue;
    }

    try {
      const parsed = new URL(source);
      const localHttp = parsed.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
      if ((parsed.protocol !== 'https:' && !localHttp) || parsed.username || parsed.password) continue;
      out[slotId] = source;
    } catch {
      // Ignore malformed links and leave the slot on its bundled photograph.
    }
  }
  return out;
}

function imagePositions(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;

  for (const [slotId, value] of Object.entries(raw).slice(0, 200)) {
    if (!slotId || slotId.length > 80 || !value || typeof value !== 'object') continue;
    if (!Number.isFinite(value.x) || !Number.isFinite(value.y)) continue;

    out[slotId] = {
      x: Math.round(Math.max(-50, Math.min(50, value.x))),
      y: Math.round(Math.max(-50, Math.min(50, value.y))),
    };
  }

  return out;
}

function journalEntries(raw, uploadUrls) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 100).map((entry, index) => {
    const id = slug(entry?.id, `journal-${index + 1}`);
    const imageSource = typeof entry?.image === 'string' ? entry.image.trim() : '';
    const image = uploadUrls.has(imageSource) ? imageSource : url(imageSource);
    return {
      id,
      title: text(entry?.title).trim().slice(0, 180),
      category: text(entry?.category).trim().slice(0, 60),
      date: text(entry?.date).trim().slice(0, 40),
      read: text(entry?.read).trim().slice(0, 30),
      dek: text(entry?.dek).trim().slice(0, 500),
      body: text(entry?.body).trim().slice(0, MAX_TEXT),
      image,
    };
  });
}

function upcomingEventImage(raw, uploadUrls) {
  const imageSource = typeof raw === 'string' ? raw.trim().slice(0, 2048) : '';
  if (!imageSource) return '';
  if (uploadUrls.has(imageSource)) return imageSource;
  if (/^\/[a-zA-Z0-9._-]+\.(png|jpe?g|webp|avif)$/i.test(imageSource)) return imageSource;
  return url(imageSource);
}

function upcomingEventTickets(raw) {
  const list = Array.isArray(raw) ? raw.slice(0, 6) : [];
  const normalised = list
    .map((item, index) => {
      const label = text(item?.label).trim().slice(0, 80);
      if (!label) return null;
      const numericPrice = Number(item?.price);
      const price = Number.isFinite(numericPrice)
        ? Math.round(Math.max(0, Math.min(100000, numericPrice)))
        : 0;
      return {
        id: slug(item?.id, `ticket-${index + 1}`),
        label,
        note: text(item?.note).trim().slice(0, 140),
        price,
      };
    })
    .filter(Boolean);

  if (normalised.length > 0) return normalised;
  return [
    {
      id: 'standard',
      label: 'Standard Registration',
      note: 'Includes event entry',
      price: 0,
    },
  ];
}

function isoDateOrEmpty(value) {
  const trimmed = text(value).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return '';
  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== trimmed) return '';
  return trimmed;
}

function upcomingEvents(raw, uploadUrls) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 50).map((entry, index) => {
    const id = slug(entry?.id, `event-${index + 1}`);
    const date = isoDateOrEmpty(entry?.date);
    const rawEnd = isoDateOrEmpty(entry?.endDate);
    const endDate = rawEnd && (!date || rawEnd >= date) ? rawEnd : date;
    const rawMax = Number(entry?.maxGuests);
    const maxGuests = Number.isInteger(rawMax) ? Math.max(1, Math.min(50, rawMax)) : 6;
    return {
      id,
      title: text(entry?.title).trim().slice(0, 140),
      subtitle: text(entry?.subtitle, 'Upcoming gathering · Beanery Pune').trim().slice(0, 120),
      date,
      endDate,
      timeLabel: text(entry?.timeLabel).trim().slice(0, 80),
      venue: text(entry?.venue, 'Senapati Bapat Road, Pune').trim().slice(0, 140),
      description: text(entry?.description).trim().slice(0, 1000),
      image: upcomingEventImage(entry?.image, uploadUrls),
      maxGuests,
      published: entry?.published !== false,
      tickets: upcomingEventTickets(entry?.tickets),
    };
  });
}

function eventGalleryEntries(raw, uploadUrls) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).map((entry, index) => ({
    id: slug(entry?.id, `gallery-event-${index + 1}`),
    title: text(entry?.title).trim().slice(0, 140),
    date: isoDateOrEmpty(entry?.date),
    description: text(entry?.description).trim().slice(0, 500),
    published: entry?.published !== false,
    photos: (Array.isArray(entry?.photos) ? entry.photos : []).slice(0, 40).map((photo, photoIndex) => {
      const source = typeof photo?.url === 'string' ? photo.url.trim().slice(0, 2048) : '';
      return {
        id: slug(photo?.id, `photo-${photoIndex + 1}`),
        url: uploadUrls.has(source) ? source : url(source),
        alt: text(photo?.alt).trim().slice(0, 180),
      };
    }).filter((photo) => photo.url),
  })).filter((entry) => entry.title);
}

export function normaliseContent(input, current, uploadUrls) {
  const base = current ?? DEFAULT_CONTENT;
  const groups = Array.isArray(input?.menu?.groups) ? input.menu.groups : base.menu.groups;

  const pages = {};
  for (const [key, fallback] of Object.entries(DEFAULT_CONTENT.pages)) {
    pages[key] = page(input?.pages?.[key] ?? base.pages?.[key], fallback);
  }

  return {
    site: {
      reserveUrl: url(input?.site?.reserveUrl, base.site.reserveUrl),
      mapsUrl: url(input?.site?.mapsUrl, base.site.mapsUrl),
      instagramUrl: url(input?.site?.instagramUrl, base.site.instagramUrl),
      liveMenuUrl: url(input?.site?.liveMenuUrl, base.site.liveMenuUrl),
    },
    pages,
    menu: {
      ...page(input?.menu ?? base.menu, {
        eyebrowLeft: DEFAULT_CONTENT.menu.eyebrowLeft,
        eyebrowRight: DEFAULT_CONTENT.menu.eyebrowRight,
        kicker: DEFAULT_CONTENT.menu.kicker,
        titleLine1: DEFAULT_CONTENT.menu.titleLine1,
        titleLine2: DEFAULT_CONTENT.menu.titleLine2,
        intro: DEFAULT_CONTENT.menu.intro,
        legendNote: DEFAULT_CONTENT.menu.legendNote,
      }),
      groups: groups.map(menuGroup).filter((g) => g.title),
    },
    journal: journalEntries(input?.journal ?? base.journal, uploadUrls),
    upcomingEvents: upcomingEvents(
      input?.upcomingEvents ?? base.upcomingEvents ?? DEFAULT_CONTENT.upcomingEvents,
      uploadUrls,
    ),
    eventGallery: eventGalleryEntries(input?.eventGallery ?? base.eventGallery ?? [], uploadUrls),
    images: images(input?.images, uploadUrls),
    imagePositions: imagePositions(input?.imagePositions ?? base.imagePositions),
  };
}
