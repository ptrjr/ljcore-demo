# Obras não concluídas e conferência de evidências contratuais

Atualização: esta entrega foi integrada à `develop`, preservando o fluxo de entregas/montagem. Consulte as [decisões e validação combinada](integracao-operacional-rh.md); a descrição da branch abaixo registra a origem da implementação.

Implementação na branch `fix/secullum-vinculo-contratual`. Não requer login nem alteração de integrações externas. Desenvolvimento e testes usam SQLite temporário e HTTP simulado; não inicializam o banco da empresa nem acessam a conta Secullum.

## Obras não concluídas

O vínculo `obras_formacao.reescala_obra_id` já existia, mas era selecionado somente a partir de uma obra do catálogo. Além disso, uma escalação salva já retirava a pendência da lista. Isso deixava obras manuais sem entrada prática e ocultava obrigações ainda não executadas.

A seção fixa aparece antes do catálogo em Operacional > Planejamento, com busca independente e sem filtro semanal/mensal. Mostra o snapshot da obra, cliente, serviço, localização, observação específica, número/período da origem, encerramento e tentativas posteriores. A ordenação considera o registro de conclusão mais recente. O estado vazio é “Não há obras não concluídas para reescalar.”

Não há migração nem cadastro automático de clientes/serviços. A origem é a obra não executada de uma escalação concluída e salva. Tentativas são ligadas a essa origem; cadeias legadas continuam legíveis por consulta recursiva. Não se altera a conclusão, o número ou o histórico da escalação original.

Rascunhos, cancelamentos, obras apenas marcadas antes do encerramento e novas tentativas sem execução mantêm a mesma pendência. Ela é atendida somente por uma descendente com obra marcada e escalação efetivamente concluída. Duas tentativas podem ser preparadas; o encerramento usa `BEGIN IMMEDIATE` e confere novamente a raiz, impedindo dois atendimentos. Uma seleção já atendida é recusada ao salvar/reabrir o rascunho e ao concluir. Erros de histórico provocam rollback.

“Escalar novamente” limpa o formulário existente após o aviso de descarte, abre Obra 1, copia somente os dados específicos da obra e usa a sugestão atual de datas. Pessoas, terceirizados, veículos, observações gerais e modalidades terceirizadas não são copiados. Referências ao catálogo são recuperadas no backend a partir da origem, preservando a versão do snapshot mesmo quando o cadastro mudou.

## Resolução de vínculos Secullum

A falsa ambiguidade vinha de contar todos os cadastros com o mesmo CPF/PIS, sem recortar seus intervalos pela competência. Agora a seleção considera a competência compartilhada de **24 do mês anterior a 25 do mês escolhido**, admissão e desligamento inclusivos. Contratos encerrados antes do período e admissões futuras são descartados antes da decisão.

CPF tem preferência; PIS é alternativa quando não há CPF. PIS compartilhado com CPF conflitante, identificações conflitantes em vínculos elegíveis, múltiplos vínculos/cadastros elegíveis, admissão insuficiente e mais de um banco autorizado exigem revisão. Não se escolhe por ordem nem por recência e não há tentativa com identificadores alternativos em `/Calcular`. Históricos da mesma folha só atualizam o cadastro quando há exatamente um contrato elegível; grupos ambíguos são preservados para revisão, inclusive quando ainda não há cadastro local.

Lotes e consultas individuais registram a regra “Vínculo único elegível na competência, por identidade e intervalo contratual”, sem valores de CPF/PIS. A consulta externa continua recortada ao intervalo real do contrato. Não foram adicionados endpoints Secullum nem alteradas datas para contornar indisponibilidade.

## Evidência fora do contrato

O cartão da competência oferece “Conferir evidência fora do contrato”. O RH escolhe entre manter pendente e confirmar como fora do contrato. Ambas exigem observação; confirmar exige também o checkbox explícito. Cancelar ou fechar o diálogo não grava nada. A responsabilidade lógica é `RH — operação local`, sem presumir autenticação ou atribuir uma identidade pessoal inexistente.

Uma nova tabela `decisoes_evidencias_contrato` conserva decisões sucessivas: ID próprio, funcionário, dia, decisão, observação, responsável lógico, data/hora e revisão SHA-256 dos dados conferidos. Criação de tabela/índice é idempotente e transacional. Não há cópia, exclusão, renumeração nem reclassificação dos registros anteriores. A revisão inclui datas contratuais e evidências locais de Secullum/Rastreador; mudanças nos dados relevantes reabrem a necessidade de conferência. Novas decisões são recusadas para dias dentro do contrato, sem evidência, com versão antiga ou em competência fechada.

