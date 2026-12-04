const prefix = "lista/";
// shortcut: cap the fragment at 8,000 characters, revisit if larger selections become common.
const maxHashLength = 8000;

export function selectionHash(ids: string[]): string | null {
  let hash = prefix;
  try {
    for (const id of new Set(ids)) {
      if (!id || hash.length + id.length > maxHashLength) return null;
      if (hash !== prefix) hash += ",";
      hash += encodeURIComponent(id);
      if (hash.length > maxHashLength) return null;
    }
    return hash;
  } catch {
    return null;
  }
}

export function readSelection(hash: string): string[] | null {
  if (!hash.startsWith(prefix)) return null;
  if (hash === prefix || hash.length > maxHashLength) return [];
  try {
    const ids = hash.slice(prefix.length).split(",").map(decodeURIComponent);
    return ids.every(Boolean) ? [...new Set(ids)] : [];
  } catch {
    return [];
  }
}
