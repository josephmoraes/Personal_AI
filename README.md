# Astra

Central pessoal para Windows e Android. A Astra reúne um painel local, um assistente por texto e voz e ferramentas para organizar a rotina.

## Recursos

- Hoje, tarefas, agenda, notas, alarmes e lembretes.
- Finanças pessoais, perfil, bem-estar e treino.
- Assistente com provedores Gemini, Groq e OpenRouter, seleção de prioridade e ativação individual.
- Transcrição por voz com Groq ou Gemini, conforme a configuração disponível.
- Aplicativo Android com a interface compartilhada e pareamento cifrado com o computador.
- Atualizações Android pelo Expo EAS e GitHub Actions.

## Estrutura

| Caminho | Finalidade |
| --- | --- |
| `dashboard/` | Interface web, APIs locais, banco D1 local e interface compartilhada com o Android |
| `apps/android/` | Aplicativo Expo e configuração de builds e atualizações |
| `src/ai/` | Provedores, transcrição e respostas do assistente |
| `src/reminders/` | Lembretes independentes no Windows |
| `scripts/` | Inicialização, serviço local e ferramentas de manutenção |
| `.github/workflows/` | Verificações e publicação Android |

## Instalar no Windows

Instale Node.js 22.13 ou superior. Na raiz do projeto, execute no PowerShell:

```powershell
git clone https://github.com/josephmoraes/Astra.git
cd Astra
npm ci
npm --prefix dashboard ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Configure as chaves em **Configurações → Provedores de IA** ou abra **Configurar chaves de IA.vbs**. O arquivo `.env` é privado e não deve ser enviado ao GitHub.

Abra **Abrir Astra.vbs** para iniciar a janela do painel com o terminal oculto. Também é possível executar `npm start`. O painel usa a porta local 3100 e prepara o banco local na inicialização.

Para consultar ou encerrar o painel, use `npm run dashboard:status` e `npm run dashboard:stop`.

Para criar ou atualizar o atalho da área de trabalho, execute `npm run shortcut:windows`. A marca vetorial está em `assets/astra-mark.svg`. Após editá-la, use `npm run icons:build` para regenerar os ícones do Windows, Android e painel.

## Android

Com a Astra aberta no computador, entre em **Configurações → Aplicativo Android** e ative a conexão. Para usar redes diferentes, conecte o PC e o celular à mesma rede privada do Tailscale, selecione o IP Tailscale do PC no painel e faça o pareamento pelo QR Code e pelo código temporário.

O aplicativo instalado funciona sem Expo Go. Ele mantém no celular a última cópia do painel, tarefas, notas, finanças, perfil e bem-estar. Tarefas e notas podem ser criadas e editadas offline. Com o app aberto, ele envia as alterações pendentes e traz os dados do PC automaticamente assim que a conexão voltar. Se o mesmo item mudar nos dois aparelhos, o app oferece a escolha da versão. O assistente e as demais edições precisam da conexão com o PC.

Para iniciar o painel em segundo plano ao entrar no Windows, execute `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/install-astra-shortcut.ps1 -Startup`. Se a conexão Android estiver ativa, ela volta junto com o painel.

## Desenvolvimento

```powershell
npm run check:all
npm --prefix dashboard run build
npm run build:mobile-web
npm --prefix apps/android ci
npm --prefix apps/android run verify:update
```

Depois de alterar a interface compartilhada, regenere `apps/android/src/generated/desktop.json` com `npm run build:mobile-web` e inclua o arquivo no commit.

O modo independente de lembretes está disponível com `npm run reminders` em `http://127.0.0.1:3102`. Ele usa um banco SQLite separado e precisa continuar em execução para entregar avisos.

## Publicação Android

Em **Actions → Astra Android → Run workflow**, escolha `test-update`, `publish-update` ou `build-apk`. A publicação exige a variável `EXPO_PROJECT_ID` e o segredo `EXPO_TOKEN` no GitHub. O build exige credenciais de assinatura configuradas no Expo.

Atualizações compatíveis de JavaScript e recursos chegam pelo canal `preview`. Mudanças nativas exigem um novo APK. A publicação automática em pushes fica desativada, salvo se `ASTRA_AUTO_UPDATE` estiver definido como `true`.

## Privacidade

Não versione `.env`, bancos locais, dados pessoais, tokens, backups ou APKs. O pareamento protege as mensagens entre o app e o computador. Ao usar IA, o texto ou áudio enviado é processado pelo provedor escolhido e está sujeito aos limites e às condições dele.
