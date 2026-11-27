# Pacote operacional — continuação de e67bef7

## Equipe extra na interface

O Planejamento oferece **Adicionar equipe extra a esta obra** quando há escalação salva e ativa. A ação recarrega a obra pelo ID, abre Escalar equipe, usa cliente/serviço/local/observações do cadastro e a etapa de uma escalação ativa (priorizando a principal). Um reforço ativo também permite outra equipe extra, mesmo se a principal já foi encerrada ou cancelada. Recursos e período ficam vazios. O aviso orienta a seleção de equipe, veículo e período próprios. O formulário envia `obras[].equipeExtra` e preserva a marcação ao editar.

Equipes extras podem reforçar entrega única ou montagem ativa sem criar uma nova etapa global. O vínculo de montagem com a entrega é o da principal. Conclusão, cancelamento, edição e exclusão continuam por ID da escalação/obra individual. Os resultados extras ficam no histórico, mas somente a principal avança o status global. Isso evita que um reforço encerrado conclua a obra ou habilite a próxima etapa. Reforços encerrados sem conclusão não duplicam pendências da obra original. Nenhuma alteração de esquema adicional neste tema.

Exclusão de cadeia seleciona somente etapas principais; extras não entram por compartilharem a obra planejada. Uma extra oferece exclusão isolada, sem opção de remover a principal. Referências de entrega preservadas fora da seleção continuam bloqueando a exclusão física; nesse caso, use cancelamento para conservar o histórico.

Teste manual: em Planejamento, escolha uma obra com escalação ativa e clique em adicionar equipe extra. Confira os campos copiados e recursos/datas vazios, escolha funcionário e veículo diferentes e salve. Confira os dois números em Escalações e Comunicação, o selo EQUIPE EXTRA, o Rastreador e a aba ESCALAÇÕES do Excel. Encerre ou cancele a extra e confira que a principal permanece intacta. Tente recursos sobrepostos nas duas direções: o sistema deve bloquear.

Testes automatizados: cenário real de navegador em desktop/celular cria a extra pela interface; testes de banco temporário cobrem entrega/montagem, independência dos resultados e ausência de pendências duplicadas. Nenhuma integração real ou banco empresarial é usado nos testes.

## Ordem, pendências e datas

Escalações cadastradas são ordenadas por `criado_em DESC, id DESC` na API e por `criadoEm`/ID na tela. Auditoria por `atualizado_em` permanece. Atualizar ou concluir não altera a posição relativa.

Obras não concluídas começam recolhidas, com contador da lista completa (sem reduzir pela busca), botão nativo com `aria-expanded` e identificação explícita da escalação de origem. Carregar dados ou alternar abas preserva a escolha de abrir/fechar.

Novo formulário sugere amanhã no fuso America/Sao_Paulo e a primeira sexta-feira a partir desse início. Sexta sugere sábado; sábado sugere domingo. Edição, equipe extra e campos já preenchidos são preservados. Obras adicionais continuam copiando as datas atuais da primeira sem apagá-las.

Teste manual: crie A/B/C e confira C/B/A após editar A, concluir B, marcar C e recarregar. Abra/feche pendências por Enter e alterne abas; confirme busca e contador. Limpe um formulário novo e confira amanhã/sexta, altere as datas e adicione outra obra. Equipe extra continua sem datas sugeridas.

## Comunicação e terceirizados

Cópia individual e geral compartilham a mesma formatação: caixa alta com asteriscos do WhatsApp em identificação, etapa/situação, equipe, obra, período e local. Equipe extra aparece explicitamente com ID da obra planejada. Não há linha Integrantes vazia nem líder inventado em equipe terceirizada; equipes mistas listam próprios e diaristas separadamente. URLs permanecem literais, inclusive nas observações e ao normalizar os campos do formulário/API.

Teste manual: copie uma equipe própria, uma terceirizada e uma mista, com duas obras e observações distintas; cole no WhatsApp e confira os destaques e as quebras. Repita Copiar todas e confira links com letras minúsculas/maiúsculas no caminho.

## Relatórios e apresentação

As etapas no relatório operacional e na linha do tempo do Planejamento recebem `liderProprioNome`, `integrantes`, `terceirizados` e `equipeDescricao`, além de `equipeExtra`. Os nomes vêm dos vínculos da escalação, com líder primeiro e sem duplicá-lo entre os integrantes. Histórico sem pessoas registradas é identificado honestamente. O filtro Equipe pesquisa também os nomes reais. Originais e extras continuam como etapas separadas por número, sem esconder nenhuma delas.

O relatório apresenta resumo em indicadores, cabeçalho por cliente/obra e seções separadas por escalação, com equipe, veículo, período, vínculo de entrega, material e observações identificados. Layout responsivo com quebra de textos longos, foco visível e campos adequados ao toque; impressão oculta controles e preserva blocos de escalação. Falha na consulta limpa resultados anteriores para não apresentar filtros novos sobre dados antigos.

Teste manual: em Entregas e montagens, pesquise pelo nome de um integrante ou diarista; confira líder e demais nomes, o selo EQUIPE EXTRA e os dois números separados. Reduza a janela para celular e teste textos longos. Abra imprimir com zero, uma e várias obras: filtros e botões não devem aparecer. Confira um histórico sem pessoas vinculadas: deve indicar INTEGRANTES NÃO REGISTRADOS NO HISTÓRICO.

## Secullum: competência posterior ao desligamento

