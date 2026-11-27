# Equipe extra: Khronos e Excel (5.5)

Implementado em develop. O vínculo usa `obras[].obraPlanejadaId`, sem inferência por cliente, endereço ou serviço. Cada escalação conserva ID, datas, integrantes, veículos e jornadas próprios.

## Contrato e migração

POST e PUT de formações aceitam `obras[].equipeExtra: boolean` (opcional, padrão false). GET devolve o booleano. Uma equipe extra exige obra planejada e não pode declarar `reescalaObraId`. Na edição com ID da obra, omitir o indicador preserva seu valor. A identificação integra a revisão otimista da escalação.

A inicialização do banco adiciona `obras_formacao.equipe_extra INTEGER NOT NULL DEFAULT 0 CHECK(equipe_extra IN (0,1))` apenas quando ausente. Registros anteriores ficam sem a marcação; não são classificados por aproximação. A gravação ocorre na transação existente de escalação/obras. Teste em SQLite temporário reinicializa o banco duas vezes e verifica a preservação do indicador.

## Integrações e relatórios

A coleta Khronos continua por unidade/veículo; o processamento das jornadas continua por `formacao_id` e data. O vínculo com obra planejada não participa dos filtros de exclusão. Escalações originais e extras são selecionadas separadamente. Equipes mistas mantêm somente funcionários cadastrados em `integrantes_formacao`; diaristas não viram funcionários. Veículo terceirizado ou ausência de integrantes próprios torna o rastreamento inaplicável, sem colocar a escalação na fila automática de análise.

O seletor do Rastreador identifica EQUIPE EXTRA. O Excel mensal inclui a aba ESCALAÇÕES, após as abas existentes: uma linha por escalação/obra no mês civil solicitado, com número, indicador, ID da obra planejada, obra, cliente, período, encerramento, situação, veículos, líder, próprios e terceiros separados e aplicabilidade. Inclui também canceladas (com situação explícita) e terceirizadas. Não depende de cartão Secullum nem agrupa escalações da mesma obra. As abas de horas individuais mantêm seu cálculo atual.

Conflitos envolvendo equipe extra não podem ser liberados por `confirmarConflitos`, inclusive quando uma escalação original tenta ocupar um recurso da extra. Valem os períodos de conflito já existentes. O status global da obra continua seguindo as regras existentes do planejamento; este item não altera conclusão, cancelamento ou a gestão de etapas.

## Validação manual

1. Criar uma escalação original vinculada a uma obra planejada. Pela API, criar outra com o mesmo `obraPlanejadaId` e `equipeExtra:true`, mas com funcionário e veículo próprios distintos. Informar a versão atual da obra planejada e o período de cada equipe.
2. No Rastreador, conferir os dois números separadamente e a marcação EQUIPE EXTRA. Selecionar um dia útil encerrado dentro do período de cada escalação. Com veículos vinculados à Khronos e histórico disponível, analisar cada número separadamente.
3. Exportar o Excel mensal em Relatórios e conferir as duas linhas na aba ESCALAÇÕES, incluindo nomes, veículo, obra e cliente. Conferir também os cálculos individuais existentes.
4. Tentar salvar a extra com veículo ou funcionário da original em período sobreposto: deve rejeitar mesmo com confirmação de conflitos. Repetir na direção inversa.
5. Adicionar diarista à equipe própria: somente funcionários próprios devem aparecer na análise. Experimentar veículo terceirizado e equipe totalmente terceirizada: não devem aparecer na fila automática, mas devem constar no Excel.
6. Cancelar a extra e conferir que a original continua disponível e que o Excel registra a situação da extra separadamente.

## Limites e arquivos

A base técnica deste documento foi complementada pelo botão e pelo preenchimento do formulário descritos em [Pacote operacional — interface](pacote-operacional-interface.md). Cadastros antigos precisam ser identificados explicitamente; o sistema não tenta adivinhar quais eram extras. Não foi feita chamada real à Khronos ou ao Secullum, nem alteração direta do banco empresarial. A validação de credenciais e dados reais continua necessária antes do uso em produção.

Arquivos: `src/database/database.ts`, `src/database/formacao.repository.ts`, `src/services/relatorio-excel.service.ts`, `public/rastreador.html`, `tests/obras-planejadas.test.mjs` e este documento.

## Verificações executadas

- `npm.cmd ci`: concluído, 198 pacotes instalados, zero vulnerabilidades.
- `npm.cmd run build`: concluído. Também executado pela suíte completa após o último ajuste.
- `npm.cmd test`: 203 testes aprovados, zero falhas (última execução: 20,836 s).
- `npm.cmd run test:browser`: 10 aprovados, zero falhas, desktop e celular (24,2 s). Chromium instalado após a primeira execução indicar ausência do navegador.
- `npm.cmd audit`: zero vulnerabilidades.
- `git diff --check`: sem erros.

No PowerShell deste ambiente o wrapper `npm.ps1` é bloqueado pela política de execução; foi usado `npm.cmd`, sem alterar essa política.
