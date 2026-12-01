# Assinatura Android e migração do FluentPath

## Chave da Beta 8

O APK oficial da Beta 8 saiu de `assembleDebug` em um runner hospedado do GitHub Actions. O workflow arquivava o APK e não provisionava uma chave, nem arquivava o keystore. A assinatura pública foi verificada no artefato aprovado.

| Dado | Valor |
|---|---|
| Pacote | `br.com.englishtrainer.beta` |
| Origem WebView | `https://appassets.androidplatform.net` |
| Caminho de inicialização | `/assets/index.html` |
| SHA-256 do certificado Beta 8 | `2b809dec464e27cde1382dc7c90a9fc32a50c567fc67afeac7334f6b53a17efd` |

O APK assinado contém o certificado público. A chave privada não pode ser derivada dele. Se houver um keystore arquivado fora deste repositório, execute `keytool -list -v -keystore /caminho/do/arquivo -alias ALIAS` localmente. A entrada deve ser `PrivateKeyEntry` e o certificado precisa coincidir com o SHA-256 acima. Compare também o certificado da instalação que será atualizada, pois APKs debug gerados em runners diferentes podem usar outras chaves. Com uma chave correspondente, teste a atualização por cima em Android antes de distribuir. Sem a chave anterior, use a transferência por backup. A rotação de assinatura com linhagem também exige a chave anterior.

## Provisionamento da assinatura permanente

Em uma máquina confiável, escolha o keystore correspondente à instalação antiga, se disponível. Caso contrário, crie uma chave que será mantida para toda a série de futuras atualizações. Este comando pede as senhas no terminal.

```sh
keytool -genkeypair -keystore fluentpath-release.p12 -storetype PKCS12 \
  -alias fluentpath -keyalg RSA -keysize 3072 -validity 10000
keytool -list -v -keystore fluentpath-release.p12 -alias fluentpath
```

Guarde uma cópia criptografada do arquivo e das credenciais fora do GitHub e do checkout. Em **Settings → Environments**, crie `android-signing`, limite a branch de execução à `main` e configure revisores, se o plano oferecer essa proteção. Cadastre os valores no próprio ambiente.

| Tipo | Nome | Valor |
|---|---|---|
| Secret | `FLUENTPATH_KEYSTORE_BASE64` | Keystore codificado em Base64, em uma linha |
| Secret | `FLUENTPATH_STORE_PASSWORD` | Senha do keystore |
| Secret | `FLUENTPATH_KEY_ALIAS` | Alias da chave |
| Secret | `FLUENTPATH_KEY_PASSWORD` | Senha da chave |
| Variable | `FLUENTPATH_SIGNER_SHA256` | SHA-256 do certificado da chave escolhida |

Para o arquivo Base64, a CLI autenticada do proprietário aceita entrada padrão. Execute fora do checkout que contém o código.

```sh
base64 < fluentpath-release.p12 | tr -d '\n' |
  gh secret set FLUENTPATH_KEYSTORE_BASE64 --env android-signing -R diljefferson-ai/English-Trainer-Global
```

Guarde o SHA-256 do certificado junto do backup do keystore. Em lançamentos futuros, reutilize a mesma chave e mantenha o SHA-256 fixo. Após a aprovação e integração do PR, execute **Sign FluentPath Android release** em `main`. O workflow grava o keystore apenas na pasta temporária do runner, verifica o certificado com `apksigner` e publica o APK no artefato da execução. O build de PR produz apenas um APK debug de revisão. Revise o APK assinado e seu SHA-256 antes de divulgar o download.

## Transferência para uma assinatura nova

O Android não instala a Beta 11 sobre o mesmo pacote quando a chave difere. Separe migração de dados e distribuição. Faça o primeiro ensaio com um aparelho de teste e dados representativos.

1. Na instalação anterior, abra o Caderno. Se ela consegue exportar, salve o JSON em Documentos ou transfira uma cópia para outro armazenamento sob controle do aluno. Mantenha a cópia fora do diretório privado do aplicativo.
2. A Beta 8 oficial não tinha seletor nativo. Se a exportação falhar e a instalação debug estiver disponível em **Chrome DevTools → chrome://inspect/#devices**, autorize a depuração USB no próprio aparelho e selecione a WebView do FluentPath. Confira que `location.origin` é `https://appassets.androidplatform.net`. No Console do inspetor, `copy(localStorage.getItem('etGlobalV3'))` copia somente o registro do progresso do FluentPath. Salve o texto sem alterações como `fluentpath-backup.json` fora do aparelho ou em Documentos. O arquivo pode conter caderno e produções do aluno. Mantenha-o privado e desligue a depuração USB depois.
3. Confira que a cópia é JSON v3, abre no importador em um perfil de teste separado e contém as lições ou anotações esperadas. Se a versão antiga não exportar e a WebView não aparecer no inspetor, preserve a instalação existente. O APK anterior declara `allowBackup=false` e não há recuperação de dados confirmada nesse cenário.
4. Só depois de verificar a cópia e obter o consentimento do aluno para substituir a instalação, remova o aplicativo antigo e instale o APK de distribuição assinado. No Caderno, toque em **Importar backup**, escolha o JSON no seletor Android e confira a confirmação e o progresso restaurado. Mantenha o arquivo anterior até verificar o novo aplicativo.
5. Registre as aprovações, o caderno e os rascunhos esperados antes e depois. Teste exportação e importação com o seletor real, cancelamento, arquivo malformado, falta de permissão do provedor e restauração da cópia anterior. Teste também uma atualização futura com a mesma chave sem desinstalar. O backup v3 preserva o progresso existente. Preferências separadas do navegador podem precisar ser ajustadas novamente em uma instalação limpa.

O seletor novo usa o Storage Access Framework e não exige permissão de armazenamento amplo. Ele depende de um Android System WebView que ofereça `WEB_MESSAGE_LISTENER`. Uma WebView incompatível exibe uma mensagem para atualização. A transferência e a atualização em aparelho continuam como critérios de aceitação para distribuição.
