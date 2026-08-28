# Personal AI

Evolução do WhatsApp AI para uma central pessoal inteligente. A experiência principal continua sendo o dashboard web; o WhatsApp funciona como integração independente e o aplicativo Android replica a central com recursos próprios do celular.

A direção planejada para as próximas fases está registrada em [`ROADMAP.md`](ROADMAP.md).

## O que já existe nesta fase

- Página Hoje com visão de tarefas, agenda, notas e automações.
- Assistente pessoal em linguagem natural para criar tarefas, notas e lembretes.
- Tarefas, agenda, notas, memória, automações e histórico de atividade persistidos em banco D1.
- Área de aprovações para futuras ações sensíveis.
- Estrutura de integrações separada para Assistente do WhatsApp e AI Private.
- Interface responsiva para uso no navegador do celular.
- Metadados de compartilhamento e identidade visual do Personal AI.

## Central administrativa

O Personal AI é o único dashboard administrativo. O menu reúne Dashboard, WhatsApp, Conversas, IA, Memória, Automações, Relatórios, Logs, Usuários e Configurações. Não há Campanhas, CRM ou disparos em massa.

O serviço local do WhatsApp funciona como uma ponte protegida: mantém sessões e API Keys no computador e entrega ao dashboard apenas status, métricas, histórico autorizado e comandos administrativos. Inicie-o com `npm run bridge:start` no diretório que possui as sessões ativas do WhatsApp.

Para o site hospedado alcançar essa ponte, configure no ambiente privado da hospedagem `WHATSAPP_BRIDGE_URL` e `WHATSAPP_BRIDGE_TOKEN`, ou use o binding privado `CUSTOMER_HTTP_WHATSAPP_BRIDGE`. O token deve ser o mesmo `DASHBOARD_TOKEN` do serviço local e nunca deve ser colocado no frontend.

## Arquitetura

O `dashboard/` é o núcleo web do Personal AI. O código Node.js na raiz preserva a integração existente com o WhatsApp e suas duas sessões independentes. O aplicativo nativo em `mobile/` consome uma API privada desse mesmo núcleo, sem transformar o WhatsApp na interface principal.

## Aplicativo Android

O projeto Android está em `mobile/`. Ele mantém o visual escuro do dashboard e oferece Dashboard, Assistente, WhatsApp, Conversas, IA, Memória, Automações, Logs e Configurações. Também inclui conversa por voz contínua, alarmes nativos, notificações, execução em segundo plano e conexão preparada para Tailscale.

O aparelho é autorizado por um código temporário criado no dashboard. O token fica criptografado pelo sistema do Android; chaves de IA e segredos do WhatsApp não são enviados ao aplicativo.

## Requisitos

- Node.js 20 ou mais recente
- Duas contas do WhatsApp: uma para o assistente e outra para o número pessoal
- Pelo menos uma chave: Gemini, Groq ou OpenRouter

## Instalação

```bash
npm install
copy .env.example .env
npm start
```

Preencha o `.env` antes de iniciar. A conta salva em `data/auth/` funciona como o número do assistente e atende grupos. Na primeira execução da nova arquitetura, escaneie também o QR Code identificado como "Número pessoal"; essa sessão fica em `data/auth-personal/` e atende somente conversas privadas. Nenhuma sessão deve ser enviada ao Git.

## Configuração

| Variável | Finalidade |
| --- | --- |
| `GEMINI_API_KEY` | Habilita Gemini |
| `GROQ_API_KEY` | Habilita Groq |
| `OPENROUTER_API_KEY` | Habilita OpenRouter |
| `BOT_MENTION_ID` | ID LID usado para identificar a menção ao bot |
| `BOT_OWNER_ID` | ID LID autorizado a executar diagnósticos |
| `ALLOWED_GROUP_IDS` | IDs dos grupos permitidos, separados por vírgula |
| `MEMORY_ENABLED` | `true` ou `false` para coleta de memória |
| `AI_TIMEOUT_MS` | Tempo máximo de cada tentativa de IA |
| `RATE_LIMIT_MS` | Intervalo mínimo entre respostas por pessoa |
| `PRIVATE_MODE` | `off`, `owner` ou `all` para conversas privadas |
| `PRIVATE_OWNER_WAIT_MS` | Espera antes de a AI Pessoal oferecer ajuda; padrão de 60000 ms |
| `PRIVATE_MEMORY_ENABLED` | `true` para guardar fatos no privado; padrão seguro é `false` |

