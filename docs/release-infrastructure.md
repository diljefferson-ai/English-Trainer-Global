# Infraestrutura de lançamento do FluentPath

A PWA funciona em hospedagem estática. `release.json` define a versão exibida e o `versionCode` Android. Ao alterar comportamento ou recursos, atualize a versão e incremente o código Android. Rode `node scripts/release-assets.mjs` e inclua o HTML e o catálogo de cache gerados no commit. O workflow confere esses arquivos, a evolução da versão e os testes de regressão em pushes e pull requests que alteram os arquivos do produto.

O Service Worker valida SHA-256 antes de usar recursos armazenados ou baixados. A instalação só assume o controle após validar o conjunto completo. A versão anterior pode continuar em uso durante uma implantação incompleta. Os hashes verificam os bytes em relação ao catálogo servido pelo site. O catálogo e o worker dependem da origem HTTPS da publicação.

## Áudio Android

`android/approved-audio.json` fixa o arquivo original do [APK Beta 8](https://github.com/diljefferson-ai/English-Trainer-Global/actions/runs/46684413858) e o SHA-256 informado pelo GitHub Actions. A preparação confere o ZIP, exige todos os MP3 da distribuição aprovada, extrai somente os recursos esperados e incorpora seus bytes ao novo APK. A compilação dispensa síntese de voz e transfere a mídia de uma publicação existente.

Para preservar o arquivo após a expiração do artefato, arquive uma cópia do ZIP original com o mesmo SHA-256. O workflow aceita essa cópia em `android/approved-audio.zip`. Caso o arquivo esteja indisponível ou não corresponda ao SHA-256 registrado, a etapa de empacotamento interrompe a compilação. Uma cópia recompactada produz outro SHA-256. Os 169 MP3 web versionados permanecem disponíveis para diagnóstico local por uma opção explícita.

```sh
node scripts/release-assets.mjs --check
node --test tests/*.test.mjs
node scripts/prepare-android.mjs --approved-artifact /caminho/FluentPath-5.0.0-beta8.zip
cd android
gradle :app:assembleDebug --no-daemon
```

Use Node.js 22 ou superior, Chromium/Chrome, `zip`, `unzip`, JDK 17, Gradle 8.9 e Android SDK 35 com Build Tools 34.0.0. O teste de atualização extrai a revisão histórica `a67db0b`, que deve estar disponível no Git local. `CHROMIUM_BIN` permite apontar para o navegador instalado. Para um build local de diagnóstico, use `node scripts/prepare-android.mjs --diagnostic-audio` na etapa de preparação. Esse perfil usa a mídia web e serve para testar o empacotamento.

## Assinatura e atualização

O identificador permanece `br.com.englishtrainer.beta`, e o código da Beta 10 é 50010. Uma atualização instalada também depende de assinatura compatível com a versão anterior. `assembleDebug` usa a chave de depuração da máquina ou do runner. Um runner novo pode gerar uma chave diferente. A CI verifica as assinaturas e compara o SHA-256 dos certificados do APK gerado e da Beta 8 aprovada. O resultado está no resumo da execução. Na Beta 9, o APK debug da CI teve certificado diferente do APK aprovado. Antes de distribuir, confirme também o certificado da versão já instalada. Para continuidade de instalação, use a chave existente em armazenamento protegido. Se a chave anterior estiver indisponível, trate backup e restauração como parte da migração e valide o processo em aparelho.

A mudança mantém a origem local do WebView, o identificador Android e as chaves de progresso da PWA. O teste de atualização da PWA verifica os valores de armazenamento da Beta 8 byte a byte. A instalação sobre o APK oficial anterior e a continuidade da chave precisam de validação em Android.

A estratégia do endereço web está em [Mudança de endereço do FluentPath](pages-migration.md). O workflow usa o identificador do repositório para localizar a origem do artefato após uma futura mudança de nome.
