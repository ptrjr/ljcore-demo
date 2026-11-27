# Troca no mesmo dia, ordenação e período sugerido

## Troca de recurso no dia do encerramento

A sobreposição continua inclusiva. Há uma única exceção no cálculo de conflitos: a escalação encontrada precisa estar `CONCLUIDA`, possuir `data_fim` real e essa data deve ser exatamente igual ao início da escalação sendo criada ou editada. A exceção é aplicada individualmente às consultas de veículos, funcionários e terceirizados que compartilham o mesmo recurso.

Exemplo: encerramento real em 14/10 e nova escalação iniciando em 14/10 permite a troca. Encerramento em 15/10, simples previsão até 14/10, escalação aberta ou pausada e sobreposição de mais dias continuam sendo conflitos. O fluxo atual de confirmação desses conflitos permanece no backend e na interface. Canceladas continuam fora do cálculo.

Os fragmentos SQL em `src/database/troca-escalacao.repository.ts` centralizam a condição do encerramento real e a identificação da sucessora. A prioridade exige que a sucessora esteja salva (`LIBERADA` ou `APROVADA`), não cancelada e comece exatamente naquela data. Rascunhos não deslocam registros de escalações existentes.

## Rastreador e relatórios

- `listarFormacoesAtivasNaData` apresenta os inícios mais recentes primeiro. Quando o veículo principal da escalação encerrada está na nova escalação daquele dia, a antiga deixa de ser candidata ao processamento automático. Os demais dias mantêm sua elegibilidade anterior.
- A análise individual de jornadas aplica a mesma regra ao veículo principal, pois é dele que o serviço lê os eventos do Khronos. Tentar analisar a antiga no dia da transferência informa que deve ser analisada a nova. Isso também protege a análise por período, que utiliza o mesmo serviço para cada dia.
- A competência mensal resolve a troca **por funcionário**. Na data da troca, a jornada antiga não pode prevalecer sobre a nova nem servir de substituta se a jornada nova ainda estiver pendente. O funcionário que ficou na escalação anterior conserva seus registros. Uma troca apenas de integrante não impede a análise do veículo antigo, que continua atendendo os demais integrantes.
- Se duas escalações começaram e terminaram no mesmo dia, o maior ID desempata as encerradas. Isso evita exclusão recíproca e mantém a última tentativa como candidata. Uma sucessora ainda aberta tem prioridade sobre a encerrada.
- Cancelar a sucessora remove sua prioridade. Jornadas de escalações canceladas não participam da competência.

Relatórios mensais, faltas, fechamento, banco de horas e exportações Excel utilizam a competência mensal, diretamente ou por meio do relatório mensal, e recebem essa mesma escolha diária. Não foi criada uma regra separada em cada relatório.

Nenhuma jornada, ajuste manual, conferência ou histórico é apagado, movido ou reclassificado. Consultas explícitas por ID da escalação continuam mostrando seus registros históricos. Registros manuais antigos podem ser consultados e revisados no fluxo existente; a seleção diária para cálculo e a geração de análises priorizam a nova escalação conforme o recurso transferido. Fechamentos mensais já gravados permanecem preservados.

## Ordem dos cards

`listarFormacoes()` usa `atualizado_em DESC, id DESC`. A consulta por período filtra essa lista sem mudar sua ordem. A tela usa os mesmos campos ao renderizar respostas de alterações individuais, sem precisar recarregar a página e sem renumerar escalações.

Novas gravações do campo `atualizado_em` usam precisão de milissegundos no mesmo formato UTC do SQLite. Valores antigos continuam válidos, sem migração ou reescrita. Em igualdade de timestamp, o maior ID aparece primeiro.

## Período sugerido para uma nova escalação

O cálculo usa o calendário local do navegador:

| Hoje | Início sugerido | Término sugerido |
| --- | --- | --- |
| Segunda a quinta | Amanhã | Sexta da mesma semana |
| Sexta, sábado ou domingo | Próxima segunda | Sexta dessa próxima semana |

Aplica-se na abertura de formulário novo e ao limpar. Antes de recalcular após **Limpar**, o formulário deixa de estar em edição e remove o vínculo selecionado. A função não sobrescreve datas enquanto uma escalação está sendo editada ou há obra planejada selecionada. Selecionar outra obra planejada preserva as datas atuais, e o usuário continua podendo ajustá-las manualmente.

## Homologação local

1. Encerre uma escalação em 14/10 e crie outra em 14/10 com o mesmo veículo, integrante ou diarista. Não deve aparecer conflito referente à escalação encerrada. Repita com previsão de término, pausa, duas abertas e encerramento real em 15/10: o conflito deve permanecer.
2. Registre jornadas nas duas escalações no dia 14. Na competência do funcionário transferido, confira a escalação nova, mesmo se a jornada antiga tiver sido registrada depois. Um funcionário não transferido deve manter a jornada antiga. Sem jornada na nova, o funcionário transferido deve apresentar a pendência correspondente, sem reutilizar a antiga.
3. Tente analisar o veículo transferido pela escalação antiga no dia 14: o sistema deve orientar a análise da nova. Os registros históricos devem continuar disponíveis.
4. Cadastre duas escalações com inícios diferentes. Edite a mais antiga e confira que sobe ao topo, mantendo o número, tanto na lista geral como no filtro por período.
5. Abra e limpe o formulário nos diferentes dias da semana. Na quinta, a sugestão deve ser sexta a sexta; de sexta a domingo, segunda a sexta seguintes. Edite uma escalação e selecione um planejamento com datas manuais para confirmar que permanecem preservadas.

Testes automatizados usam bancos SQLite temporários e cobrem recursos isolados, conflitos reais, confirmação existente, prioridade diária e relatórios via competência, canceladas, rascunhos, trocas sucessivas, criação/edição, consulta por período, desempate, todos os dias da semana, viradas de mês/ano e ano bissexto. Não há mudança de esquema, migração destrutiva, autenticação ou infraestrutura.
