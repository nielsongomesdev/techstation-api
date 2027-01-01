# 🚀 TechStation API - Backend

Este repositório contém a API REST de alta performance desenvolvida para suportar a plataforma de e-commerce **TechStation**, especializada em hardware e setups táticos.

## 🛠 Tech Stack

A API foi construída focando em velocidade, tipagem estática e escalabilidade:

* **Runtime:** Node.js (TypeScript)
* **Framework:** Fastify (Foco em altíssima performance)
* **ORM:** Prisma
* **Banco de Dados:** PostgreSQL
* **Validação:** Zod
* **Autenticação:** JWT (`@fastify/jwt`)
* **Documentação:** OpenAPI 3.0 via `@fastify/swagger` + Scalar UI
* **Testes:** Vitest

## 🏗 Arquitetura

O projeto segue uma arquitetura em camadas bem definida para promover a separação de responsabilidades e facilitar a manutenção:

`Request` ➡️ `Routes` ➡️ `Controllers` ➡️ `Services` ➡️ `Prisma/DB`

1. **Routes:** Definição de endpoints, schemas OpenAPI e plugins Fastify.
2. **Controllers:** Entrada/Saída HTTP, validação de requisição (Zod) e tratamento de erros.
3. **Services:** Regras de negócio, transações e chamadas ao banco de dados via Prisma.

## 💾 Modelo de Dados (Principais Entidades)

O esquema do banco de dados (`prisma/schema.prisma`) inclui os seguintes modelos:

* **User:** Usuários do sistema com roles (`USER`, `ADMIN`) e login via Email/Senha (BCrypt).
* **Category:** Categorias de produtos com suporte a *Soft Delete* (`active: boolean`) e Slugs automáticos.
* **Product:** Produtos de hardware. Utiliza campos JSON no Postgres para armazenar flexivelmente variações e especificações técnicas (ex: switches, layouts, imagens).
* **Order & OrderItem:** Gestão de pedidos transacional. O `OrderItem` tira um snapshot dos itens no momento da compra, congelando o preço.

## 🔌 Principais Endpoints

*A documentação interativa e completa (Swagger/Scalar) está disponível na rota `/api-docs` quando o servidor está rodando localmente*.

* **`/auth`**: Registro de usuários e Login com emissão de JWT.
* **`/products`**: CRUD completo de produtos, listagem com filtros avançados e suporte a Soft Delete.
* **`/categories`**: Gestão de categorias com geração automática de slugs e Soft Delete em cascata.
* **`/orders`**: Criação de pedido transacional (Verifica estoque -> Cria Order -> Cria Items -> Atualiza Estoque).

## 🚀 Como Executar Localmente

**Pré-requisitos:** Node.js 18+, PostgreSQL local/container e arquivo `.env` configurado a partir do `.env.example`.

```bash
# 1. Instalar dependências
npm install

# 2. Criar as tabelas (aplica as migrations versionadas em prisma/migrations)
npm run prisma:deploy

# 3. Popular banco com dados de exemplo (Seed)
npm run prisma:seed

# 4. Rodar em desenvolvimento
npm run dev

# 5. Rodar bateria de testes (exige TEST_DATABASE_URL, veja abaixo)
npm run test
```

### Testes

Os testes são de integração: sobem a API e usam um PostgreSQL de verdade. Eles **apagam todos os dados** do banco indicado em `TEST_DATABASE_URL`, por isso só rodam se esse banco for local (`localhost`) e tiver `test` no nome, por exemplo `techstation_test`. As migrations são aplicadas nele automaticamente antes da execução.

## 🗄️ Banco de Dados

As migrations ficam versionadas em `prisma/migrations`. Com elas, um banco novo é recriado do zero com dois comandos: `npm run prisma:deploy` e `npm run prisma:seed`.

* **Banco novo (vazio):** `npm run prisma:deploy` cria todas as tabelas, índices e regras de integridade.
* **Banco que já existia antes das migrations versionadas:** marque a migration inicial como aplicada e depois aplique as seguintes:

```bash
npx prisma migrate resolve --applied 20270101013309_init
npm run prisma:deploy
```

* **Alterar o schema em desenvolvimento:** edite `prisma/schema.prisma` e rode `npm run prisma:migrate` para gerar a nova migration.
* **Segurança por linha (RLS):** todas as tabelas têm RLS habilitado e nenhuma política, para que elas não fiquem acessíveis pela API de dados do Supabase. A aplicação precisa conectar com o usuário dono das tabelas, o mesmo que aplica as migrations; outro usuário do banco não enxerga nenhuma linha.

### Seed

O seed cria 8 categorias, 25 produtos, 3 usuários de exemplo e 2 pedidos.

* Ele **não roda em banco que já tem dados**. Para apagar tudo e recriar os dados de exemplo, use `SEED_RESET=true npm run prisma:seed`.
* A senha dos usuários de exemplo vem de `SEED_USER_PASSWORD`. Sem essa variável, os usuários recebem uma senha aleatória e não conseguem entrar.

## 🔒 Segurança

* **Sessão:** o login grava um JWT com validade de 24 horas em cookie `HttpOnly`. Em produção o cookie é `Secure`, `SameSite=None` e `Partitioned`, porque o front e a API ficam em domínios diferentes.
* **Senhas:** armazenadas com bcrypt (custo 12), entre 8 caracteres e 72 bytes. Contas criadas pelo Google não têm senha.
* **Autorização:** cada usuário só lista, lê, altera e cancela os próprios pedidos; o dono do pedido vem do token, nunca do corpo da requisição. Mudança de status e gestão de produtos e categorias exigem o papel `ADMIN`.
* **Origens:** o CORS aceita apenas os endereços de `CORS_ORIGINS`, e requisições de escrita vindas de outra origem são recusadas com 403.
* **Limite de requisições:** 300 por minuto por IP em toda a API; 10 por minuto em login e login com Google e 5 por minuto em cadastro.
* **Erros:** respostas 500 trazem apenas uma mensagem genérica; o detalhe fica no log do servidor.
* **Configuração:** a API não sobe sem `DATABASE_URL` e sem um `JWT_SECRET` de pelo menos 32 caracteres. Veja as demais variáveis no `.env.example`.
