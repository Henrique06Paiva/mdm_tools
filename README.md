# MDM Hub Tools — Documentação Técnica

> **Versão:** 2.0.0 | **Stack:** React 19 + TypeScript 6 (`strict`) + Vite 8 (Rolldown) + Tailwind CSS v4 + Vitest 4

---

## 1. Visão Geral

**MDM Hub Tools** é uma plataforma web corporativa desenvolvida pela **Amazonas Inovare Tecnologia** para operações de gerenciamento em massa, diagnósticos avançados, auditoria operacional e gestão padronizada de chamados e bugs para ambientes MDM (*Mobile Device Management*).

A aplicação integra os microsserviços do MDM Gateway (`api.gateway.mdm-hub.com`) ao backend Supabase (banco relacional + Storage), garantindo execução controlada em lote com cancelamento imediato (`AbortController`), trilha de auditoria imutável e isolamento por escopo de corporação.

### Principais Módulos

| Módulo | Rota | Propósito |
|---|---|---|
| **Central Operacional (Home)** | `#/home` | Busca rápida de ferramentas, atalhos `Alt+1..4` e healthcheck do Gateway. |
| **Inspecionar Versões (Checker)** | `#/checker` | Auditoria em lote de versões de apps, energia e telemetria com concorrência controlada. |
| **Busca de APKs (ApkFinder)** | `#/apk` | Localização ágil de instaladores cadastrados por corporação com exportação Excel. |
| **Deleção em Massa (Deleter)** | `#/deleter` | Inativação e remoção controlada de terminais sem vínculo de grupo via planilha. |
| **Force Data em Massa (Forcer)** | `#/forcer` | Envio de comandos em lote para forçar sincronização imediata dos dispositivos. |
| **Exportador de Terminais (Fetcher)** | `#/fetcher` | Extração paginada de terminais (com enriquecimento opcional de IMEI) para `.xlsx`. |
| **Clonar Usuário (Cloner)** | `#/cloner` | Recriação assistida de contas ACL com validação prévia, backup JSON e auditoria. |
| **Histórico & Auditoria** | `#/history` | Consulta multi-tenant de relatórios persistidos e logs de ações críticas. |
| **Gestão de Chamados (Incidents)** | `#/incidents` / `#/incidents_list` | Registro padronizado (Root), upload de evidências no Storage e feed estilo Jira. |
| **Bugs Conhecidos (Bugs Hub)** | `#/bugs_hub` / `#/bugs_list` | Catálogo de causas-raiz (Root), soluções de contorno e deduplicação de chamados. |

---

## 2. Arquitetura e Segurança

```
mdm_tools/
├── .github/workflows/ci.yml      — Pipeline CI (Lint + Vitest + Strict Build)
├── supabase_schema.sql           — DDL completo (Tabelas, Índices, RLS append-only e Storage Buckets)
├── src/
│   ├── main.tsx                  — Ponto de entrada React 19
│   ├── App.tsx                   — Shell principal, lazy-loading por rota (#/aba), sidebar e mobile Portal
│   ├── api.ts                    — Cliente HTTP com validação de exp JWT, fail-closed ACL, AbortSignal e retry seletivo (5xx/429)
│   ├── supabase.ts               — Inicialização segura do cliente Supabase
│   ├── index.css                 — Design system Azul Cobalto (Tailwind v4 + WCAG 2.2 Reduced Motion)
│   ├── components/
│   │   ├── Login.tsx             — Login corporativo e modal acessível de renovação de sessão
│   │   ├── FeedbackModal.tsx     — Canal de feedback persistido no Supabase / Webhook configurável
│   │   ├── ReleaseNotesButton.tsx— Modal flutuante de novidades da versão
│   │   ├── SystemTour.tsx        — Tour guiado interativo
│   │   ├── shared/               — Componentes compartilhados (LogPanel, LocalPaginationBar)
│   │   └── ui/                   — Primitivos UI (Button, Card, Input, Badge, Table, Toaster)
│   ├── hooks/
│   │   └── useOperationLogs.ts   — Hook unificado de logs operacionais com limite de memória
│   ├── utils/
│   │   ├── audit.ts              — Registro de auditoria com truncamento preventivo de payloads
│   │   ├── batchTracker.ts       — Monitor global de lotes ativos (proteção contra saída/reload acidental)
│   │   ├── bugsService.ts        — CRUD de bugs conhecidos com retry automático contra colisão de código
│   │   ├── equipment.ts          — Normalização tipada de equipamentos, grupos, seriais e telemetria
│   │   ├── evidences.ts          — Upload validado de evidências para o bucket Supabase Storage
│   │   ├── incidentsService.ts   — CRUD de chamados, datas flexíveis e proteção contra lost updates em comentários
│   │   ├── reports.ts            — Persistência de relatórios Excel no Supabase Storage
│   │   └── xlsx.ts               — Importação dinâmica (code-split) e segura de planilhas Excel/CSV
│   └── tools/                    — Módulos de negócio carregados sob demanda (React.lazy)
└── vite.config.ts                — Code splitting otimizado via Rolldown (Vite 8)
```

---

## 3. Scripts Disponíveis

```bash
# Ambiente de desenvolvimento com HMR
npm run dev

# Verificação estática de código (ESLint 10)
npm run lint

# Execução da suíte de testes automatizados (Vitest + Testing Library)
npm test

# Build de produção (TypeScript strict + Vite 8 Rolldown code-splitting)
npm run build
```

---

## 4. Variáveis de Ambiente

Copie `.env.example` para `.env` na raiz do projeto:

```env
VITE_API_BASE_URL=https://api.gateway.mdm-hub.com
VITE_API_TENANT=portal
VITE_SUPABASE_URL=https://seu-projeto.supabase.co
VITE_SUPABASE_ANON_KEY=sua-publishable-key-aqui
VITE_FEEDBACK_ENDPOINT=
```

---

_Documentação técnica atualizada — v2.0.0 — Amazonas Inovare Tecnologia._
