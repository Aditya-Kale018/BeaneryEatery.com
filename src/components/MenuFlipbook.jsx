import React from 'react';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PageFlip } from 'page-flip';
import './MenuFlipbook.css';

GlobalWorkerOptions.workerSrc = workerUrl;
const PDF_URL = '/beanery-menu.pdf';

export default function MenuFlipbook({ open, onClose, embedded = false }) {
  const frame = React.useRef(null);
  const flip = React.useRef(null);
  const [status, setStatus] = React.useState('loading');
  const [message, setMessage] = React.useState('Preparing the menu…');
  const [current, setCurrent] = React.useState(0);
  const [pages, setPages] = React.useState([]);

  React.useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    let documentTask;
    setPages([]); setCurrent(0); setStatus('loading'); setMessage('Preparing the menu…');
    documentTask = (async () => {
      const head = await fetch(PDF_URL, { method: 'HEAD' });
      if (!head.ok || !head.headers.get('content-type')?.includes('application/pdf')) throw new Error('The menu PDF is not installed yet. Add the original 16-page file as public/beanery-menu.pdf.');
      return getDocument({ url: PDF_URL, useWorkerFetch: true, isEvalSupported: false });
    })();
    documentTask.then((task) => task.promise).then(async (pdf) => {
      if (pdf.numPages !== 16) throw new Error(`The menu PDF has ${pdf.numPages} pages. Please add the approved 16-page menu.`);
      const rendered = [];
      for (let number = 1; number <= pdf.numPages; number += 1) {
        if (cancelled) return;
        const page = await pdf.getPage(number);
        const viewport = page.getViewport({ scale: Math.min(1.6, Math.max(1, window.devicePixelRatio || 1)) });
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d', { alpha: false });
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        await page.render({ canvasContext: context, viewport }).promise;
        rendered.push({ number, url: canvas.toDataURL('image/jpeg', 0.9) });
        canvas.width = 0; canvas.height = 0;
        if (number % 2 === 0) setMessage(`Loading pages ${number} of 16…`);
      }
      if (!cancelled) { setPages(rendered); setStatus('ready'); }
    }).catch((error) => {
      if (cancelled) return;
      setStatus('error');
      setMessage(error?.name === 'MissingPDFException' || error?.message?.includes('404')
        ? 'The menu PDF is not installed yet. Add the original 16-page file as public/beanery-menu.pdf.'
        : error.message || 'The menu could not be opened. Please try again later.');
    });
    return () => { cancelled = true; documentTask?.then?.((task) => task.destroy?.()); };
  }, [open]);

  React.useEffect(() => {
    if (!open || status !== 'ready' || !frame.current || pages.length !== 16) return undefined;
    const pageFlip = new PageFlip(frame.current, {
      width: 440, height: 620, size: 'stretch', minWidth: 280, maxWidth: 660,
      minHeight: 395, maxHeight: 930, maxShadowOpacity: 0.35, showCover: false,
      usePortrait: true, autoSize: true, mobileScrollSupport: false,
      flippingTime: 720, drawShadow: true, useMouseEvents: true,
    });
    pageFlip.loadFromHTML(frame.current.querySelectorAll('.menu-flipbook__page'));
    pageFlip.on('flip', (event) => setCurrent(Number(event.data) || 0));
    flip.current = pageFlip;
    return () => { pageFlip.destroy(); flip.current = null; };
  }, [open, status, pages]);

  React.useEffect(() => {
    if (!open || embedded) return undefined;
    const previousFocus = document.activeElement;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event) => { if (event.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = oldOverflow; window.removeEventListener('keydown', onKey); previousFocus?.focus?.(); };
  }, [open, embedded, onClose]);

  if (!open) return null;
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) frame.current?.closest('.menu-flipbook')?.requestFullscreen?.();
    else document.exitFullscreen?.();
  };
  return <div className={`menu-flipbook${embedded ? ' menu-flipbook--embedded' : ''}`} role={embedded ? undefined : 'dialog'} aria-modal={embedded ? undefined : 'true'} aria-label={embedded ? undefined : 'Beanery interactive menu'} onClick={embedded ? undefined : (e) => { if (e.target === e.currentTarget) onClose?.(); }}>
    <header className="menu-flipbook__top"><div><span className="menu-flipbook__eyebrow">Beanery · Pune</span><h2>Our menu</h2></div>{!embedded && <button type="button" onClick={onClose} aria-label="Close menu viewer">Close <span aria-hidden="true">×</span></button>}</header>
    <div className="menu-flipbook__stage">
      {status === 'ready' ? <div className="menu-flipbook__book-shell" ref={frame}>{pages.map((page) => <div className="menu-flipbook__page" key={page.number}><img src={page.url} alt={`Menu page ${page.number} of 16`} draggable="false" /></div>)}</div> : <div className={`menu-flipbook__state${status === 'error' ? ' is-error' : ''}`} role={status === 'error' ? 'alert' : 'status'}><span aria-hidden="true">{status === 'error' ? '!' : '✳'}</span><p>{message}</p></div>}
    </div>
    <footer className="menu-flipbook__controls"><button type="button" disabled={status !== 'ready' || current <= 0} onClick={() => flip.current?.flipPrev()}>← <span>Previous</span></button><span aria-live="polite">{status === 'ready' ? `${current + 1}–${Math.min(current + 2, 16)} / 16` : '16 pages'}</span><button type="button" disabled={status !== 'ready' || current >= 15} onClick={() => flip.current?.flipNext()}><span>Next</span> →</button><button className="menu-flipbook__fullscreen" type="button" onClick={toggleFullscreen}>Fullscreen ⤢</button></footer>
  </div>;
}
