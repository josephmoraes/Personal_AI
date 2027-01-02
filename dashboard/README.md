# Painel da Astra

O painel usa React, Vinext, APIs locais e D1 via Wrangler. Os plugins locais conectam os provedores de IA e o aplicativo Android ao computador.

## Executar

```powershell
npm ci
npm run db:local:migrate
npm run dev
```

Abra `http://localhost:3100`. Na raiz do projeto, **Abrir Astra.vbs** automatiza a inicialização no Windows.

## Verificar

```powershell
npm test
npm run lint
npm run build
npm run build:mobile-web
```

O último comando atualiza a interface embutida em `apps/android/src/generated/desktop.json`. O banco local e os arquivos de ambiente ficam fora do Git.
