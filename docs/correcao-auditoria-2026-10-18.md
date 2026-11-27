# Correção da auditoria de 18/10/2026

Referência inicial: `[commit interno]`, branch `develop`, árvore inicialmente limpa. A auditoria é evidência; as regras autorizadas vêm do pedido do usuário. Nenhum banco empresarial foi aberto e nenhuma integração real foi executada.

## Etapa 1 — RH e integridade

- A1: corte oficial inclusivo 25–24, centralizado em `periodo-competencia.service.ts`, inclusive equivalente SQL. Cartões externos continuam aceitos; só os dias do corte entram no cálculo. Pendências consultam uma única competência. Expectativas antigas de testes foram atualizadas porque 24–25 era a regra defeituosa.
- A2: triggers SQLite protegem marcações, cartões, jornadas, ajustes, decisões e vínculos de competências fechadas no momento da gravação, inclusive exclusões. O período documental do snapshot antigo também é protegido. A rejeição propaga o mês protegido e faz rollback das transações existentes. Não há reabertura automática.
- A4: intervalos em `contratos_funcionario`, preservando os IDs dos funcionários e todas as evidências. O legado recebe somente as datas já existentes; admissão ausente é sinalizada para revisão. Desfazer desligamento restaura continuidade; recontratar exige nova admissão posterior ao vínculo encerrado. Nova folha é um cadastro separado: não há associação por nome nem identidade confiável persistida que autorize fundi-la automaticamente.
- A13 (pré-requisito das migrações): banco existente com versão anterior recebe snapshot validado antes da primeira alteração do esquema. Falha aborta a inicialização. `user_version=20261018` evita repetir esse checkpoint sem nova versão. Demais melhorias de backup seguem na etapa de operação.

Validação nesta etapa: 175 testes aprovados, zero falhas; build aprovado. Os bancos dos testes são criados em pastas temporárias. A reconstrução de uma tabela legada no teste usa `legacy_alter_table` enquanto o nome original está temporariamente ausente, preservando os novos triggers.

## Conferência humana de dados antigos

`GET /api/diagnosticos/fechamentos-corte` lê os snapshots e lista cortes divergentes ou sem período documentado. Não altera nem recalcula valores. Conferir dias 24/25, cartões originais, faltas, banco de horas e decisões do RH antes de qualquer decisão financeira externa. Recontratações antigas que apagaram desligamentos não podem ser reconstruídas sem documentos: conferir com RH e Secullum, sem inventar datas. O histórico contratual mostra datas desconhecidas.

## Etapa 2 — Operacional

- A3: modal e payload de resultados contêm apenas obras gerenciadas. Manuais/legadas conservam seus checks na mesma escalação.
- A5: PATCH completo exige `revisaoObras`; conflito retorna HTTP 409, `REVISAO_FORMACAO_DESATUALIZADA` e estado atual. A comparação é repetida na transação. A revisão inclui datas, situação, recursos, observações e obras. O formulário permanece preenchido e sua revisão antiga não é atualizada silenciosamente.
- A6: validação de nova etapa é diferente da validação de execução existente. Cadastro cancelado não recebe etapas novas; execuções já salvas registram resultados e encerram. O cadastro continua CANCELADO e nenhuma montagem futura é criada.
- A10: entrega única recusa segunda viagem ativa. Múltiplas viagens são permitidas. Resultado completo com outras viagens abertas exige confirmação identificando-as; montagem só libera após encerramento de todas. Nenhuma viagem é cancelada ou concluída automaticamente. O atendimento do fluxo considera a entrega final de outra viagem sem criar pendência residual.
- A11: confirmação enumera completas, parciais, não realizadas e sem resultado, com clientes e consequência. Parcial teve execução e exige continuidade; não há orientação para checks ocultos.

Validação: 182 testes aprovados, zero falhas; build aprovado. As expectativas antigas de texto foram substituídas pelo resumo por resultado, acrescido de regressão independente da entrega parcial. Testes de navegador serão adicionados na etapa 4.

