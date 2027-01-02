# Astra Android

Aplicativo Expo para acessar o painel local da Astra pela rede privada.

## Conectar

1. Inicie a Astra no computador.
2. Em **Configurações → Aplicativo Android**, ative a conexão local.
3. No celular, escaneie o QR Code e informe o código temporário de pareamento.

O computador precisa permanecer ligado e acessível. As chaves de IA ficam no computador. O aplicativo usa o armazenamento seguro do Android para o pareamento.

## Desenvolvimento

```powershell
npm ci
npx tsc --noEmit
npm run lint
npm run verify:update
npx expo start
```

A interface vem de `dashboard/mobile-web`. Depois de alterar o painel, execute `npm --prefix dashboard run build:mobile-web` na raiz e inclua o arquivo gerado em `src/generated/desktop.json` no commit.

## APK e atualizações

O perfil `preview` em `eas.json` gera um APK instalável. O fluxo **Astra Android** no GitHub Actions oferece `test-update`, `publish-update` e `build-apk`.

O botão **Atualizar** no app verifica e baixa atualizações compatíveis pelo Expo EAS. Mudanças nativas exigem novo APK. O canal `preview` usa a política de fingerprint para separar versões nativas.

Neste repositório, `ASTRA_AUTO_UPDATE=true` habilita a publicação no canal `preview` após alterações no app entrarem na branch `main` e passarem pelas verificações. O fluxo usa `EXPO_PROJECT_ID` e o segredo `EXPO_TOKEN`. A geração de APK também exige credenciais de assinatura no Expo.
