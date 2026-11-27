# Entregas e montagem/instalação

Atualização: este fluxo e as correções de RH/Secullum agora estão integrados na `develop`. Veja as [decisões de conflito, validação e roteiro combinado](integracao-operacional-rh.md). O histórico da implementação original abaixo permanece como referência.

Implementação na branch `develop`, a partir de `0b109e4`, sem merge de outras branches. A `main` não faz parte desta entrega. As rotinas operacionais de pendências e recursos terceirizados foram adaptadas à base existente, sem incorporar mudanças de RH/Secullum de outras branches.

## Inventário e organização

O Planejamento, Escalar equipe, Escalações cadastradas e Comunicação compartilham `public/equipes.html`. O servidor Express em `src/server.ts` expõe os cadastros, os checks individuais, o encerramento, a situação operacional, os históricos e as consultas do Rastreador.

As tabelas existentes são `obras_planejadas` (cadastro original/versionado), `obras_formacao` (snapshot individual executado), `formacoes_equipe` (recursos e ciclo da escalação), `historico_obras_planejadas` e `historico_formacoes_equipe`. Pessoas, veículos e diárias usam `funcionarios`, `veiculos`, `equipes`, `integrantes_formacao`, `veiculos_formacao` e `terceirizados_formacao`. Terceirizados continuam no cadastro próprio, sem virar funcionários.

O Rastreador usa `jornadas_rastreador`, `sugestoes_jornada_rastreador` e `contextos_rastreador`. `fechamentos_mensais` também participa da verificação de dependências para exclusão. Os serviços de análise individual e por período e a seleção automática de escalações passam pela aplicabilidade dos recursos próprios. A coleta global de telemetria dos veículos continua independente das escalações.

As rotas antigas de Aprovações permanecem por compatibilidade; entregas e montagens do novo fluxo não podem utilizá-las. Não foram criados login, hospedagem ou novo fluxo de aprovação.

## Modelo e fonte de verdade

Uma obra original mantém o mesmo `obras_planejadas.id`. Cada entrega ou montagem é uma escalação com seu snapshot em `obras_formacao`, vinculado por `obra_planejada_id`. O snapshot preserva serviço, cliente, localização, observações e datas daquela execução. A montagem guarda também `entrega_origem_obra_id`, apontando para a entrega completa. As tentativas de reescalação mantêm `reescala_obra_id`.

O cadastro define `tipoFluxo`:

| Valor | Etapas necessárias |
| --- | --- |
| `ENTREGA_COM_MONTAGEM` | Entrega completa, depois montagem completa |
| `ENTREGA_SEM_MONTAGEM` | Entrega completa finaliza a obra |
| `MONTAGEM_INSTALACAO` | Montagem completa finaliza a obra |

`modalidadeEntregas` registra a expectativa `UNICA` ou `PARCIAL`. A decisão é estruturada e vale para qualquer serviço. Os agrupamentos visuais por serviço continuam iguais.

A situação geral, a etapa atual e a próxima ação são calculadas em `fluxo-obra.repository.ts`. Não há coluna de situação geral duplicada nas três tabelas. O campo antigo `status` do planejamento continua descrevendo cobertura/escalação para clientes legados; o novo fluxo usa `obra.fluxo.situacaoGeral`.

Estados calculados: `PENDENTE_ENTREGA`, `ENTREGA_EM_ANDAMENTO`, `ENTREGA_PARCIAL`, `PENDENTE_MONTAGEM`, `MONTAGEM_EM_ANDAMENTO`, `MONTAGEM_PARCIAL`, `OBRA_CONCLUIDA` e `CANCELADA`. A entrega completa é representada por `fluxo.entregaCompleta` e, quando exige montagem, pelo estado `PENDENTE_MONTAGEM`; não é necessário persistir um estado intermediário redundante.

Cada obra da escalação recebe seu resultado real: `NAO_REALIZADA`, `PARCIAL` ou `COMPLETA`. Registrar o resultado prepara o encerramento; somente encerrar a escalação torna o resultado efetivo para avançar o fluxo. Nenhuma operação marca automaticamente todas as obras como completas. Em uma entrega, `concluida=true` significa que **a entrega daquela obra** foi completa, não que a obra inteira foi finalizada.

Regras verificadas no backend, dentro das transações:

