# Planejamento e Escalar equipe

O fluxo de entregas separado de montagem, a migração SQLite, os novos contratos de API e o roteiro complementar estão em [Entregas e montagem/instalação](fluxo-entregas-montagem.md). As descrições abaixo de serviço simples e registros antigos continuam válidas; as novas ações de entrega/montagem deixam datas e recursos para escolha do gerente.

## Grupos visuais

Ordem: Cisternas a fazer; Coberturas; Lagoas / Esterqueiras; Biodigestor; Calhas e encanamentos; Consertos e pendências; Aterro; Pontaletes; Outros serviços.

A classificação usa o texto do serviço, ignorando caixa e acentos, sem atualizar os cadastros existentes. Consertos, reparos, manutenção, pendências e equivalentes têm prioridade sobre o tipo da obra. Biodigestor/bio fica separado de lagoas e tem prioridade sobre cobertura: `BIODIGESTOR COBERTURA` fica em Biodigestor, enquanto `CISTERNA COBERTURA` fica em Coberturas. Serviços desconhecidos continuam em Outros serviços.

## Preenchimento

O cadastro e a edição do Planejamento compartilham com a escalação a conversão para caixa alta. Ela trata eventos de digitação/colagem, aguarda o fim da composição de texto no celular e mantém seleção/cursor e acentos. Antes de salvar, os mesmos campos são normalizados novamente. Buscas, URLs, datas, filtros e campos técnicos ficam preservados.

Os passos do formulário são Obra 1 e período; Equipe / pessoas; Terceirizados / Diaristas; Veículos; Observações gerais. As obras adicionais ficam junto da primeira obra e mantêm seus próprios dados e datas.

**Escalar equipe** no Planejamento inicia uma nova escalação e preenche sempre a Obra 1. Se houver preenchimento ou edição em andamento, pede confirmação antes de limpar. Abre a aba Escalar equipe, posiciona a primeira obra e foca Serviço principal. Copia somente nome, serviço, cliente, localização, mapa e observações do cadastro planejado. Não copia os recursos nem o período de escalações anteriores ou de previsões antigas do planejamento; usa a sugestão de datas para uma nova escalação. Para reunir várias obras planejadas na mesma escalação, use **Adicionar outra obra** e o seletor do respectivo card.

## Serviço principal e registros antigos

Cada obra tem um único campo obrigatório **Serviço principal**, com sugestões e digitação livre. Obras novas enviam `servico` sem lista de quantidades; o backend já aceita esse formato e grava `servicos_json` nulo. Não há migração ou alteração de API/esquema.

Registros anteriores com múltiplos serviços continuam legíveis nos cards, na cópia e na edição. O formulário mostra um aviso com todos os serviços e quantidades registrados. Ao alterar somente outros dados, preserva a lista original. Alterar o campo Serviço principal substitui essa lista por um serviço simples quando salvar. Selecionar uma obra planejada preenche o campo e remove a lista anterior daquele formulário. O histórico e os checks continuam preservados pelos fluxos existentes.

## Pesquisa de veículos

**Pesquisar veículo** compara partes da placa ignorando caixa, espaços e hífen. O filtro apenas oculta opções: não desmarca, remove ou reordena veículos. O primeiro veículo escolhido continua sendo o principal do Rastreador, inclusive se estiver oculto pela pesquisa. Limpar a busca revela novamente todas as opções com seus estados mantidos.

## Roteiro de validação manual

1. Abra Planejamento com o filtro **A escalar**. Confira os nove grupos. Cadastre cobertura, manutenção de cobertura, lagoa, biodigestor, tubulação e aterro; confirme os grupos correspondentes.
2. Digite e cole cliente, localização e observações com acentos e letras minúsculas. Confira caixa alta e posição do cursor. Repita ao editar e no celular. Cole um link com maiúsculas/minúsculas e pesquise um cliente: ambos devem manter o texto original.
3. Clique em **Escalar equipe** num cadastro. Confira a Obra 1 preenchida e focada, os recursos vazios e as datas novas. Com outro formulário preenchido, cancele a confirmação e confira que os dados foram mantidos; depois confirme para iniciar uma nova escalação.
4. Preencha um Serviço principal sugerido e outro digitado livremente numa obra adicional. Tente salvar uma obra sem serviço: deve exigir preenchimento. Salve, recarregue e edite; confira serviços, vínculos e datas.
5. Abra uma escalação antiga com múltiplos serviços. Confira o aviso e a descrição legível. Salve alterando apenas observações e confirme que quantidades foram mantidas. Depois substitua o serviço principal e confira que a obra passou ao serviço simples.
6. Marque dois veículos numa ordem diferente da lista. Pesquise parte de uma placa com espaços/hífen; o outro veículo deve permanecer marcado mesmo oculto. Limpe a busca, salve e confira que o primeiro escolhido continua principal. Repita numa escalação com veículos protegidos por jornadas: pesquisar não deve desbloqueá-los.

Os testes de interface cobrem grupos, caixa alta, composição, cadastro/edição, foco e origem dos campos, ordem dos cards, serviço obrigatório e compatibilidade com múltiplos serviços, além do payload dos veículos ocultos. Os testes de persistência verificam preservação de serviços antigos, substituição explícita, histórico e reinicialização em SQLite temporário. RH, Rastreador, Comunicação, autenticação e infraestrutura não recebem novos recursos neste ciclo.
