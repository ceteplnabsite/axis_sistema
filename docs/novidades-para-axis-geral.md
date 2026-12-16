# Novidades do Áxis CETEP para o Áxis geral

Este arquivo é o canal entre o **Áxis CETEP** (este repositório, sistema em produção na escola) e o **Áxis geral**
(produto para várias escolas). Cada funcionalidade nova feita aqui ganha uma entrada, para o Áxis geral decidir
se incorpora e como (lá tudo deve ser configurável por escola).

- **Leitura (Áxis geral):** ler as entradas mais novas que a última já tratada; registrar a decisão
  (incorporar / adaptar / não se aplica) no diário do Áxis geral.
- **Escrita (Áxis CETEP):** toda funcionalidade concluída ganha uma entrada aqui, no topo, antes de subir.
- Cópia sempre atualizada no GitHub (repositório público, sem dados pessoais):
  https://github.com/ceteplnabsite/axis_sistema/blob/dev/docs/novidades-para-axis-geral.md

Modelo de entrada:

```
## AAAA-MM-DD · Nome da funcionalidade
Situação: publicado (main abc1234) | em teste (só dev) | ideia
Regra da escola: o que a escola decidiu e por quê
O que faz: para quem, onde fica, comportamento
Código: arquivos principais
Banco: tabelas/colunas novas (SQL em prisma/sql-manual/...)
Para o Áxis geral: o que deveria virar configuração por escola
```

---

## 2026-12-16 · Conselho: tela atualiza pela resposta da gravação e mostra quem realizou

Situação: publicado em 16/12.

Regra da escola: quem conduz precisa ver na hora que gravou, e a turma deve registrar quem realizou o Conselho.

O que faz: depois de gravar, a decisão aparece como gravada pela resposta do servidor, sem recarregar a turma inteira (antes, em internet lenta, ficava "não gravado" mesmo já salvo; e gasta bem menos processamento). No topo da turma: "Conselho realizado por Fulano, Beltrano"; no cabeçalho do aluno: "Salvo em dd/mm hh:mm por Fulano".

Código: `api/conselho-classe/route.ts` (devolve `gravadas` e `marca`), `[turmaId]/ConselhoClasseClient.tsx` (`aplicarGravadas`), `[turmaId]/page.tsx`.

Banco: nada novo.

Para o Áxis geral: adotar como está.

---

## 2026-12-16 · Conselho grava cada decisão na hora, sem rascunho, com data/hora do que foi salvo

Situação: publicado em 16/12.

Regra da escola: nenhuma decisão do Conselho pode ficar só em rascunho; o aviso de "restaurar rascunho" confundia quem conduzia.

O que faz: cada decisão é gravada sozinha, mesmo que o aluno ainda tenha disciplinas em aberto. O rascunho e o aviso "restaurar/descartar" foram retirados. A tela mostra "Última atualização salva em dd/mm hh:mm por Fulano" no topo e "Salvo em dd/mm hh:mm" no cabeçalho de cada aluno. Passar pelo campo de recuperação sem alterar não marca nada.

Código: `conselho-classe/[turmaId]/ConselhoClasseClient.tsx` e `page.tsx` (`ultimasGravacoes`); removido `rascunho-actions.ts`.

Ao concluir um aluno, a ficha mostra "Aluno concluído — aperte Gravar" com o botão Gravar (a gravação automática continua por trás; o botão confirma).

Também saiu do Conselho o indicador de "nota alterada no SIGEduc" (painel, etiquetas e aviso na lista), que não estava sendo usado.

Banco: nada novo (a tabela `conselho_rascunhos` deixa de ser usada; lê o `audit_logs`).

Para o Áxis geral: adotar o mesmo (gravar por decisão, sem rascunho).

---

## 2026-12-15 · Ata impressa trava notas e decisões para professores

Situação: publicado (main 08b2fb9).

