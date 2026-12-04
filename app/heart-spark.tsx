import { useEffect, useRef } from "react";

// React Bits Click Spark (5427a690fb5f), limited to a confirmed heart and its radial line burst.
export function HeartSpark({ burst }: { burst: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!burst || !canvas || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const size = 84;
    const center = size / 2;
    const ratio = Math.min(devicePixelRatio, 2);
    canvas.width = canvas.height = size * ratio;
    context.scale(ratio, ratio);
    context.strokeStyle = getComputedStyle(canvas).color;
    context.lineCap = "round";
    context.lineWidth = 2;
    const start = performance.now();
    let frame = requestAnimationFrame(draw);

    function draw(now: number) {
      if (!context) return;
      const progress = Math.min((now - start) / 350, 1);
      const distance = 10 + 25 * (1 - (1 - progress) ** 3);
      const length = 8 * (1 - progress) ** 1.6;
      context.clearRect(0, 0, size, size);
      if (progress === 1) return;
      context.globalAlpha = 1 - progress ** 2;
      for (let index = 0; index < 8; index++) {
        const angle = (index + .5) * Math.PI / 4;
        const x = Math.cos(angle);
        const y = Math.sin(angle);
        context.beginPath();
        context.moveTo(center + x * distance, center + y * distance);
        context.lineTo(center + x * (distance + length), center + y * (distance + length));
        context.stroke();
      }
      frame = requestAnimationFrame(draw);
    }

    return () => {
      cancelAnimationFrame(frame);
      context.clearRect(0, 0, size, size);
    };
  }, [burst]);

  return <canvas ref={ref} className="project-heart-spark" aria-hidden="true" />;
}