- Uma montagem exige entrega completa encerrada, quando o tipo de fluxo requer entrega.
- Existe no máximo uma montagem salva e aberta por obra. Rascunhos são revalidados ao salvar.
- Uma obra finalizada não aceita nova entrega/montagem pelo fluxo atual.
- Uma montagem parcial ou não realizada continua em montagem, com reescalação rastreável.
- Cancelamento não consome pendências nem libera a próxima etapa. Outras entregas anteriores válidas permanecem no histórico e no cálculo.
- Entrega única só vira parcial com `confirmarEntregaParcial: true`, atualização versionada e histórico na mesma transação.
- Com escalações vinculadas, não é permitido reinterpretar o tipo de fluxo ou a modalidade pelo editor do cadastro. A conversão explícita durante o resultado é a exceção suportada.
- Resultado registrado impede trocar silenciosamente a origem da obra ou removê-la pelo editor genérico. A remoção exige a rotina de exclusão com prévia.

## Migração SQLite

`inicializarBanco()` verifica `PRAGMA table_info` antes de cada adição e cria índices/tabelas com `IF NOT EXISTS`. As adições do novo fluxo ocorrem em transação `BEGIN IMMEDIATE`.

| Tabela | Colunas novas / padrão |
| --- | --- |
| `obras_planejadas` | `tipo_fluxo='MONTAGEM_INSTALACAO'`, `modalidade_entregas='UNICA'`, `fluxo_gerenciado=0` |
| `formacoes_equipe` | `tipo_execucao='MONTAGEM_INSTALACAO'`, `modalidade_entrega='PROPRIA'`, `operador_entrega=NULL` |
| `obras_formacao` | `resultado_etapa=NULL`, `material_entregue=NULL`, `observacao_etapa=NULL`, `entrega_origem_obra_id=NULL` com FK e índice |
| `exclusoes_operacionais` | Registro independente de escopo, prévia JSON, responsável lógico e data; sem FK para registros removidos |

Também são mantidas/adicionadas as flags independentes `equipe_terceirizada` e `veiculo_terceirizado`. Para esquemas antigos que exigiam líder/veículo, uma reconstrução transacional controlada permite valores nulos, preservando IDs, sequência, índices, triggers e referências. As chaves estrangeiras são verificadas; falha provoca rollback. A migração de previsões opcionais do planejamento também permanece compatível.

Não são criadas entregas retroativas, resultados artificiais nem novas pendências para registros antigos. `fluxo_gerenciado=0` mantém o comportamento anterior dos checks/conclusões. Um novo cadastro pela interface informa explicitamente `tipoFluxo` e passa a gerenciado. Clientes antigos que omitem esse campo continuam no modo legado. Um cadastro antigo sem vínculos pode ser configurado pelo editor; registros já vinculados preservam sua interpretação.

Nenhum banco real da empresa foi aberto para aplicar esta implementação. As migrações foram exercitadas apenas em bancos sintéticos isolados, inclusive com reinicialização para testar idempotência.

## Contratos de API

Datas usam `AAAA-MM-DD`; IDs são números. Erros de validação usam `{ "erro": "mensagem" }`. Obtenha sempre uma consulta atual antes de confirmar resultados, encerramento ou exclusão.

### Planejamento e escalação

- `POST /api/obras-planejadas`: contrato anterior mais `tipoFluxo` e `modalidadeEntregas`; retorna HTTP 201 e `{ obra, mensagem }`.
- `PATCH /api/obras-planejadas/:id`: edição versionada existente, com as restrições de fluxo descritas acima. Confirmação de vínculos continua retornando 409 quando necessária.
- `GET /api/obras-planejadas` e `GET /api/obras-planejadas/:id`: incluem `tipoFluxo`, `modalidadeEntregas`, `fluxoGerenciado` e `fluxo`, com etapas e próxima ação.
- `GET /api/obras-planejadas/:id/historico`: histórico versionado existente.
- `GET /api/obras-nao-concluidas?busca=...`: `{ obras }`, reunindo pendências planejadas e manuais antigas com a mesma raiz de reescalação.
- `POST /api/formacoes` e edição existente: aceitam `tipoExecucao`, `modalidadeEntrega`, `operadorEntrega`; cada obra recebe o vínculo planejado/versionado e pode informar `materialEntregue`. O tipo de execução de uma escalação existente é imutável.
- `GET /api/formacoes/:id`: retorna a formação com `revisaoObras`, `rastreamento: { aplicavel, motivo }` e resultados/materiais/vínculos individuais.

Exemplo de cadastro original:

