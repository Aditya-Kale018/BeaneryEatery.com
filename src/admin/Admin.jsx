import React from 'react';
import { SLOTS } from '../assets/images';
import {
  DEFAULT_CONTENT,
  formatEventDateLabel,
  isUpcomingEventActive,
  todayInVenueZone,
} from '../../shared/content-defaults.js';
import { SLOT_GROUPS, SLOT_INFO } from '../../shared/image-slots.js';
import { api } from './api';
import './admin.css';
import './journal-admin.css';

/* ------------------------------------------------------------ small parts -- */

function Field({ label, value, onChange, multiline = false, rows = 3, hint, ...rest }) {
  const Tag = multiline ? 'textarea' : 'input';
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      <Tag
        className="field__input"
        value={value ?? ''}
        rows={multiline ? rows : undefined}
        onChange={(e) => onChange(e.target.value)}
        {...rest}
      />
      {hint ? <span className="field__hint">{hint}</span> : null}
    </label>
  );
}

/** Human label for a content key, so the editor reads as English. */
const LABELS = {
  eyebrowLeft: 'Eyebrow (left)',
  eyebrowRight: 'Eyebrow (right)',
  titleLine1: 'Heading line 1',
  titleLine2: 'Heading line 2',
  titleLine3: 'Heading line 3',
  intro: 'Intro paragraph',
  kicker: 'Kicker',
  legendNote: 'Legend note',
  address: 'Address',
  hours: 'Hours',
  contact: 'Contact',
  goodToKnow: 'Good to know',
  label: 'Nav label',
};

const MULTILINE = new Set(['intro', 'address', 'hours', 'contact', 'goodToKnow']);

/* ------------------------------------------------------------------ login -- */

/**
 * Loads Google Identity Services once and resolves when window.google is ready.
 * The script is only fetched when Google sign-in is actually configured.
 */
const GIS_SRC = 'https://accounts.google.com/gsi/client';
let gisPromise = null;

function loadGis() {
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not reach Google to load sign-in.'));
    document.head.appendChild(script);
  });
  return gisPromise;
}

function GoogleSignIn({ clientId, onCredential, onError }) {
  const holder = React.useRef(null);

  React.useEffect(() => {
    let cancelled = false;

    loadGis()
      .then(() => {
        if (cancelled || !holder.current) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => onCredential(response.credential),
        });
        window.google.accounts.id.renderButton(holder.current, {
          theme: 'outline',
          size: 'large',
          text: 'signin_with',
          width: 300,
        });
      })
      .catch(onError);

    return () => {
      cancelled = true;
    };
  }, [clientId, onCredential, onError]);

  return <div className="gsi" ref={holder} />;
}