Provedores sem chave são ignorados. O bot inicia desde que a configuração do WhatsApp seja válida; se nenhuma IA estiver configurada, os comandos locais continuam disponíveis e as respostas por IA exibem erro controlado.

## Comandos

Mencione o bot junto com o comando. `comandos`, `listar comandos` ou `ajuda` mostra o catálogo atualizado.

Comandos públicos incluem consulta da própria memória. Exclusão de memória, diagnósticos de IA, fallback, modelos e memória geral são restritos ao proprietário.

O proprietário também pode usar `usar gemini`, `usar groq`, `usar openrouter` ou `usar ia automática`. A escolha é persistida por conversa, continua após reinícios, prioriza o provedor selecionado e mantém os demais como fallback.

Grupos podem ser administrados com `listar grupos autorizados`, `autorizar grupo <id>` e `remover este grupo`. Alterações são persistidas em `data/settings.json`, que fica fora do Git.

Na conta pessoal, todos os contatos não bloqueados podem receber atendimento. O bot espera um minuto para o Joseph responder; se ele não responder, oferece ajuda ao contato e só interpreta a mensagem após receber uma confirmação. O proprietário ainda pode usar `listar contatos privados`, `autorizar contato <id>`, `bloquear contato <id>` e `remover contato <id>`.

Em grupos, o bot responde citando a mensagem recebida. Quando a mensagem recebida já cita outra mensagem, o texto citado é incluído no contexto da IA. Conversas privadas seguem `PRIVATE_MODE`; o padrão atual é `all`, mantendo contatos bloqueados sem atendimento. A memória persistente privada é controlada separadamente por `PRIVATE_MEMORY_ENABLED` e começa desativada.

## Privacidade

Quando `MEMORY_ENABLED=true`, mensagens nos grupos autorizados podem ser analisadas para memória mesmo sem menção direta ao bot. Cada participante pode usar `minha memória`; a exclusão de memória é restrita ao proprietário. Desative a coleta com `MEMORY_ENABLED=false` quando não houver consentimento do grupo.

Os arquivos `data/memory.json`, `src/data/memory.json` e as pastas de autenticação são ignorados pelo Git.

## Desenvolvimento

```bash
npm test
npm run check
```

Os testes cobrem catálogo de comandos, configuração, filtros de memória e fallback. Chamadas reais às APIs ficam fora dos testes automatizados.

## Operação

O processo trata `SIGINT` e `SIGTERM`, limita respostas repetidas, ignora mensagens duplicadas, rejeita mensagens anteriores à inicialização e aplica timeout às IAs. Em produção, execute com um gerenciador de processos que reinicie o bot após falhas.

Para controlar somente este bot em segundo plano:

```bash
npm run bot:start
npm run bot:status
npm run bot:stop
```

O identificador do processo e o log ficam em `.runtime/`, uma pasta local que não é versionada.

O dashboard local é iniciado em segundo plano pelo atalho **Iniciar WhatsApp AI** e abre em `http://localhost:3100`. A página **Conexões** atualiza automaticamente a cada cinco segundos, mostra os QR Codes, o estado da conexão, a última queda, os códigos de erro com seus significados e o histórico. Os submenus **Assistente do Joseph** e **AI Privado** permitem ligar, desligar ou encerrar somente a sessão escolhida para conectar outro número.

## Segurança da sessão

Se arquivos de `data/auth/` ou `src/data/auth/` forem expostos, desconecte o dispositivo vinculado nas configurações do WhatsApp, remova a pasta local de autenticação e vincule novamente por QR Code. Apenas apagar os arquivos do commit atual não os remove de commits antigos; o histórico também precisa ser limpo.