A decisão confirmada exibe “Fora do contrato — conferido”, retira somente a pendência daquele dia e mantém horários e histórico visíveis. Horas, extras, faltas, saldo e carga permanecem excluídos, assim como os totais de relatório mensal, faltas, Excel e folha. O fechamento deixa de ser bloqueado somente por essa evidência decidida; outras pendências continuam aplicáveis. Nenhum fechamento histórico é regravado.

HTTP “Funcionário não encontrado/localizado” para desligado recebe a classificação **“Cartão externo indisponível após desligamento — registros locais preservados”**, sem atribuir causalidade à rescisão. Um retorno indisponível não importa nenhuma faixa, não zera cartões e não apaga marcações. Havendo cartão local, permite conferência interna; revisões continuam apenas enquanto existirem evidências fora do contrato ainda não decididas. O resultado fica parcial e registra a indisponibilidade como item ignorado, sem alegar importação realizada. Sem cartão local no período, mantém revisão e orienta buscar o relatório/origem disponível da empresa.

## Contratos de API

| Endpoint/campo | Comportamento |
| --- | --- |
| `GET /api/obras-nao-concluidas?busca=...` | `{ obras }`, com `obraId`, `formacaoId`, snapshot, período original, `encerradaEm`, `obraPlanejadaId` e `tentativas`. Sem restrição de semana/mês. |
| `POST/PATCH /api/formacoes`, `obras[].reescalaObraId` | Referência opcional à obra de origem; validada novamente na transação. ID da obra da nova escalação continua independente. |
| Resposta de formação, `obras[].reescalaObraId`, `obras[].reescalacoes` | Origem e tentativas derivadas para rastreabilidade, inclusive após atendimento. |
| Planejamento, `pendenciasReescalacao` | Permanece pendente até execução/conclusão, em vez de desaparecer ao salvar uma tentativa. |
| `GET /api/funcionarios/:id/evidencias-fora-contrato/:data` | Estado com `foraContrato`, `temEvidencia`, `revisao`, `conferida` e `historico`. Data ISO. Leitura sem mutação. |
| `POST` no mesmo caminho | `{ decisao, observacao, confirmar, revisao }`; decisões `CONFIRMAR_FORA_CONTRATO` / `MANTER_PENDENTE`. Confirmação deve ser booleano `true` na primeira. Retorna estado atualizado; validações ou rollback retornam HTTP 400. |
| Competência, `dias[].evidenciaForaContrato` | Acrescenta `conferida`, `revisao`, `historico`; `precisaRevisao` passa a respeitar a decisão atual. |
| Sincronização individual | Acrescenta `regraVinculo`, opcional `cartaoExternoIndisponivel`/`aviso`; `evidenciasForaContrato` passa a listar as evidências ainda pendentes de decisão. Cartões/horários completos continuam no cartão da competência. |
| Resultado do lote | `sincronizados[].regraVinculo` documenta a seleção. Ambiguidades externas sem cadastro local usam `pendencias[].funcionarioId = null`. Indisponibilidade com registros locais aparece em `ignorados`, nunca como cartão importado. |

Os endpoints existentes continuam disponíveis. Decisões não alteram marcações nem admissão/desligamento. Erros SQL e respostas externas brutas não são enviados à tela; identificadores pessoais e credenciais não devem ser colocados na observação.

## Arquivos alterados

- `src/database/obra-nao-concluida.repository.ts`: lista, busca, raízes, descendentes e validação do atendimento.
- `src/database/formacao.repository.ts`: persistência da origem, rastreabilidade e exclusão mútua no encerramento.
- `src/database/obra-planejada.repository.ts`: pendências do catálogo com a mesma regra de atendimento.
- `src/database/database.ts`: migração transacional da auditoria de evidências.
- `src/services/evidencia-contrato.service.ts`: revisão dos dados, decisão, histórico e proteção de fechamentos.
- `src/services/secullum.service.ts`: resolução por período, histórico individual/lote e indisponibilidade sem importação destrutiva.
- `src/services/competencia.service.ts`: decisão do RH na pendência diária, preservando cálculos.
- `src/server.ts`: novos endpoints e mensagens da sincronização individual.
- `public/equipes.html`: seção de obras e preenchimento para reescalação, com recursos novos.
- `public/competencia.html`: diálogo, histórico e selo de conferência.
- `public/rh.html`: classificação de indisponibilidade e dados preservados.
- `tests/obras-nao-concluidas.test.mjs`, `tests/obras-planejadas.test.mjs`, `tests/planejamento-interface.test.mjs`, `tests/secullum-contrato.test.mjs`: cenários novos e expectativas ajustadas às regras solicitadas.
- `tests/helpers/operacional-preview.mjs`: prévia isolada com `--pendencias`.
- Este documento e o apontamento em `docs/secullum-vinculo-contratual.md`.

