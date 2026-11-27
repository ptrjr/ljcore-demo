# Integração de Operacional e RH/Secullum na develop

Integração de `fix/secullum-vinculo-contratual` (`88cdfd8`) na `develop` que continha `01d66f8`. Foi usado merge com `--no-commit --no-ff`, seguido de inspeção dos dois conteúdos e resolução manual dos blocos. Não foi usada estratégia global `ours`/`theirs`, nem checkout de um lado inteiro. O commit final tem os dois históricos como ancestrais. A `main` não foi alterada nem recebeu merge.

Os documentos originais continuam como referência de cada entrega:

- [Entregas e montagem/instalação](fluxo-entregas-montagem.md): modelo, APIs, exclusão protegida, migração e roteiro operacional completo.
- [Secullum e vínculo contratual](secullum-vinculo-contratual.md): sincronização, recortes, erros seguros e relatórios.
- [Obras não concluídas e conferência contratual](obras-nao-concluidas-e-conferencia-contratual.md): recontratação por competência e decisões do RH.
- [Escalações terceirizadas](escalacoes-terceirizadas.md): controles independentes e preservação de recursos.

## Conflitos resolvidos e decisões

| Arquivo | Conflito e resolução |
| --- | --- |
| `public/equipes.html` | A `fix` trazia reescalação e controles terceirizados já incorporados na entrega operacional. Preservados esses controles e a ampliação de `01d66f8`: tipo da etapa e transportadora nas mensagens, material no payload, resultados parciais na fila, líder/veículo opcionais somente nas entregas, tipo imutável na edição e reset correto do formulário. Não foram restauradas exigências de montagem para uma entrega. |
| `src/database/database.ts` | Dois blocos disputavam o final da inicialização. Combinadas as adições operacionais e a tabela/índice `decisoes_evidencias_contrato` na mesma transação `BEGIN IMMEDIATE`. Preservados todos os defaults, checks, FKs, índices, migrações anteriores e a reconstrução segura de recursos opcionais. Nenhum registro é convertido retroativamente em entrega. |
| `src/database/formacao.repository.ts` | As proteções de terceirização, pendências por raiz, rollback e revisão da `fix` já estavam na `develop`. Preservadas junto das etapas, modalidades, materiais, resultados individuais, vínculo da montagem à entrega completa e validações transacionais. Mantida a revisão mais abrangente de `01d66f8`, incluindo recursos, situação, datas e resultados. A seleção automática do Rastreador exige escalação salva, veículo próprio e pessoa própria. |
| `src/database/obra-planejada.repository.ts` | Mantida a importação do cálculo de fluxo e seus tipos, além da consulta otimizada de pendências existente nas duas branches. O status legado continua disponível, enquanto o novo fluxo usa situação derivada, sem duplicar a fonte de verdade. |
| `src/database/rastreador.repository.ts` | Mantida a validação central de aplicabilidade, que inclui a proteção de veículo terceirizado da `fix` e também recusa ausência de veículo, equipe sem pessoas próprias, canceladas e rascunhos. Validações do período e proteções de jornada permanecem. |
| `src/server.ts` | Reunidos imports e rotas de resultados, relatório, prévia/exclusão, pendências e conferência de evidências. A rota de pendências aparece uma única vez e conserva a mensagem segura da `fix`. O cadastro de formação delega as regras ao repositório para suportar entrega sem líder/veículo, preservando flags booleanas, conflitos 409, resposta de rascunho e erro amigável de FK. Mantidas as mensagens e sanitização de erros da sincronização Secullum. |
| `src/services/analise-jornada-rastreador.service.ts` | A checagem central de `rastreamento.aplicavel` cobre o bloqueio de veículo terceirizado/nulo da `fix` e as demais modalidades do novo fluxo; mantida essa regra mais completa antes de acessar Khronos. |
| `src/services/periodo-analise-rastreador.service.ts` | Preservado o indicador opcional de veículo terceirizado e acrescentada/mantida a aplicabilidade completa na tipagem e validação. Os testes antigos que usam objetos mínimos continuam válidos. |
| `src/database/obra-nao-concluida.repository.ts` | Conflito de adição do mesmo arquivo. Mantida a implementação comum de raízes/tentativas e os dois campos adicionais da `develop`, `tipoExecucao` e `resultadoEtapa`, que distinguem nova entrega de reescalação da montagem. |
| `tests/comunicacao.test.mjs` | Mantidos os testes compartilhados de terceirização, checks e cópia; preservado também o teste de etapa, materiais, transportadora e exclusão de canceladas da comunicação. |
| `tests/helpers/operacional-preview.mjs` | Mantidos relatório, exclusão, resultados, encerramento e cancelamento da prévia operacional; preservada a opção `--pendencias` da `fix` e a limpeza segura do banco temporário. |