Antes de consultar o cartão, o serviço cruza a competência empresarial (25 do mês anterior a 24 do mês atual) com os contratos locais. Se o desligamento é anterior ao início e nenhum contrato se sobrepõe, ignora a consulta externa. Consulta individual dispensa inclusive autenticação/cadastro remoto e devolve `ignoradoPorDesligamento:true`, `cartaoId:null`, zero marcações importadas e motivo com a data do desligamento. O lote ainda atualiza o catálogo remoto, mas não chama o cartão desse funcionário.

O histórico registra IGNORADO e motivo explícito; o resultado de lote e a leitura do histórico incluem `quantidadeIgnoradosDesligamento`, derivada dos itens, sem migração. O terminal e o RH distinguem sincronizados, ignorados por desligamento, revisões e erros técnicos. Ignorar não transforma uma operação bem-sucedida em erro. Evidência local relevante continua preservada e pode exigir conferência humana. Recontratação, contrato vigente e revisão cadastral impedem uma dispensa indevida. Inativo sem data de desligamento continua revisão cadastral; consulta individual não busca cartão nesse caso.

A rota individual e a tela de competência também exibem a dispensa de consulta, sem anunciar que um cartão foi sincronizado ou recebido.

Teste manual em cópia descartável: um desligado anterior ao dia 25 deve aparecer como IGNORADO com motivo e sem erro técnico. Um desligado no próprio dia 25 deve consultar somente esse dia. Uma competência que cruza o desligamento deve manter os dias contratados e as evidências posteriores fora das horas. Confira RH, detalhes do histórico e resumo no terminal. Não altere datas no banco empresarial para testar.

## Arquivos alterados desde e67bef7

| Área | Arquivos |
| --- | --- |
| Interface e competência | `public/equipes.html`, `public/rh.html`, `public/competencia.html` |
| Relatórios e aparência | `public/assets/fluxo-operacional.js`, `public/assets/fluxo-operacional.css`, `public/assets/relatorio-operacional.js`, `src/services/relatorio-operacional.service.ts` |
| Escalações e obras | `src/database/fluxo-obra.repository.ts`, `src/database/formacao.repository.ts`, `src/database/obra-nao-concluida.repository.ts`, `src/database/obra-planejada.repository.ts`, `src/database/exclusao-operacional.repository.ts` |
| Integração Secullum | `src/services/secullum.service.ts`, `src/services/sincronizacao-automatica.service.ts`, `src/database/sincronizacao-secullum.repository.ts`, `src/server.ts` |
| Testes de banco, contratos e interface | `tests/comunicacao.test.mjs`, `tests/fluxo-entregas.test.mjs`, `tests/planejamento-interface.test.mjs`, `tests/secullum-contrato.test.mjs`, `tests/troca-escalacao.test.mjs` |
| Navegador e ambiente isolado | `tests/browser/operacional.spec.mjs`, `tests/helpers/operacional-preview.mjs` |
| Documentação | `docs/equipe-extra-khronos-excel.md`, `docs/pacote-operacional-interface.md` |

## Verificação final

- `npm.cmd ci`: concluído; 198 pacotes instalados e 199 auditados.
- `npm.cmd run build`: concluído; também executado por `npm.cmd test` na versão final.
- `npm.cmd test`: 215 aprovados, zero falhas, zero ignorados (20,896 s na execução final).
- `npm.cmd run test:browser`: 16 aprovados, zero falhas, em desktop e celular (34,6 s na execução final).
- `npm.cmd audit`: zero vulnerabilidades.
- `git diff --check`: sem erros.

O navegador verifica criação de extra pela interface com recursos vazios e resultado independente; nomes e identificação de extra no relatório; ordem C/B/A após edição, conclusão, check, cópia e nova consulta; recolhimento de pendências e teclado; impressão e ausência de transbordamento horizontal. Capturas `relatorio-equipe-extra.png` ficam nos artefatos do Playwright para desktop e celular.

Nesta continuação não houve nova migração nem alteração direta no banco empresarial. Os testes usam bancos temporários. O indicador adicionado no commit-base continua sendo inicializado de forma idempotente.

## Decisões e limites para produção

- A equipe principal determina o avanço global da obra por resultado explícito. Encerrar uma extra não finaliza a principal nem gera uma pendência duplicada. Se a empresa quiser que uma extra finalize a obra globalmente, essa ação precisa de uma regra explícita adicional.
- Identificação de extras antigas exige revisão manual; não é inferida por texto de cliente/serviço/endereço.
- Khronos e Secullum foram validados com dados sintéticos e chamadas simuladas. Credenciais, veículos vinculados e histórico real precisam ser conferidos no ambiente empresarial.
- As melhorias visuais cobrem leitura, identificação, responsividade e impressão; não foi fornecida uma especificação visual adicional.
- A coleta Khronos e a aba ESCALAÇÕES do Excel continuam usando a base do commit e67bef7. A interface agora produz a identificação e os vínculos que essa base consome.

Nenhum push, PR, merge ou deploy foi realizado. Todos os commits desta continuação foram feitos em develop.

## Commits por tema

- `5a0cb7c` — criar equipe extra pelo Planejamento com recursos independentes.
- `c4018cb` — estabilizar cards, recolher pendências e restaurar datas padrão.
- `c8deedc` — formatar comunicação WhatsApp e preservar URLs/equipes mistas.
- `e6d1c3d` — identificar integrantes reais e melhorar relatório operacional.
- `cb482b0` — ignorar consultas Secullum posteriores ao desligamento.
- `f2b19e2` — permitir novos reforços enquanto houver equipe ativa na obra.
- `7e71dd8` — informar dispensa Secullum na consulta individual.
- `4029ceb` — preservar equipes extras na exclusão de cadeias.

O commit final desta documentação registra as verificações e as capturas do relatório; o layout também dá espaço suficiente ao filtro de situação para exibir sua opção padrão.