## Validação manual

1. Em uma base de homologação, crie uma escalação com uma obra planejada e duas manuais. Marque apenas uma como executada e encerre explicitamente. Em Planejamento, confira somente as duas não executadas, sem novos registros no catálogo.
2. Mude semana/mês da consulta normal. As pendências antigas permanecem. Busque por cliente, serviço, localização, observação e `#número`; confira ordenação e estado vazio. Repita em tela estreita.
3. Clique em “Escalar novamente”. Confira Obra 1, observação específica, datas atuais sugeridas, pessoas/veículos/terceirizados sem seleção anterior e modalidades desmarcadas. Escolha novos recursos.
4. Salve rascunho, salve/cancele uma tentativa e encerre outra sem executar a obra: a mesma pendência permanece, com tentativas identificadas. Conclua uma tentativa com a obra marcada: somente a raiz correspondente sai da seção. A escalação original continua com a obra desmarcada e mostra onde foi reescalada.
5. Prepare duas tentativas da mesma raiz em abas diferentes. Conclua a primeira com execução e tente concluir a segunda: ela deve ser recusada, mantendo o estado anterior. Reutilize uma seleção antiga e confirme a recusa no backend.
6. No Secullum simulado/homologação, configure contrato antigo encerrado antes da competência e único contrato atual do mesmo CPF/PIS. Sincronize: deve importar normalmente e registrar a regra, sem exigir exclusão do histórico. Repita com vínculo futuro e com desligado válido na competência anterior.
7. Simule vínculos simultâneos, CPF/PIS conflitantes, datas insuficientes e dois bancos autorizados. Confira revisão manual e ausência de cálculo com outro identificador por tentativa.
8. Prepare desligamento efetivo em **14/10/2026**, batida preservada de **15/10** e HTTP 400 “Funcionário não localizado”. Confira a classificação de indisponibilidade, horários locais intactos e zero horas/faltas/carga em 15/10. Não altere a rescisão.
9. Abra a conferência e cancele: nada deve mudar. Tente confirmar sem observação e sem checkbox: recusa. Registre “Manter pendente”: continua para revisão. Confirme com observação: selo conferido, histórico/data/responsável e horários preservados. A pendência daquele dia deve sair.
10. Altere uma evidência de homologação depois de conferida e tente usar uma tela antiga: a decisão exige recarga/revisão. Tente conferir dia dentro do contrato e competência fechada: recusa e histórico preservado.
11. Confira competência, mensal, faltas e Excel antes/depois da decisão: o ponto pós-rescisão não aumenta nenhum total. Uma competência sem outras pendências pode ser fechada; fechamentos anteriores permanecem intactos.
12. Simule indisponibilidade sem cartão local no período: revisão permanece e orienta procurar a origem/relatório da empresa.

Prévia operacional opcional: `node tests/helpers/operacional-preview.mjs --pendencias`. Usa SQLite temporário, sem iniciar integrações. Para encerrar, use `node tests/helpers/operacional-preview.mjs --encerrar http://127.0.0.1:PORTA/__teste/encerrar`, com a porta impressa pela prévia.

## Verificação automatizada

Execute `npm ci`, `npm test`, `npm run build` e `git diff --check`. Os testes cobrem contratos históricos/futuros/conflitantes, recortes, preservação de dados, decisão e rollback, fechamento, relatórios/Excel, obras manuais/planejadas, tentativas legadas, seleção desatualizada e atendimento duplicado. A interface é exercitada com handlers reais e DOM simulado. A inspeção visual em navegador fica para homologação: não havia navegador conectado disponível nesta sessão.

Resultado nesta entrega: `npm ci` concluído; **131 testes aprovados**, nenhum erro; `npm run build` e `git diff --check` aprovados. Também foi validada a sintaxe dos scripts das três telas modificadas. Instalação e suíte precisaram executar fora do sandbox porque o ambiente bloqueava processos filhos com `spawn EPERM`.
