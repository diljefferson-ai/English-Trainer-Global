# Infraestrutura de lançamento do FluentPath

A PWA funciona em hospedagem estática. `release.json` define a versão, o `versionCode` e endereços web. Ao alterar comportamento ou recursos, atualize a versão e incremente o código Android. Rode `node scripts/release-assets.mjs` e inclua HTML e catálogo de cache no commit.

O Service Worker verifica o SHA-256 antes de usar recursos armazenados ou baixados. A instalação só assume o controle após validar o conjunto completo. Os hashes verificam os bytes em relação ao catálogo do site. O catálogo e o worker dependem da mesma origem HTTPS.

## Áudio Android

O repositório contém os 234 MP3 da [Beta 8 oficial](https://github.com/diljefferson-ai/English-Trainer-Global/actions/runs/46684413858) em `android/approved-media.zip`. O catálogo `android/approved-media.json` registra a origem, o certificado da Beta 8 e o SHA-256 de cada MP3. A importação única verificou o ZIP de origem e extraiu os bytes sem transcodificação. A preparação agora usa apenas o acervo versionado, confere a lista e o SHA-256 de cada entrada e exige todos os MP3, inclusive os 65 exemplos complementares. Os 169 MP3 versionados da PWA foram preservados.

```sh
node scripts/release-assets.mjs --check
node --test tests/*.test.mjs
node scripts/prepare-android.mjs
gradle -p android :app:assembleDebug --no-daemon
```

Use Node.js 22 ou superior, Chromium/Chrome, `zip`, `unzip`, JDK 17, Gradle 8.9 e Android SDK 35 com Build Tools 34.0.0. O teste de atualização utiliza a revisão histórica `a67db0b`. `CHROMIUM_BIN` permite selecionar o navegador instalado.

## Assinatura e publicação

O APK de revisão mantém o identificador `br.com.englishtrainer.beta`. A Beta 11 usa a versão `5.0.0-beta.11` e o código `50011`. A compilação de distribuição requer a chave persistente configurada em GitHub Actions Secrets e verifica o certificado antes de disponibilizar o APK. Veja [Assinatura Android e migração](android-signing-and-migration.md) e [Mudança de endereço do FluentPath](pages-migration.md).
