# Conclusão por obra e retificação

O card de uma escalação salva e aberta oferece **Concluir escalação**. O modal reúne todas as obras, materiais/etapas, observações e data final. Cada obra exige resultado explícito. O resumo pede confirmação antes de enviar qualquer alteração. Cancelar, fechar por Esc, cancelar a confirmação ou receber erro mantém o banco intacto.

Escalações encerradas oferecem **Retificar resultado** no mesmo modal. A justificativa complementar tem no mínimo 10 caracteres. A edição comum permanece bloqueada. Resultados anteriores e novos, obra, escalação, justificativa e horário ficam no histórico `RETIFICACAO_RESULTADO`. O histórico da obra planejada também recebe a correção.

## Corrigir a escalação #78 pela interface

1. Em Operacional → Escalações cadastradas, consulte o período da escalação #78 e localize seu card encerrado.
2. Clique em **Retificar resultado**.
3. Identifique cada obra por nome, cliente e localização. Para a Obra 1, escolha **Concluída**. Para a Obra 2, mantenha **Não executada — devolver ao Planejamento**. Se existirem resultados legados sem seleção, informe explicitamente o resultado correto de todas as obras.
4. Preencha: “Obra 1 foi concluída, mas foi registrada como parcial por engano. Obra 2 não foi executada.”
5. Clique em **Revisar e confirmar**, confira o resumo e confirme. A pendência da Obra 1 deixa a lista ativa; a da Obra 2 permanece. O histórico anterior continua disponível.

Se houver tentativa dependente aberta, cancele essa tentativa e reabra a retificação. Etapas dependentes já concluídas exigem revisão da cadeia antes de corrigir a origem; a operação é bloqueada integralmente. Não é necessário SQL nem excluir histórico. Este trabalho não aplicou nenhuma correção ao banco empresarial.

## Contratos e consistência

- `PATCH /api/formacoes/:id/conclusao`: `{ confirmar: true, revisaoObras, dataFim: 'AAAA-MM-DD', obras: [{ obraId, resultado, materialEntregue?, observacao?, confirmarEntregaParcial?, confirmarOutrasEntregas? }] }`.
- `PATCH /api/formacoes/:id/retificacao-resultado`: os mesmos resultados/revisão/confirmação, com `justificativa` obrigatória; não altera a data final.
- O endpoint anterior `/encerramento` passa a exigir o mesmo contrato completo de conclusão; clientes antigos sem resultados/confirmação recebem erro, sem gravação.
- `/resultados-etapas` permanece compatível para registros em escalações abertas; não encerra nem cria pendência acionável. A interface usa somente a operação unificada.
- Resultados: `COMPLETA`, `PARCIAL`, `NAO_REALIZADA`. Todas as obras precisam constar exatamente uma vez. Valores inválidos e revisão antiga são recusados. Conflito de revisão retorna HTTP 409; demais validações, HTTP 400.
- A operação externa usa `BEGIN IMMEDIATE`; resultados e encerramento usam savepoints internos. Qualquer falha reverte resultados, encerramento e históricos. A revisão inclui o último evento do histórico, protegendo inclusive retificações repetidas sem mudança de resultado.
- O resultado explícito prevalece sobre o booleano legado; obras antigas sem resultado continuam compatíveis com `concluida`. Novas gravações sincronizam ambos.
- Pendências continuam derivadas por ID da obra original: somente parciais/não executadas em escalações encerradas, sem linha ativa duplicável. Nova tentativa concluída atende a raiz; cancelar/excluir tentativa não muda seu resultado original. Retificar a origem muda a lista ativa sem apagar o histórico.
- Retificações que mudem resultado são bloqueadas quando existem reescalações/etapas dependentes não canceladas. Dados de RH, jornadas, datas, recursos e integrações não são reescritos pela retificação.

## SQLite e arquivo de auditoria

A inicialização adiciona, idempotentemente, `arquivos_pendencias_obras`, com ID da origem, motivo, snapshot JSON, horário e unicidade por origem/motivo. Não há limpeza destrutiva nem alteração dos resultados antigos. Ao reconciliar a lista, origens com vínculo inválido ou planejamento cancelado são registradas com motivo técnico e não viram ações de reescalação. O filtro considera o estado atual, permitindo voltar a agir se o cadastro for legitimamente retomado.

A exclusão com prévia continua usando `exclusoes_operacionais`, agora com snapshots completos das obras, escalações, integrantes, terceiros, veículos e históricos. O arquivo é persistido na mesma transação da remoção operacional. As proteções contra dependências externas e dados de Rastreador/fechamento permanecem. O aviso explica que excluir uma reescalação não retifica sua origem.

## Arquivos e validação manual

Backend: `src/database/formacao.repository.ts`, `obra-nao-concluida.repository.ts`, `fluxo-obra.repository.ts`, `exclusao-operacional.repository.ts`, `database.ts` e `src/server.ts`. Interface: `public/equipes.html`, `public/assets/fluxo-operacional.js` e `.css`. Testes: conclusão, comunicação, pendências, navegador e helpers da prévia SQLite temporária. O teardown do Playwright encerra explicitamente apenas essa prévia para evitar processo pendurado no Windows.

Em desktop e celular, testar duas obras com resultados diferentes, todas completas e nenhuma executada; verificar lista ativa por obra, origem, cliente, motivo e histórico. Cancelar o modal e o resumo; simular data inválida e erro de API; verificar ausência de gravação parcial. Retificar parcial → completa → parcial e conferir uma única pendência e histórico preservado. Abrir duas abas com a mesma revisão: apenas a primeira operação deve salvar. Cancelar/excluir tentativa e conferir origem preservada e possibilidade de reescalar. Repetir entregas parciais/completas, montagem e equipe extra; conferir Comunicação e relatórios.

Validações automatizadas: `npm.cmd ci`, `npm.cmd run build`, `npm.cmd test`, `npm.cmd run test:browser`, `npm.cmd audit` e `git diff --check`. As suítes usam SQLite temporário e bloqueiam integrações externas; não iniciam o servidor de produção.

Resultado: 228 testes de backend/integração e 26 cenários de navegador aprovados, nos projetos desktop e celular; audit sem vulnerabilidades. As 15 verificações de conclusão foram repetidas após ampliar a simulação de falha na retificação, todas aprovadas. Capturas de desktop e celular foram inspecionadas, incluindo rolagem do modal e ações visíveis no rodapé.
