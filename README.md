# Rede de Conexões da Mangaba

Encontre pessoas com quem colaborar, conheça os sistemas da comunidade e explore equipes de agentes em escritórios 3D. O cabeçalho oferece busca por nome, competência, projeto ou agente. [Rede de Conexões](https://mangaba.walisson.dev) · [Comunidade Mangaba](https://www.mangaba.ia.br/pt)

## Rodar no seu computador

Use Node.js 22.13 ou superior e npm. Na raiz do repositório, execute

```sh
npm ci
npm run dev -- --hostname 127.0.0.1
```

Abra [localhost:3000](http://localhost:3000). A prévia funciona sem conta externa. Em **Pessoas → Meu perfil → Entrar na prévia**, crie uma ficha de teste. Essa conta permite cadastrar um projeto, enviar um vídeo e associar uma sala ao projeto.

| Página | O que você encontra |
| --- | --- |
| [Pessoas](http://localhost:3000/pessoas) | Mural de perfis, diretório por ordem de entrada, filtros, contatos e perfis salvos no navegador. |
| [Projetos](http://localhost:3000/projetos) | Vitrine com vídeo, capas do próprio site (Open Graph), curtidas e links para abrir o produto. |
| [Agentes](http://localhost:3000/agentes) | Busca por nome ou função, filtros de equipe e origem, salas 3D e importação de agentes de repositórios públicos. |

A prévia grava os cadastros, projetos, mídias e salas em `rede-mangaba-local/vitrine.sqlite`, no diretório temporário do sistema. O navegador identifica a conta local por cookie. Use dados fictícios ao desenvolver. A importação lê os arquivos dos agentes no GitHub. A animação ilustra o fluxo de trabalho. Para equipes importadas, a interface pode consultar o MyMemory para traduzir descrições públicas.

## Usar um Supabase próprio

Esta etapa é opcional para desenvolver. O site hospedado usa Supabase Auth para as contas, PostgreSQL para perfis, projetos, curtidas e escritórios, e Storage privado para retratos e vídeos. A hospedagem aceita vídeos MP4 de até 3 MB e 60 segundos. A prévia no computador aceita até 32 MB.

1. Copie [.env.example](./.env.example) para `.env.local`. Preencha `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` com a URL e a chave **publicável** do seu projeto.
2. Aplique os arquivos de [supabase/migrations](./supabase/migrations/) em ordem no seu banco. Para um Supabase local, a CLI aplica as migrações ao iniciar o ambiente. Os vínculos entre contas e fichas importadas ficam em tabelas privadas.
3. Configure `MANGABA_PORTRAIT_KEY` exclusivamente no servidor. O aplicativo usa essa chave de serviço para acessar o catálogo e as mídias do Storage privado. A autorização de cada gravação é vinculada à conta autenticada e ao perfil do autor.
4. No Supabase hospedado, configure a URL do seu site e os redirecionamentos de login para a sua origem. O arquivo [config.toml](./supabase/config.toml) usa localhost para desenvolvimento. Para entrar com Google, cadastre a URL de callback indicada pelo Supabase no Google Cloud e guarde o segredo do cliente no provedor Google do Supabase. Para e-mail, configure o SMTP no painel. [Guia do Google no Supabase](https://supabase.com/docs/guides/auth/social-login/auth-google)

Ao mudar variáveis `NEXT_PUBLIC_*`, reinicie o servidor de desenvolvimento ou refaça o build. Na prévia, um Supabase configurado fornece a leitura dos perfis públicos. As alterações feitas pela conta de teste continuam no SQLite local.

## Contribuir

1. Faça um fork, crie uma branch para a alteração e monte a prévia local.
2. Para relatar um problema, inclua a página, o navegador, o tamanho da tela, os passos e o resultado esperado. Use exemplos fictícios e oculte informações pessoais nas capturas.
3. Para enviar uma correção, abra um pull request descrevendo a mudança e como testá-la. Em alterações visuais, inclua uma captura de celular e outra de desktop. Preserve a navegação por teclado e a preferência de movimento reduzido.
4. Se incluir código, imagens ou modelos de terceiros, registre a origem e a licença em [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).

Antes do pull request, execute

```sh
npm run lint
npm test
npm run build
```

O teste das políticas do PostgreSQL usa PGlite. Para incluí-lo, aponte `PGLITE_MODULE` para o arquivo de entrada de uma instalação local de `@electric-sql/pglite`. Sem essa variável, o executor indica o teste como ignorado. Relate suspeitas de exposição de credenciais ou dados de membros em particular ao mantenedor.

## Dados e licenças

As listas originais e os hashes usados para vincular fichas ficam fora do repositório. O script [seed-directory.mjs](./scripts/seed-directory.mjs) serve a operadores com uma carga privada autorizada. Ele gera SQL na saída padrão. Use um destino privado ao gerar esse arquivo.

O código original da Rede de Conexões tem [licença MIT](./LICENSE). Componentes, fontes, modelos, marcas e mídias de terceiros conservam seus próprios termos. React Bits e Rare UI incluem condições adicionais para redistribuir os componentes. Os titulares de cada perfil ou projeto conservam os direitos sobre seus dados e materiais. [Créditos e licenças de terceiros](./THIRD_PARTY_NOTICES.md) · [Rare UI](https://rareui.com)
