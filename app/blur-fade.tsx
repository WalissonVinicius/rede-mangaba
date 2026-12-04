"use client";

import { motion } from "motion/react";
import { useReducedMotion } from "./community-motion";
import type { ReactNode } from "react";

// Magic UI Blur Fade, adapted to keep essential content visible before hydration.
export function BlurFade({ children, className, delay = 0, inView = false, blur = 0 }: {
  children: ReactNode; className?: string; delay?: number; inView?: boolean; blur?: number;
}) {
  const reduced = useReducedMotion();
  const visible = { opacity: 1, y: 0, filter: "blur(0px)" };
  return <motion.div className={className}
    initial={reduced ? false : { opacity: .83, y: 12, filter: `blur(${blur}px)` }}
    animate={inView ? undefined : visible}
    whileInView={inView ? visible : undefined}
    viewport={{ once: true, amount: .2 }}
    transition={{ duration: .54, delay, ease: [.16, 1, .3, 1] }}>
    {children}
  </motion.div>;
}
