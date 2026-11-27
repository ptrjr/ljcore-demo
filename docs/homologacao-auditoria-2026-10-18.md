# Entrega da auditoria independente — LJ Core

Branch exclusiva: `develop`. SHA inicial: `[commit interno]`. Árvore inicialmente limpa e sem commits posteriores ao auditado. Não houve alteração da main, merge, force push, acesso ao banco empresarial ou sincronização com credenciais reais. Os 16 problemas estavam presentes no código inicial; nenhum foi classificado como corrigido anteriormente.

O histórico técnico das etapas está em [correcao-auditoria-2026-10-18.md](correcao-auditoria-2026-10-18.md). Esta entrega não aplica correção financeira retroativa.

## Matriz A1–A16

Os caminhos abaixo são relativos ao repositório. Os testes nomeados verificam comportamento com dados sintéticos, além da suíte anterior. Resultado local consolidado: 202 testes de negócio/integração e 10 cenários de Chromium, sem falhas.

| Achado | Situação | Principais arquivos | Regra final | Evidência automatizada | Resultado | Compatibilidade e limites |
|---|---|---|---|---|---|---|
| A1 | Corrigido | `src/services/periodo-competencia.service.ts`, `contrato-funcionario.service.ts`, `competencia.service.ts`, `relatorio-faltas.service.ts`, `notificacao-ponto.service.ts`, `src/server.ts`, `src/database/exclusao-operacional.repository.ts` | Competência inclusiva de 25 a 24; pendências consultam uma única competência; SQL e serviços compartilham os limites | `auditoria-rh`: continuidade por três anos, bissexto/dezembro e marcações 24/25; `secullum-contrato`: faixas e relatórios | Passou | Cartões externos continuam importáveis. Fechamentos anteriores não são regravados; cortes divergentes exigem conferência humana |
| A2 | Corrigido | `src/database/protecao-fechamento.ts`, `database.ts`, `importacao.repository.ts`, `funcionario.repository.ts` | SQLite bloqueia gravações/exclusões que atinjam competência fechada, inclusive período documental antigo; transações sofrem rollback | `auditoria-rh`: upload, jornada, conferência, ajuste/exclusão e contrato; `secullum-contrato`: resposta externa liberada depois do fechamento | Passou | Sem reabertura/retificação automática. Alterações futuras que não mudem cobertura de períodos fechados permanecem possíveis |
| A3 | Corrigido | `public/assets/fluxo-operacional.js`, `public/equipes.html`, `src/database/formacao.repository.ts` | Apenas gerenciadas são enviadas aos resultados; manuais/legadas mantêm checks na mesma escalação | `fluxo-entregas`: mista; navegador: criação mista pela UI e encerramento | Passou | Não converte obras antigas. Entrega continua vinculada a obra com fluxo configurado |
| A4 | Corrigido | `src/database/database.ts`, `funcionario.repository.ts`, `src/services/contrato-funcionario.service.ts`, `evidencia-contrato.service.ts`, `secullum.service.ts`, `public/rh.html` | Desfazer desligamento restaura continuidade; recontratação exige nova admissão e preserva intervalo anterior; sobreposição é recusada | `auditoria-rh`: desfazer, lacuna, recontratação e reinicialização; `secullum-contrato`: histórico/futuro/ambiguidade e decisões RH | Passou | Recontratação na mesma folha usa ID local escolhido. Nova folha continua como cadastro separado; falta identidade persistida para unificação segura. Datas antigas desconhecidas não são fabricadas |
| A5 | Corrigido | `src/database/formacao.repository.ts`, `src/server.ts`, `public/equipes.html` | PATCH completo exige revisão; comparação transacional; 409 estável com estado atual; formulário preservado e versão atual visível para comparação | `fluxo-entregas`: observações/recursos/obras/conclusão com revisão antiga; navegador: duas abas, 409 e API 503 | Passou | Clientes antigos devem recarregar e enviar `revisaoObras`. Não há retry de revisão obsoleta |
| A6 | Corrigido | `src/database/fluxo-obra.repository.ts`, `formacao.repository.ts`, `public/equipes.html` | Cancelar cadastro impede novas etapas e preserva o encerramento das execuções já salvas; vínculos/IDs são apresentados na confirmação | `fluxo-entregas`: entrega e montagem após cancelamento do cadastro | Passou | Histórico de cadastro CANCELADO continua distinto do resultado da execução. Não cria montagem futura |
| A7 | Corrigido | `src/services/relatorio-operacional.service.ts`, `src/database/obra-nao-concluida.repository.ts`, `public/assets/relatorio-operacional.js` | Manual agrupada pela raiz; tentativas preservadas; contagens de obras e tentativas distintas | `obras-nao-concluidas`: falha→falha→sucesso e obra distinta com texto igual; fila versus relatório; testes anteriores de cancelamento/rascunho | Passou | Período seleciona tentativas pelas datas. Situação geral é explicitamente atual, inclusive quando decorre de execução posterior ao período |
| A8 | Corrigido | `src/services/periodo-analise-rastreador.service.ts`, `analise-jornada-rastreador.service.ts`, `src/database/rastreador.repository.ts`, `ajuste-rastreador.repository.ts`, `public/rastreador.html` | Datas individuais, previsão, fim real e troca de veículo; exceção fora da previsão/fim de semana requer confirmação e motivo persistido | `auditoria-rastreador`: intervalo, previsão, sábado, conferência; `troca-escalacao`: transferência e legado; testes de equipe mista | Passou | Após fim real/transferência não grava na escalação antiga. Não insere jornadas por migração; análise de ponto permanece separada da coleta |
| A9 | Corrigido | `src/services/validacao-jornada.service.ts`, `competencia.service.ts`, `src/database/rastreador.repository.ts`, `ajuste-rastreador.repository.ts`, `importacao.repository.ts` | Calendário real, HH:MM, pares, ordem e sobreposição; conferência exige completude; inválidos antigos ficam pendentes | `auditoria-rastreador`: 31/02, 29/02, inversão, sobreposição, incompleto, válido e legado inválido; campos retornados pela API | Passou | Rascunho incompleto permanece revisável. Jornada atravessando meia-noite é recusada explicitamente; não é inferida nem reduzida a zero |
| A10 | Corrigido | `src/database/fluxo-obra.repository.ts`, `formacao.repository.ts`, `obra-nao-concluida.repository.ts`, `public/assets/fluxo-operacional.js` | Única recusa segunda ativa; múltiplas preservadas; final com outras abertas exige confirmação; montagem aguarda todas | `fluxo-entregas`: duplicata, viagens fora de ordem, não realizada e montagem após encerrar todas | Passou | Nenhuma viagem é concluída/cancelada automaticamente. Execução existente continua apta a receber resultado |
| A11 | Corrigido | `public/equipes.html` | Confirmação distingue completas/parciais/não realizadas/sem resultado, nomes e consequência; parcial significa execução com continuidade | `comunicacao`: combinação e parcial; navegador: parcial, Esc, foco e cancelar | Passou | Checks legados conservados. Data cancelada não encerra; testes anteriores continuam verificando esse comportamento |
| A12 | Corrigido | `src/services/http-khronos.service.ts`, `coleta-khronos.service.ts`, `khronos.service.ts`, `sincronizacao-khronos-automatica.service.ts`, `src/database/database.ts`, `public/rastreador.html` | Timeout 15 s por tentativa; até três tentativas HTTP; fila persistente por unidade/data, atraso, limites e exclusão de concorrência; tentativa separada de sucesso | `auditoria-operacao`: timeout, recuperação, parcial, reinício, concorrência, lacuna prolongada e parada do agendador; teste anterior de não gerar jornadas | Passou | Coleta conhecida começa na implantação/primeira coleta. Histórico anterior precisa de recuperação manual por período. Até sete dias são enfileirados e vinte itens processados por rodada; limite de três rodadas automáticas por dia |
| A13 | Corrigido | `src/services/snapshot-sqlite.service.ts`, `backup.service.ts`, `src/database/database.ts`, `scripts/restaurar-backup.mjs`, `.env.example`, `public/configuracoes.html` | Snapshot consistente validado antes de migração; falha aborta; destino externo opcional; restauração separada; falhas visíveis; retenção após sucesso | `auditoria-operacao`: WAL, IDs/FKs, falha externa, falha pré-migração, falha de migração, retenção, reinicialização e versão futura recusada | Passou | Configuração/cópia empresarial fica com o operador. Não há OAuth, substituição automática do banco ativo nem sincronização de WAL. Pré-migrações são preservadas contra retenção |
| A14 | Corrigido | `public/index.html`, `competencia.html`, `pendencias.html`, `banco-horas.html`, `relatorio-faltas.html` | Remove somente links gerais para Aprovações | `auditoria-operacao`: examina todas as páginas, preservando `aprovacoes.html` | Passou | Módulo e rotas mantidos para futuro uso. Não houve reintrodução de aprovação operacional |
| A15 | Corrigido | `.github/workflows/ci.yml`, `playwright.config.mjs`, `tests/browser/operacional.spec.mjs`, `tests/helpers/operacional-preview.mjs`, `package.json` | Push/PR para develop e main; instalação limpa, build/testes, Chromium desktop/celular; somente leitura no workflow | Testes de navegador reais com rotas reais e SQLite descartável; nenhuma integração externa disponível no servidor de teste | Passou | Novo executor é dependência de desenvolvimento. CI remoto depende da execução no GitHub após push; resultado registrado na entrega final |
| A16 | Corrigido | `package.json`, `package-lock.json`, `tests/auditoria-planilhas.test.mjs` | `proxy-addr` 2.0.8; override restrito de `exceljs→uuid` 11.1.1; mantém ExcelJS 4.4.0 e Express 5.2.1 | `auditoria-planilhas`: leitura/exportação, fórmulas, estilos e ícones que exercitam uuid v4; `secullum-contrato`: exportação real de relatório | Passou | Sem downgrade, force ou supressão do audit. Manter reavaliação do override ao atualizar ExcelJS |