Os testes de planejamento e interface foram mesclados sem conflito de conteúdo. Foram comparados com os dois históricos: a lista explícita de colunas da fixture de migração e os cenários de entrega continuam presentes, assim como os de reescalação e terceirização. Nenhuma expectativa foi relaxada para fazer a integração passar.

Os arquivos de Secullum, contrato, evidências, competência, importação, sincronização automática, relatórios mensal/faltas/Excel, telas `rh.html`/`competencia.html` e `tests/secullum-contrato.test.mjs` foram conferidos contra a `fix` e preservados integralmente. Não houve substituição por suas versões antigas da `develop`.

### Regras comuns que precisam continuar juntas

- Recontratação: identidade e intervalo contratual são avaliados pela competência de 24 do mês anterior a 25 do mês selecionado. Histórico encerrado e vínculo futuro não tornam ambíguo um único vínculo elegível. Sobreposição real ou identidade conflitante exige revisão, sem escolha por ordem/recência ou tentativa de outro identificador.
- Consulta externa: atualização cadastral obrigatória precede o cálculo; as faixas são recortadas por admissão/desligamento. Falha não apaga cartões nem grava importação incompleta. Indisponibilidade do cartão externo não impede conferir evidência local preservada.
- Fora do contrato: batidas e horários permanecem visíveis; horas, extras, carga e faltas continuam fora dos totais. Uma decisão explícita do RH remove somente a pendência conferida, sem transformar a evidência em hora de folha. Mudança relevante invalida a revisão anterior; fechamentos permanecem protegidos.
- Operacional: entrega completa só libera montagem quando encerrada; não finaliza obra que ainda exige montagem. Resultados e confirmações são individuais e versionados. Rascunho/cancelamento não consome pendências, e montagem parcial continua pendente de montagem.
- Recursos: flags de equipe e veículo terceirizados continuam independentes. Veículo próprio com equipe mista analisa somente pessoas próprias. Equipe inteiramente externa, veículo externo ou ausente não gera análise de ponto por escalação. Esta precisão do fluxo de entregas também se aplica às escalações antigas; o texto antigo que permitia veículo próprio com equipe externa não dispensa a existência de pessoa própria para análise de ponto.
- Auditoria e exclusão: `decisoes_evidencias_contrato` e `exclusoes_operacionais` coexistem. Exclusão de cadeia não apaga funcionário, cartão ou decisão de RH. Jornada, sugestão, contexto do Rastreador ou fechamento continuam bloqueando a exclusão. Escalações compartilhadas preservam obras fora da cadeia. Evidências e revisão de RH não são descartadas para permitir exclusão.

## Verificação da integração

Os comandos foram executados na raiz com `TEMP`, `TMP` e cache npm em diretórios ignorados dentro do repositório:

```powershell
$env:TEMP = Join-Path (Get-Location) '.tmp-testes'
$env:TMP = $env:TEMP
$env:npm_config_cache = Join-Path (Get-Location) '.npm-cache'
npm ci
npm test
npm run build
git diff --check
```

Resultado: **171 testes aprovados, zero falhas**, instalação e build concluídos. A suíte contém os 138 testes da entrega operacional, os 29 testes de Secullum/contratos e quatro cenários adicionais em `tests/integracao-operacional-rh.test.mjs`:

