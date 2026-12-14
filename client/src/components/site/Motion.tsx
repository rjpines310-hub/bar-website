/**
 * Motion kit for the public site. Dependency-free, GPU-friendly (transform/opacity only),
 * and every effect is disabled for visitors who prefer reduced motion.
 */
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode } from 'react';
import clsx from 'clsx';

const reducedQuery = '(prefers-reduced-motion: reduce)';
const prefersReduced = () => typeof window !== 'undefined' && window.matchMedia(reducedQuery).matches;
const finePointer = () => typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

export function useReducedMotion() {
  const [reduced, setReduced] = useState(prefersReduced);
  useEffect(() => {
    const mq = window.matchMedia(reducedQuery);
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

/** True once the element has scrolled into view (fires once). */
export function useInView<T extends Element>(rootMargin = '0px 0px -12% 0px') {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || inView) return;
    if (typeof IntersectionObserver === 'undefined') return setInView(true);
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [inView, rootMargin]);
  return [ref, inView] as const;
}

// ───────── Reveal on scroll ─────────

type RevealVariant = 'up' | 'fade' | 'blur' | 'wipe' | 'scale';

export function Reveal({
  as: Tag = 'div',
  variant = 'up',
  delay = 0,
  className,
  style,
  children,
}: {
  as?: ElementType;
  variant?: RevealVariant;
  delay?: number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const [ref, inView] = useInView<HTMLElement>();
  return (
    <Tag ref={ref} className={clsx('reveal', `reveal-${variant}`, inView && 'is-in', className)} style={{ ...style, '--reveal-delay': `${delay}ms` } as CSSProperties}>
      {children}
    </Tag>
  );
}

// ───────── Headline: words rise from behind a mask ─────────

export function SplitWords({ text, accentLast = 0, baseDelay = 0, step = 85, accentClassName }: { text: string; accentLast?: number; baseDelay?: number; step?: number; accentClassName?: string }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((w, i) => {
          const accent = i >= words.length - accentLast;
          const Tag = accent ? 'em' : 'span';
          return (
            <Fragment key={i}>
              <span className="split-mask">
                <Tag className={clsx('split-word', accent && accentClassName)} style={{ animationDelay: `${baseDelay + i * step}ms` }}>
                  {w}
                </Tag>
              </span>
              {i < words.length - 1 && ' '}
            </Fragment>
          );
        })}
      </span>
    </>
  );
}

// ───────── Count-up numbers ("200+", "2AM", "14") ─────────

