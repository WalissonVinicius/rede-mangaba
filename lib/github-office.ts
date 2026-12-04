import { parser } from "@lezer/python";
import { parse } from "yaml";

export const exampleOffice = "https://github.com/crewAIInc/crewAI-examples/tree/da94a91e691e1cf5b3151416bb15b5b62729bea8/crews/job-posting";

export type Harness = "crewai" | "claude";
type Source = { owner: string; repo: string; ref: string; folder: string };
type GitEntry = { path: string; type: string; sha: string; size?: number };
type Candidate = { harness: Harness; folder: string; files: GitEntry[] };

export type DeskAgent = {
  id: string;
  name: string;
  role: string;
  source: string;
  registration?: string;
};

export type Office = {
  source: Source;
  commit: string;
  title?: string;
  teams: { harness: Harness; url: string; folder: string }[];
  agents: DeskAgent[];
  incomplete: boolean;
  steps?: { agentId: string; description: string; output: string }[];
};

export function officeVersion(source: Source, ref: string) {
  const root = "https://github.com/" + source.owner + "/" + source.repo;
  return root + "/tree/" + encodeURIComponent(ref) + (source.folder ? "/" + githubPath(source.folder) : "");
}

const commitPattern = /^[a-f0-9]{40}$/i;
const safeFolder = /^[^\u0000-\u001f/\\]+$/;
const maxAgentFiles = 20;
const maxFileBytes = 64 * 1024;

