"use client";

// React Bits Chroma Grid (ts-default). Copyright (c) David Haz. See THIRD_PARTY_NOTICES.md.
// Adaptado: os cartões são botões que chamam onSelect, e um cartão pode levar um selo.
import { useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import "./ChromaGrid.css";

export interface ChromaItem {
  id: string;
  image: string;
  title: string;
  subtitle?: string;
  accent?: string;
  badge?: string;
  selected?: boolean;
}

const LIGHT = {
  "--chroma-frame": "rgba(240, 240, 243, 0.8)",
  "--chroma-frame-edge": "rgba(24, 24, 27, 0.07)",
  "--chroma-frame-highlight": "rgba(255, 255, 255, 0.95)",
  "--chroma-frame-shadow": "0 22px 44px -22px rgba(24, 24, 27, 0.3), 0 6px 16px -10px rgba(24, 24, 27, 0.16)",
  "--chroma-tile": "linear-gradient(180deg, #fffefa 0%, #f7f3ea 100%)",
  "--chroma-tile-edge": "rgba(51, 44, 32, 0.09)",
  "--chroma-tile-highlight": "rgba(255, 255, 255, 1)",
  "--chroma-tile-shadow": "0 4px 10px -5px rgba(51, 44, 32, 0.25)",
  "--chroma-media-edge": "rgba(51, 44, 32, 0.06)",
  "--chroma-well": "rgba(51, 44, 32, 0.045)",
  "--chroma-ink": "#332c20",
  "--chroma-muted": "rgba(51, 44, 32, 0.6)",
  "--chroma-hover": "brightness(0.985)",
  "--chroma-press": "brightness(0.94)",
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const falloffStops = (softness: number) => {
  const core = clamp(1 - softness, 0, 0.95);
  const stops = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const u = clamp((t - core) / Math.max(0.0001, 1 - core), 0, 1);
    const alpha = 1 - u * u * u * (u * (u * 6 - 15) + 10);
    stops.push(`rgba(0, 0, 0, ${alpha.toFixed(3)}) ${(t * 100).toFixed(1)}%`);
  }
  return stops.join(", ");
};

export default function ChromaGrid({
  items,
  onSelect,
  columns = 4,
  minCardWidth = 170,
  gap = 14,
  radius = 280,
  softness = 0.6,
  damping = 0.45,
  fadeOut = 0.6,
  grayscale = 1,
  dim = 0.06,
  aspectRatio = "1 / 1",
  cardRadius = 22,
  className = "",
}: {
  items: ChromaItem[];
  onSelect: (item: ChromaItem) => void;
  columns?: number;
  minCardWidth?: number;
  gap?: number;
  radius?: number;
  softness?: number;
  damping?: number;
  fadeOut?: number;
  grayscale?: number;
  dim?: number;
  aspectRatio?: string;
  cardRadius?: number;
  className?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const placeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const state = { x: 0, y: 0, tx: 0, ty: 0, power: 0, target: 0, primed: false };
    let raf = 0;
    let last = 0;

    const place = () => {
      const box = root.getBoundingClientRect();
      root.querySelectorAll<HTMLElement>("[data-chroma-area]").forEach(node => {
        const rect = node.getBoundingClientRect();
        node.style.setProperty("--chroma-ox", `${rect.left - box.left}px`);
        node.style.setProperty("--chroma-oy", `${rect.top - box.top}px`);
      });
    };
    placeRef.current = place;

    const frame = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const follow = reduce ? 1 : 1 - Math.exp(-dt / Math.max(0.01, damping * 0.32));
      state.x += (state.tx - state.x) * follow;
      state.y += (state.ty - state.y) * follow;
      const span = state.target > state.power ? 0.1 : Math.max(0.02, fadeOut * 0.35);
      state.power += (state.target - state.power) * (reduce ? 1 : 1 - Math.exp(-dt / span));
      root.style.setProperty("--chroma-x", `${state.x.toFixed(2)}px`);
      root.style.setProperty("--chroma-y", `${state.y.toFixed(2)}px`);
      root.style.setProperty("--chroma-power", state.power.toFixed(4));
      const settled = Math.abs(state.tx - state.x) < 0.1 && Math.abs(state.ty - state.y) < 0.1 &&
        Math.abs(state.target - state.power) < 0.002;
      if (settled) {
        state.power = state.target;
        root.style.setProperty("--chroma-power", state.power.toFixed(4));
        last = 0;
      } else {
        raf = requestAnimationFrame(frame);
      }
    };

    const wake = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };

    const onMove = (event: PointerEvent) => {
      const box = root.getBoundingClientRect();
      state.tx = event.clientX - box.left;
      state.ty = event.clientY - box.top;
      if (!state.primed || state.power < 0.02) {
        state.x = state.tx;
        state.y = state.ty;
        state.primed = true;
      }
      state.target = 1;
      wake();
    };

    const onLeave = () => {
      state.target = 0;
      wake();
    };

    const resizeObserver = new ResizeObserver(place);
    resizeObserver.observe(root);
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerdown", onMove);
    root.addEventListener("pointerleave", onLeave);
    root.addEventListener("pointercancel", onLeave);
    place();

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerdown", onMove);
      root.removeEventListener("pointerleave", onLeave);
      root.removeEventListener("pointercancel", onLeave);
      placeRef.current = null;
    };
  }, [damping, fadeOut]);

  useLayoutEffect(() => {
    placeRef.current?.();
  });

  const rootStyle = {
    ...LIGHT,
    "--chroma-cols": Math.max(1, Math.round(columns)),
    "--chroma-min": `${Math.max(80, minCardWidth)}px`,
    "--chroma-gap": `${Math.max(0, gap)}px`,
    "--chroma-r": `${Math.max(20, radius)}px`,
    "--chroma-stops": falloffStops(clamp(softness, 0, 1)),
    "--chroma-gray": clamp(grayscale, 0, 1),
    "--chroma-dim": clamp(dim, 0, 0.9),
    "--chroma-glow": 0.5,
    "--chroma-border": 1,
    "--chroma-fade": `${Math.max(0, fadeOut)}s`,
    "--chroma-ratio": aspectRatio,
    "--chroma-radius": `${Math.max(0, cardRadius)}px`,
  } as CSSProperties;

  return <div ref={rootRef} className={`chroma-grid ${className}`} data-reveal="spotlight" style={rootStyle}>
    <div className="chroma-grid-inner">
      {items.map(item => <button key={item.id} type="button" className="chroma-card" data-chroma-area=""
        data-selected={item.selected || undefined} onClick={() => onSelect(item)}
        aria-label={[item.title, item.badge].filter(Boolean).join(", ")}
        style={{ "--chroma-accent": item.accent ?? "#ffffff" } as CSSProperties}>
        <span className="chroma-wash" aria-hidden="true" />
        <span className="chroma-media" data-chroma-area="">
          <img className="chroma-mono" src={item.image} alt="" loading="lazy" />
          <img className="chroma-color" src={item.image} alt="" aria-hidden="true" loading="lazy" />
          <span className="chroma-media-rim" aria-hidden="true" />
        </span>
        <span className="chroma-info">
          <span className="chroma-title">{item.title}</span>
          {item.subtitle && <span className="chroma-subtitle">{item.subtitle}</span>}
        </span>
        {item.badge && <span className="chroma-badge" aria-hidden="true">{item.badge}</span>}
        <span className="chroma-card-rim" aria-hidden="true" />
        <span className="chroma-card-glow" aria-hidden="true" />
      </button>)}
    </div>
  </div>;
}
