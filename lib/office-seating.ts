const shapes = ["controller", "barbell", "mug", "lightbulb", "chat", "sprout", "watering-can"];
const colors = ["#d99247", "#7a9c77", "#a985ca", "#e4b958", "#cc8281", "#6d9ea4"];

export function officeAvatarAppearance(id: string) {
  id = id.toLowerCase();
  const hash = Array.from(id).reduce((sum, char) => ((sum * 31) ^ char.charCodeAt(0)) >>> 0, 0);
  const row = id.includes("research") ? 3 : /writ|draft/.test(id) ? 4 : /review|qualit/.test(id) ? 2 : hash % shapes.length;
  const column = row === 3 ? 0 : row === 4 ? 1 : row === 2 ? 2 : hash % colors.length;
  return { shape: shapes[row], color: colors[column], row, column };
}

export function officeStation(slot: number) {
  return { x: (slot % 3 - 1) * 3.45, z: Math.floor(slot / 3) * 3.25 };
}

export function officeBounds(slots: number[]) {
  const rows = Math.ceil((Math.max(0, ...slots) + 1) / 3);
  const depth = (rows - 1) * 3.25 + 7.5;
  const centerZ = (rows - 1) * 1.625 - .8;
  return { depth, centerZ, rear: centerZ - depth / 2 };
}
