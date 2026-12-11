import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "./supabase-project";
import { systems, type Project, type Showcase, type SiteHeart } from "./showcase";
import { coverVersion, type PublishedOffice } from "./local-community";

const secret = process.env.MANGABA_PORTRAIT_KEY;
export const hostedShowcaseEnabled = Boolean(SUPABASE_URL && secret);
const voterCookie = "mangaba_voto";
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function hostedVoter(request: Request) {
  const voter = request.headers.get("cookie")?.match(/(?:^|;\s*)mangaba_voto=([^;]+)/)?.[1];
  return voter && uuid.test(voter) ? voter : null;
}

export function newHostedVoter() {
  const voter = randomUUID();
  return { voter, cookie: `${voterCookie}=${voter}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=31536000` };
}

let service: ReturnType<typeof createClient> | undefined;
export function hostedService() {
  if (!secret || !SUPABASE_URL) throw Error("O catálogo está indisponível.");
  service ??= createClient(SUPABASE_URL, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  return service;
}

export const hostedRpc = <T>(suffix: string, args: Record<string, unknown> = {}) => hostedCall<T>("mangaba_showcase_" + suffix, args);

export async function hostedCall<T>(name: string, args: Record<string, unknown> = {}) {
  if (!secret || !SUPABASE_URL) throw Error("O catálogo está indisponível.");
  const headers = new Headers({ apikey: secret, "Content-Type": "application/json" });
  if (secret.startsWith("eyJ")) headers.set("Authorization", "Bearer " + secret);
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST", headers, body: JSON.stringify(args), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw Error("O catálogo está indisponível.");
  return await response.json() as T;
}

export async function hostedOwner(request: Request) {
  const token = request.headers.get("authorization");
  if (!token || !/^Bearer [\w.-]+$/.test(token) || token.length > 16384) return null;
  const auth = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_KEY, Authorization: token }, cache: "no-store", signal: AbortSignal.timeout(4500), redirect: "error",
  });
  if (!auth.ok) return null;
  const user = await auth.json();
  return user.email_confirmed_at && uuid.test(user.id) ? user.id as string : null;
}

export async function hostedShowcase(owner: string | null = null, voter: string | null = null): Promise<Showcase> {
  if (!hostedShowcaseEnabled) return { projects: systems, signedIn: false, preview: false };
  const { projects, profileId, votes } = await hostedRpc<{ projects: Project[]; profileId: string | null; votes: Record<string, SiteHeart> }>(
    "list", { p_owner: owner, p_voter: voter },
  );
  return {
    projects: [...systems, ...projects.map(project => ({
      ...project, ogCover: project.cover ? undefined : `/api/showcase/cover/${project.id}?v=${coverVersion(project.url)}`,
    }))].map(project => ({
      ...project, hearts: votes[project.id]?.count ?? 0, liked: votes[project.id]?.liked ?? false,
    })),
    signedIn: Boolean(owner), preview: false, writable: true, profileId: profileId ?? undefined,
    siteHeart: votes["rede-mangaba"] ?? { count: 0, liked: false },
  };
}

export async function hostedRooms(): Promise<Record<string, PublishedOffice>> {
  return hostedShowcaseEnabled ? hostedRpc<Record<string, PublishedOffice>>("rooms") : {};
}