```json
{
  "contratante": "CLIENTE EXEMPLO",
  "servico": "CISTERNA",
  "localizacaoNome": "LOCAL EXEMPLO",
  "observacoes": "Acesso pelo portão lateral",
  "tipoFluxo": "ENTREGA_COM_MONTAGEM",
  "modalidadeEntregas": "PARCIAL"
}
```

`modalidadeEntrega` aceita `PROPRIA`, `TERCEIRIZADA`, `MISTA`, `SOMENTE_VEICULO`, `TRANSPORTADORA`, `FORNECEDOR` ou `SEM_VEICULO`. Essa descrição não substitui os vínculos reais de recursos nem as flags de terceirização. O vínculo com uma equipe cadastrada continua obrigatório; em entregas, líder e veículo podem ficar vazios. Nome de transportadora/fornecedor é texto opcional de até 200 caracteres. Montagens preservam os requisitos anteriores de recursos, com as dispensas explícitas de terceirização.

### Resultados e encerramento

`PATCH /api/formacoes/:id/resultados-etapas`:

```json
{
  "revisaoObras": "hash obtido na consulta atual",
  "obras": [
    {
      "obraId": 123,
      "resultado": "PARCIAL",
      "materialEntregue": "Fundo, ferragem",
      "observacao": "Cobertura será entregue em outra viagem",
      "confirmarEntregaParcial": true
    }
  ]
}
```

Aceita uma ou várias obras da própria escalação, sem IDs repetidos. Material e observação têm limite de 2.000 caracteres e são opcionais. O conjunto enviado é atômico. Retorna `{ mensagem, formacao }`; revisão obsoleta retorna 409 com `codigo='CONFIRMACAO_OBRAS_DESATUALIZADA'` e a formação atual.

`PATCH /api/formacoes/:id/encerramento` recebe `dataFim`, `revisaoObras` e, quando houver obras não completas, `confirmarPendencias: true`. Consulte o contrato completo em [encerramento-escalacoes.md](encerramento-escalacoes.md). No fluxo novo, resultado explícito por obra e revisão atual são obrigatórios mesmo quando todas foram completas. O encerramento grava a transição no histórico da obra original na mesma transação.

`PATCH /api/formacoes/:id/situacao` recebe `{ situacao, revisaoObras }`. Para o fluxo novo a revisão é obrigatória. O cancelamento é transacional e auditado; escalações concluídas/canceladas não podem ser reabertas por essa rota. Erros dessa rota retornam 400, inclusive revisão obsoleta. Conclusão usa a rotina específica de encerramento.

As revisões incluem obras, resultados, versão atual do cadastro original, datas, localização, observações, situação e recursos da escalação. Uma confirmação antiga não deve ser reapresentada automaticamente depois de erro; recarregue e confira a versão atual.

### Exclusão protegida

1. Consulte `GET /api/formacoes/:id/exclusao-previa?escopo=ISOLADA`.
2. Para cadeia, use `escopo=CADEIA&obraPlanejadaId=...`; para uma obra manual antiga, `escopo=CADEIA&obraIdOrigem=...`.
3. Confira `formacoes`, suas obras `removidas`/`preservadas`, `remocaoTotal`, `bloqueios`, `aviso` e `revisao`.
4. Envie a mesma seleção para `POST /api/formacoes/:id/exclusao`:

```json
{
  "escopo": "CADEIA",
  "obraPlanejadaId": 42,
  "revisao": "hash exato da prévia atual",
  "confirmar": true,
  "palavra": "EXCLUIR"
}
```

`DELETE /api/formacoes/:id` também exige esse contrato, para impedir o uso da exclusão antiga sem confirmação. Falta de confirmação, dependências e prévia obsoleta retornam 400 sem gravar alterações. Sucesso retorna a prévia efetivamente executada.

A seleção isolada abrange todas as obras daquela escalação. A cadeia planejada abrange todos os snapshots vinculados à obra original, incluindo etapas canceladas/rascunhos. A cadeia manual percorre a raiz e os descendentes de reescalação. Referências vindas de fora da seleção bloqueiam a exclusão isolada.

Em uma escalação compartilhada, a cadeia remove apenas as obras selecionadas; as outras obras, recursos e histórico da escalação permanecem. Resumo e período são recalculados e a exclusão parcial é auditada. Uma escalação inteiramente selecionada é removida com seus vínculos e histórico dependente, respeitando as FKs. Cadastros originais de obras, pessoas, equipes e veículos permanecem. A obra original volta à situação calculada a partir das etapas restantes.

