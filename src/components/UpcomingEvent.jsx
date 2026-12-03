import React from 'react';
import { createPortal } from 'react-dom';
import { API_BASE } from '../lib/apiBase';
import { useContent } from '../content/ContentProvider';
import {
  formatEventDateLabel,
  getActiveUpcomingEvents,
} from '../../shared/content-defaults.js';
import './UpcomingEvent.css';

const DISMISS_KEY = 'dismissed-upcoming-events';

function requestedEventSlug() {
  const pathMatch = /^\/events\/([^/?#]+)\/?$/i.exec(window.location.pathname || '');
  if (pathMatch?.[1]) return decodeURIComponent(pathMatch[1]);
  const hashQuery = window.location.hash.split('?')[1] || '';
  const searchQuery = window.location.search.slice(1);
  return (
    new URLSearchParams(hashQuery).get('event') ||
    new URLSearchParams(searchQuery).get('event') ||
    ''
  );
}

export default function UpcomingEvent({ page }) {
  const content = useContent();
  const [now, setNow] = React.useState(() => new Date());
  const [open, setOpen] = React.useState(false);
  const [introFinished, setIntroFinished] = React.useState(false);
  const [selectedEventId, setSelectedEventId] = React.useState(() => requestedEventSlug());
  const [sent, setSent] = React.useState(false);
  const [submittedSummary, setSubmittedSummary] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [ticketIndex, setTicketIndex] = React.useState(0);
  const [quantity, setQuantity] = React.useState(1);
  const [shared, setShared] = React.useState(false);
  const [posterFailed, setPosterFailed] = React.useState(false);

  // Re-evaluate active events periodically so an open tab hides events right after their date ends.
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const activeEvents = React.useMemo(
    () => getActiveUpcomingEvents(content.upcomingEvents, now),
    [content.upcomingEvents, now],
  );

  const selectedEvent = React.useMemo(
    () => activeEvents.find((ev) => ev.id === selectedEventId) || activeEvents[0] || null,
    [activeEvents, selectedEventId],
  );

  React.useEffect(() => {
    if (activeEvents.length === 0) {
      setOpen(false);
      return;
    }
    if (selectedEvent && selectedEvent.id !== selectedEventId) {
      setSelectedEventId(selectedEvent.id);
    }
  }, [activeEvents, selectedEvent, selectedEventId]);

  React.useEffect(() => {
    setTicketIndex(0);
    setQuantity(1);
    setError('');
    setPosterFailed(false);
    setShared(false);
  }, [selectedEvent?.id]);

  React.useEffect(() => {
    const slug = requestedEventSlug();
    const isDirect = Boolean(slug) && activeEvents.some((ev) => ev.id === slug);
    // Keep the existing registration modal available by direct event link or
    // the floating control; never interrupt a homepage visit with an auto-open.
    const shouldOpenPopup = activeEvents.length > 0 && isDirect;

    const intro = document.querySelector('[data-site-intro]');
    if (!intro || getComputedStyle(intro).visibility === 'hidden') {
      setIntroFinished(true);
      if (shouldOpenPopup) setOpen(true);
      return undefined;
    }

    let shown = false;
    const showPopup = () => {
      if (shown) return;
      shown = true;
      setIntroFinished(true);
      if (shouldOpenPopup) setOpen(true);
    };
    const onIntroEnd = (event) => {
      if (event.target === intro && event.animationName === 'bnIntroCurtain') showPopup();
    };
    intro.addEventListener('animationend', onIntroEnd);
    const fallbackDelay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 100 : 3000;
    const fallback = window.setTimeout(showPopup, fallbackDelay);
    return () => {
      intro.removeEventListener('animationend', onIntroEnd);
      window.clearTimeout(fallback);
    };
  }, [activeEvents.length]);

  const close = React.useCallback(() => {
    setOpen(false);
    sessionStorage.setItem(DISMISS_KEY, '1');
  }, []);

  React.useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, close]);

  if (!selectedEvent) return null;

  const tickets =
    Array.isArray(selectedEvent.tickets) && selectedEvent.tickets.length > 0
      ? selectedEvent.tickets
      : [{ id: 'standard', label: 'Standard Registration', note: 'Includes event entry', price: 0 }];
  const currentTicket = tickets[ticketIndex] || tickets[0];
  const maxGuests = Math.max(1, Math.min(50, Number(selectedEvent.maxGuests) || 6));
  const guestOptions = Array.from({ length: maxGuests }, (_, idx) => idx + 1);
  const totalAmount = (Number(currentTicket.price) || 0) * quantity;
  const dateLabel = formatEventDateLabel(selectedEvent.date, selectedEvent.endDate);
  const eventShareUrl = `${window.location.origin}/events/${encodeURIComponent(selectedEvent.id)}`;
  const cropFocus = content.imagePositions?.[`upcoming-${selectedEvent.id}`];
  const posterPosition = cropFocus
    ? `${50 + cropFocus.x}% ${50 + cropFocus.y}%`
    : undefined;

  const share = async () => {
    try {
      await navigator.clipboard.writeText(eventShareUrl);
      setShared(true);
      window.setTimeout(() => setShared(false), 2200);
    } catch {
      setError('Could not copy the event link. Please check clipboard permissions.');
    }
  };

  const selectEvent = (ev) => {
    setSelectedEventId(ev.id);
    setSent(false);
    setSubmittedSummary(null);
    setError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const guestName = String(form.get('name') || '').trim();

    const payload = {
      upcomingEventId: selectedEvent.id,
      name: guestName,
      email: String(form.get('email') || '').trim(),
      phone: String(form.get('phone') || '').trim(),
      eventType: selectedEvent.title,
      guestCount: Number(quantity),
      preferredDate: selectedEvent.date,
      preferredTime: selectedEvent.timeLabel || '',
      message: `Ticket: ${currentTicket.label}; quantity: ${quantity}; total: ₹${totalAmount}`,
    };

    try {
      const response = await fetch(`${API_BASE}/api/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const responseText = await response.text();
      let data = null;
      try {
        data = responseText ? JSON.parse(responseText) : null;
      } catch {
        data = null;
      }
      if (!data || typeof data !== 'object') {
        throw new Error(
          response.ok
            ? 'The registration service returned an unexpected response. Please try again.'
            : `Registration could not be submitted (HTTP ${response.status}). Please try again.`,
        );
      }
      if (!response.ok) {
        throw new Error(data.error || 'Registration could not be submitted.');
      }
      setSubmittedSummary({
        eventTitle: selectedEvent.title,
        dateLabel,
        name: guestName,
        ticket: currentTicket.label,
        quantity,
        total: totalAmount,
      });
      setSent(true);
    } catch (err) {
      setError(err.message || 'We could not send your registration just now. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {!open &&
        introFinished &&
        createPortal(
          <button
            type="button"
            className="upcoming-event-fab"
            aria-label={
              activeEvents.length > 1
                ? `Open ${activeEvents.length} upcoming events`
                : `Open upcoming event: ${selectedEvent.title}`
            }
            title="Upcoming events"
            onClick={() => setOpen(true)}
          >
            <svg className="upcoming-event-fab__orbit" viewBox="0 0 100 100" aria-hidden="true">
              <defs>
                <path
                  id="upcoming-events-circle"
                  d="M 50,50 m -52,0 a 52,52 0 1,1 104,0 a 52,52 0 1,1 -104,0"
                />
              </defs>
              <text>
                <textPath
                  href="#upcoming-events-circle"
                  startOffset="50%"
                  textAnchor="middle"
                  textLength="324"
                  lengthAdjust="spacing"
                >
                  UPCOMING EVENTS · UPCOMING EVENTS ·
                </textPath>
              </text>
            </svg>
            <span className="upcoming-event-fab__center" aria-hidden="true">
              <svg viewBox="0 0 32 32" focusable="false">
                <rect x="4.5" y="7" width="23" height="20" rx="3" />
                <path d="M10 4.5v5M22 4.5v5M5 13h22M10 18h4m-4 4h8" />
              </svg>
            </span>
          </button>,
          document.body,
        )}

      {open &&
        createPortal(
          <div
            className="event-modal-backdrop"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) close();
            }}
          >
            <section
              className="event-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="upcoming-event-title"
            >
              <button
                type="button"
                className="event-modal__close"
                aria-label="Close event popup"
                onClick={close}
              >
                ×
              </button>

              <div className="event-modal__layout">
                <aside className="event-modal__media">
                  <div className="event-modal__poster-wrap">
                    {selectedEvent.image && !posterFailed ? (
                      <img
                        className="event-modal__poster"
                        src={selectedEvent.image}
                        alt={selectedEvent.title}
                        style={posterPosition ? { objectPosition: posterPosition } : undefined}
                        onError={() => setPosterFailed(true)}
                      />
                    ) : (
                      <div className="event-modal__poster-fallback">
                        <span>{formatEventDateLabel(selectedEvent.date, selectedEvent.endDate, { compact: true }) || 'Beanery'}</span>
                        <strong>{selectedEvent.title}</strong>
                        <small>{selectedEvent.venue || 'Senapati Bapat Road, Pune'}</small>
                      </div>
                    )}
                  </div>
                  <div className="event-modal__media-meta">
                    <p className="event-modal__venue">
                      {[dateLabel, selectedEvent.timeLabel, selectedEvent.venue]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    <button
                      type="button"
                      className="event-modal__share"
                      onClick={share}
                    >
                      {shared ? 'Link copied' : '↗ Share'}
                    </button>
                  </div>
                </aside>

                <div className="event-modal__panel">
                  {activeEvents.length > 1 && (
                    <div className="event-switcher" role="tablist" aria-label="Select upcoming event">
                      {activeEvents.map((ev) => {
                        const isSelected = ev.id === selectedEvent.id;
                        const compactDate = formatEventDateLabel(ev.date, ev.endDate, { compact: true });
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            role="tab"
                            aria-selected={isSelected}
                            className={`event-switcher__tab${isSelected ? ' is-selected' : ''}`}
                            onClick={() => selectEvent(ev)}
                          >
                            <span className="event-switcher__date">{compactDate}</span>
                            <span className="event-switcher__title">{ev.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <header className="event-modal__header">
                    <p className="event-modal__eyebrow">
                      <span className="event-modal__eyebrow-rule" aria-hidden="true" />
                      {selectedEvent.subtitle || 'Upcoming gathering · Beanery Pune'}
                    </p>
                    <h2 id="upcoming-event-title">{selectedEvent.title}</h2>
                    {selectedEvent.description ? (
                      <p className="event-modal__lead">{selectedEvent.description}</p>
                    ) : null}
                  </header>

                  {sent && submittedSummary ? (
                    <div className="event-modal__success">
                      <div className="event-modal__success-kicker">
                        <span aria-hidden="true" />
                        <span>Registration received</span>
                      </div>
                      <h3>You’re on the list.</h3>
                      <p className="event-modal__success-copy">
                        Thank you, {submittedSummary.name}. Our team has noted your request and will
                        reach out with confirmation details shortly.
                      </p>
                      <div className="event-modal__summary-list">
                        <div>
                          <span>Event</span>
                          <span>{submittedSummary.eventTitle}</span>
                        </div>
                        <div>
                          <span>Date</span>
                          <span>{submittedSummary.dateLabel}</span>
                        </div>
                        <div>
                          <span>Pass</span>
                          <span>{submittedSummary.ticket}</span>
                        </div>
                        <div>
                          <span>Guests</span>
                          <span>
                            {submittedSummary.quantity}{' '}
                            {submittedSummary.quantity === 1 ? 'guest' : 'guests'}
                          </span>
                        </div>
                        <div>
                          <span>Total</span>
                          <span className="event-modal__num">
                            {submittedSummary.total === 0
                              ? 'Free'
                              : `₹${submittedSummary.total.toLocaleString('en-IN')}`}
                          </span>
                        </div>
                      </div>
                      <div className="event-modal__success-actions">
                        <button
                          type="button"
                          className="event-modal__primary"
                          onClick={close}
                        >
                          Return to Beanery
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form className="event-registration" onSubmit={submit} key={selectedEvent.id}>
                      <div
                        className={`event-registration__tickets${
                          tickets.length === 1 ? ' event-registration__tickets--single' : ''
                        }`}
                        role="radiogroup"
                        aria-label="Ticket option"
                      >
                        {tickets.map((item, idx) => {
                          const selected = idx === ticketIndex;
                          const priceValue = Number(item.price) || 0;
                          return (
                            <button
                              key={item.id || idx}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              className={`event-ticket-card${selected ? ' is-selected' : ''}`}
                              onClick={() => setTicketIndex(idx)}
                            >
                              <span className="event-ticket-card__top">
                                <span className="event-ticket-card__title">{item.label}</span>
                                <span className="event-ticket-card__price">
                                  {priceValue === 0 ? 'Free' : `₹${priceValue.toLocaleString('en-IN')}`}
                                </span>
                              </span>
                              {item.note ? (
                                <span className="event-ticket-card__note">{item.note}</span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>

                      <div className="event-registration__grid">
                        <label>
                          <span>Full name</span>
                          <input
                            name="name"
                            required
                            maxLength="100"
                            autoComplete="name"
                            placeholder="Your name"
                          />
                        </label>
                        <label>
                          <span>Mobile number</span>
                          <input
                            name="phone"
                            required
                            type="tel"
                            inputMode="tel"
                            autoComplete="tel"
                            pattern="[+0-9() .-]{7,40}"
                            maxLength="40"
                            placeholder="+91 98765 43210"
                          />
                        </label>
                        <label>
                          <span>Email address</span>
                          <input
                            name="email"
                            type="email"
                            required
                            maxLength="160"
                            autoComplete="email"
                            placeholder="you@example.com"
                          />
                        </label>
                        <label>
                          <span>Guests</span>
                          <select
                            value={quantity}
                            onChange={(e) => setQuantity(Number(e.target.value))}
                          >
                            {guestOptions.map((n) => (
                              <option key={n} value={n}>
                                {n} {n === 1 ? 'guest' : 'guests'}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      {error && (
                        <p className="event-registration__error" role="alert">
                          {error}
                        </p>
                      )}

                      <div className="event-registration__footer">
                        <div className="event-registration__total-block">
                          <span className="event-registration__total-label">
                            {totalAmount === 0 ? 'Reservation' : 'Estimated total'}
                          </span>
                          <strong className="event-registration__total-amount">
                            {totalAmount === 0 ? 'Free RSVP' : `₹${totalAmount.toLocaleString('en-IN')}`}
                          </strong>
                          <span className="event-registration__note">
                            Request only · No online payment collected
                          </span>
                        </div>

                        <button
                          type="submit"
                          className="event-modal__primary"
                          disabled={busy}
                        >
                          <span>{busy ? 'Submitting…' : 'Confirm registration'}</span>
                          <span aria-hidden="true">→</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}