function LoginView({ onSignedIn, hasAdmin, authMode, googleClientId, googleAllowlistEmpty, initialError }) {
  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [error, setError] = React.useState(initialError || '');
  const [busy, setBusy] = React.useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.login(username, password);
      // A successful password response is not enough: the browser may have
      // rejected a cross-site session cookie. Confirm that the session works
      // before switching away from the sign-in screen.
      const session = await api.me();
      if (!session.user) {
        throw new Error('Password accepted, but the session cookie was not saved. Set CROSS_SITE_COOKIES=true on the backend and redeploy it.');
      }
      onSignedIn(session.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const signInWithGoogle = React.useCallback(
    async (credential) => {
      setBusy(true);
      setError('');
      try {
        onSignedIn(await api.google(credential));
      } catch (err) {
        setError(err.message);
      } finally {
        setBusy(false);
      }
    },
    [onSignedIn],
  );

  const showError = React.useCallback((err) => setError(err.message), []);

  if (authMode === 'google') {
    return (
      <div className="login">
        <div className="login__card">
          <h1 className="login__title">Beanery</h1>
          <p className="login__sub">Content admin</p>

          {googleAllowlistEmpty ? (
            <p className="notice notice--warn">
              No admin emails are configured yet. Add <code>ADMIN_EMAILS</code> to the server's{' '}
              <code>.env</code> and restart it.
            </p>
          ) : (
            <p className="login__hint">Sign in with an approved Google account.</p>
          )}

          <GoogleSignIn
            clientId={googleClientId}
            onCredential={signInWithGoogle}
            onError={showError}
          />

          {busy ? <p className="login__hint">Signing in…</p> : null}
          {error ? <p className="notice notice--error">{error}</p> : null}
        </div>
      </div>
    );
  }

  return (
    <div className="login">
      <form className="login__card" onSubmit={submit}>
        <h1 className="login__title">Beanery</h1>
        <p className="login__sub">Content admin</p>

        {hasAdmin === false ? (
          <p className="notice notice--warn">
            No admin account exists yet. In the project folder run{' '}
            <code>npm run admin:password</code> to create one.
          </p>
        ) : null}

        <Field label="Username" value={username} onChange={setUsername} autoComplete="username" />
        <div className="field">
          <span className="field__label">Password</span>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <input
              className="field__input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              style={{ paddingRight: '44px' }}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              title={showPassword ? 'Hide password' : 'Show password'}
              style={{
                position: 'absolute',
                right: '8px',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                padding: '6px',
                color: 'var(--ink-soft)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {showPassword ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                  <line x1="1" y1="1" x2="23" y2="23" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {error ? <p className="notice notice--error">{error}</p> : null}

        <button className="btn btn--primary" type="submit" disabled={busy || !hasAdmin}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------- page editor -- */

function PagesTab({ content, update }) {
  const pageKeys = Object.keys(DEFAULT_CONTENT.pages);
  const [active, setActive] = React.useState(pageKeys[0]);
  const page = content.pages[active] ?? {};

  return (
    <div className="split">
      <nav className="split__rail">
        {pageKeys.map((key) => (
          <button
            key={key}
            className={`rail__item${key === active ? ' is-active' : ''}`}
            onClick={() => setActive(key)}
          >
            {DEFAULT_CONTENT.pages[key].label}
          </button>
        ))}
      </nav>

      <div className="split__body">
        <h2 className="section__title">{DEFAULT_CONTENT.pages[active].label} page</h2>
        {Object.keys(DEFAULT_CONTENT.pages[active]).map((key) => (
          <Field
            key={key}
            label={LABELS[key] ?? key}
            value={page[key]}
            multiline={MULTILINE.has(key)}
            rows={key === 'intro' ? 4 : 3}
            hint={MULTILINE.has(key) && key !== 'intro' ? 'One line per line break.' : undefined}
            onChange={(value) =>
              update((draft) => {
                draft.pages[active][key] = value;
              })
            }
          />
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- menu editor -- */

function MenuTab({ content, update }) {
  const { menu } = content;

  const setGroup = (gi, patch) =>
    update((draft) => Object.assign(draft.menu.groups[gi], patch));

  const setItem = (gi, ii, patch) =>
    update((draft) => Object.assign(draft.menu.groups[gi].items[ii], patch));

  const move = (list, from, to) => {
    if (to < 0 || to >= list.length) return;
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
  };

  return (
    <div className="stack">
      <section className="card">
        <h2 className="section__title">Menu page header</h2>
        {['eyebrowLeft', 'eyebrowRight', 'kicker', 'titleLine1', 'titleLine2', 'intro', 'legendNote'].map(
          (key) => (
            <Field
              key={key}
              label={LABELS[key] ?? key}
              value={menu[key]}
              multiline={MULTILINE.has(key)}
              onChange={(value) =>
                update((draft) => {
                  draft.menu[key] = value;
                })
              }
            />
          ),
        )}
      </section>

      {menu.groups.map((group, gi) => (
        <section className="card" key={gi}>
          <div className="card__head">
            <h2 className="section__title">{group.title || 'Untitled section'}</h2>
            <div className="btn-row">
              <button className="btn btn--ghost" onClick={() => update((d) => move(d.menu.groups, gi, gi - 1))} disabled={gi === 0}>↑</button>
              <button className="btn btn--ghost" onClick={() => update((d) => move(d.menu.groups, gi, gi + 1))} disabled={gi === menu.groups.length - 1}>↓</button>
              <button
                className="btn btn--danger"
                onClick={() => {
                  if (confirm(`Delete the section "${group.title}" and all its items?`)) {
                    update((d) => d.menu.groups.splice(gi, 1));
                  }
                }}
              >
                Delete section
              </button>
            </div>
          </div>

          <div className="grid-3">
            <Field label="Number" value={group.number} onChange={(v) => setGroup(gi, { number: v })} />
            <Field label="Title" value={group.title} onChange={(v) => setGroup(gi, { title: v })} />
            <Field label="Note" value={group.note} onChange={(v) => setGroup(gi, { note: v })} />
          </div>

          <table className="items">
            <thead>
              <tr>
                <th>Dish</th>
                <th>Description</th>
                <th className="items__price">Price</th>
                <th className="items__diet">Type</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {group.items.map((entry, ii) => (
                <tr key={ii}>
                  <td>
                    <input
                      className="field__input"
                      value={entry.name}
                      onChange={(e) => setItem(gi, ii, { name: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      className="field__input"
                      value={entry.description}
                      onChange={(e) => setItem(gi, ii, { description: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      className="field__input"
                      value={entry.price}
                      placeholder="₹450"
                      onChange={(e) => setItem(gi, ii, { price: e.target.value })}
                    />
                  </td>
                  <td>
                    <select
                      className={`field__input diet diet--${entry.diet === 'V' ? 'veg' : 'nonveg'}`}
                      value={entry.diet}
                      onChange={(e) => setItem(gi, ii, { diet: e.target.value })}
                    >
                      <option value="V">Veg</option>
                      <option value="NV">Non-veg</option>
                    </select>
                  </td>
                  <td className="items__actions">
                    <button className="btn btn--ghost" onClick={() => update((d) => move(d.menu.groups[gi].items, ii, ii - 1))} disabled={ii === 0}>↑</button>
                    <button className="btn btn--ghost" onClick={() => update((d) => move(d.menu.groups[gi].items, ii, ii + 1))} disabled={ii === group.items.length - 1}>↓</button>
                    <button className="btn btn--danger" onClick={() => update((d) => d.menu.groups[gi].items.splice(ii, 1))}>×</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <button
            className="btn"
            onClick={() =>
              update((d) =>
                d.menu.groups[gi].items.push({ name: '', description: '', price: '', diet: 'V' }),
              )
            }
          >
            Add dish
          </button>
        </section>
      ))}

      <button
        className="btn btn--primary"
        onClick={() =>
          update((d) =>
            d.menu.groups.push({
              id: `section-${d.menu.groups.length + 1}`,
              number: String(d.menu.groups.length + 1).padStart(2, '0'),
              title: 'New section',
              note: '',
              items: [],
            }),
          )
        }
      >
        Add menu section
      </button>
    </div>
  );
}

/* ------------------------------------------------------------ image editor -- */

const IMAGE_ALIGNMENTS = [
  { x: -50, y: -50, icon: '↖', label: 'Top left' },
  { x: 0, y: -50, icon: '↑', label: 'Top centre' },
  { x: 50, y: -50, icon: '↗', label: 'Top right' },
  { x: -50, y: 0, icon: '←', label: 'Centre left' },
  { x: 0, y: 0, icon: '•', label: 'Centre' },
  { x: 50, y: 0, icon: '→', label: 'Centre right' },
  { x: -50, y: 50, icon: '↙', label: 'Bottom left' },
  { x: 0, y: 50, icon: '↓', label: 'Bottom centre' },
  { x: 50, y: 50, icon: '↘', label: 'Bottom right' },
];

function SlotCard({ id, info, override, position, uploads, update, onUpload, busyId }) {
  const [picking, setPicking] = React.useState(false);
  const [linking, setLinking] = React.useState(false);
  const [aligning, setAligning] = React.useState(false);
  const [linkValue, setLinkValue] = React.useState('');
  const [linkError, setLinkError] = React.useState('');
  const bundled = SLOTS[id];
  const current = override || bundled?.src;
  const busy = busyId === id;
  const defaultPosition = override ? { x: 0, y: 0 } : { x: bundled?.x ?? 0, y: bundled?.y ?? 0 };
  const activePosition = position || defaultPosition;

  function openLinkEditor() {
    setLinkValue(/^https?:\/\//i.test(override) ? override : '');
    setLinkError('');
    setLinking((value) => !value);
    setPicking(false);
    setAligning(false);
  }

  function applyLink(event) {
    event.preventDefault();
    const value = linkValue.trim();

    try {
      const parsed = new URL(value);
      const localHttp = parsed.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
      if ((parsed.protocol !== 'https:' && !localHttp) || parsed.username || parsed.password) {
        throw new Error();
      }
    } catch {
      setLinkError('Enter a complete public HTTPS image link.');
      return;
    }

    update((draft) => { draft.images[id] = value; });
    setLinkError('');
    setLinking(false);
  }

  return (
    <article className={`slot${override ? ' is-replaced' : ''}`}>
      <div className="slot__figure">
        <img
          src={current}
          alt=""
          loading="lazy"
          style={{ objectPosition: `${50 + activePosition.x}% ${50 + activePosition.y}%` }}
        />
        {override ? <span className="slot__badge">Replaced</span> : null}
      </div>

      <div className="slot__text">
        <h4 className="slot__label">{info.label}</h4>
        <p className="slot__note">{info.note}</p>
        <code className="slot__id">{id}</code>
      </div>

      <div className="slot__actions">
        <label className={`btn btn--primary${busy ? ' is-busy' : ''}`}>
          {busy ? 'Uploading…' : 'Upload new'}
          <input
            type="file"
            accept="image/webp,image/jpeg,image/png,image/avif"
            hidden
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) onUpload(id, file);
            }}
          />
        </label>

        <button className="btn" type="button" onClick={openLinkEditor}>
          {linking ? 'Close link' : /^https?:\/\//i.test(override) ? 'Edit image link' : 'Use image link'}
        </button>

        <button
          className={`btn${aligning ? ' is-active' : ''}`}
          type="button"
          aria-expanded={aligning}
          onClick={() => {
            setAligning((value) => !value);
            setPicking(false);
            setLinking(false);
            setLinkError('');
          }}
        >
          {aligning ? 'Close align' : 'Align image'}
        </button>

        {uploads.length > 0 ? (
          <button
            className="btn"
            type="button"
            onClick={() => {
              setPicking((value) => !value);
              setLinking(false);
              setAligning(false);
              setLinkError('');
            }}
          >
            {picking ? 'Close' : 'Use existing'}
          </button>
        ) : null}

        {override ? (
          <button
            className="btn btn--danger"
            onClick={() => update((d) => { delete d.images[id]; })}
          >
            Reset
          </button>
        ) : null}
      </div>

      {aligning ? (
        <div className="slot__align">
          <div className="slot__align-head">
            <span className="field__label">Crop focus</span>
            <button
              className="slot__align-reset"
              type="button"
              disabled={!position}
              onClick={() => update((draft) => { delete draft.imagePositions?.[id]; })}
            >
              Use default
            </button>
          </div>
          <div className="slot__align-grid" role="group" aria-label={`Align ${info.label}`}>
            {IMAGE_ALIGNMENTS.map((choice) => {
              const selected = activePosition.x === choice.x && activePosition.y === choice.y;
              return (
                <button
                  key={`${choice.x}-${choice.y}`}
                  className={`slot__align-choice${selected ? ' is-selected' : ''}`}
                  type="button"
                  aria-label={choice.label}
                  aria-pressed={selected}
                  title={choice.label}
                  onClick={() => update((draft) => {
                    draft.imagePositions ||= {};
                    draft.imagePositions[id] = { x: choice.x, y: choice.y };
                  })}
                >
                  {choice.icon}
                </button>
              );
            })}
          </div>
          <p className="field__hint">Choose which part of the image stays visible when it is cropped.</p>
        </div>
      ) : null}

      {linking ? (
        <form className="slot__link" onSubmit={applyLink} noValidate>
          <label className="field__label" htmlFor={`image-link-${id}`}>Direct image link</label>
          <div className="slot__link-row">
            <input
              id={`image-link-${id}`}
              className="field__input"
              type="url"
              inputMode="url"
              placeholder="https://example.com/photo.jpg"
              value={linkValue}
              aria-invalid={Boolean(linkError)}
              onChange={(event) => {
                setLinkValue(event.target.value);
                setLinkError('');
              }}
              autoFocus
            />
            <button className="btn btn--primary" type="submit">Apply</button>
          </div>
          <p className="field__hint">Paste a public HTTPS link that opens the image directly.</p>
          {linkError ? <p className="slot__link-error">{linkError}</p> : null}
        </form>
      ) : null}

      {picking ? (
        <select
          className="field__input slot__picker"
          value={override || ''}
          onChange={(e) => {
            const value = e.target.value;
            update((d) => {
              if (value) d.images[id] = value;
              else delete d.images[id];
            });
            setPicking(false);
          }}
        >
          <option value="">Original photo</option>
          {uploads.map((file) => (
            <option key={file.id} value={file.url}>{file.name}</option>
          ))}
        </select>
      ) : null}
    </article>
  );
}

function ImagesTab({ content, update, uploads, refreshUploads, onError }) {
  const [query, setQuery] = React.useState('');
  const [onlyReplaced, setOnlyReplaced] = React.useState(false);
  const [busyId, setBusyId] = React.useState('');

  /** Upload straight into a slot: one step instead of upload-then-assign. */
  const uploadInto = React.useCallback(
    async (slotId, file) => {
      setBusyId(slotId);
      try {
        const created = await api.uploadImage(file);
        await refreshUploads();
        update((d) => { d.images[slotId] = created.url; });
      } catch (err) {
        onError(err);
      } finally {
        setBusyId('');
      }
    },
    [refreshUploads, update, onError],
  );

  const needle = query.trim().toLowerCase();
  const matches = (id, info) =>
    (!onlyReplaced || content.images[id]) &&
    (!needle ||
      id.includes(needle) ||
      info.label.toLowerCase().includes(needle) ||
      info.note.toLowerCase().includes(needle) ||
      info.section.toLowerCase().includes(needle) ||
      info.page.toLowerCase().includes(needle));

  const replacedCount = Object.keys(content.images).length;

  return (
    <div className="stack">
      <section className="card">
        <div className="card__head">
          <h2 className="section__title">Photographs</h2>
          <input
            className="field__input field__input--search"
            placeholder="Search by name, page or description…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <label className="checkline">
            <input
              type="checkbox"
              checked={onlyReplaced}
              onChange={(e) => setOnlyReplaced(e.target.checked)}
            />
            Only replaced ({replacedCount})
          </label>
        </div>
        <p className="field__hint">
          Every photograph on the site, grouped by the page it appears on. Upload a file or paste a
          direct image link to replace one, then use “Align image” to choose its crop focus. “Reset”
          puts the original back. Remember to press Save changes.
        </p>
      </section>

      {SLOT_GROUPS.map((group) => {
        const sections = group.sections
          .map((section) => ({
            ...section,
            slots: section.slots.filter(([id]) => matches(id, SLOT_INFO[id])),
          }))
          .filter((section) => section.slots.length > 0);

        if (sections.length === 0) return null;

        return (
          <section className="card" key={group.page}>
            <h2 className="section__title">
              {group.page}
              {group.unused ? <span className="tag tag--muted">not on the site</span> : null}
            </h2>
            {group.unused ? (
              <p className="field__hint">
                These photographs are in the project but nothing currently renders them, so
                replacing one will not change the live site.
              </p>
            ) : null}

            {sections.map((section) => (
              <div className="slotgroup" key={section.name}>
                <h3 className="slotgroup__title">{section.name}</h3>
                <div className="slotgrid">
                  {section.slots.map(([id]) => (
                    <SlotCard
                      key={id}
                      id={id}
                      info={SLOT_INFO[id]}
                      override={content.images[id] || ''}
                      position={content.imagePositions?.[id] || null}
                      uploads={uploads}
                      update={update}
                      onUpload={uploadInto}
                      busyId={busyId}
                    />
                  ))}
                </div>
              </div>
            ))}
          </section>
        );
      })}

      <section className="card">
        <h2 className="section__title">Uploaded files</h2>
        {uploads.length === 0 ? (
          <p className="empty">Nothing uploaded yet.</p>
        ) : (
          <div className="uploads">
            {uploads.map((file) => {
              const usedBy = Object.entries(content.images)
                .filter(([, url]) => url === file.url)
                .map(([slotId]) => SLOT_INFO[slotId]?.label || slotId);
              return (
                <figure className="uploads__item" key={file.id}>
                  <img src={file.url} alt="" loading="lazy" />
                  <figcaption title={file.name}>{file.name}</figcaption>
                  <span className="uploads__used">
                    {usedBy.length ? `In use: ${usedBy.join(', ')}` : 'Not used'}
                  </span>
                  <button
                    className="btn btn--danger"
                    onClick={async () => {
                      const warn = usedBy.length
                        ? `"${file.name}" is used by ${usedBy.join(', ')}. Delete it and restore the original photo there?`
                        : `Delete "${file.name}"?`;
                      if (!confirm(warn)) return;
                      try {
                        await api.deleteUpload(file.id);
                        await refreshUploads();
                        update((d) => {
                          for (const [slot, url] of Object.entries(d.images)) {
                            if (url === file.url) delete d.images[slot];
                          }
                        });
                      } catch (err) {
                        onError(err);
                      }
                    }}
                  >
                    Delete
                  </button>
                </figure>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------- links editor -- */

function LinksTab({ content, update }) {
  const fields = [
    ['reserveUrl', 'Reserve a table'],
    ['mapsUrl', 'Google Maps / Order'],
    ['liveMenuUrl', 'Live ordering menu'],
    ['instagramUrl', 'Instagram'],
  ];
  return (
    <section className="card">
      <h2 className="section__title">Links</h2>
      <p className="field__hint">Each link must start with https://.</p>
      {fields.map(([key, label]) => (
        <Field
          key={key}
          label={label}
          value={content.site[key]}
          onChange={(value) =>
            update((draft) => {
              draft.site[key] = value;
            })
          }
        />
      ))}
    </section>
  );
}

/* ------------------------------------------------------------------- shell -- */

function EventsTab({ events, upcomingEvents, onRefresh, onDelete, notificationConfig, notificationStatus, onEnableNotifications }) {
  const [filters, setFilters] = React.useState({ event: '', from: '', to: '', paymentStatus: '' });
  const [sheetInfo, setSheetInfo] = React.useState(null);
  const [sheetMessage, setSheetMessage] = React.useState('');
  const [exportError, setExportError] = React.useState('');
  const [paymentTx, setPaymentTx] = React.useState({});
  React.useEffect(() => { api.googleSheets().then(setSheetInfo).catch(() => setSheetInfo({ configured: false })); }, []);
  const upcomingTitles = new Set((upcomingEvents || []).map((ev) => ev.title).filter(Boolean));
  const registrations = events.filter(
    (event) =>
      Boolean(event.upcomingEventId) ||
      event.eventType === 'Christmas Cake Mixing Ceremony' ||
      upcomingTitles.has(event.eventType) ||
      /^Ticket:\s*/.test(event.message || ''),
  );
  const filteredRegistrations = registrations.filter((entry) => {
    const day = String(entry.submittedAt || '').slice(0, 10);
    return (!filters.event || entry.eventType === filters.event) && (!filters.from || day >= filters.from) && (!filters.to || day <= filters.to) && (!filters.paymentStatus || (entry.paymentStatus || 'Not recorded') === filters.paymentStatus);
  });
  const exportRegistrations = async (format) => {
    setExportError('');
    try { await api.downloadRegistrations(filters, format); }
    catch (error) { if (error.unauthorised) window.location.reload(); else setExportError(error.message); }
  };
  return (
    <div className="stack">
      <section className="card">
        <h2 className="section__title">Upcoming event registrations</h2>
        <p className="field__hint">{filteredRegistrations.length} of {registrations.length} registrations · synced from the existing event records.</p>
        <div className="registration-filters">
          <label>Event<select value={filters.event} onChange={(e) => setFilters({ ...filters, event: e.target.value })}><option value="">All events</option>{[...new Set(registrations.map((item) => item.eventType))].map((title) => <option key={title}>{title}</option>)}</select></label>
          <label>From<input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} /></label>
          <label>To<input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} /></label>
          <label>Payment status<select value={filters.paymentStatus} onChange={(e) => setFilters({ ...filters, paymentStatus: e.target.value })}><option value="">All statuses</option>{['Pending', 'Paid', 'Failed', 'Refunded', 'Not required', 'Not recorded'].map((value) => <option key={value}>{value}</option>)}</select></label>
        </div>
        <div className="registration-export-actions"><button className="btn" type="button" onClick={() => exportRegistrations('xlsx')} disabled={!filteredRegistrations.length}>Download .xlsx</button><button className="btn btn--ghost" type="button" onClick={() => exportRegistrations('csv')} disabled={!filteredRegistrations.length}>Download .csv</button>
          {sheetInfo?.configured ? <a className="btn btn--ghost" href={sheetInfo.url} target="_blank" rel="noreferrer">Open Google Sheet ↗</a> : <span className="field__hint">Connect Google Sheets with server credentials to enable the secure link.</span>}
          <button className="btn btn--ghost" type="button" onClick={async () => { setSheetMessage(''); try { const result = await api.retrySheetSync(); setSheetMessage(`Sync check complete · ${result.synced} synced, ${result.failed} still waiting.`); } catch (error) { setSheetMessage(error.message); } }}>Retry Sheets sync</button></div>
        {exportError ? <p className="notice notice--error">{exportError}</p> : null}{sheetMessage ? <p className="field__hint" role="status">{sheetMessage}</p> : null}
      </section>
      <section className="card">
        <h2 className="section__title">Event notifications</h2>
        <p className="field__hint">When someone sends an event enquiry, Beanery sends an email alert and can notify this device, even when the admin page is closed.</p>
        <p>{notificationConfig?.email?.enabled
          ? `Email alerts are configured for ${notificationConfig.email.to}.`
          : `Email alerts will go to ${notificationConfig?.email?.to || 'Beaneryeatery@gmail.com'} once Resend is configured on the backend.`}</p>
        {notificationConfig?.push?.enabled
          ? <button className="btn" onClick={onEnableNotifications}>Enable notifications on this device</button>
          : <p className="field__hint">Device alerts need push keys configured on the backend first.</p>}
        {notificationStatus ? <p className="field__hint" role="status">{notificationStatus}</p> : null}
      </section>
      <section className="card">
        <h2 className="section__title">Incoming event enquiries</h2>
        <p className="field__hint">New requests from the public Events page appear here, newest first.</p>
        <button className="btn" onClick={onRefresh}>Refresh enquiries</button>
      </section>
      {events.length === 0 ? <section className="card"><p className="empty">No event enquiries yet.</p></section> : events.map((event) => (
        <article className="card event-entry" key={event.id}>
          <div className="event-entry__heading">
            <div><span className="tag">New enquiry</span><h3>{event.name}</h3></div>
            <time>{new Date(event.submittedAt).toLocaleString()}</time>
          </div>
          <p className="event-entry__type">{event.eventType}</p>
          <p><strong>Number of guests:</strong> {event.guestCount || 'Not specified'}</p>
          <div className="event-entry__contact">
            <a href={`tel:${event.phone}`}>{event.phone}</a>
            {event.email ? <a href={`mailto:${event.email}`}>{event.email}</a> : <span>No email provided</span>}
          </div>
          {(event.preferredDate || event.preferredTime) ? <p><strong>Preferred timing:</strong> {[event.preferredDate, event.preferredTime].filter(Boolean).join(' · ')}</p> : <p><strong>Preferred timing:</strong> Flexible / not specified</p>}
          <p className="event-entry__message">{event.message}</p>
          {registrations.some((registration) => registration.id === event.id) ? <div className="event-entry__payment"><label>Payment status <select value={event.paymentStatus || 'Not recorded'} onChange={async (e) => { const paymentStatus = e.target.value; try { await api.updateEventPayment(event.id, paymentStatus, paymentTx[event.id] ?? event.transactionId ?? ''); await onRefresh(); } catch (error) { setExportError(error.message); } }}><option>Pending</option><option>Paid</option><option>Failed</option><option>Refunded</option><option>Not required</option><option>Not recorded</option></select></label><label>Transaction ID<input aria-label="Transaction ID" value={paymentTx[event.id] ?? event.transactionId ?? ''} placeholder="Transaction ID" onChange={(e) => setPaymentTx({ ...paymentTx, [event.id]: e.target.value })} /></label><button className="btn btn--ghost" type="button" onClick={async () => { try { await api.updateEventPayment(event.id, event.paymentStatus || 'Not recorded', paymentTx[event.id] ?? event.transactionId ?? ''); await onRefresh(); } catch (error) { setExportError(error.message); } }}>Save payment details</button></div> : null}
          <button className="btn btn--danger" type="button" onClick={() => onDelete(event)}>Delete request</button>
        </article>
      ))}
    </div>
  );
}

const emptyJournalEntry = () => ({
  id: crypto.randomUUID(), title: '', category: 'Coffee', date: new Date().toISOString().slice(0, 10),
  read: '4 min', dek: '', body: '', image: '',
});

function JournalTab({ content, update, uploads, refreshUploads, onError, onImageValidity }) {
  const [activeId, setActiveId] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [linkingImage, setLinkingImage] = React.useState(false);
  const [aligningImage, setAligningImage] = React.useState(false);
  const [imageLink, setImageLink] = React.useState('');
  const [imageLinkError, setImageLinkError] = React.useState('');
  const [failedImageUrls, setFailedImageUrls] = React.useState(() => new Set());
  const entries = content.journal || [];
  const active = entries.find((entry) => entry.id === activeId);
  const imagePositionKey = active ? `journal-${active.id}` : '';
  const activeImagePosition = content.imagePositions?.[imagePositionKey] || { x: 0, y: 0 };

  function patchEntry(id, patch) {
    update((draft) => { draft.journal = (draft.journal || []).map((entry) => entry.id === id ? { ...entry, ...patch } : entry); });
  }

  async function uploadCover(file) {
    if (!active || !file) return;
    setBusy(true);
    try {
      const uploaded = await api.uploadImage(file);
      await refreshUploads();
      setImageFailed(uploaded.url, false);
      patchEntry(active.id, { image: uploaded.url });
    } catch (err) { onError(err); }
    finally { setBusy(false); }
  }

  function toggleImageLink() {
    setImageLink(/^https:\/\//i.test(active?.image || '') ? active.image : '');
    setImageLinkError('');
    setLinkingImage((open) => !open);
  }

  function applyImageLink(event) {
    event.preventDefault();
    const value = imageLink.trim();
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error();
    } catch {
      setImageLinkError('Enter a complete public HTTPS link that opens an image.');
      return;
    }
    patchEntry(active.id, { image: value });
    setImageFailed(value, false);
    setImageLinkError('');
    setLinkingImage(false);
  }

  function addStory() {
    const entry = emptyJournalEntry();
    update((draft) => { draft.journal = [entry, ...(draft.journal || [])]; });
    setActiveId(entry.id);
    setLinkingImage(false);
  }

  function deleteStory(id) {
    if (!confirm('Delete this journal story?')) return;
    update((draft) => {
      draft.journal = (draft.journal || []).filter((entry) => entry.id !== id);
      if (draft.imagePositions) delete draft.imagePositions[`journal-${id}`];
    });
    setActiveId('');
    setLinkingImage(false);
    setAligningImage(false);
  }

  function setImageFailed(url, failed) {
    setFailedImageUrls((current) => {
      const next = new Set(current);
      if (failed) next.add(url);
      else next.delete(url);
      return next;
    });
    onImageValidity?.(url, !failed);
  }

  const isReady = (entry) => Boolean(entry.title && entry.category && entry.date && entry.dek && entry.body && entry.image && !failedImageUrls.has(entry.image));

  return (
    <div className="journal-admin">
      <section className="card journal-admin__intro">
        <div className="journal-admin__intro-copy">
          <p className="journal-admin__eyebrow">THE BEANERY JOURNAL</p>
          <h2>Stories worth staying for</h2>
          <p>Create and publish editorial notes for the Journal page. Published stories also appear on Home.</p>
        </div>
        <button className="btn btn--primary journal-admin__add" type="button" onClick={addStory}>＋ New story</button>
      </section>

      {entries.length === 0 ? (
        <section className="journal-admin__empty card">
          <span className="journal-admin__empty-mark" aria-hidden="true">✳</span>
          <h3>Your journal starts here</h3>
          <p>Add a story, choose a cover, and shape the next note from Beanery.</p>
          <button className="btn btn--primary" type="button" onClick={addStory}>＋ Create your first story</button>
        </section>
      ) : (
        <div className="journal-admin__workspace">
          <section className="card journal-admin__library">
            <div className="journal-admin__library-head">
              <div><p className="journal-admin__eyebrow">YOUR STORIES</p><h3>Journal entries <span>{entries.length}</span></h3></div>
              <button className="journal-admin__small-add" type="button" onClick={addStory} aria-label="Add a journal story">＋</button>
            </div>
            <nav className="journal-admin__list" aria-label="Journal entries">
              {entries.map((entry) => (
                <button key={entry.id} className={`journal-admin__item${entry.id === activeId ? ' is-active' : ''}`} type="button" aria-current={entry.id === activeId ? 'page' : undefined} onClick={() => { setActiveId(entry.id); setLinkingImage(false); setAligningImage(false); }}>
                  {entry.image && !failedImageUrls.has(entry.image)
                    ? <img src={entry.image} alt="" onLoad={() => setImageFailed(entry.image, false)} onError={() => setImageFailed(entry.image, true)} />
                    : <span className="journal-admin__thumb" aria-hidden="true">{entry.image ? '!' : '✳'}</span>}
                  <span className="journal-admin__item-copy"><small>{entry.category || 'Uncategorised'}</small><strong>{entry.title || 'Untitled story'}</strong><small>{entry.date || 'No publish date'}</small></span>
                  <span className={`journal-admin__status${isReady(entry) ? ' is-ready' : ''}`}>{isReady(entry) ? 'Ready' : 'Draft'}</span>
                </button>
              ))}
            </nav>
          </section>

          {active ? (
            <section className="card journal-admin__editor">
              <header className="journal-admin__editorhead">
                <div><p className="journal-admin__eyebrow">STORY EDITOR</p><h3>{active.title || 'Untitled story'}</h3><p>{isReady(active) ? 'Ready to publish when you save.' : 'Add the missing details to prepare this story.'}</p></div>
                <button className="btn btn--danger" type="button" onClick={() => deleteStory(active.id)}>Delete story</button>
              </header>

              <div className="journal-admin__fields">
                <Field label="Story title" value={active.title} maxLength={180} placeholder="Give this story a title" onChange={(value) => patchEntry(active.id, { title: value })} />
                <div className="journal-admin__row">
                  <label className="field"><span className="field__label">Category</span><select className="field__input" value={active.category} onChange={(e) => patchEntry(active.id, { category: e.target.value })}>{['Coffee', 'Food', 'People', 'Behind the scenes', 'Gatherings', 'News'].map((value) => <option key={value}>{value}</option>)}</select></label>
                  <Field label="Publish date" type="date" value={active.date} onChange={(value) => patchEntry(active.id, { date: value })} />
                  <Field label="Reading time" value={active.read} maxLength={30} placeholder="4 min" onChange={(value) => patchEntry(active.id, { read: value })} />
                </div>
                <Field label="Short introduction" value={active.dek} multiline rows={3} maxLength={500} hint="A concise preview shown on the journal card." onChange={(value) => patchEntry(active.id, { dek: value })} />
                <Field label="Full story" value={active.body} multiline rows={10} maxLength={4000} hint="Write the article text. Use blank lines between paragraphs." onChange={(value) => patchEntry(active.id, { body: value })} />

                <section className="journal-admin__cover" aria-label="Cover photograph">
                  <div className="journal-admin__cover-copy">
                    <div><p className="journal-admin__eyebrow">STORY IMAGE</p><h4>Cover photograph</h4><p className="journal-admin__cover-hint">This image appears with your story on the Journal page and Home.</p></div>
                    <select className="field__input" value={active.image} onChange={(e) => patchEntry(active.id, { image: e.target.value })} aria-label="Choose a cover photograph">
                      <option value="">Choose from your uploads…</option>
                      {uploads.map((file) => <option key={file.id} value={file.url}>{file.name}</option>)}
                      {active.image && !uploads.some((file) => file.url === active.image) ? <option value={active.image}>Direct image link</option> : null}
                    </select>
                    <div className="journal-admin__cover-actions">
                      <label className="btn btn--ghost journal-admin__upload">{busy ? 'Uploading…' : '＋ Upload a photo'}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={busy} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) uploadCover(file); }} /></label>
                      <button className="btn btn--ghost" type="button" onClick={toggleImageLink}>{linkingImage ? 'Close link' : /^https:\/\//i.test(active.image || '') ? 'Edit image link' : 'Add image link'}</button>
                      <button className="btn btn--ghost" type="button" onClick={() => setAligningImage((open) => !open)}>{aligningImage ? 'Close crop focus' : 'Align image'}</button>
                    </div>
                    {aligningImage ? <div className="slot__align journal-admin__align">
                      <div className="slot__align-head">
                        <span className="field__label">Crop focus</span>
                        <button className="slot__align-reset" type="button" disabled={!content.imagePositions?.[imagePositionKey]} onClick={() => update((draft) => { delete draft.imagePositions?.[imagePositionKey]; })}>Use default</button>
                      </div>
                      <div className="slot__align-grid" role="group" aria-label="Align journal cover image">
                        {IMAGE_ALIGNMENTS.map((choice) => {
                          const selected = activeImagePosition.x === choice.x && activeImagePosition.y === choice.y;
                          return <button key={`${choice.x}-${choice.y}`} className={`slot__align-choice${selected ? ' is-selected' : ''}`} type="button" aria-label={choice.label} aria-pressed={selected} title={choice.label} onClick={() => update((draft) => { draft.imagePositions ||= {}; draft.imagePositions[imagePositionKey] = { x: choice.x, y: choice.y }; })}>{choice.icon}</button>;
                        })}
                      </div>
                      <p className="field__hint">Choose which part of the cover stays visible in cropped Journal and Home images.</p>
                    </div> : null}
                    {linkingImage ? <form className="slot__link journal-admin__link-form" onSubmit={applyImageLink} noValidate>
                      <label className="field__label" htmlFor={`journal-image-link-${active.id}`}>Direct image link</label>
                      <div className="slot__link-row"><input id={`journal-image-link-${active.id}`} className="field__input" type="url" inputMode="url" placeholder="https://example.com/photo.jpg" value={imageLink} aria-invalid={Boolean(imageLinkError)} onChange={(event) => { setImageLink(event.target.value); setImageLinkError(''); }} /><button className="btn btn--primary" type="submit">Apply</button></div>
                      <p className="field__hint">Use a public HTTPS link that opens the image directly.</p>
                      {imageLinkError ? <p className="slot__link-error">{imageLinkError}</p> : null}
                    </form> : null}
                  </div>
                  <div className={`journal-admin__preview${failedImageUrls.has(active.image) ? ' is-broken' : ''}`}>
                    {active.image && !failedImageUrls.has(active.image)
                      ? <img src={active.image} alt="Selected journal cover" style={{ objectPosition: `${50 + activeImagePosition.x}% ${50 + activeImagePosition.y}%` }} onLoad={() => setImageFailed(active.image, false)} onError={() => setImageFailed(active.image, true)} />
                      : failedImageUrls.has(active.image)
                        ? <div role="status"><span aria-hidden="true">!</span><small>This image link didn’t load. Upload a photo or apply a direct link to an image file.</small></div>
                        : <div><span aria-hidden="true">✳</span><small>Cover preview</small></div>}
                  </div>
                </section>
                <p className="journal-admin__save-note">Save changes below to publish this story. Stories missing required details stay off the live site.</p>
              </div>
            </section>
          ) : <section className="card journal-admin__select-prompt"><span aria-hidden="true">←</span><p>Choose a story to edit, or add a new one.</p></section>}
        </div>
      )}
    </div>
  );
}

const emptyUpcomingEvent = () => {
  const today = todayInVenueZone();
  return {
    id: `event-${crypto.randomUUID().slice(0, 8)}`,
    title: '',
    subtitle: 'Upcoming gathering · Beanery Pune',
    date: today,
    endDate: today,
    timeLabel: '',
    venue: 'Senapati Bapat Road, Pune',
    description: '',
    image: '',
    maxGuests: 6,
    published: true,
    tickets: [
      {
        id: 'standard',
        label: 'General Entry',
        note: 'Includes event entry',
        price: 499,
      },
    ],
  };
};

function UpcomingEventsTab({ content, update, uploads, refreshUploads, onError, onImageValidity }) {
  const items = content.upcomingEvents || [];
  const [activeId, setActiveId] = React.useState(() => items[0]?.id || '');
  const [busy, setBusy] = React.useState(false);
  const [linkingImage, setLinkingImage] = React.useState(false);
  const [aligningImage, setAligningImage] = React.useState(false);
  const [imageLink, setImageLink] = React.useState('');
  const [imageLinkError, setImageLinkError] = React.useState('');
  const [failedImageUrls, setFailedImageUrls] = React.useState(() => new Set());

  const active = items.find((item) => item.id === activeId) || items[0] || null;
  const currentId = active?.id || '';
  const imagePositionKey = active ? `upcoming-${active.id}` : '';
  const activeImagePosition = content.imagePositions?.[imagePositionKey] || { x: 0, y: 0 };
  const todayYmd = todayInVenueZone();

  React.useEffect(() => {
    if (!active && items[0]?.id) setActiveId(items[0].id);
  }, [active, items]);

  function patchEvent(id, patch) {
    update((draft) => {
      draft.upcomingEvents = (draft.upcomingEvents || []).map((ev) =>
        ev.id === id ? { ...ev, ...patch } : ev,
      );
    });
  }

  function setImageFailed(url, failed) {
    setFailedImageUrls((current) => {
      const next = new Set(current);
      if (failed) next.add(url);
      else next.delete(url);
      return next;
    });
    onImageValidity?.(url, !failed);
  }

  async function uploadPoster(file) {
    if (!active || !file) return;
    setBusy(true);
    try {
      const uploaded = await api.uploadImage(file);
      await refreshUploads();
      setImageFailed(uploaded.url, false);
      patchEvent(active.id, { image: uploaded.url });
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  }

  function toggleImageLink() {
    setImageLink(/^https?:\/\//i.test(active?.image || '') ? active.image : '');
    setImageLinkError('');
    setLinkingImage((open) => !open);
  }

  function applyImageLink(event) {
    event.preventDefault();
    const value = imageLink.trim();
    try {
      const parsed = new URL(value);
      const localHttp = parsed.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
      if ((parsed.protocol !== 'https:' && !localHttp) || parsed.username || parsed.password) {
        throw new Error();
      }
    } catch {
      setImageLinkError('Enter a complete public HTTPS link that opens an image.');
      return;
    }
    patchEvent(active.id, { image: value });
    setImageFailed(value, false);
    setImageLinkError('');
    setLinkingImage(false);
  }

  function addEvent() {
    const created = emptyUpcomingEvent();
    update((draft) => {
      draft.upcomingEvents = [created, ...(draft.upcomingEvents || [])];
    });
    setActiveId(created.id);
    setLinkingImage(false);
    setAligningImage(false);
  }

  function deleteEventItem(id) {
    if (!confirm('Delete this upcoming event?')) return;
    update((draft) => {
      draft.upcomingEvents = (draft.upcomingEvents || []).filter((ev) => ev.id !== id);
      if (draft.imagePositions) delete draft.imagePositions[`upcoming-${id}`];
    });
    setActiveId('');
    setLinkingImage(false);
    setAligningImage(false);
  }

  function eventStatus(ev) {
    if (!ev.title || !ev.date) return { key: 'draft', label: 'Incomplete' };
    const effectiveEnd = ev.endDate && ev.endDate >= ev.date ? ev.endDate : ev.date;
    if (effectiveEnd < todayYmd) return { key: 'ended', label: 'Ended' };
    if (ev.published === false) return { key: 'draft', label: 'Hidden' };
    return { key: 'ready', label: 'Active' };
  }

  function updateTicket(ticketIndex, patch) {
    if (!active) return;
    const nextTickets = (active.tickets || []).map((item, idx) =>
      idx === ticketIndex ? { ...item, ...patch } : item,
    );
    patchEvent(active.id, { tickets: nextTickets });
  }

  function addTicket() {
    if (!active || (active.tickets || []).length >= 6) return;
    const nextIndex = (active.tickets || []).length + 1;
    patchEvent(active.id, {
      tickets: [
        ...(active.tickets || []),
        {
          id: `pass-${nextIndex}-${Date.now().toString(36).slice(-4)}`,
          label: `Pass option ${nextIndex}`,
          note: '',
          price: 499,
        },
      ],
    });
  }

  function removeTicket(ticketIndex) {
    if (!active || (active.tickets || []).length <= 1) return;
    patchEvent(active.id, {
      tickets: (active.tickets || []).filter((_, idx) => idx !== ticketIndex),
    });
  }

  const activeStatus = active ? eventStatus(active) : null;
  const activeCount = items.filter((ev) => isUpcomingEventActive(ev, todayYmd)).length;

  return (
    <div className="journal-admin">
      <section className="card journal-admin__intro">
        <div className="journal-admin__intro-copy">
          <p className="journal-admin__eyebrow">UPCOMING EVENTS</p>
          <h2>Gatherings &amp; special ceremonies</h2>
          <p>
            Add and manage upcoming events shown in the public website popup. Events automatically
            disappear once their event date has ended ({activeCount} active today).
          </p>
        </div>
        <button className="btn btn--primary journal-admin__add" type="button" onClick={addEvent}>
          ＋ New event
        </button>
      </section>

      {items.length === 0 ? (
        <section className="journal-admin__empty card">
          <span className="journal-admin__empty-mark" aria-hidden="true">✳</span>
          <h3>No upcoming events yet</h3>
          <p>Add an upcoming gathering, upload a poster photograph, and set pass options for guests.</p>
          <button className="btn btn--primary" type="button" onClick={addEvent}>
            ＋ Add your first event
          </button>
        </section>
      ) : (
        <div className="journal-admin__workspace">
          <section className="card journal-admin__library">
            <div className="journal-admin__library-head">
              <div>
                <p className="journal-admin__eyebrow">SCHEDULED</p>
                <h3>Events <span>{items.length}</span></h3>
              </div>
              <button
                className="journal-admin__small-add"
                type="button"
                onClick={addEvent}
                aria-label="Add an upcoming event"
              >
                ＋
              </button>
            </div>
            <nav className="journal-admin__list" aria-label="Upcoming events">
              {items.map((ev) => {
                const st = eventStatus(ev);
                const dateDisplay = formatEventDateLabel(ev.date, ev.endDate, { compact: true }) || 'No date';
                return (
                  <button
                    key={ev.id}
                    className={`journal-admin__item${ev.id === currentId ? ' is-active' : ''}`}
                    type="button"
                    aria-current={ev.id === currentId ? 'page' : undefined}
                    onClick={() => {
                      setActiveId(ev.id);
                      setLinkingImage(false);
                      setAligningImage(false);
                    }}
                  >
                    {ev.image && !failedImageUrls.has(ev.image) ? (
                      <img
                        src={ev.image}
                        alt=""
                        onLoad={() => setImageFailed(ev.image, false)}
                        onError={() => setImageFailed(ev.image, true)}
                      />
                    ) : (
                      <span className="journal-admin__thumb" aria-hidden="true">
                        {ev.image ? '!' : '✳'}
                      </span>
                    )}
                    <span className="journal-admin__item-copy">
                      <small>{dateDisplay}</small>
                      <strong>{ev.title || 'Untitled event'}</strong>
                      <small>{ev.venue || 'Beanery'}</small>
                    </span>
                    <span
                      className={`journal-admin__status${
                        st.key === 'ready' ? ' is-ready' : st.key === 'ended' ? ' is-ended' : ''
                      }`}
                    >
                      {st.label}
                    </span>
                  </button>
                );
              })}
            </nav>
          </section>

          {active ? (
            <section className="card journal-admin__editor">
              <header className="journal-admin__editorhead">
                <div>
                  <p className="journal-admin__eyebrow">EVENT DETAILS</p>
                  <h3>{active.title || 'Untitled event'}</h3>
                  <p>
                    {activeStatus?.key === 'ready'
                      ? 'Active on the live website until the end of the event date.'
                      : activeStatus?.key === 'ended'
                        ? 'This event date has passed, so it is hidden from visitors automatically.'
                        : active.published === false
                          ? 'Hidden from visitors while marked as draft.'
                          : 'Add a title and event date to make this event live.'}
                  </p>
                </div>
                <button
                  className="btn btn--danger"
                  type="button"
                  onClick={() => deleteEventItem(active.id)}
                >
                  Delete event
                </button>
              </header>

              <div className="upcoming-admin__publish">
                <label className="upcoming-admin__publish-toggle">
                  <input
                    type="checkbox"
                    checked={active.published !== false}
                    onChange={(e) => patchEvent(active.id, { published: e.target.checked })}
                  />
                  Show on website until event date ends
                </label>
                <span className="field__hint">
                  {active.endDate && active.endDate > active.date
                    ? `Visible through ${active.endDate}`
                    : active.date
                      ? `Visible through ${active.date}`
                      : 'Set an event date below'}
                </span>
              </div>

              <div className="journal-admin__fields">
                <Field
                  label="Event title"
                  value={active.title}
                  maxLength={140}
                  placeholder="e.g. Sunday Pour-Over Tasting"
                  onChange={(value) => patchEvent(active.id, { title: value })}
                />

                <div className="upcoming-admin__row-2">
                  <Field
                    label="Eyebrow / subtitle"
                    value={active.subtitle}
                    maxLength={120}
                    placeholder="Upcoming gathering · Beanery Pune"
                    onChange={(value) => patchEvent(active.id, { subtitle: value })}
                  />
                  <Field
                    label="Venue"
                    value={active.venue}
                    maxLength={140}
                    placeholder="Senapati Bapat Road, Pune"
                    onChange={(value) => patchEvent(active.id, { venue: value })}
                  />
                </div>

                <div className="journal-admin__row">
                  <Field
                    label="Event date"
                    type="date"
                    value={active.date}
                    onChange={(value) =>
                      patchEvent(active.id, {
                        date: value,
                        endDate: !active.endDate || active.endDate < value ? value : active.endDate,
                      })
                    }
                  />
                  <Field
                    label="End date (optional)"
                    type="date"
                    value={active.endDate || active.date}
                    min={active.date || undefined}
                    hint="Disappears automatically after this day ends."
                    onChange={(value) => patchEvent(active.id, { endDate: value })}
                  />
                  <Field
                    label="Time (optional)"
                    value={active.timeLabel}
                    maxLength={80}
                    placeholder="e.g. 11:00 AM – 2:00 PM"
                    onChange={(value) => patchEvent(active.id, { timeLabel: value })}
                  />
                </div>

                <div className="upcoming-admin__row-2">
                  <Field
                    label="Max guests per booking"
                    type="number"
                    min={1}
                    max={50}
                    value={String(active.maxGuests ?? 6)}
                    onChange={(value) => {
                      const num = Math.max(1, Math.min(50, Number.parseInt(value || '6', 10) || 1));
                      patchEvent(active.id, { maxGuests: num });
                    }}
                  />
                  <div />
                </div>

                <Field
                  label="Description"
                  value={active.description}
                  multiline
                  rows={4}
                  maxLength={1000}
                  placeholder="Describe the experience, music, menu highlights, or inclusions."
                  onChange={(value) => patchEvent(active.id, { description: value })}
                />

                <section className="journal-admin__cover" aria-label="Event poster image">
                  <div className="journal-admin__cover-copy">
                    <div>
                      <p className="journal-admin__eyebrow">EVENT POSTER</p>
                      <h4>Event photograph</h4>
                      <p className="journal-admin__cover-hint">
                        Shown on the left side of the popup. Upload an image, choose an existing upload, or paste a direct HTTPS image link.
                      </p>
                    </div>
                    <select
                      className="field__input"
                      value={active.image}
                      onChange={(e) => patchEvent(active.id, { image: e.target.value })}
                      aria-label="Choose an event photograph"
                    >
                      <option value="">Choose from your uploads…</option>
                      {uploads.map((file) => (
                        <option key={file.id} value={file.url}>{file.name}</option>
                      ))}
                      {active.image === '/christmas-cake-mixing.png' ? (
                        <option value="/christmas-cake-mixing.png">Bundled poster (/christmas-cake-mixing.png)</option>
                      ) : null}
                      {active.image &&
                      active.image !== '/christmas-cake-mixing.png' &&
                      !uploads.some((file) => file.url === active.image) ? (
                        <option value={active.image}>Direct image link</option>
                      ) : null}
                    </select>
                    <div className="journal-admin__cover-actions">
                      <label className="btn btn--ghost journal-admin__upload">
                        {busy ? 'Uploading…' : '＋ Upload a photo'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/avif"
                          disabled={busy}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (file) uploadPoster(file);
                          }}
                        />
                      </label>
                      <button className="btn btn--ghost" type="button" onClick={toggleImageLink}>
                        {linkingImage ? 'Close link' : /^https?:\/\//i.test(active.image || '') ? 'Edit image link' : 'Add image link'}
                      </button>
                      <button className="btn btn--ghost" type="button" onClick={() => setAligningImage((open) => !open)}>
                        {aligningImage ? 'Close crop focus' : 'Align image'}
                      </button>
                      {active.image ? (
                        <button
                          className="btn btn--danger"
                          type="button"
                          onClick={() => {
                            patchEvent(active.id, { image: '' });
                            setImageFailed(active.image, false);
                          }}
                        >
                          Clear
                        </button>
                      ) : null}
                    </div>
                    {aligningImage ? (
                      <div className="slot__align journal-admin__align">
                        <div className="slot__align-head">
                          <span className="field__label">Crop focus</span>
                          <button
                            className="slot__align-reset"
                            type="button"
                            disabled={!content.imagePositions?.[imagePositionKey]}
                            onClick={() => update((draft) => { delete draft.imagePositions?.[imagePositionKey]; })}
                          >
                            Use default
                          </button>
                        </div>
                        <div className="slot__align-grid" role="group" aria-label="Align event image">
                          {IMAGE_ALIGNMENTS.map((choice) => {
                            const selected = activeImagePosition.x === choice.x && activeImagePosition.y === choice.y;
                            return (
                              <button
                                key={`${choice.x}-${choice.y}`}
                                className={`slot__align-choice${selected ? ' is-selected' : ''}`}
                                type="button"
                                aria-label={choice.label}
                                aria-pressed={selected}
                                title={choice.label}
                                onClick={() =>
                                  update((draft) => {
                                    draft.imagePositions ||= {};
                                    draft.imagePositions[imagePositionKey] = { x: choice.x, y: choice.y };
                                  })
                                }
                              >
                                {choice.icon}
                              </button>
                            );
                          })}
                        </div>
                        <p className="field__hint">Choose which part of the poster stays centred inside the popup.</p>
                      </div>
                    ) : null}
                    {linkingImage ? (
                      <form className="slot__link journal-admin__link-form" onSubmit={applyImageLink} noValidate>
                        <label className="field__label" htmlFor={`upcoming-image-link-${active.id}`}>
                          Direct image link
                        </label>
                        <div className="slot__link-row">
                          <input
                            id={`upcoming-image-link-${active.id}`}
                            className="field__input"
                            type="url"
                            inputMode="url"
                            placeholder="https://example.com/poster.jpg"
                            value={imageLink}
                            aria-invalid={Boolean(imageLinkError)}
                            onChange={(event) => {
                              setImageLink(event.target.value);
                              setImageLinkError('');
                            }}
                          />
                          <button className="btn btn--primary" type="submit">Apply</button>
                        </div>
                        <p className="field__hint">Use a public HTTPS link that opens the image directly.</p>
                        {imageLinkError ? <p className="slot__link-error">{imageLinkError}</p> : null}
                      </form>
                    ) : null}
                  </div>
                  <div className={`journal-admin__preview${failedImageUrls.has(active.image) ? ' is-broken' : ''}`}>
                    {active.image && !failedImageUrls.has(active.image) ? (
                      <img
                        src={active.image}
                        alt="Selected event poster"
                        style={{ objectPosition: `${50 + activeImagePosition.x}% ${50 + activeImagePosition.y}%` }}
                        onLoad={() => setImageFailed(active.image, false)}
                        onError={() => setImageFailed(active.image, true)}
                      />
                    ) : failedImageUrls.has(active.image) ? (
                      <div role="status">
                        <span aria-hidden="true">!</span>
                        <small>This image link didn’t load. Upload a photo or apply a direct link.</small>
                      </div>
                    ) : (
                      <div>
                        <span aria-hidden="true">✳</span>
                        <small>Poster preview</small>
                      </div>
                    )}
                  </div>
                </section>

                <section className="upcoming-admin__tickets" aria-label="Ticket and pass options">
                  <div className="upcoming-admin__tickets-head">
                    <div>
                      <p className="journal-admin__eyebrow">TICKETS &amp; PASSES</p>
                      <h4>Registration options</h4>
                    </div>
                    <button
                      className="btn btn--ghost"
                      type="button"
                      onClick={addTicket}
                      disabled={(active.tickets || []).length >= 6}
                    >
                      ＋ Add option
                    </button>
                  </div>
                  <div className="upcoming-admin__ticket-list">
                    {(active.tickets || []).map((ticketItem, index) => (
                      <div className="upcoming-admin__ticket-row" key={ticketItem.id || index}>
                        <Field
                          label="Option name"
                          value={ticketItem.label}
                          maxLength={80}
                          placeholder="e.g. Standard Entry"
                          onChange={(value) => updateTicket(index, { label: value })}
                        />
                        <Field
                          label="Price (₹)"
                          type="number"
                          min={0}
                          max={100000}
                          value={String(ticketItem.price ?? 0)}
                          onChange={(value) => {
                            const num = Math.max(0, Math.min(100000, Number.parseInt(value || '0', 10) || 0));
                            updateTicket(index, { price: num });
                          }}
                        />
                        <Field
                          label="What’s included"
                          value={ticketItem.note}
                          maxLength={140}
                          placeholder="e.g. Includes tasting & pastry"
                          onChange={(value) => updateTicket(index, { note: value })}
                        />
                        <button
                          className="btn btn--danger"
                          type="button"
                          disabled={(active.tickets || []).length <= 1}
                          onClick={() => removeTicket(index)}
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                  <p className="field__hint">Set price to 0 for a free RSVP option.</p>
                </section>

                <p className="journal-admin__save-note">
                  Press Save changes below to publish updates. Guests on the site can switch between
                  all active upcoming events and register directly; any event whose end date has passed
                  disappears automatically.
                </p>
              </div>
            </section>
          ) : (
            <section className="card journal-admin__select-prompt">
              <span aria-hidden="true">←</span>
              <p>Choose an upcoming event to edit, or add a new one.</p>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function EventGalleryTab({ content, update, refreshUploads, onError }) {
  const addEvent = () => update((draft) => draft.eventGallery.push({ id: crypto.randomUUID(), title: '', date: '', description: '', published: true, photos: [] }));
  const setEntry = (index, patch) => update((draft) => Object.assign(draft.eventGallery[index], patch));
  const addPhoto = async (index, file) => {
    if (!file) return;
    try {
      const uploaded = await api.uploadImage(file);
      await refreshUploads();
      update((draft) => draft.eventGallery[index].photos.push({ id: crypto.randomUUID(), url: uploaded.url, alt: '' }));
    } catch (error) { onError(error); }
  };
  return <div className="stack">
    <section className="card"><h2 className="section__title">Event gallery</h2><p className="field__hint">Build an image-led gallery grouped by event. Upload original Beanery event photographs and save changes to publish them. Images are stored with the existing upload service.</p><button className="btn" type="button" onClick={addEvent}>＋ Add event gallery</button></section>
    {(content.eventGallery || []).map((entry, index) => <section className="card event-gallery-editor" key={entry.id}>
      <div className="event-gallery-editor__head"><h3>{entry.title || 'New event'}</h3><button className="btn btn--danger" type="button" onClick={() => update((draft) => draft.eventGallery.splice(index, 1))}>Remove event</button></div>
      <div className="event-gallery-editor__fields"><Field label="Event title" value={entry.title} maxLength={140} onChange={(title) => setEntry(index, { title })} /><Field label="Event date" type="date" value={entry.date} onChange={(date) => setEntry(index, { date })} /><Field label="Short description" multiline value={entry.description} maxLength={500} onChange={(description) => setEntry(index, { description })} /></div>
      <label className="checkline"><input type="checkbox" checked={entry.published !== false} onChange={(e) => setEntry(index, { published: e.target.checked })} /> Published on the website</label>
      <div className="event-gallery-editor__photos"><div className="event-gallery-editor__head"><h4>Photographs ({entry.photos?.length || 0})</h4><label className="btn btn--ghost">＋ Upload photos<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple hidden onChange={async (e) => { for (const file of Array.from(e.target.files || [])) await addPhoto(index, file); e.target.value = ''; }} /></label></div>
        {(entry.photos || []).map((photo, photoIndex) => <div className="event-gallery-editor__photo" key={photo.id}><img src={photo.url} alt="" loading="lazy" /><Field label="Image description" value={photo.alt} maxLength={180} onChange={(alt) => update((draft) => { draft.eventGallery[index].photos[photoIndex].alt = alt; })} /><button className="btn btn--danger" type="button" onClick={() => update((draft) => draft.eventGallery[index].photos.splice(photoIndex, 1))}>Remove photo</button></div>)}
        {!entry.photos?.length ? <p className="field__hint">No images yet. Add at least one Beanery event photograph before publishing.</p> : null}
      </div>
    </section>)}
  </div>;
}

const TABS = [
  ['events', 'Incoming events'],
  ['gallery', 'Event gallery'],
  ['upcoming', 'Upcoming events'],
  ['journal', 'Journal'],
  ['pages', 'Pages'],
  ['menu', 'Menu'],
  ['images', 'Images'],
  ['links', 'Links'],
];

function Editor({ user, onSignedOut }) {
  const [content, setContent] = React.useState(null);
  const [saved, setSaved] = React.useState(null);
  const [uploads, setUploads] = React.useState([]);
  const [events, setEvents] = React.useState([]);
  const [tab, setTab] = React.useState('pages');
  const [status, setStatus] = React.useState('');
  const [error, setError] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [notificationConfig, setNotificationConfig] = React.useState(null);
  const [notificationStatus, setNotificationStatus] = React.useState('');
  const [brokenJournalImageUrls, setBrokenJournalImageUrls] = React.useState(() => new Set());
  const [brokenUpcomingImageUrls, setBrokenUpcomingImageUrls] = React.useState(() => new Set());

  const refreshUploads = React.useCallback(
    () => api.listUploads().then(setUploads).catch(handleError),
    [],
  );

  function handleError(err) {
    if (err?.unauthorised) {
      onSignedOut();
      return;
    }
    setError(err.message);
  }

  const refreshEvents = React.useCallback(() => api.listEvents().then(setEvents).catch(handleError), []);

  async function deleteEvent(event) {
    if (!window.confirm(`Delete the event request from ${event.name}? This cannot be undone.`)) return;
    setError('');
    try {
      await api.deleteEvent(event.id);
      setEvents((current) => current.filter((item) => item.id !== event.id));
      setStatus('Event request deleted.');
    } catch (err) {
      handleError(err);
    }
  }

  React.useEffect(() => {
    api
      .getContent()
      .then((loaded) => {
        const normalized = {
          ...loaded,
          upcomingEvents: Array.isArray(loaded.upcomingEvents) ? loaded.upcomingEvents : structuredClone(DEFAULT_CONTENT.upcomingEvents),
          eventGallery: Array.isArray(loaded.eventGallery) ? loaded.eventGallery : structuredClone(DEFAULT_CONTENT.eventGallery || []),
        };
        setContent(normalized);
        setSaved(JSON.stringify(normalized));
      })
      .catch(handleError);
    refreshUploads();
    api.getNotificationConfig().then(setNotificationConfig).catch(handleError);
  }, [refreshUploads]);

  React.useEffect(() => {
    refreshEvents();
    const timer = window.setInterval(refreshEvents, 30000);
    return () => window.clearInterval(timer);
  }, [refreshEvents]);

  /** Apply a mutation to a draft copy - never mutate state in place. */
  const update = React.useCallback((mutate) => {
    setContent((current) => {
      const draft = structuredClone(current);
      mutate(draft);
      return draft;
    });
    setStatus('');
  }, []);

  const dirty = content !== null && JSON.stringify(content) !== saved;

  async function enableDeviceNotifications() {
    setNotificationStatus('');
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        throw new Error('This browser does not support device notifications.');
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Allow notifications in your browser settings, then try again.');
      const registration = await navigator.serviceWorker.register('/push-sw.js');
      const decodeKey = (base64Url) => {
        const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - base64Url.length % 4) % 4);
        return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
      };
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeKey(notificationConfig.push.publicKey),
        });
      }
      await api.savePushSubscription(subscription.toJSON());
      setNotificationStatus('Notifications are enabled on this device.');
    } catch (err) {
      setNotificationStatus(err.message || 'Could not enable notifications on this device.');
    }
  }

  // Guard against closing the tab with edits that were never saved.
  React.useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function save() {
    const brokenStory = (content?.journal || []).find((entry) => entry.image && brokenJournalImageUrls.has(entry.image));
    if (brokenStory) {
      setTab('journal');
      setError(`The cover image for “${brokenStory.title || 'Untitled story'}” could not load. Upload a photo or replace its direct image link before saving.`);
      return;
    }
    const brokenEvent = (content?.upcomingEvents || []).find((entry) => entry.image && brokenUpcomingImageUrls.has(entry.image));
    if (brokenEvent) {
      setTab('upcoming');
      setError(`The poster image for “${brokenEvent.title || 'Untitled event'}” could not load. Upload a photo or replace its direct image link before saving.`);
      return;
    }
    setSaving(true);
    setError('');
    try {
      // The server normalises what it stores, so adopt its response as truth
      // rather than assuming the local draft was accepted verbatim.
      const stored = await api.saveContent(content);
      setContent(stored);
      setSaved(JSON.stringify(stored));
      setStatus('Saved. The live site now shows these changes.');
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  }

  if (!content) {
    return <div className="loading">{error || 'Loading content…'}</div>;
  }

  const shared = { content, update };

  return (
    <div className="admin">
      <header className="topbar">
        <div className="topbar__brand">
          Beanery <span>admin</span>
        </div>
        <nav className="topbar__tabs">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              className={`tab${tab === key ? ' is-active' : ''}`}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="topbar__actions">
          <a className="btn btn--ghost" href="/" target="_blank" rel="noreferrer">
            View site ↗
          </a>
          <span className="topbar__user">{user.username}</span>
          <button
            className="btn btn--ghost"
            onClick={async () => {
              if (dirty && !confirm('You have unsaved changes. Sign out anyway?')) return;
              await api.logout().catch(() => {});
              // Otherwise Google silently signs the same account straight back in.
              window.google?.accounts?.id?.disableAutoSelect?.();
              onSignedOut();
            }}
          >
            Sign out
          </button>
        </div>
      </header>

      {error ? <p className="notice notice--error">{error}</p> : null}
      {status ? <p className="notice notice--ok">{status}</p> : null}

      <main className="admin__body">
        {tab === 'events' ? <EventsTab events={events} upcomingEvents={content.upcomingEvents} onRefresh={refreshEvents} onDelete={deleteEvent} notificationConfig={notificationConfig} notificationStatus={notificationStatus} onEnableNotifications={enableDeviceNotifications} /> : null}
        {tab === 'gallery' ? <EventGalleryTab {...shared} uploads={uploads} refreshUploads={refreshUploads} onError={handleError} /> : null}
        {tab === 'upcoming' ? <UpcomingEventsTab {...shared} uploads={uploads} refreshUploads={refreshUploads} onError={handleError} onImageValidity={(url, valid) => setBrokenUpcomingImageUrls((current) => { const next = new Set(current); if (valid) next.delete(url); else next.add(url); return next; })} /> : null}
        {tab === 'journal' ? <JournalTab {...shared} uploads={uploads} refreshUploads={refreshUploads} onError={handleError} onImageValidity={(url, valid) => setBrokenJournalImageUrls((current) => { const next = new Set(current); if (valid) next.delete(url); else next.add(url); return next; })} /> : null}
        {tab === 'pages' ? <PagesTab {...shared} /> : null}
        {tab === 'menu' ? <MenuTab {...shared} /> : null}
        {tab === 'images' ? (
          <ImagesTab
            {...shared}
            uploads={uploads}
            refreshUploads={refreshUploads}
            onError={handleError}
          />
        ) : null}
        {tab === 'links' ? <LinksTab {...shared} /> : null}
      </main>

      <footer className="savebar">
        <span className={`savebar__state${dirty ? ' is-dirty' : ''}`}>
          {dirty ? 'Unsaved changes' : 'All changes saved'}
        </span>
        <button className="btn btn--primary" onClick={save} disabled={!dirty || saving}>
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      </footer>
    </div>
  );
}

export default function Admin() {
  const [session, setSession] = React.useState(null);

  React.useEffect(() => {
    api
      .me()
      .then(setSession)
      .catch(() => setSession({
        user: null,
        hasAdmin: null,
        authMode: 'password',
        error: 'Could not connect to the admin API. Check the API URL and allowed origin, then reload.',
      }));
  }, []);

  if (!session) return <div className="loading">Loading…</div>;

  if (!session.user) {
    return (
      <LoginView
        hasAdmin={session.hasAdmin}
        authMode={session.authMode}
        googleClientId={session.googleClientId}
        googleAllowlistEmpty={session.googleAllowlistEmpty}
        initialError={session.error}
        onSignedIn={(user) => setSession({ ...session, user })}
      />
    );
  }

  return (
    <Editor user={session.user} onSignedOut={() => setSession({ ...session, user: null })} />
  );
}