Jornadas, sugestões, contextos de análise ou fechamento de funcionário no período bloqueiam a exclusão, inclusive quando só parte da escalação foi selecionada. A interface explica o motivo e orienta cancelamento. A política é conservadora para preservar dados consolidados. A seleção é reconstruída e revalidada dentro de `BEGIN IMMEDIATE`; erros de histórico/auditoria/FK desfazem tudo. Um registro independente em `exclusoes_operacionais` e o histórico do cadastro original preservam a auditoria possível, sem referências quebradas.

### Relatório operacional

`GET /api/relatorios/operacional` retorna `{ filtros, itens, resumo }`. A página `/relatorio-operacional.html`, acessível no Planejamento, apresenta os mesmos dados e impressão.

Filtros opcionais: `inicio` e `fim` juntos, `etapa` (`ENTREGA`/`MONTAGEM_INSTALACAO`), `servico`, `cliente`, `situacao`, `equipe`, `veiculo`. Textos aceitam busca parcial sem acentos. Situação aceita o estado geral, a situação de execução ou o resultado individual. Canceladas só aparecem quando `situacao=CANCELADA`.

O período filtra as datas das etapas, não inventa uma data para a próxima etapa ainda não escalada. Sem filtros de período/equipe/veículo, filas pendentes sem escalação também aparecem. Obras manuais antigas são identificadas com `obraId=null` e `fluxoGerenciado=false`.

O resumo separa entregas realizadas/parciais/completas/pendentes, montagens realizadas/parciais/pendentes, obras aguardando nova entrega/montagem, obras finalizadas e cancelamentos por etapa. Contadores de execução contam etapas encerradas; contadores de pendência/finalização contam os itens de obra retornados. Uma entrega completa com montagem pendente não incrementa `obrasConcluidas`.

## Interface, comunicação e rastreamento

Os cards preservam os nove grupos existentes e mostram etapa/ação resumidas. O histórico das etapas fica recolhido em `details`. Filtros de etapa funcionam em conjunto com busca e agrupamento. Canceladas continuam fora das filas/comunicações ativas e aparecem apenas no filtro explícito.

Escalar entrega, Nova entrega e Escalar montagem preenchem os dados da obra e o tipo da etapa. Datas e recursos ficam para escolha do gerente, sem herdar a viagem anterior. Resultados são informados por obra em modal, com sugestões opcionais de materiais e texto livre. A conclusão mantém a confirmação das pendências e da data real. A exclusão apresenta prévia, checkbox dos efeitos e palavra exata `EXCLUIR`.

WhatsApp individual e geral identificam `ENTREGA` ou `MONTAGEM/INSTALAÇÃO`, materiais, resultado, observações e transportadora/fornecedor quando houver. Líder só aparece quando existe ou quando a modalidade exige a identificação de terceirização. Cópia, tratamento de erro e impressão continuam disponíveis.

Rastreamento por escalação exige veículo próprio e pelo menos uma pessoa própria (líder ou integrante). Equipe mista analisa somente funcionários próprios; terceiros continuam separados do ponto. Veículo terceirizado, veículo ausente e equipe sem pessoas próprias não geram análise/sincronização por escalação. Ainda é necessário vínculo Khronos válido do veículo para obter telemetria. A indicação visual mostra a aplicabilidade e seu motivo. Não houve alteração da coleta global compartilhada dos veículos nem das regras de vínculos contratuais do Secullum.

## Arquivos desta entrega

- Interface: `public/equipes.html`, `public/assets/fluxo-operacional.js`, `public/assets/fluxo-operacional.css`, `public/relatorio-operacional.html`, `public/assets/relatorio-operacional.js`.
- Dados e regras: `src/database/database.ts`, `formacao.repository.ts`, `obra-planejada.repository.ts`, `obra-nao-concluida.repository.ts`, `fluxo-obra.repository.ts`, `exclusao-operacional.repository.ts` e `rastreador.repository.ts`, todos no diretório `src/database`.
- Serviços: `src/services/rastreamento-aplicavel.service.ts`, `relatorio-operacional.service.ts`, `analise-jornada-rastreador.service.ts`, `periodo-analise-rastreador.service.ts`.
- Rotas: `src/server.ts`.
- Testes: `tests/fluxo-entregas.test.mjs`, `escalacao-terceirizada.test.mjs`, `obras-nao-concluidas.test.mjs`, `obras-planejadas.test.mjs`, `planejamento-interface.test.mjs`, `comunicacao.test.mjs` e `tests/helpers/operacional-preview.mjs`.
- Apoio: `.gitignore` ignora somente os diretórios adicionais de testes/cache; esta documentação e os links em `docs/usabilidade-planejamento.md` e `docs/encerramento-escalacoes.md`.

