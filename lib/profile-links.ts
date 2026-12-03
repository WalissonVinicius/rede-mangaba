type Contact = { label: string; url: string };

export const socialFields = {
  linkedin: { label: "LinkedIn", placeholder: "linkedin.com/in/seu-perfil" },
  github: { label: "GitHub", placeholder: "github.com/seu-usuario" },
  instagram: { label: "Instagram", placeholder: "@seu.perfil" },
  portfolio: { label: "Portfólio", placeholder: "seusite.com.br" },
} as const;
export type SocialField = keyof typeof socialFields;
export type SocialKind = SocialField | "email" | "custom";
export const socialFieldKeys = Object.keys(socialFields) as SocialField[];

const networks = {
  linkedin: { domain: "linkedin.com", base: "https://www.linkedin.com/in/" },
  github: { domain: "github.com", base: "https://github.com/" },
  instagram: { domain: "instagram.com", base: "https://www.instagram.com/" },
} as const;
const portfolioLabel = /^(portf[oó]lio|site( pessoal| profissional)?)$/i;

export function socialKind({ url, label }: Contact): SocialKind {
  if (/^mailto:/i.test(url)) return "email";
  try {
    const { hostname, protocol } = new URL(url);
    if (!["http:", "https:"].includes(protocol)) return "custom";
    for (const [kind, { domain }] of Object.entries(networks)) {
      if (hostname === domain || hostname.endsWith("." + domain)) return kind as SocialField;
    }
    if (portfolioLabel.test(label.trim())) return "portfolio";
  } catch { /* Incomplete addresses are validated when the form is submitted. */ }
  return "custom";
}

export type LinkDraft = Contact & { key: number; slot: SocialField | "custom" };

export function makeLinkDrafts(links: Contact[]): LinkDraft[] {
  const free = new Set(socialFieldKeys);
  const drafts: LinkDraft[] = links.map((link, key) => {
    const kind = portfolioLabel.test(link.label.trim()) ? "portfolio" : socialKind(link);
    const slot = kind !== "email" && kind !== "custom" && free.delete(kind) ? kind : "custom";
    return { ...link, key, slot };
  });
  for (const slot of free) {
    drafts.push({ key: drafts.length, slot, label: socialFields[slot].label, url: "" });
  }
  return drafts;
}

export function contactAddress(slot: LinkDraft["slot"], value: string) {
  const address = value.trim();
  if (!address || /^[a-z][a-z\d+.-]*:/i.test(address) || /\s/.test(address)) return address;
  if (/^\/\//.test(address)) return "https:" + address;
  if (/^www\./i.test(address) || Object.values(networks).some(({ domain }) => domain === address.toLowerCase())) {
    return "https://" + address;
  }
  if (slot !== "custom" && slot !== "portfolio") {
    if (/^@?[\p{L}\p{N}_-][\p{L}\p{N}._-]*$/u.test(address)) {
      return networks[slot].base + address.replace(/^@/, "");
    }
  }
  if (/^[^@/]+@[^@/]+\.[^@/]+$/.test(address)) return "mailto:" + address;
  return /^[^/:?#]+\.[^/:?#]+/.test(address) ? "https://" + address : address;
}

export function contactLabel(draft: LinkDraft, url: string) {
  const existing = draft.label.trim();
  if (existing) return existing;
  const kind = socialKind({ label: "", url });
  if (kind === "email") return "E-mail";
  if (kind !== "custom") return socialFields[kind].label;
  try { return new URL(url).hostname.replace(/^www\./, "").slice(0, 60); }
  catch { return "Link"; }
}

export function contactIdentity(url: string) {
  try {
    const address = new URL(url);
    if (/^https?:$/.test(address.protocol)) {
      const host = address.host.replace(/^www\./, "");
      return host + address.pathname.replace(/\/$/, "") + address.search + address.hash;
    }
  } catch { /* The profile schema reports invalid addresses. */ }
  return url;
}