## Etapa 3 — Rastreador e relatórios

- A7: obras manuais são agrupadas pela raiz de reescalação, nunca pelo texto. Histórico conserva tentativas; contagens de obras únicas e tentativas são distintas e o atendimento usa a regra da fila. O período filtra tentativas por suas datas; o estado geral é explicitamente **atual**, podendo refletir uma execução posterior. Isso aparece na tela e na API.
- A8: análise, gravação, confirmação e ajuste compartilham datas individuais das obras, fim real, previsão e transferência do veículo no mesmo dia. Fora da previsão, intervalo sem obra ou fim de semana exigem confirmação e motivo de 5–2000 caracteres. A exceção fica na jornada e é reaplicada ao conferir/ajustar. Após fim real ou transferência, a gravação é bloqueada. Nenhuma jornada foi criada por migração.
- A9: calendário real, HH:MM, ordem, sobreposição e pares completos para conferência. Rascunho não conferido pode manter um par incompleto para revisão. Cadastro não suporta atravessar meia-noite: isso é recusado explicitamente. Erros de horário retornam campos; jornadas antigas inválidas permanecem visíveis, pendentes e fora das horas conferidas. Importações também recusam datas impossíveis.
- Migração aditiva: `jornadas_rastreador.excecao_periodo` e `motivo_excecao`; versão de esquema 20261019. Evidências antigas de transferência nos testes passaram a ser inseridas como legado, acompanhadas da comprovação de que a API agora recusa novas gravações equivalentes. Testes de encerramento no domingo declaram a exceção e seu motivo.

Validação: 186 testes aprovados, zero falhas; build aprovado.

## Etapa 4 — Operação e qualidade

- A12: timeout e até três tentativas HTTP; fila persistente por unidade/data, recuperação de lacunas em lotes e singleflight. Agendador separa tentativa de sucesso, respeita atraso e até três rodadas automáticas por dia. Histórico permanece PARCIAL enquanto houver lacunas, inclusive dias ainda não enfileirados. Cobertura e falhas aparecem no Rastreador. A coleta não cria jornadas; o agendador pode ser parado aguardando a coleta em andamento.
- A13: snapshots validados localmente e em destino externo opcional; falhas visíveis em Configurações; restauração somente para destino novo separado; retenção após sucesso, protegendo pré-migrações. Falha de checkpoint obrigatório aborta antes de mutação do esquema; banco de versão futura é recusado. Versão final: `user_version=20261020`.
- A14: links restantes removidos; módulo Aprovações preservado. A mudança permanece pequena, sem reestruturar toda a navegação.
- A15: CI em push/PR de develop e main, Node 24, instalação limpa, build/testes e Chromium. Servidor de navegador usa rotas reais em VM e banco temporário; integrações externas são proibidas.
- A16: proxy-addr 2.0.8 e uuid 11.1.1 via override restrito de ExcelJS, preservando ExcelJS 4.4.0. Leitura/exportação, fórmulas, estilos e o caminho de ícones que usa v4 foram verificados. Audit final sem vulnerabilidades.
- Regressões finais: consulta histórica após recontratação preserva o vínculo atual e a lacuna; remoção externa de desligamento conhecido exige revisão explícita. Decisões RH dependem dos intervalos adjacentes à evidência, sem invalidar por contratos distantes. Proteções incluem o limite documental antigo do snapshot. Editor mostra a versão atual para comparação sem apagar o formulário.

Validação final: instalação limpa aprovada; 202 testes aprovados, zero falhas; build separado aprovado; dez cenários de navegador desktop/celular aprovados; diff sem erros; audit com zero vulnerabilidades. A matriz, os limites de compatibilidade e os procedimentos de homologação/retorno estão em [homologacao-auditoria-2026-10-18.md](homologacao-auditoria-2026-10-18.md). Não foi utilizado o banco da empresa nem foram configuradas contas externas.
