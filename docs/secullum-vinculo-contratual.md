# Correção Secullum: vínculo contratual e conferência da rescisão

Integração na `develop`: as regras desta correção foram preservadas junto ao fluxo de entregas e montagem. Veja [conflitos resolvidos e roteiro combinado de homologação](integracao-operacional-rh.md).

Atualização: a resolução por competência e a decisão interna de evidências agora estão descritas em [Obras não concluídas e conferência de evidências contratuais](obras-nao-concluidas-e-conferencia-contratual.md). Essa atualização substitui a regra anterior abaixo que tratava qualquer multiplicidade histórica de CPF/PIS como ambiguidade e acrescenta o fluxo explícito de conferência do RH.

Branch: `fix/secullum-vinculo-contratual`, criada da `main` já existente, que continha o merge da `develop`. Nenhum merge ou alteração direta na `main`, acesso ao tenant Secullum ou inicialização do SQLite em uso foi feito para desenvolver/validar esta correção. Os testes usam respostas HTTP simuladas e SQLite em diretórios temporários.

## Diagnóstico

Falhas confirmadas no código anterior:

- O lote selecionava apenas `ativo = 1`. Após atualizar cadastros, um desligado deixava de participar mesmo tendo contrato dentro da competência.
- A ação manual não atualizava os cadastros antes dos cartões; a automática fazia isso separadamente. Uma demissão retroativa podia não ser conhecida no momento do cálculo.
- `/Calcular` recebia faixas sem recorte por admissão/desligamento, enviando dias posteriores à rescisão.
- A importação substituía as marcações do cartão. Passar a consultar apenas até a rescisão sem proteger a importação apagaria evidências locais posteriores.
- A competência consolidava horas e faltas importadas fora do contrato e usava mês civil, enquanto a sincronização e o relatório de faltas consideravam 24 do mês anterior a 25 do mês selecionado.
- O corpo bruto de falhas HTTP podia ser propagado para resposta/histórico/log, inclusive com identificadores.

Essas falhas foram reproduzidas com dados fictícios. **A causa exata do HTTP 400 do caso real não foi confirmada**, pois não houve consulta à conta da empresa. `FuncionarioCpf` e “Funcionário não encontrado” indicam rejeição da identificação pelo serviço; não comprovam que a causa seja a rescisão. Também precisam ser conferidos formato e correspondência de CPF/PIS, número de folha, empresa/banco autorizado, permissões e disponibilidade do cartão de rescisão.

