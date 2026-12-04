"use client";

import { motion, useInView, useSpring, useTransform } from "motion/react";

import { useEffect, useRef, useSyncExternalStore } from "react";

const motionQuery = "(prefers-reduced-motion: reduce)";
function observePreference(update: () => void) {
  const query = matchMedia(motionQuery);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}

// The server and the first client render share the same animation styles.
export function useReducedMotion() {
  return useSyncExternalStore(observePreference, () => matchMedia(motionQuery).matches, () => false);
}

// Magic UI Number Ticker, with a single announcement of the final count.
export function NumberTicker({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const visible = useInView(ref, { once: true });
  const reduced = useReducedMotion();
  const spring = useSpring(0, { stiffness: 300, damping: 32 });
  const rounded = useTransform(spring, current => Math.max(0, Math.round(current)));
  useEffect(() => {
    if (visible) spring.set(value);
  }, [visible, value, spring]);
  return <span ref={ref} className="number-ticker"><span className="count-accessible">{value}</span>
    <motion.span aria-hidden="true">{reduced ? value : rounded}</motion.span></span>;
}

