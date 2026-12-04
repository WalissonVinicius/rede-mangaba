import { z } from "zod";

export const categories = ["IA", "Automação", "Dados", "SaaS", "DevTools", "Outros"] as const;
export const stages = ["Disponível", "Aberto para testes", "Buscando colaboração"] as const;
export const hostedVideoLimit = 3 * 1024 * 1024;

const httpsLink = z.string().trim().max(900).refine(value => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && Boolean(url.hostname);
  } catch { return false; }
}, "Informe um link HTTPS válido.");

export const projectInput = z.object({
  name: z.string().trim().min(2).max(76),
  description: z.string().trim().min(8).max(600),
  url: httpsLink,
  cover: z.union([httpsLink, z.literal("")]),
  category: z.enum(categories),
  stage: z.enum(stages),
}).strict();

export type ProjectInput = z.infer<typeof projectInput>;
export type Project = ProjectInput & {
  id: string;
  author: string;
  authorId?: string;
  createdAt: number;
  hearts: number;
  liked: boolean;
  mine: boolean;
  ogCover?: string;
  fallbackCover?: string;
  office?: { count: number; publishedAt: number; revision?: string };
  video?: { duration: number; version: string };
};

export type SiteHeart = { count: number; liked: boolean };
export type Showcase = { projects: Project[]; signedIn: boolean; preview: boolean; writable?: boolean; profileId?: string; siteHeart?: SiteHeart };

export function rankProjects(projects: Project[], recent = false) {
  return projects.slice().sort((a, b) =>
    (recent ? 0 : b.hearts - a.hearts) || b.createdAt - a.createdAt || a.id.localeCompare(b.id));
}

export function featuredProjects(projects: Project[], authorId?: string) {
  if (authorId) projects = projects.filter(project => project.authorId === authorId);
  const favorite = rankProjects(projects)[0];
  const newest = rankProjects(projects.filter(project => project.id !== favorite?.id), true)[0];
  return [favorite, newest].filter((project): project is Project => Boolean(project));
}

export function projectVideo(id: string, version: string, poster = false) {
  return "/api/showcase/video/" + encodeURIComponent(id) + "?v=" + encodeURIComponent(version) + (poster ? "&poster=1" : "");
}

export function projectCoverSources(project: Project, includePoster = true) {
  const poster = includePoster && project.video ? projectVideo(project.id, project.video.version, true) : undefined;
  return [poster, project.cover, project.ogCover, project.fallbackCover].filter((url): url is string => Boolean(url));
}

export const systems: Project[] = [
  { id: "mangaba-chat", name: "Mangaba AI", description: "Deeptech brasileira que desenvolve modelos, agentes e infraestrutura de IA para diferentes setores.", category: "IA", stage: "Disponível", url: "https://www.mangaba.ia.br/pt", cover: "", ogCover: "/vitrine/mangaba-ai-og.webp", fallbackCover: "/vitrine/mangaba-ai.webp", author: "Equipe Mangaba AI", createdAt: 4, hearts: 0, liked: false, mine: false },
  { id: "cnpjfy", name: "CNPJfy", description: "Consulte, compare e acompanhe dados públicos de empresas brasileiras.", category: "Dados", stage: "Disponível", url: "https://cnpjfy.walisson.dev/", cover: "", ogCover: "/vitrine/cnpjfy-og.webp", fallbackCover: "/vitrine/cnpjfy.webp", author: "Walisson Vinicius", authorId: "731aa56c-d787-44c8-9934-c2d951576ea7", createdAt: 3, hearts: 0, liked: false, mine: false },
];
