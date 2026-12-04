import { getExample, renderAvatarSvg } from "open-bot-avatar";
import { join } from "node:path";
import sharp from "sharp";
import type { Office } from "./github-office";
import { officeAvatarAppearance, officeBounds, officeStation } from "./office-seating";

const officeThumbnailSize = { width: 640, height: 352 };
const atlas = join(process.cwd(), "public", "vitrine", "escritorio", "fluffy-atlas.webp");
const portraits = new Map<string, Promise<string>>();
const rug = ["#a5a775", "#b49b77", "#9a9d88"];
const planks = ["#e7c48e", "#eed09c", "#e0b882", "#e8c491"];

function portrait(id: string) {
  const { row, column, shape, color } = officeAvatarAppearance(id);
  const key = `${row}:${column}`;
  const cached = portraits.get(key);
  if (cached) return cached;
  const asset = sharp(atlas).extract({ left: column * 96, top: row * 96, width: 96, height: 96 }).png().toBuffer()
    .catch(() => sharp(Buffer.from(renderAvatarSvg(getExample(shape)!, { size: 96, color, eyeColor: "#251e14", reducedMotion: true }))).png().toBuffer())
    .then(bytes => bytes.toString("base64"));
  portraits.set(key, asset);
  return asset;
}

type Point = [number, number, number];

export async function officeThumbnail(office: Office, seats: Record<string, number> = {}) {
  const stations = await Promise.all(office.agents.map(async ({ id }, index) => {
    const slot = Number.isSafeInteger(seats[id]) && seats[id] >= 0 ? seats[id] : index;
    return { ...officeStation(slot), slot, portrait: await portrait(id) };
  }));
  const { depth, rear } = officeBounds(stations.map(({ slot }) => slot));
  const { width, height } = officeThumbnailSize;
  const angle = .62;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const front = rear + depth;
  const vertical = .48;
  const elevation = Math.sqrt(1 - vertical ** 2);
  const raw = ([x, y, z]: Point) => [x * cos - z * sin, (x * sin + z * cos) * vertical - y * elevation];
  const corners = [raw([-5.9, 0, front]), raw([5.9, 0, rear]), raw([5.9, -.42, front]), raw([-5.9, 2.55, rear])];
  const left = Math.min(...corners.map(([x]) => x));
  const right = Math.max(...corners.map(([x]) => x));
  const top = Math.min(...corners.map(([, y]) => y));
  const bottom = Math.max(...corners.map(([, y]) => y));
  const scale = Math.min((width - 40) / (right - left), (height - 32) / (bottom - top));
  const dx = (width - (left + right) * scale) / 2;
  const dy = (height - (top + bottom) * scale) / 2;
  const project = (point: Point) => {
    const [x, y] = raw(point);
    return [x * scale + dx, y * scale + dy];
  };

  function face(fill: string, ...points: Point[]) {
    return `<polygon fill="${fill}" points="${points.map(point => project(point).map(value => value.toFixed(2)).join(",")).join(" ")}"/>`;
  }
  function solid(x: number, z: number, y: number, w: number, d: number, h: number, colors: [string, string, string]) {
    const left = x - w / 2, right = x + w / 2, rear = z - d / 2, front = z + d / 2, top = y + h;
    return face(colors[1], [left, top, front], [right, top, front], [right, y, front], [left, y, front]) +
      face(colors[2], [right, top, rear], [right, top, front], [right, y, front], [right, y, rear]) +
      face(colors[0], [left, top, rear], [right, top, rear], [right, top, front], [left, top, front]);
  }

  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`];
  parts.push(solid(0, (rear + front) / 2, -.42, 11.8, depth, .42, ["#ccaa75", "#9f7952", "#7e6248"]));
  const strips = Math.ceil(depth / .72);
  for (let line = 0; line < strips; line++) {
    const start = rear + line * depth / strips + .013;
    const end = rear + (line + 1) * depth / strips - .013;
    for (let col = 0; col < 5; col++) {
      const x = -5.9 + col * 2.36 + .013;
      parts.push(face(planks[(line + col * 3) % planks.length], [x, .005, start], [x + 2.334, .005, start],
        [x + 2.334, .005, end], [x, .005, end]));
    }
  }
  parts.push(solid(0, rear + .14, 0, 11.8, .28, 2.55, ["#d8dbb7", "#b8bf95", "#a4ae82"]));
  parts.push(solid(-5.76, (rear + front) / 2, 0, .24, depth, 1.36, ["#d2d5af", "#96966f", "#a9b388"]));
  parts.push(solid(-3.5, rear + .32, .92, 3.63, .17, 1.31, ["#eee2bd", "#f7ebc9", "#c7b993"]));
  for (let pane = 0; pane < 3; pane++) {
    parts.push(solid(-4.66 + pane * 1.16, rear + .415, 1.01, 1.08, .044, 1.12, ["#cedccc", "#b8cdb7", "#9bac91"]));
  }
  parts.push(solid(0, rear + .43, .70, 2.55, .19, 1.50, ["#434b35", "#38442c", "#263322"]));
  parts.push(solid(0, rear + .54, .86, 2.29, .029, 1.17, ["#a7bc9f", "#9daf94", "#83997e"]));

  for (const station of stations.sort((a, b) => sin * (a.x - b.x) + cos * (a.z - b.z))) {
    const { x, z, slot, portrait } = station;
    parts.push(face(rug[slot % rug.length], [x - 1.45, .06, z - 1.26], [x + 1.45, .06, z - 1.26],
      [x + 1.45, .06, z + 1.26], [x - 1.45, .06, z + 1.26]));
    for (const leg of [-.98, .98]) {
      for (const foot of [-.49, .49]) {
        parts.push(solid(x + leg, z - .12 + foot, .06, .12, .12, .84, ["#a58d63", "#9b7b56", "#725a40"]));
      }
    }
    parts.push(solid(x, z - .12, .85, 2.30, 1.26, .16, ["#f5dfae", "#c79e6b", "#b78b5a"]));
    parts.push(solid(x + .16, z - .48, 1.02, .17, .14, .22, ["#a19778", "#756c52", "#635e45"]));
    parts.push(solid(x + .16, z - .48, 1.09, 1.05, .095, .53, ["#6a7451", "#586747", "#3c4833"]));
    parts.push(solid(x + .16, z - .418, 1.18, .92, .022, .35, ["#b8cbaf", "#a5bda0", "#889c80"]));
    parts.push(solid(x + .16, z + .1, 1.01, .64, .23, .027, ["#efe9d3", "#d8ceaa", "#c4b898"]));
    parts.push(solid(x, z + .91, .06, .11, .11, .36, ["#6f755d", "#5b634b", "#4b5542"]));
    parts.push(solid(x, z + .91, .41, .72, .69, .12, ["#b48764", "#a97852", "#966945"]));
    const [avatarX, avatarY] = project([x, .53, z + .87]);
    const size = 1.02 * scale;
    parts.push(`<image x="${(avatarX - size / 2).toFixed(2)}" y="${(avatarY - size * .949).toFixed(2)}" width="${size.toFixed(2)}" height="${size.toFixed(2)}" href="data:image/png;base64,${portrait}"/>`);
    parts.push(solid(x, z + 1.24, .49, .68, .1, .52, ["#b78b65", "#a17551", "#8a6140"]));
  }

  return sharp(Buffer.from(parts.join("") + "</svg>")).webp({ quality: 82 }).toBuffer();
}
