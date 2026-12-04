"use client";

import Image from "next/image";
import { motion, useMotionValue, useMotionValueEvent, useScroll, transform } from "motion/react";
import { useCallback, useEffect, useRef, type RefObject } from "react";

// The image stays in one element. Its destination is measured on the branch, in document space.
export default function JourneyFruit({ landing }: { landing: RefObject<HTMLSpanElement | null> }) {
  const origin = useRef<HTMLSpanElement>(null);
  const route = useRef<{ startX: number; startY: number; endX: number; endY: number;
    startSize: number; endSize: number; stop: number; compact: boolean } | null>(null);
  const { scrollY } = useScroll();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const width = useMotionValue<string | number>("100%");
  const rotate = useMotionValue(0);
  const symbolOpacity = useMotionValue(1);
  const fruitOpacity = useMotionValue(0);

  const place = useCallback((scroll: number) => {
    const path = route.current;
    if (!path) return;
    const t = Math.max(0, Math.min(1, scroll / path.stop));
    const stops = [0, .38, .67, 1];
    const dx = transform(t, [0, .21, .55, .78, 1], [path.startX, innerWidth * .81,
      innerWidth * .5, innerWidth * .26, path.endX]);
    const dy = transform(t, stops, [path.startY, innerHeight * .55, innerHeight * .49, path.endY - path.stop]);
    x.set(dx - path.startX);
    const approach = Math.max(0, (t - .67) / .33);
    const settle = approach * approach * (3 - 2 * approach);
    const flightY = dy + Math.min(Math.max(scroll, 0), path.stop);
    y.set(flightY + (path.endY - flightY) * settle - path.startY);
    const size = transform(t, [0, .19, .57, .8, 1], [path.startSize, path.compact ? 62 : 108,
      path.compact ? 46 : 77, path.compact ? 54 : 92, path.endSize]);
    width.set(size);
    symbolOpacity.set(transform(t, [0, .115], [1, 0]));
    fruitOpacity.set(transform(t, [0, .115], [0, 1]));
    rotate.set(transform(t, [0, .45, .84, 1], [0, -146, -325, -360]));
  }, [x, y, width, rotate, symbolOpacity, fruitOpacity]);
  useMotionValueEvent(scrollY, "change", place);
  useEffect(() => {
    function measure() {
      const start = origin.current?.getBoundingClientRect();
      const end = landing.current?.getBoundingClientRect();
      if (!start || !end) return;
      const endY = end.top + window.scrollY + end.height / 2;
      const maxScroll = document.documentElement.scrollHeight - innerHeight;
      route.current = { startX: start.left + start.width / 2, startY: start.top + window.scrollY + start.height / 2,
        endX: end.left + end.width / 2, endY, startSize: start.width, endSize: end.width,
        stop: Math.max(1, Math.min(maxScroll * .86, endY - innerHeight * .79)), compact: innerWidth < 760 };
      place(window.scrollY);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    // The logo can move within the title when the local typeface finishes loading.
    document.fonts.addEventListener("loadingdone", measure);
    if (origin.current) observer.observe(origin.current);
    window.addEventListener("resize", measure);
    return () => { observer.disconnect(); document.fonts.removeEventListener("loadingdone", measure); window.removeEventListener("resize", measure); };
  }, [landing, place]);

  return <span ref={origin} className="journey-origin" aria-hidden="true">
    <motion.span className="journey-fruit" style={{ x, y, width, rotate }}>
      <motion.span className="journey-symbol" style={{ opacity: symbolOpacity }}>
        <Image src="/brand/mangaba-icon.png" alt="" width={62} height={62} unoptimized />
      </motion.span>
      <motion.span className="journey-specimen" style={{ opacity: fruitOpacity }}><FruitCutout priority /></motion.span>
    </motion.span>
  </span>;
}

export function FruitCutout({ priority = false }: { priority?: boolean }) {
  return <span className="fruit-cutout"><Image src="/vitrine/mangaba-optica.webp" alt="" width={820} height={820}
    unoptimized loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : undefined} /></span>;
}