export function parseOfficeUrl(input: string): Source {
  const invalid = () => new Error("Cole um link do GitHub para um repositório público ou uma pasta dele.");
  if (input.length > 2048 || !/^https:\/\/github\.com\//i.test(input.trim())) throw invalid();
  const url = new URL(input.trim());
  if (url.origin !== "https://github.com" || url.username || url.password) throw invalid();
  let segments: string[];
  try {
    segments = url.pathname.replace(/\/$/, "").slice(1).split("/").map(decodeURIComponent);
  } catch {
    throw invalid();
  }
  const [owner, rawRepo, mode, ref, ...folder] = segments;
  const repo = rawRepo?.replace(/\.git$/i, "");
  if (!/^[a-z0-9][a-z0-9-]{0,38}$/i.test(owner) || !repo || !/^[\w.-]{1,100}$/.test(repo) ||
    repo === "." || repo === ".." || (segments.length > 2 && (mode !== "tree" || !ref)) ||
    (ref && ref.split("/").some(part => !safeFolder.test(part) || part === "." || part === "..")) ||
    folder.some(part => !safeFolder.test(part) || part === "." || part === "..")) throw invalid();
  return { owner, repo, ref: ref ?? "HEAD", folder: folder.join("/") };
}

function plainText(value: unknown, limit: number) {
  if (typeof value !== "string") return "";
  const text = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (text.length <= limit) return text;
  const cut = text.lastIndexOf(" ", limit);
  return text.slice(0, cut > limit * .7 ? cut : limit) + "…";
}

function properties(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function crewAgents(config: string, python: string): { key: string; name: string; role: string }[] {
  const descriptions = properties(parse(config, { maxAliasCount: 0, schema: "core" }));
  const agents = new Map<string, { key: string; name: string; role: string }>();
  const tree = parser.parse(python);
  const read = (node: { from: number; to: number }) => python.slice(node.from, node.to);
  tree.iterate({
    enter(node) {
      if (node.name !== "DecoratedStatement") return;
      const decorator = node.node.getChildren("Decorator").some(item => {
        const name = item.getChild("VariableName");
        return name && read(name) === "agent";
      });
      const fn = node.node.getChild("FunctionDefinition");
      if (!decorator || !fn) return;
      fn.cursor().iterate(child => {
        if (child.name !== "CallExpression") return;
        const call = child.node;
        const callee = call.getChild("VariableName");
        if (!callee || read(callee) !== "Agent") return;
        const args = call.getChild("ArgList");
        const key = args?.getChildren("MemberExpression").find(member => {
          const assignment = member.prevSibling;
          return assignment?.name === "AssignOp" && assignment.prevSibling?.name === "VariableName" &&
            read(assignment.prevSibling) === "config";
        });
        const configKey = key && /^self\s*\.\s*agents_config\s*\[\s*["']([\w-]+)["']\s*\]$/.exec(read(key))?.[1];
        const details = configKey && Object.hasOwn(descriptions, configKey) ? properties(descriptions[configKey]) : {};
        const role = plainText(details.role, 96);
        if (configKey && role) agents.set(configKey, { key: configKey, name: role, role: plainText(details.goal, 320) || role });
      });
    },
  });
  return [...agents.values()];
}

export function claudeAgent(markdown: string) {
  const frontmatter = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(markdown);
  if (!frontmatter) return null;
  const data = properties(parse(frontmatter[1], { maxAliasCount: 0, schema: "core" }));
  const name = plainText(data.name, 96);
  const role = plainText(data.description, 320);
  return name && role ? { name, role } : null;
}

function crewSteps(code: string, yaml: string, agents: { key: string }[], prefix: string) {
  const tree = parser.parse(code);
  const read = (node: { from: number; to: number }) => code.slice(node.from, node.to);
  const tasks = properties(parse(yaml, { maxAliasCount: 0, schema: "core" }));
  const registry = new Map<string, string>();
  const flow: { agent: string; task: string }[] = [];
  let sequential = false;
  tree.iterate({ enter(node) {
    if (node.name !== "DecoratedStatement") return;
    const declaration = node.node.getChild("FunctionDefinition");
    const name = declaration?.getChild("VariableName");
    const body = declaration?.getChild("Body");
    if (!body || !name) return;
    const decorator = node.node.getChild("Decorator");
    const callback = decorator?.getChild("VariableName");
    const kind = callback && read(callback);
    const args = body.getChild("ReturnStatement")?.getChild("CallExpression")?.getChild("ArgList");
    if (!args) return;
    // Read argument nodes from the Python syntax tree, so strings and comments cannot create steps.
    const member = (key: string, kind: string) => args.getChildren(kind).find(argument => {
      const assignment = argument.prevSibling;
      const identifier = assignment?.prevSibling;
      return assignment?.name === "AssignOp" && identifier?.name === "VariableName" && read(identifier) === key;
    });
    const config = member("config", "MemberExpression");
    const assignee = member("agent", "CallExpression");
    const configKey = config && /^self\.(?:agents|tasks)_config\[["']([\w-]+)["']\]$/.exec(read(config))?.[1];
    const agentCall = assignee && /^self\.(\w+)\(\)$/.exec(read(assignee))?.[1];
    if (kind === "agent" && configKey) registry.set(read(name), configKey);
    if (kind === "task" && configKey && agentCall) flow.push({ task: configKey, agent: agentCall });
    if (kind === "crew") {
      const process = member("process", "MemberExpression");
      const order = member("tasks", "MemberExpression");
      sequential ||= Boolean(process && order && read(process) === "Process.sequential" && read(order) === "self.tasks");
    }
  } });
  if (!sequential) return [];
  return flow.slice(0, 20).flatMap(({ agent, task }) => {
    const key = registry.get(agent);
    const config = properties(Object.hasOwn(tasks, task) ? tasks[task] : null);
    const description = plainText(config.description, 420);
    const output = plainText(config.expected_output, 320);
    return agents.some(item => item.key === key) && description && output
      ? [{ agentId: prefix + key, description, output }] : [];
  });
}

function candidateTeams(files: GitEntry[]) {
  const teams = new Map<string, Candidate>();
  const byPath = new Map(files.map(file => [file.path, file]));
  for (const file of files) {
    const claude = /^(?:(.*)\/)?\.claude\/agents\/.+\.md$/i.exec(file.path);
    if (claude) {
      const folder = claude[1] ?? "";
      const key = "claude:" + folder;
      if (!teams.has(key)) teams.set(key, { harness: "claude", folder, files: [] });
      teams.get(key)?.files.push(file);
    }
    if (!/(^|\/)crew\.py$/.test(file.path)) continue;
    const directory = file.path.slice(0, -7);
    const definition = byPath.get(directory + "config/agents.yaml") ?? byPath.get(directory + "config/agents.yml");
    if (!definition) continue;
    const folder = directory.replace(/(?:^|\/)src\/[^/]+\/$/, "").replace(/\/$/, "");
    teams.set("crewai:" + file.path, { harness: "crewai", folder, files: [definition, file] });
  }
  return [...teams.values()].sort((a, b) => a.files[0].path.localeCompare(b.files[0].path));
}

function githubPath(path: string) {
  return path.split("/").map(encodeURIComponent).join("/");
}

export async function discoverOffice(input: string, harness?: Harness): Promise<Office> {
  const source = parseOfficeUrl(input);
  const root = "/repos/" + source.owner + "/" + source.repo;
  const browserUrl = "https://github.com/" + source.owner + "/" + source.repo;
  const signal = AbortSignal.timeout(18000);
  async function github<T>(path: string, immutable = true): Promise<T> {
    const response = await fetch("https://api.github.com" + root + path, {
      headers: { Accept: "application/vnd.github+json" },
      ...(immutable ? { next: { revalidate: 3600 } } : { cache: "no-store" }),
      redirect: "error",
      signal,
    });
    if (response.status === 404) throw new Error("O GitHub não encontrou esse repositório público, branch ou commit.");
    if (response.status === 403 || response.status === 429) throw new Error("O GitHub limitou as consultas. Aguarde e tente novamente.");
    if (!response.ok) throw new Error("Não foi possível consultar o GitHub. Tente novamente.");
    return response.json() as Promise<T>;
  }

  const commit = commitPattern.test(source.ref) ? source.ref.toLowerCase() :
    (await github<{ sha: string }>("/commits/" + encodeURIComponent(source.ref), false)).sha;
  if (!commitPattern.test(commit)) throw new Error("O GitHub não retornou um commit válido.");
  const readTree = (ref: string, recursive = false) =>
    github<{ tree: GitEntry[]; truncated: boolean }>("/git/trees/" + ref + (recursive ? "?recursive=1" : ""));
  // Look up the chosen folder before walking it, so large sibling projects don't consume the tree limit.
  let treeRef = commit;
  for (const segment of source.folder.split("/").filter(Boolean)) {
    const hit = (await readTree(treeRef)).tree.find(entry => entry.type === "tree" && entry.path === segment);
    if (!hit || !commitPattern.test(hit.sha)) throw new Error("Essa pasta não existe no commit informado.");
    treeRef = hit.sha;
  }
  const tree = await readTree(treeRef, true);
  if (tree.truncated) throw new Error("Esse repositório é grande. Cole o link direto da pasta que contém os agentes.");
  const prefix = source.folder ? source.folder + "/" : "";
  const files = tree.tree.filter(entry => entry.type === "blob").map(file => ({ ...file, path: prefix + file.path }));
  const candidates = candidateTeams(files).filter(team => !harness || team.harness === harness);
  const result: Office = { source, commit, teams: [], agents: [], incomplete: false };
  if (candidates.length > 1) {
    result.teams = candidates.map(team => {
      const folder = team.harness === "crewai" ? team.files[1].path.slice(0, -8) : team.folder;
      return { harness: team.harness, url: browserUrl + "/tree/" + commit + (folder ? "/" + githubPath(folder) : ""), folder: team.folder || folder };
    });
    return result;
  }
  const candidate = candidates[0];
  if (!candidate) return result;
  const browserSource = (path: string) => browserUrl + "/blob/" + commit + "/" + githubPath(path);
  const blob = async (file: GitEntry) => {
    if ((file.size ?? Infinity) > maxFileBytes || !commitPattern.test(file.sha)) throw new Error("Arquivo fora do limite.");
    const data = await github<{ content: string; encoding: string }>("/git/blobs/" + file.sha);
    if (data.encoding !== "base64") throw new Error("Formato de arquivo indisponível.");
    return Buffer.from(data.content, "base64").toString("utf8");
  };
  if (candidate.harness === "crewai") {
    const [configuration, entry] = candidate.files;
    const [config, code] = await Promise.all([blob(configuration), blob(entry)]);
    const agents = crewAgents(config, code);
    result.incomplete = agents.length > maxAgentFiles;
    result.agents = agents.slice(0, maxAgentFiles).map(agent => ({
      id: configuration.path + ":" + agent.key,
      name: agent.name, role: agent.role,
      source: browserSource(configuration.path), registration: browserSource(entry.path),
    }));
    const taskPath = configuration.path.replace(/agents\.ya?ml$/, "tasks.");
    const tasks = files.find(file => file.path === taskPath + "yaml" || file.path === taskPath + "yml");
    if (tasks && result.agents.length) {
      const yaml = await blob(tasks).catch(() => null);
      if (yaml) {
        try { result.steps = crewSteps(code, yaml, agents.slice(0, maxAgentFiles), configuration.path + ":"); }
        catch { result.incomplete = true; }
      }
    }
  } else {
    const files = [...candidate.files].sort((a, b) => a.path.localeCompare(b.path));
    const definitions = await Promise.allSettled(files.slice(0, maxAgentFiles).map(async file => {
      const definition = claudeAgent(await blob(file));
      return definition && { ...definition, id: file.path, source: browserSource(file.path) };
    }));
    result.incomplete = files.length > maxAgentFiles || definitions.some(item => item.status === "rejected" || !item.value);
    result.agents = definitions.flatMap(item => item.status === "fulfilled" && item.value ? [item.value] : []);
  }
  return result;
}
