import type { Office } from "./github-office.ts";

function publicOffice({ id, title, description, author, repository, revision, folder = "", agents, steps }: {
  id: string; title: string; description: string; author: string; repository: `${string}/${string}`; revision: string; folder?: string;
  agents: [id: string, name: string, role: string, file: string][];
  steps: [agentId: string, description: string, output: string][];
}) {
  const [owner, repo] = repository.split("/");
  const github = `https://github.com/${repository}`;
  const office: Office = {
    title, commit: revision, source: { owner, repo, ref: revision, folder }, teams: [], incomplete: false,
    agents: agents.map(([id, name, role, file]) => ({ id, name, role, source: `${github}/blob/${revision}/${file}` })),
    steps: steps.map(([agentId, description, output]) => ({ agentId, description, output })),
  };
  return { id, title, description, author, github, office };
}

const carousel = "temp/squads/instagram-carrossel";
const verification = "src/due_diligence/agentes";
const engagement = "backend/app/crews/crm_engagement_crew.py";

export const publicOffices = [
  publicOffice({
    id: "carrosseis", title: "OpenSquad · Fábrica de Carrosséis", author: "Renato Asse",
    description: "Pesquisa pautas, cria e revisa carrosséis para o Instagram.",
    repository: "renatoasse/opensquad", revision: "454d73a61f7ea141b7f22ce0ea37fd101025f726", folder: carousel,
    agents: [
      ["researcher", "Ângela Ângulo", "Pesquisa notícias sobre o tema e entrega uma seleção ordenada com fontes.", `${carousel}/agents/researcher.custom.md`],
      ["copywriter", "Carlos Carrossel", "Propõe ângulos editoriais e escreve o texto dos slides.", `${carousel}/agents/copywriter.custom.md`],
      ["image-designer", "Davi Design", "Define a identidade visual e prepara as imagens do carrossel.", `${carousel}/agents/image-designer.custom.md`],
      ["reviewer", "Vera Veredito", "Avalia o texto e o visual em conjunto e indica ajustes.", `${carousel}/agents/reviewer.custom.md`],
      ["publisher", "Paula Post", "Confere arquivos, formato e legenda antes de publicar no Instagram.", `${carousel}/agents/publisher.custom.md`],
    ],
    steps: [
      ["researcher", "Selecione referências para uma pauta sobre desperdício de alimentos.", "Uma lista de referências para a pauta."],
      ["copywriter", "Transforme a pauta numa sequência de slides para o público da empresa.", "Um roteiro curto para o carrossel."],
      ["image-designer", "Traduza o roteiro em uma direção visual e monte os slides.", "Uma composição visual consistente."],
      ["reviewer", "Compare o texto com os slides e sinalize o que precisa de revisão.", "Um checklist editorial e visual."],
      ["publisher", "Confira se as imagens, a legenda e as dimensões estão prontas para publicação.", "Uma prévia do post para conferência."],
    ],
  }),
  publicOffice({
    id: "diligencia-cnpj", title: "Due Diligence por CNPJ", author: "Arthur Pereira",
    description: "Cruza dados públicos do CNPJ para preparar e revisar pareceres.",
    repository: "Arthurpereiraa/due-diligence-agentes", revision: "605ee55f9992596800f6ddb97d31d3b90bcf710c",
    agents: [
      ["coletor", "Coletor", "Valida o CNPJ, recolhe dados cadastrais e compara o endereço com a consulta por CEP.", `${verification}/coletor.py`],
      ["analista", "Analista", "Aplica regras aos dados cadastrais e identifica sinais que merecem investigação.", `${verification}/analista.py`],
      ["redator", "Redator", "Interpreta os fatos e transforma os achados em um parecer com recomendações.", `${verification}/redator.py`],
      ["revisor", "Revisor", "Confere a correspondência entre os fatos e o parecer e aponta divergências.", `${verification}/revisor.py`],
      ["investigador", "Investigador", "Responde perguntas abertas escolhendo as ferramentas de consulta pertinentes.", `${verification}/investigador.py`],
    ],
    steps: [
      ["coletor", "Reúna os campos cadastrais de um fornecedor fictício.", "Um dossiê com os campos necessários para a análise."],
      ["analista", "Confira os sinais cadastrais que exigem atenção.", "Uma lista de achados para conferir antes da contratação."],
      ["redator", "Escreva um parecer baseado nos dados já organizados.", "Um rascunho com recomendações ligadas aos achados."],
      ["revisor", "Confirme se o parecer pode ser rastreado até os fatos da consulta.", "Um parecer conferido com observações de revisão."],
    ],
  }),
  publicOffice({
    id: "crm-tribultz", title: "Tribultz · Engajamento de clientes", author: "mickbap",
    description: "Equipe de CRM para cobrança e recuperação de clientes com risco de cancelamento.",
    repository: "mickbap/tribultz", revision: "6cf544216ee17e528d1cf44c82b88d36b36166e8",
    agents: [
      ["crm-analyst", "CRM Analyst", "Analisa o estado da assinatura e o uso da plataforma para avaliar o risco de cancelamento.", engagement],
      ["email-copywriter", "Email Copywriter", "Redige em português um contato personalizado conforme o evento e o contexto do cliente.", engagement],
      ["crm-executor", "CRM Executor", "Cuida da entrega do e-mail e do registro da interação no CRM.", engagement],
    ],
    steps: [
      ["crm-analyst", "Revise o histórico fictício de uso de uma conta que solicitou cancelamento.", "Um resumo do contexto e do tipo de contato sugerido."],
      ["email-copywriter", "Prepare uma mensagem de recuperação adequada ao caso.", "Um rascunho de e-mail em português."],
      ["crm-executor", "Ilustre como a equipe registraria a interação e sua situação no CRM.", "Uma nota fictícia para o histórico da conta."],
    ],
  }),
];

export type PublicOffice = typeof publicOffices[number];

export function exampleRoomHref(id: string, agent?: string) {
  const params = new URLSearchParams({ exemplo: id });
  if (agent) params.set("agente", agent);
  return `/agentes?${params}#escritorio`;
}
