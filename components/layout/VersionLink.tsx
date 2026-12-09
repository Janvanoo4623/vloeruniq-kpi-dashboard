'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

/** Wat de viewer het laatst op Wijzigingen zag; per browser, alleen voor de stip. */
export const GEZIEN_KEY = 'vloeruniq:versie-gezien';
export const GEZIEN_EVENT = 'vloeruniq:versie-gezien';

export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? '';

/** Markeer de huidige versie als gezien (aangeroepen door de pagina Wijzigingen). */
export function markeerGezien() {
  try {
    localStorage.setItem(GEZIEN_KEY, APP_VERSION);
  } catch {
    /* privévenster of geblokkeerde opslag: dan blijft de stip, verder niets */
  }
  window.dispatchEvent(new Event(GEZIEN_EVENT));
}

/**
 * Onderaan de zijbalk: de versie, met een groene stip als er een versie is die
 * deze browser nog niet op Wijzigingen heeft gezien. Zo ziet Jan dat er iets
 * veranderd is zonder te zoeken.
 */
export default function VersionLink({ onNavigate }: { onNavigate?: () => void }) {
  const [nieuw, setNieuw] = useState(false);
  useEffect(() => {
    const check = () => {
      let gezien: string | null = null;
      try {
        gezien = localStorage.getItem(GEZIEN_KEY);
      } catch {
        gezien = APP_VERSION; // zonder opslag geen stip die nooit weggaat
      }
      setNieuw(!!APP_VERSION && gezien !== APP_VERSION);
    };
    check();
    window.addEventListener(GEZIEN_EVENT, check);
    return () => window.removeEventListener(GEZIEN_EVENT, check);
  }, []);
  if (!APP_VERSION) return null;
  return (
    <Link
      href="/wijzigingen"
      onClick={onNavigate}
      className="mt-1 flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[11.5px] text-ink-faint transition hover:bg-sunk hover:text-ink"
      title={nieuw ? 'Er is iets veranderd sinds je laatst keek' : 'Wat er per versie veranderd is'}
    >
      <span className="font-mono">v{APP_VERSION}</span>
      {nieuw && (
        <span className="flex items-center gap-1.5 font-medium text-brand-ink">
          <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden />
          Nieuw
        </span>
      )}
    </Link>
  );
}
