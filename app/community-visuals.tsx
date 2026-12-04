"use client";

import Image from "next/image";
import { UsersRound } from "lucide-react";
import { motion, useMotionValue, useSpring } from "motion/react";
import { useReducedMotion } from "./community-motion";
import { useState, type ReactNode } from "react";
import { Avatar, AvatarSkeleton } from "./identity-art";
import type { Member } from "./member-types";
import { projectCoverSources, type Project } from "../lib/showcase";

export type Portrait = Pick<Member, "id" | "name" | "photo" | "role">;

// Compact adaptations of React Bits Tilted Card and Magic UI's Safari simple frame.
export function TiltedMedia({ children }: { children: ReactNode }) {
  const tx = useMotionValue(0);
  const ty = useMotionValue(0);
  const rotateX = useSpring(tx, { stiffness: 220, damping: 25 });
  const rotateY = useSpring(ty, { stiffness: 220, damping: 25 });
  const reduced = useReducedMotion();
  return <div className="tilt-stage" onPointerMove={event => {
    if (event.pointerType !== "mouse" || reduced) return;
    const rect = event.currentTarget.getBoundingClientRect();
    tx.set((.5 - (event.clientY - rect.top) / rect.height) * 9);
    ty.set(((event.clientX - rect.left) / rect.width - .5) * 12);
  }} onPointerLeave={() => { tx.set(0); ty.set(0); }}>
    <motion.div className="tilt-plane" style={{ rotateX, rotateY }}>{children}</motion.div>
  </div>;
}

export function PreviewImage({ src, label, width, height, className = "", fallbacks = [] }: {
  src: string; label: string; width: number; height: number; className?: string; fallbacks?: string[];
}) {
  const [loaded, setLoaded] = useState("");
  const [failed, setFailed] = useState<string[]>([]);
  const current = [src, ...fallbacks].find(source => !failed.includes(source));
  if (!current) return <span className={"preview-image-empty " + className}>{label}</span>;
  return <span className={"preview-image " + className + (loaded !== current ? " skeleton-fill" : "")}>
    <Image key={current} src={current} alt={label} width={width} height={height} unoptimized
      loading="eager"
      style={{ aspectRatio: width + " / " + height, opacity: loaded === current ? 1 : 0 }}
      onLoad={() => setLoaded(current)} onError={() => setFailed(previous => [...previous, current])} />
  </span>;
}

export function BrowserFrame({ project }: { project: Project }) {
  const [cover, ...fallbacks] = projectCoverSources(project);
  return <div className="browser-frame" aria-hidden="true">
    <div className="browser-bar"><span className="window-lights"><i/><i/><i/></span><span>{project.name}</span></div>
    {cover ? <PreviewImage src={cover} fallbacks={fallbacks} label={project.name} width={768} height={440} /> : <div className="browser-title">{project.name}</div>}
  </div>;
}

export function PortraitDeck({ members, onPhotoError }: { members: Portrait[] | null; onPhotoError: (id: string) => void }) {
  if (members === null) return <div className="portrait-deck" aria-hidden="true">{[0, 1, 2].map(slot =>
    <div key={slot} className="portrait-print"><AvatarSkeleton /><span className="print-caption"><i className="skeleton-line skeleton-fill" /></span></div>
  )}</div>;
  if (!members.length) return <UsersRound className="portrait-placeholder" size={54} aria-hidden="true" />;
  return <div className="portrait-deck">
    {members.map(member => <div className="portrait-print" key={member.id}>
      <Avatar member={member} loading="eager" onPhotoError={onPhotoError} /><span className="print-caption">
        <strong>{member.name}</strong>{member.role && <small>{member.role}</small>}
      </span></div>)}
  </div>;
}