Foram consultados o [portal público da integração externa](https://pontowebintegracaoexterna.secullum.com.br/docs/index.html) e a [orientação oficial da Secullum sobre integração](https://secullum.com.br/pt/perguntas-frequentes/833). O portal informa requisitos de plano e TLS. Não foi possível carregar o Swagger JSON público neste ambiente. Portanto, não foi presumido suporte a parâmetros de demitidos, consulta por ID ou endpoints alternativos de batidas; nenhuma tentativa com outro identificador é feita após um erro 400.

## Fluxo corrigido

O backend, tanto no lote manual/automático quanto na consulta individual, atualiza cadastros antes de ler o vínculo e consultar cartões. Lotes compartilham o mesmo contexto de consulta cadastral. Falha/retorno cadastral vazio, formato inválido, datas impossíveis ou folhas duplicadas interrompem o processamento antes de `/Calcular` e registram erro no histórico do lote. Não há continuação com o cadastro antigo.

O lote inclui vínculos cuja admissão não seja posterior ao fim da competência e cujo desligamento não seja anterior ao início, independentemente de `ativo`. Inativo sem desligamento conhecido requer revisão. Fechamentos existentes continuam protegidos. O nome legado da função e da rota `sincronizar-ativos` foi mantido para compatibilidade; a interface apresenta **Sincronizar competência** e o resultado acrescenta `quantidadeElegiveis`.

O período compartilhado pela consulta, competência e relatório mensal é **24 do mês anterior a 25 do mês selecionado, inclusive**. Há duas faixas de cálculo, separadas na virada do mês, intersectadas com admissão e desligamento. Faixas vazias são descartadas. Para outubro de 2026 e desligamento em 14/10: **24/09–30/09 e 01/10–14/10**. Não se consulta 15/10 em `/Calcular`. Uma admissão e demissão no mesmo dia resultam em uma faixa de um dia.

A identificação local é feita por folha no cadastro recém-consultado. CPF/PIS têm pontuação removida, sem remover zeros iniciais. O formato exige 11 dígitos, não todos repetidos; isso é validação de formato, não uma garantia de existência ou validação de dígitos verificadores. CPF tem preferência; PIS permanece como alternativa quando CPF não foi informado. CPF informado com formato inválido bloqueia a consulta. Identificador associado a múltiplos cadastros/contratos ou múltiplos bancos autorizados exige conferência, sem escolher por tentativa.

Erros técnicos e revisão são categorias distintas. O diagnóstico conserva apenas endpoint, status HTTP, tipo de identificação e intervalo, sem o valor de CPF/PIS, corpo bruto, token ou senha. HTTP 400 genérico não é diagnosticado como rescisão. Funcionário não localizado, cartão indisponível/sem faixa e identificação ambígua geram revisão manual. Na rescisão, recusa do cálculo também exige conferir o cartão, sem afirmar por que foi recusado.

Nenhum cartão é gravado até que todas as faixas consultadas tenham resposta válida. Falhas preservam os cartões, marcações e históricos já existentes. A importação via API atualiza os dias recebidos sem excluir os demais dias/cartões. Alterações de batidas recebidas continuam gerando o histórico de ajustes existente. Importações por arquivo mantêm o fluxo anterior.

## Evidências e totais

Marcações locais de 15/10 após desligamento em 14/10 permanecem disponíveis. Caso a API devolva marcações fora da faixa contratual solicitada, mas dentro da competência, elas também são mantidas como evidências. Linhas vazias fora do contrato não apagam as evidências já armazenadas.

O resultado acrescenta `pendencias`, `quantidadePendencias`, `status` e, na resposta individual, `evidenciasForaContrato`. A competência apresenta `evidenciaForaContrato` e os horários originais; as horas/faltas consolidadas desses dias são zero, inclusive para jornadas conferidas do Rastreador. A carga fora do contrato é zero, não há geração de ausência automática para o trabalhador e a conferência do RH fica pendente. Isso também impede fechar automaticamente uma competência com evidências que ainda exigem análise. Não existe aprovação automática dessas horas.

Não é possível afirmar a inexistência de marcações posteriores só porque o cartão recortado não as devolveu. Esta correção não inventa uma consulta externa fora do contrato: evidências que ainda não estão disponíveis localmente ou na resposta precisam ser obtidas e conferidas pelo RH no Secullum/relatório original.

RH distingue sucesso, parcial, erro técnico e revisão, com detalhes por pessoa. Revisões são persistidas como itens `IGNORADO` com motivo `REVISAR:` para manter o esquema histórico compatível; a tela mostra **REVISÃO MANUAL** e a contagem de revisões. Lotes com revisões nunca recebem status `SUCESSO`. Fechamentos históricos não são reescritos. O relatório de faltas usa a competência compartilhada uma única vez para não duplicar 24/25 ao combinar dois meses.

## Arquivos

- `src/services/secullum.service.ts`: atualização prévia, elegibilidade, recortes, identificação e resultados seguros.
- `src/services/contrato-funcionario.service.ts`: período, recorte e consulta de evidências.
- `src/services/sincronizacao-automatica.service.ts`: mesmo fluxo obrigatório e log de resultado real.
- `src/database/importacao.repository.ts`: preservação opcional das marcações para consultas recortadas.
- `src/database/sincronizacao-secullum.repository.ts`: contagem de revisões no histórico.
- `src/services/competencia.service.ts`, `relatorio-mensal.service.ts`, `relatorio-faltas.service.ts`, `relatorio-excel.service.ts`: período e exclusão de valores fora do contrato.
- `src/server.ts`, `public/rh.html`, `public/competencia.html`: mensagens, resultados e sinalização.
- `tests/secullum-contrato.test.mjs`: cenários HTTP e SQLite simulados, privacidade e interface de status.

## Homologação do caso 14/10 e 15/10

1. Use uma cópia de testes ou os mocks automatizados, sem credenciais reais. Prepare funcionário ativo com uma marcação de **15/10/2026** já armazenada; simule que em 15/10 o cadastro passou a informar desligamento efetivo em **14/10**.
2. Sincronize outubro. Confira que o cadastro é atualizado primeiro, o funcionário continua elegível e `/Calcular` recebe apenas **24/09–30/09** e **01/10–14/10**.
3. Confira que a marcação de 15/10 e seus horários permanecem disponíveis, com aviso para o RH. Horas, extras, faltas e carga de 15/10 não entram na folha; nenhuma notificação de ausência deve ser gerada por esse dia.
4. Simule HTTP 400 com “Funcionário não encontrado”. Confira revisão manual e preservação dos registros, sem mensagem de sucesso completo e sem CPF/PIS ou credenciais em resposta/histórico/log.
5. Simule um 400 genérico em funcionário ativo, retorno vazio de uma faixa e falha da atualização cadastral. Confira categorias distintas, ausência de importação incompleta e continuidade dos demais funcionários quando a falha é individual.
6. Repita com ativo, desligado dentro do período, desligado antes de 24/09, admissão posterior a 25/10 e contrato de um único dia. Confira elegibilidade/recortes, os totais e o relatório de faltas sem duplicação. Dados de meses já fechados devem continuar protegidos.
