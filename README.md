# Rede de conexões da Mangaba

Diretório público em português com perfis da comunidade, busca por competências, filtros por área e login por link de e-mail. Os favoritos são guardados no navegador.

## Desenvolvimento

Use Node.js 22.13 ou superior. Execute `npm ci` e `npm run dev`. O projeto usa Vinext e React. `npm run build` produz o Worker para hospedagem no Sites. Execute `node --test tests/directory.test.mjs` para verificar o esquema das fichas. Para incluir o teste de PostgreSQL, informe em `PGLITE_MODULE` o caminho do módulo PGlite instalado.

## Perfis e acesso

O Supabase guarda os perfis e confirma o e-mail usado para entrar. As funções em `supabase/migrations/` permitem leitura pública dos campos profissionais. Cada conta confirmada pode editar e excluir a própria ficha. O endereço de login e a associação com as fichas originais ficam privados. Excluir uma ficha a remove do diretório.

A importação inicial usa `node scripts/seed-directory.mjs` para produzir o SQL a partir das cópias locais em `data/`. Esses arquivos de entrada ficam fora do Git. Reaplicar a carga preserva as edições e exclusões. O site em funcionamento consulta o Supabase.

Para vincular uma ficha importada, a pessoa deve entrar com um dos endereços que informou no documento original. Para uma ficha sem e-mail, a organização precisa confirmar a titularidade por um canal profissional já listado antes de adicionar o novo endereço à tabela privada de associação.

A URL do projeto e a chave publicável ficam em `lib/supabase-project.ts`. Configure o domínio do site e a entrega por SMTP no painel de autenticação do Supabase. A senha SMTP pertence somente à configuração privada do provedor.