export function CountUp({ value, duration = 1800 }: { value: string; duration?: number }) {
  const m = /^(\D*?)(\d+(?:\.\d+)?)(.*)$/.exec(value);
  const [ref, inView] = useInView<HTMLSpanElement>('0px');
  const target = m ? Number(m[2]) : 0;
  const decimals = m?.[2].includes('.') ? m[2].split('.')[1].length : 0;
  const [n, setN] = useState(() => (prefersReduced() ? target : 0));
  useEffect(() => {
    if (!m || !inView || prefersReduced()) return setN(target);
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / duration);
      setN(target * (1 - Math.pow(1 - p, 4)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView, target, duration]);
  if (!m) return <span>{value}</span>;
  return (
    <span ref={ref} className="tabular-nums">
      <span className="sr-only">{value}</span>
      <span aria-hidden="true">{m[1]}{n.toFixed(decimals)}{m[3]}</span>
    </span>
  );
}

// ───────── Infinite ticker ─────────

function Star({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d="M12 0c.6 6.4 5.6 11.4 12 12-6.4.6-11.4 5.6-12 12-.6-6.4-5.6-11.4-12-12C6.4 11.4 11.4 6.4 12 0Z" fill="currentColor" />
    </svg>
  );
}

export function Marquee({ items, seconds = 45, className }: { items: string[]; seconds?: number; className?: string }) {
  if (!items.length) return null;
  const row = (dup: boolean) => (
    <ul className="flex shrink-0 items-center" aria-hidden={dup || undefined}>
      {items.map((t, i) => (
        <li key={i} className="flex items-center">
          <span className={clsx('px-8 font-display text-5xl italic whitespace-nowrap sm:px-12 sm:text-7xl', i % 2 ? 'text-outline' : 'text-cream')}>{t}</span>
          <Star className="size-5 shrink-0 text-gold sm:size-6" />
        </li>
      ))}
    </ul>
  );
  return (
    <div className={clsx('marquee group relative overflow-hidden py-10 sm:py-14', className)}>
      <div className="marquee-track flex w-max" style={{ '--marquee-duration': `${seconds}s` } as CSSProperties}>
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}

// ───────── 3D tilt with glare (mouse only) ─────────

export function Tilt({ children, className, max = 7 }: { children: ReactNode; className?: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || prefersReduced()) return;
    const el = ref.current!;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    el.style.setProperty('--ry', `${(px - 0.5) * max * 2}deg`);
    el.style.setProperty('--rx', `${(0.5 - py) * max * 2}deg`);
    el.style.setProperty('--gx', `${px * 100}%`);
    el.style.setProperty('--gy', `${py * 100}%`);
  };
  const leave = () => {
    const el = ref.current!;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  };
  return (
    <div ref={ref} onPointerMove={move} onPointerLeave={leave} className={clsx('tilt', className)}>
      {children}
      <span className="tilt-glare" aria-hidden="true" />
    </div>
  );
}

// ───────── Magnetic pull toward the cursor ─────────

export function Magnetic({ children, strength = 0.28, className }: { children: ReactNode; strength?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const move = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || prefersReduced()) return;
    const el = ref.current!;
    const r = el.getBoundingClientRect();
    el.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * strength}px, ${(e.clientY - r.top - r.height / 2) * strength}px)`;
  };
  const leave = () => { ref.current!.style.transform = ''; };
  return (
    <span ref={ref} onPointerMove={move} onPointerLeave={leave} className={clsx('magnetic', className)}>
      {children}
    </span>
  );
}

// ───────── Drifting embers / light motes ─────────

interface Mote { x: number; y: number; r: number; vy: number; drift: number; phase: number; a: number; hue: number }

export function Embers({ className, density = 1 }: { className?: string; density?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || prefersReduced()) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let w = 0, h = 0, raf = 0, visible = true;
    let motes: Mote[] = [];
    const spawn = (anywhere: boolean): Mote => ({
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : h + 10,
      r: 0.5 + Math.pow(Math.random(), 2.2) * 2.4,
      vy: 0.12 + Math.random() * 0.38,
      drift: 0.3 + Math.random() * 0.8,
      phase: Math.random() * Math.PI * 2,
      a: 0.25 + Math.random() * 0.6,
      hue: 34 + Math.random() * 12,
    });
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.min(80, Math.round(((w * h) / 22000) * density));
      motes = Array.from({ length: count }, () => spawn(true));
    };
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible || document.hidden) return;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        m.y -= m.vy;
        m.x += Math.sin(t / 2400 + m.phase) * m.drift * 0.25;
        if (m.y < -12) motes[i] = spawn(false);
        const fade = Math.min(1, m.y / (h * 0.25)) * Math.min(1, (h - m.y) / 60 + 0.2);
        const twinkle = 0.65 + 0.35 * Math.sin(t / 700 + m.phase * 3);
        const alpha = Math.max(0, m.a * fade * twinkle);
        const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 5);
        g.addColorStop(0, `hsla(${m.hue}, 90%, 78%, ${alpha})`);
        g.addColorStop(0.25, `hsla(${m.hue}, 85%, 60%, ${alpha * 0.35})`);
        g.addColorStop(1, `hsla(${m.hue}, 80%, 50%, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r * 5, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(canvas);
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
  }, [density]);
  return <canvas ref={ref} aria-hidden="true" className={clsx('pointer-events-none', className)} />;
}

// ───────── Pointer spotlight + scroll parallax for the hero ─────────

/** Smoothly trails the pointer and writes --mx/--my (px) onto the element. */
export function useSpotlight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReduced() || !finePointer()) return;
    const target = { x: el.clientWidth * 0.68, y: el.clientHeight * 0.38 };
    const pos = { ...target };
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      target.x = e.clientX - r.left;
      target.y = e.clientY - r.top;
    };
    const tick = () => {
      pos.x += (target.x - pos.x) * 0.08;
      pos.y += (target.y - pos.y) * 0.08;
      el.style.setProperty('--mx', `${pos.x.toFixed(1)}px`);
      el.style.setProperty('--my', `${pos.y.toFixed(1)}px`);
      raf = requestAnimationFrame(tick);
    };
    el.addEventListener('pointermove', onMove);
    raf = requestAnimationFrame(tick);
    return () => { el.removeEventListener('pointermove', onMove); cancelAnimationFrame(raf); };
  }, []);
  return ref;
}

/** Parallax: translates layers as the page scrolls past the element. `speed` 0–1. */
export function useParallax<T extends HTMLElement>(speed: number, fade = false) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReduced()) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const y = window.scrollY;
      const vh = window.innerHeight;
      if (y > vh * 1.2) return;
      el.style.transform = `translate3d(0, ${(y * speed).toFixed(1)}px, 0)`;
      if (fade) el.style.opacity = String(Math.max(0, 1 - y / (vh * 0.75)));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, [speed, fade]);
  return ref;
}
