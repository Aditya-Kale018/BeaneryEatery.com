import React from 'react';
import { DEFAULT_CONTENT } from '../../shared/content-defaults.js';
import { API_BASE } from '../lib/apiBase';

/**
 * Serves the site's editable content.
 *
 * The shipped defaults render immediately, then the API's copy replaces them if
 * the server answers. That ordering matters: the site is a restaurant's shop
 * window, so it must render its real copy even when the CMS is down, still
 * starting, or not running at all in a static deploy.
 */

export const ContentContext = React.createContext(DEFAULT_CONTENT);

export function useContent() {
  return React.useContext(ContentContext);
}

/** Slot id -> the uploaded image an admin chose for it, if any. */
export function useImageOverride(slotId) {
  return useContent().images?.[slotId] || null;
}

/** Slot id -> the crop focus selected in the admin, if one was saved. */
export function useImagePosition(slotId) {
  return useContent().imagePositions?.[slotId] || null;
}

export function ContentProvider({ children }) {
  const [content, setContent] = React.useState(DEFAULT_CONTENT);

  React.useEffect(() => {
    const aborter = new AbortController();

    fetch(`${API_BASE}/api/content`, { signal: aborter.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((loaded) => {
        if (loaded) {
          // Replace only the identifiable starter Experiences copy. Keep any
          // page text edited in the admin CMS.
          const eventPage = loaded.pages?.experiences;
          const legacyEvents = eventPage?.label === 'Experiences' ||
            (eventPage?.label === 'Spaces' && eventPage?.titleLine1 === 'A place for');
          const withUpcoming = Array.isArray(loaded.upcomingEvents)
            ? loaded
            : { ...loaded, upcomingEvents: DEFAULT_CONTENT.upcomingEvents };
          setContent(legacyEvents
            ? { ...withUpcoming, pages: { ...withUpcoming.pages, experiences: DEFAULT_CONTENT.pages.experiences } }
            : withUpcoming);
        }
      })
      .catch(() => {
        // No API reachable - the defaults already on screen are correct.
      });

    return () => aborter.abort();
  }, []);

  return <ContentContext.Provider value={content}>{children}</ContentContext.Provider>;
}