Regra da escola: depois que a ata do Conselho da turma é impressa, professor não pode mais lançar/alterar nota de unidade, recuperação nem decisão, para não mudar o que o Conselho já decidiu. Direção e superusuário continuam podendo (correções passam por eles).

O que faz: o registro da impressão (`ATA_IMPRESSA`, ver entrada do marcador de ata) vira a trava. Os lançamentos de professor na turma recebem a mensagem "A ata do Conselho desta turma já foi impressa…" (HTTP 403).

Código: `bloqueioPorAta` em `src/lib/permissions.ts`; aplicado em `api/notas/lancar`, `api/notas/recuperacao`, `api/conselho-classe` e nas ações de `notas/importar-sigeduc/actions.ts`.

Banco: nada novo (usa `audit_logs`).

Telas do professor: com a turma travada, as telas de lançar notas e de recuperação mostram o aviso e deixam todos os campos desabilitados (somente consulta); a Direção não vê a trava.

Reabrir: dentro do Conselho da turma, a Direção/superusuário vê o aviso "Ata impressa… travadas para professores" e o botão "Liberar edição de notas" (com confirmação). A liberação é registrada (`ATA_REABERTA`, quem e quando) e vale até a ata ser impressa de novo, que trava outra vez. A trava lê sempre o último evento (impressa × reaberta).

Para o Áxis geral: configurável por escola (trava ligada/desligada e quem pode reabrir).

---

## 2026-12-15 · Conservado vale mesmo sem nota lançada + aviso de aluno com muitas disciplinas

Situação: publicado (main 08b2fb9).

Regra da escola: o Conselho pode decidir Conservado (aluno inteiro) mesmo que falte nota de unidade em alguma disciplina; a nota em branco continua em branco (não vira 0). Aluno com mais de 5 disciplinas no Conselho precisa de atenção redobrada.

O que faz: Conservado agora é gravado também nas disciplinas "aguardando nota" (ficam resolvidas para a ata e para a lista de turmas). (O link "Conservar o aluno" nas linhas aguardando foi retirado em 16/12: confundia; conserva-se pelo botão Conservado de qualquer disciplina do aluno que esteja para decidir.) Qualquer outra decisão continua exigindo todas as notas. Desfazer o Conservado volta a disciplina sem nota para Recuperação. No cabeçalho do aluno aparece a faixa amarela "ATENÇÃO: N disciplinas no Conselho" quando N > 5 (conta as que não estão aprovadas pelas unidades nem infrequentes).

Código: `conselho-classe/[turmaId]/ConselhoClasseClient.tsx` (statusFinal, categoria, aplicarConservado, `LIMITE_ATENCAO`), `api/conselho-classe/route.ts` (exceção para CONSERVADO), `conselho-classe/page.tsx` (lista).

Banco: nada novo.

Para o Áxis geral: limite de atenção (5) configurável por escola.

---

## 2026-12-15 · Quem fez o Conselho e quem imprimiu a ata (marcadores de data e hora)

Situação: publicado (main 08b2fb9).

Regra da escola: a lista de turmas do Conselho deve mostrar o que já foi feito e por quem, para a Direção acompanhar e para ter rastro de responsabilidade.

O que faz: cada turma na lista mostra "Última decisão em dd/mm hh:mm · por Fulano" (vira "Conselho feito em…" quando a turma está fechada) e "Ata impressa em dd/mm hh:mm · por Fulano". A ata impressa passa a trazer "Impresso em … por <nome de quem imprimiu>". A impressão é registrada quando o usuário confirma a impressão (só com todos os casos resolvidos).

Código: `src/app/api/conselho-classe/ata-impressa/route.ts` (novo), `conselho-classe/page.tsx` (consulta das últimas marcas), `ConselhoClasseList.tsx`, `[turmaId]/ConselhoClasseClient.tsx`.

Banco: sem tabela nova. Usa o `audit_logs` já existente: decisões (`entity_type=NOTA`, `context=CONSELHO`) e impressão (`entity_type=CONSELHO`, `context=ATA_IMPRESSA`).

