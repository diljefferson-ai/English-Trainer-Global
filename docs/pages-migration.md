# Mudança de endereço do FluentPath

- Atual [https://diljefferson-ai.github.io/English-Trainer-Global/](https://diljefferson-ai.github.io/English-Trainer-Global/).
- Destino planejado [https://diljefferson-ai.github.io/FluentPath/](https://diljefferson-ai.github.io/FluentPath/).

Os dois caminhos usam a mesma origem HTTPS. No mesmo navegador e perfil, os dados de `localStorage` ficam disponíveis nas duas rotas. As chaves de progresso, preferências e recuperação permanecem as mesmas. Cada caminho tem seu próprio escopo de Service Worker e cache de arquivos. Instalações isoladas pelo sistema, perfis diferentes e o APK exigem transferência por backup quando o armazenamento não é compartilhado.

## Publicação e validação

1. Preserve o site antigo como PWA funcional durante a transição. Exporte um backup local para conferir a recuperação. Mantenha o acervo Android versionado em `android/approved-media.zip` e seu catálogo com o código-fonte.
2. Após aprovação da publicação, disponibilize os arquivos estáticos do commit revisado no novo caminho. Uma opção é publicar `/FluentPath/` no Pages da conta, mantendo o projeto atual no endereço antigo. Confira HTTPS, manifesto, ícones, recarga offline e URL base com barra final. A origem é parte do contrato de compatibilidade.
3. Disponibilize a mesma versão no endereço antigo. A PWA antiga mostra **Abrir o FluentPath no novo endereço** quando o destino responde na mesma origem com os metadados da mesma versão. A passagem é voluntária. Se o destino estiver indisponível, servir outra versão ou redirecionar, o endereço antigo continua sendo a entrada do aluno.
4. Em um perfil com dados existentes, abra pela rota antiga, siga o link e confira progresso, caderno, rascunhos, preferências e offline pela rota nova. Teste também uma instalação PWA real. Em um perfil isolado, transfira o JSON pelo Caderno. Usuários podem manter o atalho antigo durante a transição.
5. Mantenha ambos os endereços disponíveis enquanto houver alunos no caminho antigo. Se for preciso reverter, mantenha ou restaure a publicação estática antiga e retire temporariamente o destino. A migração não exige limpar dados do site. Só decida sobre renomear o repositório depois de assegurar a manutenção do endereço antigo e confirmar a estratégia no ambiente publicável.

O teste automatizado usa duas rotas no mesmo servidor local e simula destino ausente, incompatível, com redirecionamento e disponível. Ele confirma a troca de caminho com o armazenamento preservado byte a byte e caches independentes. A mudança de endereço em produção precisa ser validada após a aprovação de publicação.

## Preparar o pacote de publicação

A partir da raiz do checkout, execute a verificação e extraia somente os arquivos estáticos de um commit aprovado. Isso mantém APKs, artefatos Android e ferramentas fora dos arquivos servidos.

```sh
node scripts/release-assets.mjs --check
release_sha="$(git rev-parse HEAD)"
pages_dir="$(mktemp -d)"
git archive "$release_sha" -- index.html manifest.json style.css app.js course.js \
  lexicon.js language.js sw.js precache-manifest.js fluentpath-logo.svg \
  icon-192.png icon-512.png '*.mp3' | tar -x -C "$pages_dir"
```

Na publicação autorizada, use esse mesmo pacote nos dois caminhos. Publique e teste primeiro em `/FluentPath/`, na mesma origem HTTPS. Em **Settings → Pages**, confira a fonte e o resultado da implantação do site responsável pelo novo caminho. Pode ser uma pasta do site da conta ou um repositório distinto usado só para entrega dos arquivos estáticos. Preserve a fonte de publicação do projeto anterior e sua implantação até completar a transição. A alteração de nome do repositório é uma ação separada.

Com a publicação nova estável, implante o mesmo commit no caminho anterior. Teste as duas URLs, o arquivo de manifesto, o escopo do worker, a recarga offline e a troca de caminho pelo link. Confirme que a interface mostra a mesma versão do APK assinado. Registre os links, o SHA de cada publicação, a versão, o resultado da compilação e o resultado do ensaio de migração. Se houver falha, mantenha a versão funcional no endereço legado e retire o destino até ajustar a implantação; a próxima recarga do legado volta a ocultar o link quando o destino estiver indisponível.
