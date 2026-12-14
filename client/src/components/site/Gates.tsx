import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSettings } from '../../context/Settings';
import { safeStorage, useScrollLock } from '../../lib/hooks';
import { Button } from '../ui';

const AGE_KEY = 'gh_age_verified';
const COOKIE_KEY = 'gh_cookie_consent';

/**
 * Legal drinking age confirmation. Remembered for 30 days in this browser.
 * Crawlers still receive the page markup; the gate is an overlay.
 */
export function AgeGate() {
  const { settings } = useSettings();
  const store = safeStorage();
  const [verified, setVerified] = useState(() => {
    const v = Number(store.get(AGE_KEY));
    return !!v && Date.now() - v < 30 * 86400_000;
  });
  const [denied, setDenied] = useState(false);
  useScrollLock(!verified);
  if (verified) return null;
  const age = settings?.general.legalDrinkingAge ?? 18;
  const name = settings?.general.name ?? 'The Gilded Hour';

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-ink/95 p-6 backdrop-blur-md" role="dialog" aria-modal="true" aria-labelledby="age-title">
      <div className="grain absolute inset-0 opacity-60" />
      <div className="relative w-full max-w-md animate-fade-up border border-gold/25 bg-coal/80 px-8 py-12 text-center">
        <p className="eyebrow">{name}</p>
        <div className="hairline mx-auto my-6 w-24" />
        {denied ? (
          <>
            <h2 id="age-title" className="display text-4xl">Come back soon</h2>
            <p className="mt-4 text-sm leading-relaxed text-muted">
              You must be {age} or older to visit our website. We look forward to raising a glass with you when the time comes.
            </p>
            <button className="mt-8 text-xs uppercase tracking-[0.2em] text-gold hover:text-gold-light" onClick={() => setDenied(false)}>
              Go back
            </button>
          </>
        ) : (
          <>
            <h2 id="age-title" className="display text-4xl sm:text-5xl">Are you of legal drinking age?</h2>
            <p className="mt-4 text-sm leading-relaxed text-muted">
              You must be at least <span className="text-cream">{age} years old</span> to enter this site.
            </p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:justify-center">
              <Button
                size="lg"
                onClick={() => {
                  store.set(AGE_KEY, String(Date.now()));
                  setVerified(true);
                }}
              >
                Yes, I am {age}+
              </Button>
              <Button size="lg" variant="outline" onClick={() => setDenied(true)}>
                No
              </Button>
            </div>
            <p className="mt-8 text-[0.7rem] leading-relaxed text-dim">
              By entering you agree to our <Link to="/privacy" className="underline hover:text-muted">privacy policy</Link>. Please drink responsibly.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

export function CookieNotice() {
  const store = safeStorage();
  const [choice, setChoice] = useState(() => store.get(COOKIE_KEY));
  if (choice) return null;
  const decide = (v: 'all' | 'essential') => {
    store.set(COOKIE_KEY, v);
    setChoice(v);
  };
  return (
    <div className="glass fixed inset-x-3 bottom-3 z-[70] mx-auto max-w-3xl animate-fade-up rounded-[4px] px-5 py-4 shadow-2xl shadow-black/60 sm:inset-x-6 sm:bottom-6" role="region" aria-label="Cookie notice">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <p className="flex-1 text-xs leading-relaxed text-parchment">
          We use essential storage to remember your age confirmation and preferences. No advertising trackers are used.{' '}
          <Link to="/privacy" className="text-gold underline-offset-2 hover:underline">Privacy policy</Link>
        </p>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => decide('essential')}>Essential only</Button>
          <Button size="sm" onClick={() => decide('all')}>Accept</Button>
        </div>
      </div>
    </div>
  );
}