Para o Áxis geral: incorporar como está; o texto "Conselho feito" pode ser configurável por escola.

---

## 2026-12-15 · Conservado vale para o aluno inteiro (Conselho de Classe)

Situação: publicado (main d3833a6; ata só com tudo resolvido e leitura da tela: main 7275d02).

Regra da escola: quem é marcado como Conservado no Conselho é conservado de verdade, em todas as disciplinas.
Não existe aluno Conservado com Dependência em outra disciplina.

O que faz:
- **Tela do Conselho:** ao clicar em "Conservado" numa disciplina, a janela avisa que vale para o aluno inteiro.
  Todas as disciplinas dele que passam pelo Conselho viram Conservado: em Dependência, Aprovado pelo Conselho,
  em recuperação, **aprovadas na recuperação** e o TCC. Ficam de fora as aprovadas direto pelas unidades, as
  infrequentes e as que ainda aguardam nota. Estas acompanham quando a nota for lançada.
- **Aluno conservado:** não tem mais os botões de decisão. "Alterar" tira o Conservado de todas as disciplinas
  de uma vez e elas voltam a ficar em aberto.
- **Servidor:** a gravação recusa (409) qualquer combinação em que o aluno fique Conservado numa disciplina e com
  outra decisão em outra. A nota de recuperação lançada depois (tela de Recuperação ou importação do SIGEduc)
  é guardada, mas não tira o aluno do Conservado.

- **Ata só com tudo resolvido:** "Imprimir ata" avisa que há casos a resolver (disciplinas para decidir ou aguardando
  nota) e só libera quando não houver nenhum. A impressão direta do navegador (`Ctrl+P`) também sai só com um aviso
  de "Ata não disponível". Turma encerrada não trava.

- **Leitura da tela:** o nome do aluno virou uma faixa escura em negrito, fixa no topo enquanto se rola pelas
  disciplinas dele (com cor por situação). As disciplinas que o Conselho precisa decidir ganham fundo rosa, letra
  maior e a etiqueta "Conselho decide"; as que aguardam nota, fundo amarelo; as resolvidas ficam discretas.

Código: `src/app/dashboard/conselho-classe/[turmaId]/ConselhoClasseClient.tsx`, `src/app/api/conselho-classe/route.ts`,
`src/app/api/notas/recuperacao/route.ts`.

Banco: nenhuma mudança.

Para o Áxis geral: a regra "Conservado é do aluno inteiro" deveria ser configurável por escola (algumas escolas
conservam só em disciplinas).

---

## 2026-12-10 · Página de Dependências (controle das DPs no ano seguinte)

Situação: publicado (main 8ddde47); tabela criada em prod e 1ª atualização feita (294 DPs).

Regra da escola: quem fica em DP no Conselho cumpre a dependência no ano seguinte. A vice-direção precisa saber
quem ficou, em quê e como está cada uma, mesmo depois que as turmas do ano forem encerradas. Há três tipos:
- TCC do 2º/3º ano: procurar a vice-direção a partir de 11/02;
- disciplinas da base comum: Prova Plural;
- demais disciplinas: 1ª unidade do ano seguinte.

O que faz:
- **Página `/dashboard/dependencias`:** só Direção e admin; tem um card no painel.
- **Cópia própria de cada DP:** a lista guarda matrícula, nome, turma de origem (série, turno, modalidade), disciplina,
  média e recuperação. Ela não depende da turma continuar existindo nem do aluno continuar na mesma turma.
- **Botão "Atualizar com o Conselho"**, que pode rodar várias vezes:
  - traz as notas com status DEPENDENCIA do ano;
  - atualiza a cópia das que já estavam;
  - quando o Conselho desfaz uma DP sem acompanhamento, ela sai da lista;
  - quando a DP já tinha acompanhamento, fica marcada "o Conselho tirou esta DP" para a Direção conferir ou descartar.
  - A página avisa quando o Conselho mudou desde a última atualização.