1. Base com dados operacionais, materiais, montagem concluída e auditoria de exclusão recebe a migração de decisões de RH sem alterar as linhas existentes; reinicialização é idempotente.
2. Base com batidas, decisão de RH e escalação legada recebe as colunas de entrega sem perder dados, IDs, checks ou decisão conferida; não cria entregas retroativas.
3. Entrega completa e montagem concluída coexistem com jornada pós-contrato: a obra finaliza normalmente, as horas permanecem excluídas e a exclusão da cadeia é bloqueada, preservando a auditoria do RH.
4. Handlers reais de cadastro/resultados/relatório operacional e consulta/decisão contratual funcionam juntos, sem duplicação; entrega por transportadora aceita recursos opcionais e flags inválidas continuam sendo recusadas.

Auditoria adicional comparou o servidor com os dois commits de origem: **101 rotas**, sem rotas perdidas ou duplicadas. Todos os objetos declarados de esquema de ambas as origens e todos os arquivos de teste foram encontrados na integração. Os scripts das telas Operacional, RH, Competência e dos assets operacionais também tiveram a sintaxe verificada.

Os testes usam SQLite sintético isolado e HTTP simulado. Não foi inicializado o banco real, não foram usadas credenciais reais nem acessados os tenants Secullum/Khronos. As simulações de migração reproduzem a ausência das estruturas novas de cada origem; não substituem homologação com uma cópia do banco efetivamente usado pela empresa.

## Roteiro manual combinado: Operacional + RH/Secullum

Execute em homologação com cópia descartável e integrações simuladas ou conta de testes autorizada. Registre IDs e totais antes/depois. Não faça testes de exclusão em produção.

