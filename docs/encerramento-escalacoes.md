# Encerramento de escalações e reescalação de obras

O checkbox registra a execução de cada obra e salva imediatamente. O botão **Concluir** encerra a escalação sem alterar os checks. Após o encerramento, a escalação e seus checks ficam bloqueados, inclusive quando nenhuma obra foi executada.

## Contrato da API

As dispensas de resultado/revisão descritas abaixo valem para registros legados. No [fluxo de entregas e montagem](fluxo-entregas-montagem.md), cada obra exige resultado explícito e o encerramento sempre exige a revisão atual, inclusive quando todas as etapas foram completas.

`GET /api/formacoes/:id` retorna a formação com `revisaoObras`, calculada pelo servidor a partir dos IDs, ordem, identificação e conclusão das obras persistidas. A interface consulta essa rota antes de concluir.

`PATCH /api/formacoes/:id/encerramento` continua recebendo `dataFim` em `AAAA-MM-DD`.

- Todas as obras concluídas: `{ "dataFim": "2026-10-14" }`.
- Há pendências: exige `confirmarPendencias: true` (booleano literal) e a `revisaoObras` obtida na consulta atual.

```json
{
  "dataFim": "2026-10-14",
  "confirmarPendencias": true,
  "revisaoObras": "<valor retornado pelo servidor>"
}
```

Sucesso mantém a resposta `{ mensagem, formacao }`. Erros de confirmação retornam HTTP **409**, sem gravar alterações:

```json
{
  "erro": "Confirme o encerramento com obras não concluídas.",
  "codigo": "OBRAS_PENDENTES",
  "revisaoObras": "<revisão atual>",
  "obrasPendentes": ["<objetos das obras atuais, com ID, nome, serviço e cliente>"],
  "formacao": "<objeto da formação atual>"
}
```

`CONFIRMACAO_OBRAS_DESATUALIZADA` tem a mesma estrutura e indica revisão ausente ou diferente com confirmação explícita. A tela consulta novamente, mostra a situação atual e solicita novo aceite. Mesmo se todas as obras tiverem passado a concluídas, uma confirmação antiga é rejeitada. Strings como `"true"` não confirmam pendências.

A transação `BEGIN IMMEDIATE` começa antes da leitura das obras e das validações persistidas. Validações de data e jornadas manuais, conferidas ou ajustadas continuam vigentes. Erros de validação retornam 400; falhas de persistência ou histórico desfazem a transação. O histórico de conclusão contém os mesmos estados reais das obras antes e depois. Repetir o encerramento já efetuado com a mesma data continua idempotente.

## Planejamento e tentativas

Uma obra vinculada, não concluída, em escalação encerrada aparece como `PENDENTE_REESCALACAO`. O filtro padrão **A escalar** inclui esse status, e também há um filtro específico. Cadastros de planejamento explicitamente cancelados permanecem cancelados.

O novo campo SQLite `obras_formacao.reescala_obra_id` aponta para a tentativa anterior que a nova escalação atende. O servidor determina esse vínculo automaticamente, usando a pendência mais antiga disponível do mesmo cadastro. O cliente não escolhe nem envia esse campo.

- Uma tentativa salva atende uma pendência; outra pendência independente permanece visível.
- Rascunhos não atendem pendências. Ao salvar um rascunho anterior à falha, o vínculo é recalculado. Se outro registro já tiver atendido sua pendência, o salvamento exige revisão do planejamento.
- Cancelar a nova tentativa disponibiliza sua pendência anterior novamente.
- Encerrar a nova tentativa sem executar gera a próxima pendência na cadeia; executar com sucesso encerra essa cadeia, preservando todas as tentativas anteriores.
- Editar a mesma tentativa mantém seu vínculo. Trabalhos abertos já existentes não são associados retroativamente a uma falha posterior.
- A contagem de escalações do planejamento inclui vínculos salvos abertos e encerrados com a obra concluída; tentativas encerradas sem execução não contam como atendimento.

Nenhum cadastro planejado é duplicado e nenhuma escalação anterior é alterada. **Escalar equipe** numa pendência inicia um formulário novo, após aviso de descarte do formulário atual. Somente nome, cliente, serviço, localização e observações vêm do cadastro planejado; equipe, líder, pessoas e veículos devem ser escolhidos novamente. As datas recebem o padrão de uma nova escalação e podem ser ajustadas, sem copiar as datas anteriores nem as previsões antigas do planejamento.

A migração adiciona uma coluna opcional e um índice sem reclassificar registros existentes. A migração histórica de `concluida`, executada somente quando essa coluna não existe, permanece preservada. Não há mudanças em autenticação, hospedagem ou infraestrutura.

## Validação automatizada

`npm ci` e os 63 testes anteriores passaram antes da implementação. `npm test` compila o TypeScript e executa a suíte completa. Os novos cenários cobrem conclusão total, parcial e nenhuma executada; 409 da rota real; revisão desatualizada; cancelamentos de modal/data; recuperação da verdade persistida após falha de resposta; datas inválidas; rollback de histórico; bloqueios; migrações; filtro padrão; origem dos campos; múltiplas obras e cadeias de tentativas, incluindo rascunhos e cancelamentos. Os testes de persistência usam SQLite temporário, sem tocar no banco em uso.

## Roteiro manual de homologação local

1. Em uma base local de testes, cadastre três clientes/serviços no Planejamento. Escale os três na mesma equipe e inicie o serviço. Marque duas obras; recarregue a tela e confirme **2 de 3 concluídas**.
2. Clique em **Concluir**. Confira a identificação da terceira obra e o aviso dos checks bloqueados. O foco inicial deve estar em **Voltar e revisar**. Acione esse botão e também teste Esc: nada deve ser encerrado ou marcado.
3. Repita e escolha **Encerrar com obras pendentes**. Cancele a data; repita com uma data inválida. Nada deve mudar. Finalmente informe uma data válida: a escalação fica concluída com dois checks marcados e um desmarcado, todos bloqueados. O rótulo **Obra não concluída** permanece visível.
4. Abra Planejamento no filtro padrão. Somente a obra não executada deve retornar como **Pendente de reescalação**. Confira seus dados, inicie uma nova escalação e confirme que recursos e datas da escalação anterior não são reutilizados. O cadastro planejado deve manter o mesmo ID.
5. Salve a nova tentativa e depois cancele-a: a pendência deve reaparecer. Escale novamente, marque a obra e conclua: a pendência deve desaparecer sem alterar o histórico anterior.
6. Repita com nenhuma obra marcada. O modal deve avisar que nenhuma foi executada. Repita com todas marcadas: deve pedir somente a data final.
7. Em duas abas, abra a confirmação na primeira e altere um check na segunda antes de confirmar. A primeira deve mostrar a situação atual e solicitar confirmação novamente, sem encerrar silenciosamente.
8. Teste duas escalações independentes do mesmo cadastro, encerradas sem executar. Reescalar uma delas deve deixar a outra pendência visível; concluir ambas as novas tentativas deve resolver as duas.
9. Copie uma escalação: a saudação e o conteúdo de Comunicação permanecem os mesmos, sem incluir checks. Confira também as validações existentes de jornadas protegidas no Rastreador.

Entrega apenas na `develop`, sem merge para `main` e sem atualização do computador da empresa.