- **Acompanhamento por DP:** situação (Pendente / Em andamento / Aprovado / Reprovado), professor, nota da DP e
  observação. Salva ao sair do campo e registra quem alterou.
- **Organização e exportação:** a lista é agrupada pelos três tipos, com a recomendação dada ao aluno. Tem resumo
  com contagens, filtros (busca, tipo, turma, turno, situação), planilha CSV do que está filtrado e seletor de ano.

Código:
- `src/lib/dependencias.ts` (sincronização);
- `src/app/dashboard/dependencias/` (página, ações, tela);
- `categoriaDependencia` em `src/lib/boletim.ts`, a mesma regra das recomendações do /resultados.

Banco: tabela nova `dependencias` (`prisma/sql-manual/2026-12-10-dependencias.sql`). `nota_final_id` é único e
fica nulo (ON DELETE SET NULL) se a nota de origem for apagada; a DP continua.

Para o Áxis geral:
- os tipos de DP e as recomendações deveriam ser configuráveis por escola (hoje são fixos para o CETEP);
- a lista de disciplinas da base comum também;
- as situações do acompanhamento também.

## 2026-12-10 · Importar a nota da recuperação do SIGEduc

Situação: publicado (main 45a30bb).

Regra da escola: o professor lança a recuperação no SIGEduc e não quer digitar de novo no Áxis.

O que faz:
- **Botão "Enviar ao Áxis"** (favorito): agora também lê a coluna "Rec. Final" da aba "Res. Final", na mesma tela das
  unidades. Quem tem o botão antigo vê um aviso para instalar de novo.
- Botão que se atualiza sozinho (publicado, main 77fb6e8): o favorito virou um carregador que busca o leitor em
  `/api/sigeduc/botao.js` a cada clique, com uma cópia embutida para quando o Áxis não responde. Quem instalar essa
  versão não precisa reinstalar nas próximas melhorias (`VERSAO_BOTAO` em `src/lib/sigeduc.ts`).
- **Tela de importação:** ganhou a seção "Recuperação", com a nota do Áxis × a do SIGEduc.
- **Regra para salvar** (a mesma da tela de Recuperação):
  - só quem está em recuperação, com todas as unidades lançadas;
  - nunca no TCC;
  - recuperação ≥ 5 vira Aprovado na Recuperação.
  - 0,0 no SIGEduc é sugerido como "Não realizou" (o aluno pode não ter vindo); o professor pode trocar para "tirou 0,0".
- **Ordem ao salvar:** as unidades são salvas primeiro; depois o Áxis confere de novo quem está em recuperação e grava.
  A auditoria marca a origem como `RECUPERACAO_SIGEDUC`.

Código: `src/lib/sigeduc.ts` (botão e validação), `src/app/dashboard/notas/importar-sigeduc/*`,
`src/app/api/notas/recuperacao/route.ts` (contexto).

Banco: nada novo.

Para o Áxis geral:
- A integração com o sistema da rede (SIGEduc na Bahia) deve ser um "conector" por rede de ensino, com o mapeamento
  dos campos (unidades, recuperação, resultado final).

## 2026-12-10 · Resultado do Conselho na consulta pública (/resultados)

Situação: publicado (main 0785181). Coluna criada em produção; liberação para os alunos em 21/12/2026.

Regra da escola: a partir de uma data (21/12 neste ano), o aluno que consulta o resultado pela matrícula vê o resultado
final de cada disciplina, com a nota da recuperação e/ou a decisão do Conselho de Classe. Antes da data, vê só as
unidades e as provas de recuperação.

O que faz:
- Mostra em cada disciplina as unidades, a média e a nota da recuperação (ou "NR", não realizou).
- Também mostra o resultado: AP (média), AR (recuperação ≥ 5), AC (Conselho), DP (dependência), CO (conservado),
  RC (ainda sem decisão) ou desistente.
