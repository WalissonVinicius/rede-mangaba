import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Member } from "../app/member-types";
import { rankProjects, systems, type Project, type ProjectInput } from "./showcase";
import type { Harness, Office } from "./github-office";
import type { Candidate, FaceMedia, MediaKind } from "./face-vote";

export type PublishedOffice = {
  revision: string;
  tracking: string;
  harness?: Harness;
  office: Office;
  seats: Record<string, number>;
};

export type PreviewVideo = { bytes: Uint8Array; poster: Uint8Array; duration: number };

const cookieName = "mangaba_preview";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
let database: DatabaseSync | undefined;

function db() {
  if (database) return database;
  const folder = join(tmpdir(), "rede-mangaba-local");
  mkdirSync(folder, { recursive: true });
  database = new DatabaseSync(join(folder, "vitrine.sqlite"));
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS profiles (owner TEXT PRIMARY KEY, id TEXT UNIQUE NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, owner TEXT NOT NULL, author_id TEXT NOT NULL, created INTEGER NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS hearts (id TEXT NOT NULL, voter TEXT NOT NULL, PRIMARY KEY (id, voter));
    CREATE TABLE IF NOT EXISTS portraits (id TEXT PRIMARY KEY, owner TEXT NOT NULL, bytes BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS profile_arrivals (id TEXT PRIMARY KEY, joined INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS offices (project TEXT PRIMARY KEY, published INTEGER NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS videos (project TEXT PRIMARY KEY, version TEXT NOT NULL, duration INTEGER NOT NULL, bytes BLOB NOT NULL, poster BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS project_covers (project TEXT PRIMARY KEY, url TEXT NOT NULL, checked INTEGER NOT NULL, bytes BLOB);
    CREATE TABLE IF NOT EXISTS face_votes (voter TEXT PRIMARY KEY, candidate TEXT NOT NULL, voted INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS face_entries (id TEXT PRIMARY KEY, owner TEXT UNIQUE NOT NULL, created INTEGER NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS face_media (id TEXT PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, mime TEXT NOT NULL,
      bytes BLOB NOT NULL, poster BLOB, created INTEGER NOT NULL);
  `);
  return database;
}

export function isLocalPreview(request: { headers: Pick<Headers, "get"> }) {
  const host = request.headers.get("host")?.split(":")[0];
  return process.env.NODE_ENV === "development" &&
    (host === "localhost" || host === "127.0.0.1" || !!host?.endsWith(".ts.net"));
}

export function previewViewer(request: { headers: Pick<Headers, "get"> }) {
  const id = request.headers.get("cookie")?.match(new RegExp("(?:^|;\\s*)" + cookieName + "=([^;]+)"))?.[1];
  return id && uuid.test(id) ? id : null;
}

export function rememberedViewer(request: Request) {
  const id = request.headers.get("cookie")?.match(new RegExp("(?:^|;\\s*)" + cookieName + "=off-([^;]+)"))?.[1];
  return id && uuid.test(id) ? id : null;
}

export function previewCookie(id: string | null, paused = false) {
  return `${cookieName}=${id ? (paused ? "off-" : "") + id : ""}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${id ? 604800 : 0}`;
}

type ProfileRow = { data: string; joined: number | null };
const previewProfileRows = "SELECT p.data, a.joined FROM profiles p LEFT JOIN profile_arrivals a ON a.id = p.id";

function readPreviewProfile(row: ProfileRow): Member {
  const member = JSON.parse(row.data) as Member;
  return row.joined === null ? member : { ...member, joinedAt: new Date(row.joined).toISOString() };
}

export function previewProfiles() {
  return (db().prepare(previewProfileRows + " ORDER BY p.rowid").all() as ProfileRow[]).map(readPreviewProfile);
}

export function previewProfile(owner: string | null) {
  if (!owner) return null;
  const row = db().prepare(previewProfileRows + " WHERE p.owner = ?").get(owner) as ProfileRow | undefined;
  return row ? readPreviewProfile(row) : null;
}

export function savePreviewProfile(owner: string, data: Omit<Member, "id" | "joinedAt">): Member {
  const store = db();
  store.exec("BEGIN IMMEDIATE");
  try {
    const before = previewProfile(owner);
    const member = { ...data, id: before?.id ?? randomUUID() };
    store.prepare("INSERT INTO profiles VALUES (?, ?, ?) ON CONFLICT(owner) DO UPDATE SET data = excluded.data")
      .run(owner, member.id, JSON.stringify(member));
    const joinedAt = before ? before.joinedAt : new Date().toISOString();
    if (!before && joinedAt) store.prepare("INSERT INTO profile_arrivals VALUES (?, ?)").run(member.id, Date.parse(joinedAt));
    store.exec("COMMIT");
    return joinedAt ? { ...member, joinedAt } : member;
  } catch (error) {
    store.exec("ROLLBACK");
    throw error;
  }
}

export function removePreviewProfile(owner: string) {
  const profile = previewProfile(owner);
  if (profile) db().prepare("DELETE FROM profile_arrivals WHERE id = ?").run(profile.id);
  db().prepare("DELETE FROM profiles WHERE owner = ?").run(owner);
  db().prepare("DELETE FROM portraits WHERE owner = ?").run(owner);
}

export function previewPortrait(owner: string, bytes: Uint8Array) {
  const id = createHash("sha256").update(owner).update(bytes).digest("hex");
  db().prepare("INSERT OR IGNORE INTO portraits VALUES (?, ?, ?)").run(id, owner, bytes);
  return id;
}

export function getPreviewPortrait(id: string, viewer: string | null) {
  const result = db().prepare(`
    SELECT p.bytes FROM portraits p WHERE p.id = ? AND (
      p.owner = ? OR EXISTS (
        SELECT 1 FROM profiles r WHERE r.owner = p.owner AND json_extract(r.data, '$.photo') = ?
      )
    )
  `).get(id, viewer, "/api/showcase/portrait/" + id) as { bytes: Uint8Array } | undefined;
  return result?.bytes;
}

export function coverVersion(url: string) {
  return createHash("sha256").update(url).digest("hex").slice(0, 16);
}

export function previewProjectCover(id: string, version: string) {
  if (!uuid.test(id)) return null;
  const stored = db().prepare(`
    SELECT json_extract(p.data, '$.url') AS url, c.checked, c.bytes
    FROM projects p LEFT JOIN project_covers c ON c.project = p.id AND c.url = json_extract(p.data, '$.url')
    WHERE p.id = ? AND coalesce(json_extract(p.data, '$.cover'), '') = ''
  `).get(id) as { url: string; checked: number | null; bytes: Uint8Array | null } | undefined;
  return stored && coverVersion(stored.url) === version ? stored : null;
}

export function savePreviewProjectCover(id: string, url: string, bytes: Uint8Array | null) {
  const written = db().prepare(`
    INSERT INTO project_covers (project, url, checked, bytes)
    SELECT id, ?, ?, ? FROM projects
    WHERE id = ? AND json_extract(data, '$.url') = ? AND coalesce(json_extract(data, '$.cover'), '') = ''
    ON CONFLICT(project) DO UPDATE SET url = excluded.url, checked = excluded.checked, bytes = excluded.bytes
  `).run(url, Date.now(), bytes, id, url);
  return Boolean(written.changes);
}

export function previewProjects(viewer: string | null) {
  const custom = db().prepare(`
    SELECT p.id, p.owner, p.author_id, p.created, p.data, r.data AS profile,
      o.published, json_array_length(json_extract(o.data, '$.office.agents')) AS agents,
      json_extract(o.data, '$.revision') AS office_revision,
      v.version AS video_version, v.duration AS video_duration
    FROM projects p LEFT JOIN profiles r ON r.id = p.author_id
    LEFT JOIN offices o ON o.project = p.id
    LEFT JOIN videos v ON v.project = p.id
  `).all() as { id: string; owner: string; author_id: string; created: number; data: string; profile: string | null;
    published: number | null; agents: number | null; office_revision: string | null; video_version: string | null; video_duration: number | null }[];
  const votes = new Map((db().prepare(`
    SELECT id, COUNT(*) AS count, MAX(voter IS ?) AS liked FROM hearts GROUP BY id
  `).all(viewer) as { id: string; count: number; liked: number }[]).map(row => [row.id, row]));
  const projects: Project[] = [...systems, ...custom.map(row => {
    const input = JSON.parse(row.data) as ProjectInput;
    return {
      ...input,
      id: row.id,
      ogCover: input.cover ? undefined : `/api/showcase/cover/${row.id}?v=${coverVersion(input.url)}`,
      author: row.profile ? (JSON.parse(row.profile) as Member).name : "Perfil indisponível",
      authorId: row.profile ? row.author_id : undefined,
      createdAt: row.created,
      mine: viewer === row.owner,
      hearts: 0,
      liked: false,
      office: row.published && row.agents ? { publishedAt: row.published, count: row.agents, revision: row.office_revision ?? undefined } : undefined,
      video: row.video_version && row.video_duration ? { version: row.video_version, duration: row.video_duration } : undefined,
    };
  })];
  return rankProjects(projects.map(project => ({ ...project,
    hearts: votes.get(project.id)?.count ?? 0, liked: Boolean(votes.get(project.id)?.liked),
  })));
}

export function savePreviewProject(owner: string, input: ProjectInput, id?: string, video?: PreviewVideo | null) {
  const member = previewProfile(owner);
  if (!member) return null;
  const connection = db();
  connection.exec("BEGIN IMMEDIATE");
  try {
    const key = id ?? randomUUID();
    const written = id ? connection.prepare("UPDATE projects SET data = ?, author_id = ? WHERE id = ? AND owner = ?")
      .run(JSON.stringify(input), member.id, id, owner) :
      connection.prepare("INSERT INTO projects VALUES (?, ?, ?, ?, ?)")
        .run(key, owner, member.id, Date.now(), JSON.stringify(input));
    if (written.changes && video) {
      connection.prepare("INSERT OR REPLACE INTO videos VALUES (?, ?, ?, ?, ?)")
        .run(key, randomUUID(), video.duration, video.bytes, video.poster);
    } else if (written.changes && video === null) {
      connection.prepare("DELETE FROM videos WHERE project = ?").run(key);
    }
    connection.exec("COMMIT");
    return written.changes ? key : null;
  } catch (cause) {
    connection.exec("ROLLBACK");
    throw cause;
  }
}

export function ownPreviewProject(owner: string, id: string) {
  return Boolean(db().prepare("SELECT 1 FROM projects WHERE id = ? AND owner = ?").get(id, owner));
}

export function previewProjectVideo(id: string, version: string, poster: boolean) {
  return db().prepare(`SELECT ${poster ? "poster" : "bytes"} AS bytes FROM videos WHERE project = ? AND version = ?`)
    .get(id, version) as { bytes: Uint8Array } | undefined;
}

export function publishedOffice(project: string): PublishedOffice | undefined {
  const row = db().prepare("SELECT data FROM offices WHERE project = ?").get(project) as { data: string } | undefined;
  return row ? JSON.parse(row.data) as PublishedOffice : undefined;
}

export function publishedSearchRooms() {
  return db().prepare(`
    SELECT p.id, json_extract(p.data, '$.name') AS name, json_extract(o.data, '$.office.agents') AS agents,
      json_extract(o.data, '$.office.source.owner') || '/' || json_extract(o.data, '$.office.source.repo') AS repository
    FROM offices o JOIN projects p ON p.id = o.project
    WHERE json_type(o.data, '$.office.agents') = 'array' ORDER BY o.published DESC, p.id
  `).all() as { id: string; name: string; agents: string; repository: string | null }[];
}

export function officeSnapshot(office: Office, tracking: string, harness: Harness | undefined, previous?: PublishedOffice) {
  const seats: Record<string, number> = {};
  const occupied = new Set<number>();
  for (const { id } of office.agents) {
    const seat = previous?.seats[id];
    if (seat === undefined) continue;
    seats[id] = seat;
    occupied.add(seat);
  }
  let seat = 0;
  for (const { id } of office.agents) {
    if (Object.hasOwn(seats, id)) continue;
    while (occupied.has(seat)) seat++;
    occupied.add(seat);
    seats[id] = seat;
  }
  return { revision: randomUUID(), tracking, harness, office, seats };
}

export function publishOffice(owner: string, project: string, office: Office, tracking: string, harness: Harness | undefined, expected: string) {
  if (!ownPreviewProject(owner, project)) return "forbidden";
  const previous = publishedOffice(project);
  if (previous?.office.commit === office.commit && previous.tracking === tracking && previous.harness === harness) return "ok";
  if ((previous?.revision ?? "") !== expected) return "conflict";
  const snapshot = officeSnapshot(office, tracking, harness, previous);
  const written = db().prepare(`
    INSERT INTO offices
    SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND owner = ?)
      AND (? = '' OR EXISTS (SELECT 1 FROM offices WHERE project = ?))
    ON CONFLICT(project) DO UPDATE SET data = excluded.data
      WHERE json_extract(offices.data, '$.revision') = ?
  `).run(project, Date.now(), JSON.stringify(snapshot), project, owner, expected, project, expected);
  return written.changes ? "ok" : "conflict";
}

export function setPreviewHeart(id: string, voter: string, liked: boolean) {
  if (id !== siteHeartId && !systems.some(project => project.id === id) && !db().prepare("SELECT 1 FROM projects WHERE id = ?").get(id)) return false;
  if (liked) db().prepare("INSERT OR IGNORE INTO hearts VALUES (?, ?)").run(id, voter);
  else db().prepare("DELETE FROM hearts WHERE id = ? AND voter = ?").run(id, voter);
  return true;
}

export const siteHeartId = "rede-mangaba";

export function previewSiteHeart(voter: string | null) {
  const row = db().prepare("SELECT COUNT(*) AS count, MAX(voter IS ?) AS liked FROM hearts WHERE id = ?")
    .get(voter, siteHeartId) as { count: number; liked: number | null };
  return { count: row.count, liked: Boolean(row.liked) };
}

export function removePreviewProject(owner: string, id: string) {
  const connection = db();
  connection.exec("BEGIN IMMEDIATE");
  try {
    const result = connection.prepare("DELETE FROM projects WHERE id = ? AND owner = ?").run(id, owner);
    if (result.changes) {
      connection.prepare("DELETE FROM hearts WHERE id = ?").run(id);
      connection.prepare("DELETE FROM offices WHERE project = ?").run(id);
      connection.prepare("DELETE FROM videos WHERE project = ?").run(id);
      connection.prepare("DELETE FROM project_covers WHERE project = ?").run(id);
    }
    connection.exec("COMMIT");
    return Boolean(result.changes);
  } catch (cause) {
    connection.exec("ROLLBACK");
    throw cause;
  }
}

export function previewFaceVote(voter: string | null) {
  if (!voter) return null;
  const row = db().prepare("SELECT candidate FROM face_votes WHERE voter = ?").get(voter) as { candidate: string } | undefined;
  return row?.candidate ?? null;
}

// Um voto por conta: votar de novo troca o voto anterior.
export function setPreviewFaceVote(voter: string, candidate: string) {
  db().prepare(`INSERT INTO face_votes VALUES (?, ?, ?)
    ON CONFLICT(voter) DO UPDATE SET candidate = excluded.candidate, voted = excluded.voted`).run(voter, candidate, Date.now());
}

// Só contam votos de quem ainda tem perfil salvo.
export function previewFaceTally(): Record<string, number> {
  const rows = db().prepare(`SELECT f.candidate, count(*) AS total FROM face_votes f
    JOIN profiles p ON p.owner = f.voter GROUP BY f.candidate`).all() as { candidate: string; total: number }[];
  return Object.fromEntries(rows.map(row => [row.candidate, Number(row.total)]));
}

export type FaceEntryInput = Pick<Candidate, "name" | "tagline" | "about" | "accent">;
type MediaRow = { id: string; owner: string; kind: MediaKind; poster: number };

const mediaOf = (row: MediaRow): FaceMedia => ({
  id: row.id, kind: row.kind, src: "/api/rosto/midia/" + row.id,
  poster: row.poster ? "/api/rosto/midia/" + row.id + "?capa=1" : undefined,
});
const mediaRows = "SELECT id, owner, kind, poster IS NOT NULL AS poster FROM face_media";

export function previewFaceMediaCount(owner: string, kind: MediaKind) {
  const row = db().prepare("SELECT count(*) AS total FROM face_media WHERE owner = ? AND kind = ?").get(owner, kind) as { total: number };
  return Number(row.total);
}

// A capa é única: enviar outra substitui a anterior.
export function addPreviewFaceMedia(owner: string, kind: MediaKind, mime: string, bytes: Uint8Array, poster?: Uint8Array) {
  const id = randomUUID();
  const store = db();
  if (kind === "capa") store.prepare("DELETE FROM face_media WHERE owner = ? AND kind = 'capa'").run(owner);
  store.prepare("INSERT INTO face_media VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, owner, kind, mime, bytes, poster ?? null, Date.now());
  return mediaOf({ id, owner, kind, poster: poster ? 1 : 0 });
}

export function removePreviewFaceMedia(owner: string, id: string) {
  return Boolean(db().prepare("DELETE FROM face_media WHERE id = ? AND owner = ?").run(id, owner).changes);
}

export function previewFaceMediaFile(id: string) {
  return db().prepare("SELECT mime, bytes, poster FROM face_media WHERE id = ?").get(id) as
    { mime: string; bytes: Uint8Array; poster: Uint8Array | null } | undefined;
}

export function savePreviewFaceEntry(owner: string, input: FaceEntryInput) {
  db().prepare(`INSERT INTO face_entries VALUES (?, ?, ?, ?)
    ON CONFLICT(owner) DO UPDATE SET data = excluded.data`).run(randomUUID(), owner, Date.now(), JSON.stringify(input));
}

// Só aparecem personagens com capa e de quem ainda tem perfil salvo.
export function previewFaceEntries(viewer: string | null): Candidate[] {
  const store = db();
  const media = new Map<string, MediaRow[]>();
  for (const row of store.prepare(mediaRows + " ORDER BY created").all() as MediaRow[]) {
    media.set(row.owner, [...media.get(row.owner) ?? [], row]);
  }
  const rows = store.prepare(`SELECT e.id, e.owner, e.created, e.data, json_extract(p.data, '$.name') AS author
    FROM face_entries e JOIN profiles p ON p.owner = e.owner ORDER BY e.created`).all() as
    { id: string; owner: string; created: number; data: string; author: string }[];
  return rows.flatMap(row => {
    const files = (media.get(row.owner) ?? []).map(mediaOf);
    const cover = files.find(file => file.kind === "capa");
    if (!cover) return [];
    return [{ ...JSON.parse(row.data) as FaceEntryInput, id: row.id, author: row.author, createdAt: row.created,
      cover: cover.src, media: files.filter(file => file.kind !== "capa"), mine: row.owner === viewer }];
  });
}

export function previewFaceDraft(owner: string | null) {
  if (!owner) return null;
  const row = db().prepare("SELECT data FROM face_entries WHERE owner = ?").get(owner) as { data: string } | undefined;
  const media = (db().prepare(mediaRows + " WHERE owner = ? ORDER BY created").all(owner) as MediaRow[]).map(mediaOf);
  return { entry: row ? JSON.parse(row.data) as FaceEntryInput : null, media };
}
