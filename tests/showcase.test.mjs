import assert from "node:assert/strict";
import test from "node:test";
import { featuredProjects, projectCoverSources, projectInput, rankProjects, systems } from "../lib/showcase.ts";

test("um coração sobe o projeto e a ordem recente continua disponível", () => {
  const first = { ...systems[0], createdAt: 20, hearts: 0 };
  const second = { ...systems[1], createdAt: 10, hearts: 1 };
  assert.deepEqual(rankProjects([first, second]), [second, first]);
  assert.deepEqual(rankProjects([first, second], true), [first, second]);
});

test("o destaque aplica a autoria e escolhe favorito e recente sem repetir", () => {
  const older = { ...systems[0], createdAt: 1, hearts: 4 };
  const favorite = { ...systems[1], createdAt: 2, hearts: 4 };
  const newest = { ...systems[0], id: "novo", createdAt: 3, hearts: 0, authorId: favorite.authorId };
  const projects = [older, favorite, newest];

  assert.deepEqual(featuredProjects(projects), [favorite, newest]);
  assert.deepEqual(featuredProjects(projects, favorite.authorId), [favorite, newest]);
  assert.deepEqual(featuredProjects([older, favorite], favorite.authorId), [favorite]);
  assert.deepEqual(featuredProjects(projects, "sem-projetos"), []);
  assert.deepEqual(featuredProjects([]), []);
  assert.equal(featuredProjects([older, { ...older, id: "a" }])[0].id, "a");
});

test("a vitrine recebe categorias e links HTTPS validados", () => {
  const input = { name: "Sistema de teste", description: "Um cadastro de demonstração.", url: "https://example.com/", cover: "", category: "Dados", stage: "Aberto para testes" };
  assert.ok(projectInput.safeParse(input).success);
  assert.equal(projectInput.safeParse({ ...input, url: "javascript:alert(1)" }).success, false);
  assert.equal(projectInput.safeParse({ ...input, cover: "https://x:y@example.com" }).success, false);
  assert.equal(projectInput.safeParse({ ...input, category: "inválida" }).success, false);
});

test("a capa usa o pôster, a imagem manual, o Open Graph e a captura nessa ordem", () => {
  const [mangaba, cnpjfy] = systems;
  for (const project of systems) assert.deepEqual(projectCoverSources(project), [project.ogCover, project.fallbackCover]);
  const project = { ...mangaba, cover: "https://example.org/cover.jpg", video: { version: "v1", duration: 3 } };
  const images = projectCoverSources(project, false);
  assert.deepEqual(images, [project.cover, project.ogCover, project.fallbackCover]);
  assert.deepEqual(projectCoverSources(project), ["/api/showcase/video/mangaba-chat?v=v1&poster=1", ...images]);
  assert.match(cnpjfy.ogCover, /cnpjfy-og\.webp$/);
});
