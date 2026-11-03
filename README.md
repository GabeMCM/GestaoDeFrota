# 🚗 Sistema de Gestão de Frota Executiva (Mobile First)

Sistema web mobile-first de alto desempenho e design executivo minimalista, desenvolvido para **gestão simples de frotas e armazenamento rápido**. Projetado para permitir lançamentos ágeis por motoristas em rota e extração/expurgo periódico por equipes de retaguarda.

---

## 💎 Características Principais

- **Mobile First & Design Executivo**: Paleta sóbria (Ardósia, Grafite, Prata e acentos funcionais de alto contraste), tipografia limpa, botões táteis e carregamento instantâneo no celular.
- **Lançamento Rápido pelo Motorista**:
  - Seleção ágil de veículo com preenchimento automático do odômetro anterior.
  - Data e hora de início e término de serviço.
  - Km inicial e Km final com cálculo instantâneo em tempo real da distância percorrida (`+X km`).
  - Gasto de combustível em R$, litros abastecidos e posto.
  - Campo de observações de rota/entrega.
- **Painel Executivo de Cálculos e Relatórios**:
  - Total de Km rodados acumulados.
  - Gasto total com combustível (R$) e litros.
  - Média de consumo (**km/L**).
  - Custo médio por quilômetro rodado (**R$/km**).
  - Desempenho individual por veículo e por motorista com filtros mensais.
- **Fluxo de Armazenamento Rápido & Expurgo**:
  - **Exportação com 1 clique**: Baixe a planilha **CSV (otimizada para Excel com UTF-8 BOM)** ou arquivo **JSON estruturado** para transferir para o sistema corporativo principal.
  - **Expurgo Seguro do Mês Retrasado**: Identifica e apaga com segurança todos os registros anteriores ao mês passado, com contagem prévia e opção de baixar backup de segurança antes da exclusão.
- **Controle de Acesso com JWT**:
  - Perfil **Motorista**: Visualiza apenas os veículos e seus próprios lançamentos.
  - Perfil **Administrador**: Gestão de veículos, motoristas, relatórios consolidados, exportação e expurgo.

---

## 🛠️ Tecnologias Utilizadas

- **Runtime Backend**: [Deno](https://deno.com/) + TypeScript
- **Framework Web**: [Hono](https://hono.dev/) (ultrarrápido, moderno e seguro)
- **Banco de Dados**: [MongoDB Atlas](https://www.mongodb.com/atlas) (com fallback transparente em memória para desenvolvimento imediato)
- **Autenticação**: JWT (`jose`) e Hashing de senhas com `bcryptjs`
- **Conteinerização**: Docker (imagem enxuta baseada em Alpine Linux)
- **Deploy**: [Render](https://render.com/)

---

## 📁 Estrutura do Projeto

```text
GestaoDeFrota/
├── .env.example              # Modelo das variáveis de ambiente
├── .gitignore                # Arquivos ignorados pelo Git
├── .dockerignore             # Arquivos ignorados pelo Docker
├── deno.json                 # Configuração do Deno e dependências
├── Dockerfile                # Imagem Docker otimizada para o Render
├── render.yaml               # Blueprint para deploy automático no Render
├── README.md                 # Documentação completa
├── src/
│   ├── server.ts             # Servidor Hono, rotas de API, exportações e arquivos estáticos
│   ├── db.ts                 # Conexão com MongoDB Atlas e fallback em memória
│   └── auth.ts               # Utilitários de JWT e hash de senhas
└── public/
    ├── index.html            # Interface executiva mobile-first
    ├── css/
    │   └── style.css         # Design system executivo minimalista
    └── js/
        └── app.js            # Lógica cliente, cálculos, exportação e expurgo
```

---

## 🚀 Como Executar Localmente

### Opção 1: Com o Deno instalado

1. Configure as variáveis de ambiente:
   ```bash
   cp .env.example .env
   ```
   *(Edite o `.env` com a sua string do MongoDB Atlas caso já possua)*

2. Inicie o servidor:
   ```bash
   deno task start
   # ou com recarregamento automático:
   deno task dev
   ```

3. Acesse no navegador: `http://localhost:8000`

---

### Opção 2: Com Docker

1. Construa a imagem:
   ```bash
   docker build -t gestao-frota .
   ```

2. Execute o container:
   ```bash
   docker run -p 8000:8000 \
     -e MONGODB_URI="sua_string_mongodb_atlas" \
     -e JWT_SECRET="sua_chave_secreta" \
     gestao-frota
   ```

3. Acesse no navegador: `http://localhost:8000`

---

## 🌐 Configuração do MongoDB Atlas

1. Crie uma conta gratuita em [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Crie um Cluster gratuito (M0 Sandbox).
3. Em **Database Access**, crie um usuário e senha (ex: `frota_user` / `senha123`).
4. Em **Network Access**, adicione o IP `0.0.0.0/0` (permitir conexões do Render e da nuvem).
5. Clique em **Connect** > **Drivers** e copie a string de conexão no formato:
   ```text
   mongodb+srv://frota_user:senha123@cluster0.xxxx.mongodb.net/?retryWrites=true&w=majority
   ```
6. Cole essa string na variável de ambiente `MONGODB_URI`.

> 💡 **Nota:** Se a variável `MONGODB_URI` não for informada ou estiver com os dados de exemplo, o sistema inicia automaticamente no modo **In-Memory com dados de demonstração**, permitindo testar toda a interface de imediato!

---

## ☁️ Deploy Passo a Passo no Render

### Método Automático (Blueprint `render.yaml`)
1. Suba o código para o seu repositório no **GitHub** ou **GitLab**.
2. No painel do [Render](https://dashboard.render.com), clique em **New +** > **Blueprint**.
3. Selecione o repositório. O Render lerá o arquivo `render.yaml` e configurará o serviço.
4. Preencha o valor da variável de ambiente `MONGODB_URI` com a sua string de conexão.
5. Clique em **Apply**. O deploy iniciará automaticamente!

### Método Manual (Web Service)
1. No painel do Render, clique em **New +** > **Web Service**.
2. Conecte o repositório.
3. Configure:
   - **Language**: `Docker`
   - **Branch**: `main`
   - **Region**: Escolha a mais próxima (ex: Ohio / Oregon)
   - **Plan**: Free
4. Na seção **Environment Variables**, adicione:
   - `PORT`: `8000`
   - `MONGODB_URI`: `mongodb+srv://...`
   - `JWT_SECRET`: `gerar_chave_aleatoria_longa`
   - `INITIAL_ADMIN_EMAIL`: `admin@frota.com`
   - `INITIAL_ADMIN_PASSWORD`: `sua_senha_segura`
5. Clique em **Deploy Web Service**.

---

## 🔑 Acessos de Demonstração / Padrão

Quando o sistema inicia pela primeira vez, os seguintes usuários são criados automaticamente:

| Perfil | E-mail | Senha | Permissões |
| :--- | :--- | :--- | :--- |
| **Administrador** | `admin@frota.com` | `admin123` | Lançar, relatórios, cadastros de veículos/motoristas, exportar CSV/JSON e expurgo |
| **Motorista** | `carlos@frota.com` | `motorista123` | Lançamento rápido de serviço e histórico pessoal |

*(A tela de login possui botões de atalho rápido para preenchimento imediato desses acessos para testes).*
