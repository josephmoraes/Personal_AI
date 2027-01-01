# Astra Android

Aplicativo React Native com Expo para acessar a Astra do computador pela rede local.

A central móvel usa os componentes da interface desktop, com menu adaptado e transições animadas. As requisições passam pelo pareamento cifrado. As opções técnicas seguem a visibilidade configurada no desktop.

## Atualizar a interface compartilhada

Depois de alterar telas do desktop, execute `node mobile-web/build.mjs` na pasta `dashboard`. O comando regenera `apps/android/src/generated/desktop.json`. Inclua esse arquivo na mesma alteração para que o app e as atualizações recebam a nova interface.

## Abrir a prévia

1. Instale o Expo Go no Android pela Google Play.
2. Abra a Astra no computador e entre em **Configurações → Aplicativo Android**.
3. Ative a conexão local, selecione o endereço da rede Wi-Fi e inicie a prévia Android.
4. Abra o primeiro QR Code no Expo Go.
5. No app Astra, escaneie o segundo QR Code e informe o código de pareamento gerado no computador.

O celular e o computador precisam estar na mesma rede. O firewall do Windows pode pedir autorização para acesso em redes privadas. Desative a conexão e a prévia quando terminar. O código de pareamento expira em 10 minutos.

O transporte usa caixas autenticadas de TweetNaCl com a chave pública obtida pelo QR do computador. O token é guardado no armazenamento seguro do Android. O serviço local só inicia quando você o ativa e não publica a Astra na internet. Use uma rede confiável.

## Desenvolvimento

Na pasta `apps/android`, execute `npm ci` e `npx expo start`. Para verificar os tipos e exportar o JavaScript Android, execute `npx tsc --noEmit` e `npx expo export --platform android`.

## APK independente

O Expo Go é uma prévia. Para gerar um APK de instalação independente, o projeto inclui o perfil `preview` em `eas.json`. O serviço Expo Build exige uma conta Expo e credenciais de assinatura Android. Esse processo envia o código do app ao serviço e deve ser iniciado pelo proprietário quando desejar. Também é possível configurar o Android SDK local e gerar um build nativo.

Com uma conta Expo e autorização para enviar o código, na pasta `apps/android` execute `npx eas-cli@latest login` e `npx eas-cli@latest build --platform android --profile preview`.

O APK abre sem Expo Go. A conexão com os dados e serviços continua exigindo a Astra do computador ligada e acessível pela rede local.

## GitHub Actions e atualizações

O fluxo `.github/workflows/astra-android.yml` verifica o app em pushes e pull requests. Em **Actions → Astra Android → Run workflow**, escolha `test-update` para validar a configuração e gerar um pacote Android de teste sem conta Expo. O artefato `astra-android-update-test` contém o pacote exportado e não é um APK. As opções `build-apk` e `publish-update` usam o serviço Expo.

Para reproduzir a validação localmente, execute `npm run verify:update` e `npx expo export --platform android --output-dir dist-ci` na pasta `apps/android`.

Configure a variável de repositório `EXPO_PROJECT_ID` com o UUID do projeto Expo e o segredo `EXPO_TOKEN` com um token da conta Expo. O projeto precisa estar vinculado ao Expo e possuir credenciais de assinatura Android configuradas antes do build não interativo. Para desenvolvimento local, o UUID também pode ser gravado em `expo-project.json`.

Para publicar automaticamente no canal `preview` após pushes na branch `main` que alterem o app, defina a variável `ASTRA_AUTO_UPDATE` como `true`. Ela fica desligada por padrão.

O canal `preview` entrega alterações compatíveis de JavaScript e recursos. Mudanças nativas exigem um novo APK. A política `fingerprint` separa atualizações por compatibilidade nativa. A publicação envia o código do app ao serviço Expo e exige execução manual ou a ativação explícita de `ASTRA_AUTO_UPDATE`.

O app se conecta ao computador para acessar dados e executar ações. Alarmes criados pelo app são executados pela Astra no computador. Notificações push em segundo plano ainda não estão implementadas.
