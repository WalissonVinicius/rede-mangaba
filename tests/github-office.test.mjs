import assert from "node:assert/strict";
import test from "node:test";
import { claudeAgent, crewAgents, discoverOffice, parseOfficeUrl } from "../lib/github-office.ts";

test("aceita links do GitHub e preserva o escopo e a referência", () => {
  assert.deepEqual(parseOfficeUrl("https://github.com/equipe/projeto/tree/feature%2Fsala/pastas/equipe%20a"),
    { owner: "equipe", repo: "projeto", ref: "feature/sala", folder: "pastas/equipe a" });
  assert.equal(parseOfficeUrl("https://github.com/equipe/projeto.git").ref, "HEAD");
  for (const invalid of [
    "https://github.com.example.net/equipe/projeto",
    "https://github.com/equipe/projeto/blob/main/crew.py",
    "https://github.com/equipe/projeto/tree/main/%2F",
  ]) assert.throws(() => parseOfficeUrl(invalid));
});

test("faz uma mesa por agente registrado e ignora configuração que só aparece no texto", () => {
  const yaml = "research:\n  role: Researcher\n  goal: Find facts\nreview:\n  role: Reviewer\nspare:\n  role: Unused\n";
  const python = `
class Crew:
    @agent
    def research(self):
        example = "Agent(config=self.agents_config['spare'])"
        return Agent(config=self.agents_config['research'])
    @agent
    def review(self):
        return Agent(config=self.agents_config["review"])
    @task
    def another_task(self):
        return Task(agent=self.research())
    def not_registered(self):
        return Agent(config=self.agents_config['spare'])
`;
  assert.deepEqual(crewAgents(yaml, python), [
    { key: "research", name: "Researcher", role: "Find facts" },
    { key: "review", name: "Reviewer", role: "Reviewer" },
  ]);
  assert.deepEqual(claudeAgent("---\r\nname: auditor\r\ndescription: Confere relatórios\r\n---\r\nPrompt interno"),
    { name: "auditor", role: "Confere relatórios" });
  assert.equal(claudeAgent("README: auditor"), null);
});

test("a pasta de agentes do Claude mantém a mesma identidade que a raiz", async context => {
  const commit = "a".repeat(40), config = "b".repeat(40), folder = "c".repeat(40), blob = "d".repeat(40);
  context.mock.method(globalThis, "fetch", async address => {
    const url = new URL(address);
    assert.equal(url.origin, "https://api.github.com");
    const root = "/repos/equipe/projeto/git/";
    const entry = path => ({ type: "blob", path, sha: blob, size: 50 });
    const paths = {
      [root + "trees/" + commit]: { tree: [{ type: "tree", path: ".claude", sha: config }] },
      [root + "trees/" + commit + "?recursive=1"]: { tree: [entry(".claude/agents/auditor.md")] },
      [root + "trees/" + config]: { tree: [{ type: "tree", path: "agents", sha: folder }] },
      [root + "trees/" + folder + "?recursive=1"]: { tree: [entry("auditor.md")] },
      [root + "blobs/" + blob]: {
        encoding: "base64", content: Buffer.from("---\nname: Auditor\ndescription: Confere relatórios\n---").toString("base64"),
      },
    };
    assert.ok(Object.hasOwn(paths, url.pathname + url.search));
    return Response.json(paths[url.pathname + url.search]);
  });
  const root = "https://github.com/equipe/projeto/tree/" + commit;
  const byRoot = await discoverOffice(root);
  const byFolder = await discoverOffice(root + "/.claude/agents");
  assert.deepEqual(byFolder.agents, byRoot.agents);
  assert.equal(byRoot.agents[0].id, ".claude/agents/auditor.md");
});
