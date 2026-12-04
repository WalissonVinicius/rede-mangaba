"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

function inViewport(element: Element) {
  const bounds = element.getBoundingClientRect();
  return bounds.width > 0 && bounds.height > 0 && bounds.bottom > 0 && bounds.right > 0 &&
    bounds.top < innerHeight && bounds.left < innerWidth;
}

export function SiteArrival() {
  const curtain = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (ready) return;
    const content = document.getElementById("site-content");
    if (content) content.inert = true;
    const events = new AbortController();
    const options = { signal: events.signal };
    let frame = 0;
    let lastProgress = 0;
    let stable = false;

    function check() {
      frame = 0;
      const pageReady = !Array.from(document.querySelectorAll('[aria-busy="true"]'))
        .some(el => el.matches("main, #pessoas, #projetos") || inViewport(el));
      const images = Array.from(document.images).filter(img => img.loading !== "lazy");
      const completed = images.filter(img => img.complete).length;
      const imageShare = pageReady ? completed / Math.max(1, images.length) : 0;
      const pageLoaded = document.readyState === "complete";
      const fontsLoaded = document.fonts.status === "loaded";
      lastProgress = Math.max(lastProgress, (Number(pageLoaded) + Number(fontsLoaded) + Number(pageReady) + imageShare) / 4);
      curtain.current?.style.setProperty("--brand-inset", (1 - lastProgress) * 100 + "%");
      if (!pageLoaded || !fontsLoaded || !pageReady || completed !== images.length) {
        stable = false;
        return;
      }
      // Give the UI a paint to replace failed photos or mount images from freshly received data.
      if (stable) setReady(true);
      else { stable = true; frame = requestAnimationFrame(check); }
    }
    function schedule() {
      stable = false;
      if (!frame) frame = requestAnimationFrame(check);
    }
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-busy", "src", "srcset"] });
    window.addEventListener("load", schedule, options);
    window.addEventListener("resize", schedule, options);
    document.addEventListener("load", schedule, { ...options, capture: true });
    document.addEventListener("error", schedule, { ...options, capture: true });
    document.fonts.addEventListener("loadingdone", schedule, options);
    document.fonts.addEventListener("loadingerror", schedule, options);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      events.abort();
      if (content) content.inert = false;
    };
  }, [ready]);

  return <div className="site-arrival" ref={curtain} data-ready={ready || undefined} aria-hidden={ready || undefined}>
    <span className="arrival-brand" aria-hidden="true">
      <Image src="/brand/mangaba-logo.webp" width={196} height={37} alt="" unoptimized loading="eager" />
      <Image className="arrival-ink" src="/brand/mangaba-logo.webp" width={196} height={37} alt="" unoptimized loading="eager" />
    </span>
    <span role="status">Carregando a comunidade…</span>
    <button className="arrival-skip" type="button" onClick={() => setReady(true)}>Entrar agora</button>
  </div>;
}
