# Rede de conexões da Mangaba

Diretório público em [mangaba.walisson.dev](https://mangaba.walisson.dev), hospedado na conta Vercel de Walisson. Tem busca por competências, filtros por área e login por link de e-mail. Os favoritos são guardados no navegador.

## Desenvolvimento

Use Node.js 22.13 ou superior. Execute `npm ci` e `npm run dev`. O projeto usa Next.js e React. Para servir a versão de produção localmente, execute `npm run build` e `npm start`. Na Vercel, use o preset Next.js com esta pasta como raiz. Execute `npm test` para verificar o esquema das fichas. Para incluir o teste de PostgreSQL, informe em `PGLITE_MODULE` o caminho do módulo PGlite instalado.

## Perfis e acesso

O Supabase guarda os perfis e confirma o e-mail usado para entrar. As funções em `supabase/migrations/` permitem leitura pública dos campos profissionais. Cada conta confirmada pode editar e excluir a própria ficha. O endereço de login e a associação com as fichas originais ficam privados. Excluir uma ficha a remove do diretório.

A importação inicial usa `node scripts/seed-directory.mjs` para produzir o SQL a partir das cópias locais em `data/`. Esses arquivos de entrada ficam fora do Git. Reaplicar a carga preserva as edições e exclusões. O site em funcionamento consulta o Supabase.

Para vincular uma ficha importada, a pessoa deve entrar com um dos endereços que informou no documento original. Para uma ficha sem e-mail, a organização precisa confirmar a titularidade por um canal profissional já listado antes de adicionar o novo endereço à tabela privada de associação.

Na edição, cada pessoa pode enviar uma foto JPG, PNG ou WebP, escolher uma sugestão dos links profissionais, usar a foto da conta Google vinculada ou informar o endereço de uma imagem. O formulário aceita arquivos de até 25 MB e reduz os maiores antes de enviar. A escolha só é publicada ao salvar a ficha.

Os retratos originais importados ficam no bucket `retratos`. Os arquivos enviados ficam no bucket privado `retratos-membros`, em WebP. A rota `/api/retratos/` entrega o arquivo enquanto ele for a foto atual da ficha do proprietário. A Vercel precisa da variável de servidor `MANGABA_PORTRAIT_KEY` para acesso ao Storage. Quando a imagem fica indisponível, a ficha exibe as iniciais.

Configure a URL e a chave publicável do seu Supabase em `NEXT_PUBLIC_SUPABASE_URL` e
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` no ambiente local ou de hospedagem. Os links de login retornam ao domínio do diretório e são enviados pelo Supabase via Resend, com o remetente `mangaba@walisson.dev`. A senha SMTP fica na configuração privada do provedor. Em produção, o Supabase permite 30 envios por hora para o projeto e um pedido por minuto para o mesmo endereço. O limite global pode ser alterado em **Authentication → Rate Limits**.

### Entrada com Google

O formulário exibe **Continuar com Google** quando o provedor Google está ativo no Supabase. Quem já tem ficha deve escolher a conta Google com o mesmo e-mail cadastrado no diretório.

Use um cliente OAuth do tipo **Aplicativo da Web** no Google Cloud da comunidade, com público externo. Cadastre `https://mangaba.walisson.dev` como origem e `https://<project-ref>.supabase.co/auth/v1/callback` como URI de redirecionamento. Salve o ID e o segredo desse cliente nas configurações do provedor Google do Supabase. O botão consulta a configuração em tempo de execução. [Guia de configuração do Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)


A branch `main` está configurada para publicação manual na Vercel.
