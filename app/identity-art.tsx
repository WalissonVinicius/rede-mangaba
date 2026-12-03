import { useId, useState, type CSSProperties } from "react";
import type { Member } from "./member-types";

const palettes = [
  ["#d7e5cb", "#6f8b55", "#2f5132"],
  ["#f4d6bb", "#cf8c5f", "#894925"],
  ["#e0dced", "#9b89b1", "#58486e"],
  ["#f6e3a8", "#c29d42", "#715723"],
  ["#d5e4e7", "#6a9da3", "#355e65"],
  ["#f2d9d7", "#bd8180", "#804946"]
];

export function initials(name: string) {
  const parts = name.split(/[,;]/)[0].trim().split(/\s+/);
  return ((parts[0][0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toLocaleUpperCase("pt-BR");
}

function variation(id: string) {
  const index = /^doc-\d+$/.test(id) ? Number(id.slice(4)) - 1 :
    Array.from(id).reduce((sum, c) => sum + c.charCodeAt(0), 0);
  return index % palettes.length;
}

export function Avatar({member, detail = false}: {member: Member; detail?: boolean}) {
  const [failedUrl, setFailedUrl] = useState("");
  const photo = member.photo;
  return <span className={"avatar" + (detail ? " detail-avatar" : "")} style={identityStyle(member.id)} aria-hidden="true">
    {photo && photo !== failedUrl
      ? <img src={photo} alt="" referrerPolicy="no-referrer" loading={detail ? "eager" : "lazy"} onError={() => setFailedUrl(photo)} />
      : initials(member.name)}
  </span>;
}

export function identityStyle(id: string): CSSProperties {
  const [tint, print, dark] = palettes[variation(id)];
  return { "--tint": tint, "--print": print, "--tone": dark } as CSSProperties;
}

export function Cover({member}: {member: Member}) {
  const variant = variation(member.id) % 3;
  const pattern = "tile-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return <div className="cover" aria-hidden="true">
    <svg viewBox="0 0 400 64" preserveAspectRatio="xMaxYMid slice" focusable="false">
      <defs>
        <pattern id={pattern} patternUnits="userSpaceOnUse" width={variant === 1 ? 62 : 54} height={variant === 1 ? 62 : 54}>
          {variant === 0 ? <g fill="currentColor">
            <path d="M27 27C9 27 2 19 2 5c16 0 25 8 25 22ZM27 27c0-16 9-24 24-24 0 15-9 24-24 24ZM27 27c16 0 24 9 24 24-16 0-24-8-24-24ZM27 27c0 17-9 24-24 24 0-15 8-24 24-24Z"/>
          </g> : variant === 1 ? <g fill="none" stroke="currentColor" strokeWidth="4">
            {[3,11,19,27,35,43,51,59].map(r=><circle key={r} cx="0" cy="0" r={r}/>)}
          </g> : <g fill="currentColor"><path d="M0 0h27A27 27 0 0 1 0 27ZM27 0h27a27 27 0 0 1-27 27ZM0 27h27A27 27 0 0 1 0 54ZM27 27h27a27 27 0 0 1-27 27Z"/></g>}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${pattern})`} />
    </svg>
  </div>;
}

