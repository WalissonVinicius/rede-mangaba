"use client";

// React Bits Grid Motion, revision 5427a690fb5f. Copyright (c) 2026 David Haz. See THIRD_PARTY_NOTICES.md.
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import "./GridMotion.css";

const PACE = [1, 0.86, 1.12];
const wrap = (value: number, total: number) => ((value % total) + total) % total;

export default function GridMotion<T>({ items, columns, rows, stopped, renderTile }: {
  items: T[];
  columns: number;
  rows: number;
  stopped: boolean;
  renderTile: (item: T, copy: boolean, position: number) => ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const rowSize = Math.ceil(items.length / rows);

  useEffect(() => {
    const host = root.current;
    if (!host) return;
    const tracks = Array.from(host.querySelectorAll<HTMLDivElement>(".grid-motion__row[data-loop]"), (row, index) => ({
      row, direction: index % 2 ? -1 : 1, position: 0, period: 0, previous: row.scrollLeft,
    }));
    const hoverable = matchMedia("(hover: hover)").matches;
    let frameId = 0;
    let lastFrame = performance.now();
    let visible = false;
    let gesture: { id: number; row: HTMLElement; x: number; y: number; left: number; dragging: boolean } | null = null;
    let cancelClick = false;
    let manualUntil = 0;

    function down(event: PointerEvent) {
      if (event.button !== 0 || !event.isPrimary) return;
      cancelClick = false;
      const row = event.target instanceof Element ? event.target.closest<HTMLElement>(".grid-motion__row") : null;
      if (row) gesture = { id: event.pointerId, row, x: event.clientX, y: event.clientY, left: row.scrollLeft, dragging: false };
    }
    function up(event?: PointerEvent) {
      if (!gesture || (event && event.pointerId !== gesture.id)) return;
      gesture = null;
      manualUntil = performance.now() + 1200;
    }
    function blur() { up(); }
    function click(event: MouseEvent) {
      if (event.detail && cancelClick) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    function move(event: PointerEvent) {
      if (host && event.pointerType !== "touch" && event.target instanceof Node && host.contains(event.target)) {
        const bounds = host.getBoundingClientRect();
        host.style.setProperty("--gm-pointer-x", `${event.clientX - bounds.left}px`);
        host.style.setProperty("--gm-pointer-y", `${event.clientY - bounds.top}px`);
      }
      if (!gesture || event.pointerId !== gesture.id) return;
      const x = event.clientX - gesture.x;
      const y = event.clientY - gesture.y;
      if (!gesture.dragging && Math.abs(y) > 8 && Math.abs(y) > Math.abs(x)) return up(event);
      if (gesture.dragging || (Math.abs(x) > 8 && Math.abs(x) > Math.abs(y))) {
        gesture.dragging = true;
        cancelClick = true;
        gesture.row.scrollLeft = gesture.left - x;
      }
    }

    function animate(now: number) {
      frameId = 0;
      if (!host || !visible) return;
      const dt = Math.max(0, Math.min((now - lastFrame) / 1000, 0.05));
      lastFrame = now;

      for (const track of tracks) {
        const first = track.row.firstElementChild as HTMLElement;
        const copy = track.row.lastElementChild as HTMLElement;
        const period = copy.offsetLeft - first.offsetLeft;
        if (period <= 0) continue;
        if (period !== track.period) {
          const start = track.period ? track.position / track.period * period : track.direction < 0 ? period : 0;
          track.period = period;
          track.position = start;
          track.row.scrollLeft = start;
          track.previous = track.row.scrollLeft;
        } else if (Math.abs(track.row.scrollLeft - track.previous) > 0.5) {
          // Native scrolling keeps control through the end of a touch or trackpad gesture.
          track.previous = track.row.scrollLeft;
          track.position = track.previous;
          manualUntil = now + 1200;
        }
      }

      if (!gesture && now > manualUntil && !document.hidden && !host.matches(":focus-within") &&
        !(hoverable && host.matches(":hover")) && !document.querySelector("dialog[open]")) {
        tracks.forEach((track, index) => {
          if (!track.period) return;
          track.position = wrap(track.position + track.direction * 32 * PACE[index % PACE.length] * dt, track.period);
          track.row.scrollLeft = track.position;
          track.previous = track.row.scrollLeft;
        });
      }
      frameId = requestAnimationFrame(animate);
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !frameId) {
        lastFrame = performance.now();
        frameId = requestAnimationFrame(animate);
      }
    });
    if (tracks.length) observer.observe(host);
    host.addEventListener("pointerdown", down, { passive: true });
    host.addEventListener("click", click, true);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("blur", blur);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frameId);
      host.removeEventListener("pointerdown", down);
      host.removeEventListener("click", click, true);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("blur", blur);
    };
  }, [columns, items.length, rows, stopped]);

  return <div className="grid-motion" ref={root} data-stopped={stopped || undefined} style={{ "--gm-columns": columns } as CSSProperties}>
    <div className="grid-motion__plane">
      {Array.from({ length: rows }, (_, index) => {
        const row = items.slice(index * rowSize, (index + 1) * rowSize);
        const looping = !stopped && row.length > columns;
        return <div key={index} className="grid-motion__row" data-loop={looping || undefined}
          tabIndex={row.length > columns ? 0 : undefined} role="group" aria-label={`Faixa ${index + 1} de retratos`}>
          <ul className="grid-motion__track" role="list">{row.map((tile, i) => <li key={i}>{renderTile(tile, false, i)}</li>)}</ul>
          {looping && <ul className="grid-motion__track" aria-hidden="true">{row.map((tile, i) => <li key={i}>{renderTile(tile, true, i)}</li>)}</ul>}
        </div>;
      })}
    </div>
  </div>;
}