## Validação automatizada e limites

`npm ci`, `npm test` e `npm run build` executados com cache e temporários dentro do repositório. Resultado final: **138 testes aprovados, zero falhas**. A suíte usa bancos sintéticos e cobre migração antiga/idempotência, recursos terceirizados, fluxo completo, resultados individuais, montagem bloqueada/duplicada, falhas com rollback, concorrência, exclusão isolada/cadeia/dependências, comunicação e comportamento da interface em VM. Também foi realizado smoke HTTP real em servidor Express isolado: entrega parcial, entrega completa, montagem, relatório e exclusão de cadeia com cadastro original preservado.

Para repetir no PowerShell a partir da raiz, com Node compatível com `node:sqlite`:

```powershell
New-Item -ItemType Directory -Force .tmp-testes, .npm-cache | Out-Null
$env:TEMP = Join-Path (Get-Location) '.tmp-testes'
$env:TMP = $env:TEMP
$env:npm_config_cache = Join-Path (Get-Location) '.npm-cache'
npm ci
npm test
npm run build
git diff --check
```

Não houve validação visual em navegador/celular nem chamadas a integrações reais da empresa. Os testes de interface executam as funções reais com DOM simulado; o smoke HTTP verifica servidor e assets. Layout, acessibilidade prática, impressão e permissões de clipboard devem ser conferidos no roteiro abaixo. Não existe identidade autenticada nova: quando não há usuário identificado na estrutura atual, a auditoria usa o responsável lógico `Operação local`. A exclusão com dados consolidados permanece intencionalmente bloqueada. Não é suportada reabertura de obra finalizada como nova necessidade no mesmo fluxo.

## Roteiro manual detalhado

Use uma cópia descartável com dados de teste, iniciada no ambiente de homologação. Não execute estes cenários no banco real. Nas etapas de exclusão, confira cada ID e a prévia antes de confirmar.