1. **Atualização da base usada pela empresa.** Faça uma cópia de homologação da versão testada na `fix`. Anote IDs de escalações, obras, funcionários, cartões, decisões e fechamentos. Inicialize a versão integrada duas vezes. Confira mesmos IDs, dados contratuais, batidas, histórico, decisões e checks; as antigas continuam montagem/instalação, sem entregas artificiais. Repita com cópia de uma base que já tenha entregas da `develop` e confirme que materiais, resultados e vínculos permanecem.
2. **Entrega única.** Cadastre obra com entrega sem montagem. Escale e escolha recursos/datas. Registre completa e encerre: a obra deve finalizar. Nenhum resultado deve ser marcado automaticamente.
3. **Parciais e montagem.** Cadastre entrega com montagem e várias viagens. Registre Fundo e Ferragem como parciais, com observações; confira Nova entrega e ausência de Escalar montagem. Registre a entrega final como completa e encerre: deve aguardar montagem, sem contar como obra finalizada. Abra montagem e confira dados da obra, vínculo com entrega e recursos/datas para escolha do gerente. Conclua a montagem: somente então a obra finaliza.
4. **Falha/reescalação individual.** Reúna três obras na mesma escalação e encerre com não realizada, parcial e completa. Confira cada pendência e etapa. Reescale uma montagem parcial: deve permanecer montagem. Salvar rascunho ou cancelar tentativa não pode consumir a pendência. Duas montagens salvas e abertas da mesma obra devem ser recusadas.
5. **Recursos e ponto.** Teste entrega por transportadora/fornecedor sem líder e veículo; própria com veículo próprio; mista com funcionário e terceiro; totalmente externa; veículo terceirizado. Confira comunicação e a indicação de rastreamento. Somente próprios em veículo próprio participam da análise; terceiros não aparecem como funcionários nem criam conflitos Secullum.
6. **Filtros, WhatsApp e histórico.** Combine busca e filtros de entrega/montagem, confira grupos por serviço e histórico recolhido com todos os IDs/materiais/resultados. Copie uma e todas as escalações filtradas; confira etapa, observações e recursos. Teste falha de clipboard, impressão e tela estreita. Canceladas só devem aparecer no filtro explícito.
7. **Relatório operacional.** Filtre etapa, período, cliente, serviço, equipe/veículo e situação. Uma entrega completa aguardando montagem deve contar como entrega completa e zero obras finalizadas. Compare com os mesmos cadastros na tela e no histórico.
8. **Recontratado.** No Secullum simulado, use CPF/PIS compartilhado por contrato antigo já encerrado e único vínculo elegível na competência. Acrescente vínculo futuro fora do período. Sincronize lote e individual: deve selecionar pelo intervalo correto, preservar o histórico e informar a regra aplicada. Repita com histórico na mesma folha e com identificação apenas por PIS.
9. **Ambiguidade real.** Simule dois vínculos elegíveis simultâneos, CPF/PIS conflitantes, datas insuficientes e mais de um banco autorizado. Confira revisão manual e ausência de tentativa de cálculo com outro identificador. Não deve haver mensagem de sucesso completo nem exposição de identificadores/credenciais.
10. **Rescisão e evidência.** Prepare desligamento em **14/10/2026** com batida local de **15/10**. Sincronize outubro e confira cálculo limitado a **24/09–30/09 e 01/10–14/10**. Horários de 15/10 devem continuar visíveis, sem horas, extras, faltas ou carga na folha. Simule cartão externo indisponível: preservar o local e orientar conferência interna; sem cartão local, continuar revisão.
11. **Entrega e RH juntos.** Vincule a pessoa de teste a uma entrega com veículo próprio e jornada em 15/10; mantenha a montagem em outro dia para não simular uma troca de escalação no mesmo dia. Encerre as etapas. Confira a obra finalizada no Operacional e a evidência pós-contrato ainda fora dos totais no RH. Concluir obra não pode aprovar horas nem resolver pendência contratual.
12. **Decisão do RH.** Abra a evidência de 15/10 e cancele: nada muda. Tente confirmar sem observação/checkbox: deve recusar. Registre Manter pendente e depois confirme fora do contrato com observação e revisão atual. Confira selo, responsável lógico, data e histórico, mantendo os horários e totais excluídos. A decisão não deve alterar materiais, resultados ou situação das obras.
13. **Concorrência e fechamento.** Abra duas abas tanto de uma escalação quanto de uma evidência. Altere dados relevantes em uma e tente confirmar a outra: deve exigir recarga. Após conferir, altere uma batida/contrato de teste: a evidência deve requerer nova revisão. Competência fechada não aceita nova decisão; sincronização e fechamento histórico permanecem protegidos.
14. **Relatórios de RH.** Compare competência, relatório mensal, faltas e Excel antes/depois da decisão. O ponto fora do contrato não pode aumentar nenhum total nem duplicar 24/25. Se não houver outras pendências, a decisão pode liberar o fechamento, sem regravar fechamentos anteriores.
15. **Cancelamento e exclusão protegida.** Cancele uma entrega aberta: deve sair da comunicação ativa, permanecer no histórico e não liberar montagem por esse cancelamento. Em uma cadeia descartável sem jornadas/fechamento, confira prévia e obras preservadas de escalações compartilhadas; só confirme com checkbox e `EXCLUIR`. Cadastros de funcionários, cartões e decisões de RH permanecem. Em cadeia com jornada/contexto/fechamento, a prévia deve bloquear e orientar cancelamento, sem apagar nada.
16. **Regressão final.** Abra escalação antiga com múltiplos serviços, formação terceirizada, pendência manual, contrato antigo e competência fechada. Confira edição permitida, comunicação, tentativas e históricos. Reinicie e confirme novamente IDs, resultados, decisões e ausência de entregas retroativas.

## Limites remanescentes

Layout, impressão e clipboard precisam de homologação visual em navegador/celular; a validação automatizada usa handlers reais e DOM simulado. As integrações reais não foram chamadas. O `npm ci` informou três vulnerabilidades no lockfile existente (duas moderadas e uma crítica); dependências não foram alteradas nesta integração. Não foi criado login: as responsabilidades lógicas atuais de Operação/RH permanecem. Nenhuma alteração foi feita no banco da empresa.