## Dependências e aplicabilidade

O audit inicial repetiu um crítico em `proxy-addr` e dois moderados (`uuid` e o efeito em ExcelJS). O servidor não configura `trust proxy` nem usa IP como autorização; o cenário explorável do advisory não foi demonstrado no LJ Core. Mesmo assim, a atualização compatível para 2.0.8 foi aplicada. [Advisory oficial de proxy-addr](https://github.com/advisories/GHSA-jqcg-44mw-7w3h).

ExcelJS importa somente `v4()` sem buffer no módulo de regras de formatação condicional estendida. As APIs v3/v5/v6 com buffer descritas pelo advisory não foram encontradas no caminho usado pelo aplicativo. Foi aplicado override escopado para uuid 11.1.1, versão que mantém CommonJS e inclui o backport da correção, e o caminho de ícones `3Stars` foi exercitado em exportação/reimportação. [Release oficial de uuid 11.1.1](https://github.com/uuidjs/uuid/releases/tag/v11.1.1). O audit final após instalação limpa retornou zero vulnerabilidades; avisos de depreciação transitiva do npm não foram ocultados.

## Migrações e atualização na empresa

Versão final do esquema: `PRAGMA user_version=20261020`. Adições: `contratos_funcionario`, `cobertura_khronos`, flags/motivo de exceção em jornadas e triggers de integridade. IDs e tabelas de evidência, decisões e fechamentos existentes são preservados. A instalação recusa banco com versão maior, sem tentar downgrade.

1. Agendar manutenção, impedir novas entradas durante a troca e encerrar o processo da aplicação. Preservar o diretório atual e os artefatos da versão anterior.
2. Com a versão anterior disponível, criar um snapshot consistente por `criarBackupDoBanco()` ou pela ação de backup já disponível na versão instalada. Conferir que o arquivo foi finalizado e copiar para um destino empresarial separado. Não copiar só o `.db` ativo enquanto há WAL em uso.
3. Instalar a develop validada usando `npm ci` e `npm run build`. Não misturar artefatos antigos e novos.
4. Opcionalmente definir `BACKUP_DESTINO_EXTERNO` para uma pasta da empresa com acesso já configurado. Na inicialização, banco existente com versão anterior recebe obrigatoriamente um novo snapshot **antes da primeira alteração de esquema**. Se criar/validar/copiar o checkpoint obrigatório falhar, a inicialização aborta: corrigir espaço/acesso e reiniciar. Uma cópia recente não dispensa o checkpoint da migração.
5. Inicializar, conferir o estado de backup em Configurações, o diagnóstico de cortes históricos e a cobertura Khronos. Reiniciar novamente e confirmar que não há nova migração/checkpoint sem necessidade.
6. Executar a homologação abaixo antes de liberar a operação. Este trabalho não fez esse ensaio com uma cópia do banco empresarial; deve ser feito pela empresa em ambiente separado.

## Cópia para Drive empresarial e ensaio de restauração

Não é necessário instalar OAuth nem conectar uma conta nesta tarefa. O responsável pode enviar pelo Drive um **snapshot `.db` concluído e validado** da pasta `backups`, ou apontar `BACKUP_DESTINO_EXTERNO` para uma pasta empresarial que já receba esse tipo de arquivo. Conferir upload completo, data/tamanho e acesso à cópia fora do computador. Não sincronizar continuamente `data/controle-ponto.db`, `-wal` e `-shm` como estratégia de backup.

Após compilar, executar em ambiente separado:

```powershell
node scripts/restaurar-backup.mjs "backups/snapshot-concluido.db" "ensaio-restauracao/restaurado.db"
```

O comando exige destino novo, recusa a pasta do banco ativo e valida integridade/FKs da cópia. Não substitui o banco em uso. Depois conferir contagem e IDs de pessoas, contratos, cartões, marcações, jornadas, decisões, etapas e fechamentos; comparar totais dos snapshots, sem recalculá-los. Os testes automatizados fazem esse ensaio apenas com dados sintéticos.

## Retorno seguro

Se a migração falhar, manter o banco atual e o checkpoint; não tentar apagar tabelas para prosseguir. Se for necessário retornar a versão anterior, parar a aplicação, preservar também o banco pós-atualização e restaurar o checkpoint em uma pasta separada. Validar integridade, IDs e totais antes de qualquer troca deliberada pelo operador. Usar os artefatos anteriores compatíveis com o checkpoint. Se já houver registros posteriores ao snapshot, reconciliá-los antes da troca; não perder esses registros nem executar código antigo contra o banco migrado. Não há comando automático de retorno financeiro ou de substituição do banco ativo.

## Homologação manual

1. Ponto nos dias 24/25 em dois meses consecutivos: cada dia em uma competência. Conferir faltas, banco de horas e exportação.
2. Fechar competência de teste e tentar upload, ajuste, conferência e alteração contratual: recusa clara, documentos e snapshot iguais. Repetir com sincronização iniciada antes de fechar.
3. Desfazer um desligamento equivocado; em outro cadastro, registrar recontratação real com lacuna. Conferir vínculos e evidências fora do contrato. Nova folha deve continuar separada até identificação confiável.
4. Criar escalação com gerenciada e manual/legada. Registrar cada resultado pelo controle correspondente e encerrar, preservando observações e terceiros.
5. Entrega parcial, nova entrega completa e montagem completa: aviso de parcial deve reconhecer execução, fila deve refletir a etapa correta. Planejar duas viagens múltiplas e terminar fora de ordem, incluindo uma não realizada; montagem aguarda ambas.
6. Cancelar somente o cadastro com entrega/montagem aberta; registrar resultado e encerrar a execução existente; novas etapas devem ser recusadas.
7. Abrir editor em duas abas; mudar equipe/veículo, datas/obras e observações em uma. A outra recebe 409, mantém o texto e mostra versão atual para comparação. Repetir com conclusão/cancelamento e falha de API.
8. Manual falhou e foi atendida após várias tentativas: uma obra concluída, tentativas no histórico e zero pendência da raiz. Outra obra de texto igual permanece independente. Conferir o significado de situação atual nos filtros de período.
9. Rastreador: 31/02, pares incompletos, invertidos/sobrepostos recusados para conferência. Intervalo sem obra, após previsão e sábado/domingo exigem exceção e motivo. Após fim real/transferência, usar a escalação correta. Equipe mista considera somente integrantes próprios.
10. Simular indisponibilidade da integração no ambiente de homologação, sem usar credenciais nos testes automatizados. Conferir falhas e datas/unidades faltantes, atraso, limites e recuperação após reinício. Coleta não deve gerar jornadas.
11. Ensaiar backup, destino indisponível e restauração separada. Conferir integridade, IDs, FKs, totais e visibilidade da falha; confirmar que a última cópia válida permanece.
12. Desktop e celular: menus sem Aprovações, comunicação individual/geral, modal por teclado/Esc/voltar, cancelamento da data, cópia recusada e bem-sucedida, impressão sem filtros/menu/botões com zero/uma/várias escalações.

## Dados antigos a conferir

- Consultar `GET /api/diagnosticos/fechamentos-corte`: snapshots com limites antigos ou ausentes precisam ser comparados com cartões, dias 24/25, faltas, banco de horas e decisões originais. Nenhum valor foi recalculado nesta tarefa.
- Conferir reativações antigas que tenham apagado desligamentos, admissões ausentes e inativos sem data final. A migração não consegue reconstruir lacunas sem documentos e marca datas insuficientes para revisão.
- Jornadas/ajustes antigos inválidos permanecem no histórico; não geram horas conferidas válidas. Rever com documentação, sem excluir evidência.
- Cobertura automática anterior à primeira coleta conhecida não é presumida completa. Recuperar períodos antigos explicitamente e conferir por unidade, especialmente antes de fechar competência.

## Verificação final e commits

- Linha de base: 171/171 testes; etapa 1: 175/175; etapa 2: 182/182; etapa 3: 186/186.
- Instalação limpa final: `npm ci` aprovada; avisos de depreciação transitiva preservados.
- Suíte final: `npm test`, 202 aprovados, zero falhas.
- Build separado: `npm run build` aprovado.
- Navegador: `npm run test:browser`, dez cenários aprovados em Chromium desktop (1440×1000) e celular (390×844), sem integrações reais. Modais/foco/Esc/cancelar, formulários e PDFs de impressão foram exercitados; captura do modal móvel foi inspecionada. Clipboard é controlado no teste para simular sucesso/recusa; permissão do sistema e aplicação de destino pertencem à homologação manual.
- `npm audit --json`: zero vulnerabilidades após instalação limpa; sem force ou supressão.
- `git diff --check`: aprovado.
- Migrações ensaiadas somente em bancos sintéticos; backup prévio, falhas, restauração, FKs e reinicialização cobertos pelos testes. Todos os helpers neutralizam destino externo herdado do ambiente.
- Commits por conjunto: `8e62a95` (RH/integridade), `d3de9e4` (Operacional), `c11726f` (Rastreador/relatórios) e o commit de operação/entrega que contém este documento.
- Registro histórico de validação na branch develop.