- Ordem: em cima, as disciplinas que foram para a recuperação (com nota e decisão); embaixo, as aprovadas pela média.
- Resumo no topo (aprovadas, dependências, conservadas) e legenda.
- **Recomendações para quem ficou em Dependência:** num quadro no topo e em cada disciplina. São três textos:
  - TCC do 2º e do 3º ano: procurar a vice-direção a partir de 11/02/2027 (o TCC dos módulos noturnos segue o texto geral);
  - disciplinas da base comum (as 12 da BNCC, reconhecidas pelo nome): aguardar os prazos da Prova Plural;
  - demais disciplinas (técnicas e articuladoras): dependência na 1ª unidade de 2027, procurar a vice-direção na 2ª semana de fevereiro.
- **Configurações:** a data de liberação, com link de prévia `/resultados?previa=1`. Só a Direção/admin logados veem a
  prévia, mesmo com a consulta fechada.
- **Antes da data:** a tela de consulta avisa quando sai o resultado final. O servidor não envia os dados do Conselho
  antes da data.

Código: `src/lib/resultado-conselho.ts`, `src/lib/boletim.ts` (`final`), `src/app/resultados/*`,
`src/app/dashboard/configuracoes/page.tsx`, `src/app/api/config/route.ts`.

Banco: coluna `configs.resultado_conselho_inicio` (texto AAAA-MM-DD, padrão 2026-12-21).

Para o Áxis geral:
- Calendário por escola/período letivo: datas de liberação de cada etapa (unidades, recuperação, Conselho).
- Os códigos e rótulos das decisões (AR, AC, DP, CO) devem ser configuráveis, porque variam por rede de ensino.
- Os textos de orientação por tipo de disciplina (base comum, técnica, TCC) deveriam ser editáveis por período letivo.
- Base comum × formação técnica deveria ser um campo da disciplina/matriz (aqui as áreas estão incompletas).

## 2026-12-10 · Fichas de Avaliação do TCC (3º ano, 4º e 5º módulos)

Situação: publicado — 3º ano em main 62950cf; 4º e 5º módulos (noturno PROEJA e vespertino subsequente) em main 8b729ea.

Regra da escola: os alunos aprovados no TCC recebem uma ficha de avaliação (barema) com 6 critérios e pesos
2, 2, 1, 2, 1 e 2. A nota de cada critério vem da média do aluno; a nota final da ficha tem que ser igual à média.

O que faz:
- Em Lançar Notas → turma → TCC aparece o botão "FICHAS DO TCC" (só no TCC de turma de 3º ano, 4º ou 5º módulo:
  `SERIES_COM_FICHA_TCC = ['3', '4', '5']`; nas turmas semestrais a média é das 2 unidades).
- Acesso: professor vinculado à disciplina, Direção e admin.
- Sai uma ficha A4 por aluno aprovado (média ≥ 5), impressa pelo navegador. A média é distribuída nos critérios,
  variando até ±1,0, com semente fixa por aluno: a ficha sai sempre igual. A nota final é exata, porque a conta é
  feita em décimos inteiros (testado em 30.300 combinações).
- O que dá para personalizar (fica salvo no banco):
  - título padrão da turma (vem "Relatório de Atividades Práticas Profissionais");
  - título próprio de um aluno;
  - orientador, que vem preenchido com o professor da disciplina;
  - data da apresentação;
  - quem não sai na impressão.
- Sai com o parecer "( X ) Aprovado(a)" marcado. Comentários e assinatura ficam em branco.
- Mostra também os alunos sem ficha e o motivo: média < 5 (vai em Dependência) ou desistente.

Código:
- `src/lib/ficha-tcc.ts`: critérios, pesos e distribuição.
- `src/app/dashboard/notas/fichas-tcc/[disciplinaId]/`: página, tela/impressão e actions.
- Botão em `src/app/dashboard/notas/lancar/[turmaId]/LancarNotasClient.tsx`.

