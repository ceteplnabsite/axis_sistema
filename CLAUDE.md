# Áxis CETEP — instruções para o Claude

- Responder sempre em português (pt-BR).
- Repositório PÚBLICO: nada de dados pessoais (nomes de alunos, notas, credenciais) em arquivos versionados; isso fica em `dados/` (ignorado pelo git).

## Rotina: avisar o Áxis geral sobre funcionalidades novas

O Áxis geral (produto para várias escolas, outro repositório) acompanha o que é feito aqui pelo arquivo
`docs/novidades-para-axis-geral.md`.

Sempre que uma funcionalidade ou regra de negócio nova ficar pronta (ou antes de "subir" para produção):
1. Adicionar uma entrada **no topo** de `docs/novidades-para-axis-geral.md`, seguindo o modelo do próprio arquivo
   (data, situação, regra da escola, o que faz, código, banco, "Para o Áxis geral").
2. Se a funcionalidade já tinha entrada, atualizar a **Situação** (ex.: "em teste (só dev)" → "publicado (main abc1234)").
3. Versionar o arquivo junto com o código (commit no `dev`; vai para `main` quando subir).
4. Correções pequenas e ajustes visuais não precisam de entrada.
