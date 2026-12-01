'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

// Bottom sheet on phones, centered card on desktop. Springs in, slides out.
export default function Sheet({
  open,
  title,
  onClose,
  children,
  dock = false,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  // On a phone, sit over the lower part of the screen and leave what is behind it
  // visible and scrollable (the calendar around the block being edited).
  dock?: boolean;
}) {
  const [mounted, setMounted] = useState(open);
  const [docked, setDocked] = useState(false);
  const [closing, setClosing] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      lastFocus.current = document.activeElement as HTMLElement | null;
      setDocked(dock && window.matchMedia('(max-width: 720px)').matches);
      setMounted(true);
      setClosing(false);
    } else if (mounted) {
      setClosing(true);
      const t = window.setTimeout(() => {
        setMounted(false);
        setClosing(false);
        lastFocus.current?.focus?.();
      }, 220);
      return () => window.clearTimeout(t);
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // The latest onClose, without making the effects below re-run on every render
  // (they would pull focus back to the first field mid-typing).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const requestClose = useCallback(() => closeRef.current(), []);

  // Runs once each time the sheet opens: Escape to close, page scroll locked,
  // and the first field focused. Never again while it stays open.
  useEffect(() => {
    if (!mounted) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    // Docked: the page behind keeps scrolling, with room at the bottom so
    // everything can be scrolled clear of the sheet.
    if (docked) document.body.classList.add('sheet-docked');
    else document.body.style.overflow = 'hidden';
    const t = window.setTimeout(() => {
      // Focus the first field if there is one, otherwise the panel. Docked
      // sheets wait for a tap so the keyboard does not cover the calendar.
      const first = docked ? null : panelRef.current?.querySelector<HTMLElement>('[data-autofocus]');
      (first ?? panelRef.current)?.focus({ preventScroll: true });
    }, 60);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      document.body.classList.remove('sheet-docked');
      window.clearTimeout(t);
    };
  }, [mounted, docked]);

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <>
      {!docked && <div className={`sheet-backdrop${closing ? ' closing' : ''}`} onClick={requestClose} aria-hidden />}
      <div
        ref={panelRef}
        className={`sheet${docked ? ' dock' : ''}${closing ? ' closing' : ''}`}
        role="dialog"
        aria-modal={docked ? 'false' : 'true'}
        aria-label={title}
        tabIndex={-1}
        style={{ outline: 'none' }}
      >
        <div className="sheet-handle" aria-hidden />
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={requestClose} aria-label="Close">
            <X size={19} strokeWidth={2.6} />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </>,
    document.body,
  );
}
