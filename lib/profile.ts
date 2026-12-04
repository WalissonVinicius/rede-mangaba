import { z } from "zod";

function textField(label: string, max: number) {
  return z.string().trim().max(max, `${label} deve ter até ${max} caracteres.`);
}

const emailAddress = z.string().email();

function contactLink(value: string) {
  if (/\s|[\u0000-\u001f\u007f]/u.test(value)) return false;
  if (/^mailto:/i.test(value)) {
    return !/[?&#%]/.test(value) && emailAddress.safeParse(value.slice(7)).success;
  }
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export const profileSchema = z.object({
  name: textField("O nome", 100).min(2, "Informe um nome com pelo menos dois caracteres."),
  photo: textField("A foto", 2048).refine(value => value.startsWith("https://") && contactLink(value), "Use o endereço HTTPS de uma imagem.").nullish(),
  role: textField("A área de atuação", 160).default(""),
  organization: textField("A organização", 120).default(""),
  location: textField("A localização", 120).default(""),
  bio: textField("A apresentação", 1200).default(""),
  skills: z.array(textField("Cada interesse", 70).min(1, "Preencha ou remova o interesse vazio."))
    .max(12, "Escolha até 12 interesses.").default([]),
  links: z.array(z.object({
    label: textField("O título do link", 60).min(1, "Dê um título ao link."),
    url: textField("O endereço", 2048).refine(contactLink, "Use um endereço http, https ou mailto válido."),
  }).strict()).max(8, "Adicione até oito links.").default([]),
}).strict();

export type Profile = z.infer<typeof profileSchema>;

export const isLocalPortrait = (value: string) => /^\/api\/showcase\/portrait\/[0-9a-f]{64}$/.test(value);

export const localProfileSchema = profileSchema.extend({
  photo: z.union([profileSchema.shape.photo, z.string().refine(isLocalPortrait)]),
  offers: textField("Posso ajudar com", 260).default(""),
  looking: textField("Estou buscando", 260).default(""),
});