1. **Entrega única sem montagem.** Cadastre cliente/serviço em Planejamento com Entrega sem montagem e Única. Confira Entrega pendente e Escalar entrega. Abra a escalação: dados da obra devem estar preenchidos; datas, líder e veículo devem estar livres para escolha. Salve, registre Completamente concluída e encerre com data real. Confira Obra finalizada, ausência de Escalar montagem e uma obra finalizada no relatório.
2. **Três viagens e montagem.** Cadastre Entrega com montagem e Parcial. Faça entregas de Fundo, Ferragem e Cobertura, encerrando as duas primeiras como parciais e a última como completa. A cada parcial deve aparecer Nova entrega e não Escalar montagem. Se houver uma terceira entrega ainda parcial, encerre outra viagem como completa antes da montagem. Confira histórico ordenado de todas as viagens, materiais, observações e IDs, sempre ligado à mesma obra original. Após a completa, confira Aguardando montagem e zero obras finalizadas até concluir a montagem.
3. **Montagem.** Clique Escalar montagem no cenário anterior. Confira os dados da obra, período/recursos vazios e o vínculo com a entrega completa após salvar. Tente uma segunda montagem salva antes de encerrar a primeira: deve bloquear. Registre parcial, encerre, reescale montagem; repita com não realizada e finalize a última como completa. A pendência deve permanecer de montagem, sem reabrir entrega.
4. **Entrega não realizada.** Cadastre uma nova obra, salve a entrega, registre Não realizada com motivo e encerre confirmando a pendência. A obra permanece em Entrega pendente e não permite montagem.
5. **Mudança do previsto.** Cadastre entrega única e tente registrar parcial sem marcar a confirmação de conversão. Deve bloquear sem gravar. Marque a confirmação e repita; confira modalidade Parcial e evento no histórico. Cancele o modal em outra obra e confirme que nada mudou.
6. **Várias obras.** Reúna três obras de entrega na mesma escalação, cada uma com seu período. Registre não realizada, parcial e completa, respectivamente. Encerre confirmando as pendências. Confira que cada cadastro avançou conforme seu resultado e apenas a completa permite montagem/finaliza conforme o tipo configurado.
7. **Transportadora/fornecedor.** Escolha ENTREGA, modalidade Transportadora ou Fornecedor, preencha o nome, mantenha líder e veículo vazios e escolha a equipe de referência. Salve e confira os recursos sem valores fictícios, comunicação com o operador e rastreamento não aplicável. Teste material padronizado e texto livre.
8. **Equipe própria.** Entrega com veículo próprio vinculado ao Khronos e funcionários próprios: confira aplicabilidade e análise normal somente em homologação. Repita com veículo próprio sem líder, mas com integrante próprio. Somente veículo sem pessoas próprias não deve produzir análise de ponto.
9. **Equipe mista.** Adicione funcionário próprio e terceiro do cadastro de diaristas; confira rastreamento aplicável aos próprios. O terceiro deve aparecer na comunicação sem entrar em análise de ponto ou conflitos do Secullum. Repita sem nenhuma pessoa própria: rastreamento deve ficar não aplicável.
10. **Veículo terceirizado/ausente.** Marque Veículo terceirizado, com equipe própria e depois totalmente terceirizada. Confira que líder e veículo seguem dispensas independentes e não há sincronização/análise Khronos. Repita com entrega sem veículo registrado e sem marcar veículo terceirizado: a indicação deve informar ausência de veículo.
11. **Comunicação.** Filtre um período com entrega e montagem de várias obras. Copie uma escalação e todas as filtradas. Cole em editor de texto e confira cabeçalho da etapa, número, clientes, materiais/resultados, observações gerais/individuais e recursos. Recuse a permissão de clipboard para conferir o feedback de falha. Abra impressão e confira que menu, filtros e botões ficam ocultos.
12. **Filtros e linha do tempo.** Confira agrupamentos por serviço, busca sem acentos e filtros Entregas pendentes/parciais, Aguardando montagem, Montagens pendentes, Concluídas e Reescalações. Digite na busca após escolher a etapa: ambos devem continuar aplicados. O histórico deve iniciar recolhido; ao expandir, confira datas, pessoas, veículos, materiais, cancelamentos e origem das tentativas. Confira leitura dos textos/cores no celular e com teclado.
13. **Relatório.** Abra Relatório operacional. Compare as contagens dos cenários com os cards das obras; entrega completa aguardando montagem não pode contar como obra finalizada. Combine etapa, cliente, serviço, situação, equipe, veículo e período. Sem período, veja também pendências ainda sem escalação; com período, confira apenas etapas que possuem datas correspondentes. Confira filtro explícito de canceladas e impressão.
14. **Cancelamento e concorrência.** Abra a mesma entrega em duas abas. Em uma, altere resultado/recursos ou situação; tente confirmar pela outra: deve exigir recarregar. Cancele uma entrega ainda aberta com a revisão atual. Ela sai da Comunicação/fila ativa e permanece no histórico/filtro de canceladas; a obra não avança por esse cancelamento. Não deve haver reenviar/aprovar/retomar da cancelada.
15. **Exclusão isolada.** Crie uma escalação descartável sem dependências. Abra Excluir definitivamente e confira todas as obras listadas. Cancelar, omitir checkbox ou digitar `excluir` deve preservar tudo. Com checkbox e `EXCLUIR`, remova-a. Confira preservação dos cadastros originais e auditoria da operação. Em outra escalação, obtenha a prévia, altere os dados na segunda aba e tente a confirmação antiga: deve bloquear.
16. **Cadeia de teste e escalação compartilhada.** Crie entregas e montagem de uma obra descartável. Inclua outra obra na mesma escalação de uma das etapas. Selecione Cadeia completa e a obra correta. Confira todos os IDs/etapas a remover e a outra obra explicitamente preservada. Confirme `EXCLUIR`; confira que a outra obra, seus recursos e a escalação compartilhada permanecem, com resumo/período recalculados. A obra original selecionada também permanece, sem etapas artificiais.
17. **Exclusão bloqueada.** Em homologação, use escalações com jornada, sugestão/contexto do Rastreador ou fechamento de funcionário. A prévia deve explicar o bloqueio e orientar cancelamento. Não deve remover qualquer dado. Tente exclusão isolada de entrega com montagem dependente: deve orientar seleção da cadeia completa ou cancelamento.
18. **Legado.** Abra escalações e obras de uma cópia anterior à migração, incluindo concluídas, canceladas, múltiplos serviços e reescalações. Confira mesmos IDs, datas, checks, históricos, comunicação, quantidades e análise atual. Devem ser montagem/instalação, sem entregas retroativas nem pendências novas. Reinicie a aplicação e confirme que a migração não duplica nem modifica novamente esses dados.
