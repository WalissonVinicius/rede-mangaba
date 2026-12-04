"use client";

import dynamic from "next/dynamic";
import { useInView } from "motion/react";
import { useRef } from "react";
import type { MeshGradientProps } from "@paper-design/shaders-react";
import { useReducedMotion } from "./community-motion";
import "./visual-effects.css";

const GradientWaves = dynamic(() => import("./bits/GradientWaves"), { ssr: false });
const LiquidChrome = dynamic(() => import("./bits/LiquidChrome"), { ssr: false });
const GradientASCII = dynamic(() => import("./bits/GradientASCII"), { ssr: false });
const MeshGradient = dynamic<MeshGradientProps>(async () => {
  const context = document.createElement("canvas").getContext("webgl2");
  if (!context) return () => null;
  context.getExtension("WEBGL_lose_context")?.loseContext();
  return (await import("@paper-design/shaders-react")).MeshGradient;
}, { ssr: false });
const asciiColors = ["#117b76", "#45c888", "#d4eb63", "#ffd372"];
const projectColors = ["#ffdc84", "#ffa24c", "#ed7042", "#f9c653"];

export function HeroBackground({ kind }: { kind: "home" | "people" | "projects" | "agents" }) {
  const host = useRef<HTMLDivElement>(null);
  const visible = useInView(host, { margin: "30px" });
  const reduced = useReducedMotion();
  return <div ref={host} className={"hero-background hero-background-" + kind} data-active={visible || undefined} aria-hidden="true">
    {visible && !reduced && <>
      {kind === "home" && <GradientWaves lightMode horizonColor="#f59e26" waveColor="#056e4f" crestColor="#fad44a"
        speed={.82} amplitude={2.6} waveScale={.94} fogDepth={20} sheen={.48} brightness={1.65} grain={.025}
        tilt={53} zoom={1.22} quality="low" intro={false} dpr={1} parallaxStrength={.24} swellOnClick={false} />}
      {kind === "people" && <LiquidChrome lightMode color="#5ea34c" speed={.16} amplitude={.36}
        exposure={.95} detail={2} interactive={false} maxDevicePixelRatio={1} intro={false} />}
      {kind === "projects" && <MeshGradient colors={projectColors} speed={.42} distortion={.68}
        swirl={.35} grainOverlay={.02} width="100%" height="100%" maxPixelCount={190000} minPixelRatio={1} />}
      {kind === "agents" && <GradientASCII lightMode colors={asciiColors} shape="pinch" cellSize={15}
        characters=" ·:+x%#" glyphOpacity={1} gradientOpacity={.84} density={.86} flow={1.35} speed={1.8}
        flicker={0} grain={0} glow={0} scrambleRadius={.14} clickEffect="none" intro={false} mouseInteraction dpr={1} />}
    </>}
  </div>;
}