Banco: tabelas `fichas_tcc_turma` e `fichas_tcc_aluno` (`prisma/sql-manual/2026-12-10-fichas-tcc.sql`).

Para o Áxis geral:
- Modelo de ficha/barema configurável por escola: critérios, pesos, título padrão, cabeçalho e logos, quais séries/módulos
  usam (aqui: 3º ano, 4º e 5º módulos; o TCC também existe no 2º ano, sem ficha) e qual disciplina.
- Pode virar um "gerador de fichas de avaliação" genérico, que distribui uma nota em critérios ponderados.

## 2026-12-10 · TCC não tem recuperação (abaixo de 5 = Dependência)

Situação: publicado (main 62950cf). Em produção, 263 notas de TCC em turmas ativas passaram de Recuperação para
Dependência, num lote registrado na auditoria.

Regra da escola: TCC não tem prova de recuperação. Com média das unidades abaixo de 5, o aluno vai ao Conselho já
em Dependência na disciplina, e o Conselho não muda isso.

O que faz:
- **Lançar notas:** o TCC abaixo de 5 grava status DEPENDENCIA, e volta a APROVADO se a média subir.
- **Recuperação:** o TCC não aparece nas listas, e a API recusa nota de recuperação.
- **Conselho:** campo de recuperação bloqueado; decisão fixa "Dependência"; a API recusa outra decisão.
- **Resultados, PDF de resultados e boletim do aluno:** mostram a situação "DP", com legenda.
- **Fichas:** só o aprovado tem ficha.

Código:
- `semRecuperacao()`, `statusPelasUnidades()` e `situacaoFinal()` em `src/lib/conselho.ts`.
- `src/app/api/notas/lancar`, `src/app/api/notas/recuperacao`, `src/app/api/conselho-classe`.
- Telas de Resultados, Conselho e Recuperação, e o boletim (`src/app/resultados`).

Banco: nada novo. A disciplina é reconhecida pelo nome (começa com "TCC").

Para o Áxis geral:
- Virar uma propriedade da disciplina ou da matriz curricular: "tem recuperação? sim/não" e "sem recuperação,
  abaixo da média vai para: Dependência / Reprovado", em vez de reconhecer pelo nome.

## 2026-12-09 · Biometria: cadastro de digitais com leitor ESP32

Situação: em teste (só dev, não publicado). Faltam testes com o leitor e a fase das listas de assinatura.

Regra da escola: trocar listas de papel (entrega de livros, ciência de documentos da Direção) por assinatura com
digital. Só Direção e admin criam e veem as listas. Alunos e professores são cadastrados. Menor de idade precisa
de termo do responsável (LGPD), e o cadastro exige confirmar o termo.

O que faz (até agora):
- **Tela Biometria:** a Direção cadastra o leitor (token mostrado uma vez; no banco fica só o hash) e pede o
  cadastro da digital de um aluno, com passo a passo na tela.
- **Leitor:** ESP32 com sensor DY50/AS608 busca os pedidos e envia o modelo da digital, que o Áxis guarda
  criptografado (AES-256-GCM).
- **Digital repetida:** o sensor compara a nova com as já cadastradas, para a mesma digital não ficar em duas
  pessoas.
- **Wi-Fi do leitor:** configurável pelo celular (modo configuração).

Código:
- `src/lib/biometria.ts`, `src/app/api/leitor/*`, `src/app/dashboard/biometria/`.
- Firmware em `hardware/leitor-biometrico/`.

Banco: `leitores_biometricos`, `digitais_biometricas`, `comandos_leitor` (`prisma/sql-manual/2026-12-09-biometria.sql`).

Para o Áxis geral:
- Módulo opcional por escola: "listas de assinatura" com assinatura por digital, cartão ou QR, e cadastro de
  leitores por escola.
- Atenção a LGPD (dado biométrico de menor).
