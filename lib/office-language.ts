import type { Office } from "./github-office.ts";

const exampleCommit = "da94a91e691e1cf5b3151416bb15b5b62729bea8";
const names = {
  research_agent: ["Analista de pesquisa", "Analisa o site e a descrição da empresa para entender a cultura, os valores e as necessidades da contratação."],
  writer_agent: ["Redator de vagas", "Usa as descobertas da pesquisa para escrever um anúncio claro, detalhado e atrativo."],
  review_agent: ["Especialista em revisão e edição", "Revisa o anúncio para melhorar a clareza, corrigir o texto e alinhar a mensagem aos valores da empresa."],
};
const exampleSteps = [
  ["Pesquise o site e a apresentação da empresa. Identifique a missão, os valores, os projetos e o que diferencia essa oportunidade.",
    "Um relatório sobre a cultura da empresa, com sugestões para apresentar a oportunidade no anúncio."],
  ["Identifique as competências, experiências e qualidades que a liderança procura. Considere os projetos atuais e o mercado da empresa.",
    "Uma lista de competências e requisitos alinhados ao cargo e às necessidades da equipe."],
  ["Escreva o anúncio com uma introdução, as responsabilidades, os requisitos e os benefícios da oportunidade.",
    "Um anúncio detalhado, com linguagem coerente com a cultura da empresa e atrativa para as pessoas candidatas."],
  ["Revise o anúncio. Confira a clareza, a gramática, as informações do cargo e o alinhamento com a empresa.",
    "Um anúncio revisado, acompanhado de comentários sobre os ajustes e pronto para aprovação."],
  ["Analise o setor da empresa. Identifique tendências, desafios e oportunidades que ajudam a explicar a vaga.",
    "Um relatório sobre o setor, com recomendações para posicionar a vaga e atrair as pessoas certas."],
];

const cache = new Map<string, string>();
const active = new Map<string, Promise<string>>();
const encoder = new TextEncoder();

async function translate(text: string, signal: AbortSignal) {
  const remembered = cache.get(text);
  if (remembered) return remembered;
  const pending = active.get(text);
  if (pending) return pending;
  const translation = (async () => {
    try {
      if (!text || signal.aborted) return "";
      // The provider accepts a maximum of 500 UTF-8 bytes. Split on a word boundary.
      const parts: string[] = [];
      let line = "";
      for (const token of new Intl.Segmenter("pt-BR", { granularity: "word" }).segment(text)) {
        if (line && encoder.encode(line + token.segment).length > 490) {
          parts.push(line.trim());
          line = "";
        }
        line += token.segment;
      }
      if (line.trim()) parts.push(line.trim());
      const result: string[] = [];
      for (const part of parts) {
        const url = new URL("https://api.mymemory.translated.net/get");
        url.search = new URLSearchParams({ q: part, langpair: "autodetect|pt-BR" }).toString();
        const response = await fetch(url, { signal, cache: "no-store" });
        if (!response.ok) return "";
        const data = await response.json();
        const text = data.responseData?.translatedText;
        if (data.responseStatus !== 200 || data.quotaFinished || typeof text !== "string" || !text.trim()) return "";
        result.push(text);
      }
      const translated = result.join(" ").trim();
      if (translated) {
        if (cache.size >= 500) cache.delete(cache.keys().next().value!);
        cache.set(text, translated);
      }
      return translated;
    } catch {
      return "";
    }
  })();
  active.set(text, translation);
  try { return await translation; }
  finally { active.delete(text); }
}

export async function localizeOffice(office: Office): Promise<Office> {
  const { source } = office;
  if (source.owner.toLowerCase() === "crewaiinc" && source.repo.toLowerCase() === "crewai-examples" &&
    office.commit === exampleCommit && office.agents.every(agent => Object.hasOwn(names, agent.id.split(":").at(-1) ?? "")) &&
    office.agents.length === 3 && office.steps?.length === 5) {
    return { ...office, title: "Criação de anúncios de vagas",
      agents: office.agents.map(agent => {
        const key = agent.id.split(":").at(-1) as keyof typeof names;
        const [name, role] = names[key];
        return { ...agent, name, role };
      }),
      steps: office.steps.map((step, index) => ({ ...step, description: exampleSteps[index][0], output: exampleSteps[index][1] })),
    };
  }
  if (!office.agents.length) return office;
  const title = (source.folder.split("/").at(-1) || source.repo).replace(/[-_]/g, " ");
  const values = [...new Set([
    ...office.agents.flatMap(({ name, role }) => [name, role]),
    ...(office.steps ?? []).flatMap(({ description, output }) => [description, output]), title,
  ])];
  const localized = new Map<string, string>();
  const limit = AbortSignal.timeout(7500);
  async function worker() {
    let value = values.shift();
    while (value && !limit.aborted) {
      localized.set(value, await translate(value, limit));
      value = values.shift();
    }
  }
  await Promise.all(Array.from({ length: Math.min(values.length, 5) }, worker));
  return {
    ...office, title: localized.get(title) || "Equipe do GitHub",
    agents: office.agents.map((agent, index) => ({
      ...agent, name: localized.get(agent.name) || "Agente " + (index + 1),
      role: localized.get(agent.role) || "Descrição em português indisponível. Consulte a definição no GitHub.",
    })),
    steps: office.steps?.map(step => ({
      ...step,
      description: localized.get(step.description) || "Consulte a definição original da etapa no GitHub.",
      output: localized.get(step.output) || "O resultado esperado está descrito na configuração original.",
    })),
  };
}
