# Escalações terceirizadas e confirmação de pendências

Esta funcionalidade está integrada ao fluxo de entregas/montagem na `develop`. A [documentação da integração](integracao-operacional-rh.md) registra as resoluções e o roteiro Operacional + RH/Secullum.

Incluído nesta branch conforme confirmação do usuário para executar também o anexo. Não há implementação de login, usuários, permissões, hospedagem ou infraestrutura.

## Contrato da formação

POST/PATCH de formações aceitam dois booleanos opcionais e independentes: `equipeTerceirizada` e `veiculoTerceirizado`. Registros antigos recebem `false` para ambos.

- Equipe terceirizada: `liderId: null`; `integrantesIds: []` é válido, mas integrantes internos podem ser escolhidos explicitamente. Não se cria líder fictício.
- Veículo terceirizado: `veiculosIds: []`, sem vínculo interno e com `veiculoId: null` persistido. Não se cria veículo fictício.
- Equipe terceirizada com veículo próprio mantém a validação/conflitos do veículo; análise de ponto pelo Rastreador exige pelo menos um integrante próprio explicitamente escolhido. Equipe totalmente externa não gera análise de ponto. Equipe interna com veículo terceirizado mantém líder/integrantes e fica fora da análise Khronos.
- Flags omitidas em criação significam recursos internos; na edição preservam a modalidade atual. Ao voltar para recursos internos, as validações originais voltam a valer.
- Flags textuais e vínculos contraditórios são rejeitados. Jornadas já gravadas continuam bloqueando mudança dos recursos, inclusive das flags. Concluídas e canceladas continuam bloqueadas.

Administração, Planejamento, histórico e Comunicação mantêm a formação com identificação **Equipe terceirizada** e/ou **Veículo terceirizado**. Consultas usam joins opcionais para não omitir formações sem líder/veículo. A UI remove a obrigatoriedade do líder e desabilita veículos internos conforme o controle; o payload não envia os veículos internos eventualmente marcados enquanto o modo terceirizado estiver ativo.

Formações com veículo terceirizado não são candidatas à geração automática do Rastreador; análise individual, análise por período e gravação de jornadas rejeitam essa modalidade antes de consultar Khronos. Não é exigida unidade Khronos.

## Banco existente

São adicionados somente os dois indicadores operacionais com padrão zero. Como SQLite não permite relaxar `NOT NULL` por alteração simples de coluna, a tabela de formações é copiada dentro de transação para permitir referências nulas a líder/veículo. Copia todas as colunas e IDs, preserva a sequência AUTOINCREMENT, recria índices/triggers e valida contagem e chaves estrangeiras. Qualquer inconsistência desfaz a cópia; não há remoção de registros históricos ou cascata sobre filhos. A migração é idempotente e foi executada somente em bancos temporários durante os testes.

## Encerramento

Mantém o contrato existente: `dataFim` e, para obras não concluídas, `confirmarPendencias: true` com `revisaoObras` atual. A tela refaz a consulta antes de concluir; lista os nomes pendentes e explica que poderão voltar ao Planejamento. Se nenhuma foi executada, exige confirmar expressamente essa situação. **Voltar e revisar**, Esc e cancelamento da data não gravam nada. Não há ação padrão de aceite nem marcação automática de checks.

O backend mantém 409 para ausência de confirmação/revisão desatualizada, verifica novamente as obras dentro da transação, conserva os checks reais, rollback e histórico. Obras vinculadas e não executadas retornam ao Planejamento pelo fluxo existente, sem duplicar o cadastro planejado. Obras manuais sem vínculo não são transformadas silenciosamente em cadastro planejado.

## Homologação

1. Em base de testes, salve só terceirizados com ambos os controles marcados, líder vazio e nenhum veículo interno. Confira listagem, Planejamento, edição e cópia sem placa/líder inexistentes.
2. Teste as combinações equipe externa/veículo próprio e equipe interna/veículo externo. Desmarque os controles e confira a volta das exigências normais. Confirme que conflitos reais de recursos escolhidos continuam sendo apresentados.
3. No veículo externo, tente análise individual, por período e gravação manual no Rastreador: devem explicar a indisponibilidade sem exigir unidade Khronos ou executar acesso externo.
4. Conclua uma escalação parcialmente executada. Confira o aviso de retorno ao Planejamento, cancele/revise e confirme que nada mudou. Repita sem nenhuma obra marcada; aceite somente se nenhum serviço foi executado. Confira checks verdadeiros e bloqueados depois do encerramento.
5. Compare uma escalação antiga e seus filhos/histórico antes e depois da inicialização em cópia de testes. Confira IDs e próxima sequência. Nunca use o banco em produção para executar os testes automatizados.

Testes: `tests/escalacao-terceirizada.test.mjs`, cenários adicionais em `planejamento-interface.test.mjs` e `comunicacao.test.mjs`, além da suíte existente de conclusão de obras e proteção do Rastreador.
