import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';

function executar(cenario) {
  const pasta = mkdtempSync(join(tmpdir(), 'ljcore-pendencias-obras-'));
  const modulo = nome => JSON.stringify(new URL(`../dist/${nome}.js`, import.meta.url).href);
  try {
    const resultado = spawnSync(process.execPath, ['--input-type=module', '-e', `
      import assert from 'node:assert/strict';
      const {database,inicializarBanco}=await import(${modulo('database/database')});
      const f=await import(${modulo('database/formacao.repository')});
      const p=await import(${modulo('database/obra-planejada.repository')});
      const {listarObrasNaoConcluidas: listar}=await import(${modulo('database/obra-nao-concluida.repository')});
      process.env.BACKUP_DESTINO_EXTERNO='';
      inicializarBanco();
      const equipeId=Number(database.prepare("INSERT INTO equipes(nome) VALUES ('Equipe')").run().lastInsertRowid);
      const liderId=Number(database.prepare("INSERT INTO funcionarios(nome) VALUES ('Líder')").run().lastInsertRowid);
      const veiculoId=Number(database.prepare("INSERT INTO veiculos(placa) VALUES ('ABC1D23')").run().lastInsertRowid);
      const manual={servico:'CISTERNA',contratante:'Cliente manual',localizacaoNome:'São Pedro',localizacaoUrl:'https://maps.example/local',observacoes:'Levar material',dataInicio:'2026-01-01',dataFimPrevista:'2026-01-05'};
      const criar=(obras=[manual],extra={})=>f.cadastrarFormacao({equipeId,liderId,veiculosIds:[veiculoId],integrantesIds:[liderId],dataInicio:obras[0].dataInicio,obras,confirmarConflitos:true,...extra});
      const fechar=id=>f.encerrarFormacao(id,'2026-01-05',null,null,{confirmarPendencias:true,revisaoObras:f.buscarFormacaoPorId(id).revisaoObras});
      ${cenario}
      database.close();
    `], { cwd: pasta, encoding: 'utf8' });
    assert.equal(resultado.status, 0, resultado.stderr || resultado.stdout);
  } finally { rmSync(pasta, { recursive: true, force: true }); }
}

test('retificação bloqueia dependência ativa; cancelamento e exclusão preservam resultado original e arquivo integral',()=>executar(`
  const exclusoes=await import(${JSON.stringify(new URL('../dist/database/exclusao-operacional.repository.js',import.meta.url).href)});
  const origem=criar();
  const dados=(atual,resultado)=>({confirmar:true,dataFim:'2026-01-05',revisaoObras:atual.revisaoObras,
    justificativa:'Obra concluída, resultado informado incorretamente.',obras:atual.obras.map(o=>({obraId:o.id,resultado}))});
  f.concluirOuRetificarFormacao(origem.id,dados(origem,'PARCIAL'));
  const tentativa=criar([{...manual,reescalaObraId:origem.obras[0].id}]);
  const antes=f.buscarFormacaoPorId(origem.id);
  assert.throws(()=>f.concluirOuRetificarFormacao(origem.id,dados(antes,'COMPLETA'),true),/dependentes/);
  assert.deepEqual(f.buscarFormacaoPorId(origem.id),antes);
  f.alterarSituacaoFormacao(tentativa.id,'CANCELADA');
  assert.equal(listar()[0].resultadoEtapa,'PARCIAL');
  const previa=exclusoes.previaExclusaoOperacional(tentativa.id,{escopo:'ISOLADA'});
  exclusoes.excluirOperacional(tentativa.id,{escopo:'ISOLADA',confirmar:true,palavra:'EXCLUIR',revisao:previa.revisao});
  assert.equal(listar()[0].resultadoEtapa,'PARCIAL');assert.equal(listar()[0].tentativas.length,0);
  const arquivo=JSON.parse(database.prepare('SELECT dados_json FROM exclusoes_operacionais ORDER BY id DESC').get().dados_json);
  assert.equal(arquivo.obras[0].reescala_obra_id,origem.obras[0].id);assert.ok(arquivo.snapshots[0].vinculos[3].length);
  f.concluirOuRetificarFormacao(origem.id,dados(f.buscarFormacaoPorId(origem.id),'COMPLETA'),true);
  assert.equal(listar().length,0);
`));

test('planejamento cancelado arquiva pendência técnica e preserva resultado e histórico',()=>executar(`
  const plano=p.cadastrarObraPlanejada({servico:'LAGOA',contratante:'Planejado'});
  const origem=criar([{...manual,obraPlanejadaId:plano.id,obraPlanejadaVersao:plano.versao}]);fechar(origem.id);
  assert.equal(listar().length,1);
  database.prepare("UPDATE obras_planejadas SET situacao='CANCELADA' WHERE id=?").run(plano.id);
  assert.equal(listar().length,0);assert.equal(listar().length,0);
  assert.equal(database.prepare('SELECT COUNT(*) AS n FROM arquivos_pendencias_obras').get().n,1);
  assert.ok(f.listarHistoricoFormacao(origem.id).length);assert.equal(f.buscarFormacaoPorId(origem.id).obras[0].concluida,false);
`));

test('A7 relatório agrupa cadeia manual pela raiz, preserva tentativas e distingue obras iguais',()=>executar(`
  const {gerarRelatorioOperacional:relatorio}=await import(${JSON.stringify(new URL('../dist/services/relatorio-operacional.service.js',import.meta.url).href)});
  const origem=criar();fechar(origem.id);
  const segunda=criar([{...manual,reescalaObraId:origem.obras[0].id}]);fechar(segunda.id);
  const equipeFinal=Number(database.prepare("INSERT INTO equipes(nome) VALUES ('Equipe final diferente')").run().lastInsertRowid);
  const final=criar([{...manual,reescalaObraId:segunda.obras[0].id}],{equipeId:equipeFinal});f.alterarConclusaoObra(final.id,final.obras[0].id,true);fechar(final.id);
  const outra=criar();fechar(outra.id);
  const dados=relatorio();assert.equal(dados.resumo.obrasUnicas,2);assert.equal(dados.resumo.tentativas,4);
  assert.equal(dados.resumo.obrasConcluidas,1);assert.equal(dados.resumo.montagensPendentes,1);assert.equal(listar().length,1);
  assert.equal(dados.itens.find(i=>i.obraId===origem.obras[0].id).etapas.length,3);
  assert.equal(relatorio({equipe:'Equipe final diferente'}).itens.length,1);
  assert.match(relatorio({inicio:'2026-01-01',fim:'2026-01-03'}).criterioSituacao,/Situação atual/);
`));

test('obras planejadas e manuais antigas aparecem juntas, sem cadastrar catálogo nem incluir as executadas', () => executar(`
  const plano=p.cadastrarObraPlanejada({servico:'LAGOA',contratante:'Planejado'});
  const origem=criar([manual,{...manual,servico:'LAGOA',obraPlanejadaId:plano.id,obraPlanejadaVersao:plano.versao},{...manual,servico:'CALHA'}]);
  f.alterarConclusaoObra(origem.id,origem.obras[2].id,true);fechar(origem.id);
  const antes=database.prepare('SELECT * FROM obras_formacao WHERE formacao_id=?').all(origem.id);
  assert.deepEqual(listar().map(o=>o.obraId),origem.obras.slice(0,2).map(o=>o.id));
  assert.equal(listar('sao pedro').length,2);assert.equal(listar('material').length,2);
  assert.equal(listar(String(origem.id)).length,2);assert.equal(listar('planejado').length,0);
  assert.equal(p.listarObrasPlanejadas().length,1);
  assert.equal(listar()[0].observacoes,'LEVAR MATERIAL');assert.ok(listar()[0].encerradaEm);
  inicializarBanco();inicializarBanco();assert.equal(listar().length,2);
  assert.deepEqual(database.prepare('SELECT * FROM obras_formacao WHERE formacao_id=?').all(origem.id),antes);
`));

test('rascunho, cancelamento e nova falha preservam a mesma raiz; sucesso consome somente a pendência correspondente', () => executar(`
  const origem=criar([manual,{...manual,servico:'CALHA'}]);fechar(origem.id);
  const antes=database.prepare('SELECT * FROM obras_formacao WHERE formacao_id=?').all(origem.id);
  const vinculo={...manual,reescalaObraId:origem.obras[0].id};
  const draft=criar([vinculo],{rascunho:true});assert.equal(listar().length,2);
  const cancelada=criar([vinculo]);f.alterarSituacaoFormacao(cancelada.id,'CANCELADA');assert.equal(listar().length,2);
  const falha=criar([vinculo]);fechar(falha.id);assert.equal(listar().length,2);
  assert.equal(listar()[0].obraId,origem.obras[0].id);
  assert.equal(listar()[0].tentativas.length,3);
  const sucesso=criar([vinculo]);f.alterarConclusaoObra(sucesso.id,sucesso.obras[0].id,true);fechar(sucesso.id);
  assert.deepEqual(listar().map(o=>o.obraId),[origem.obras[1].id]);
  assert.throws(()=>criar([vinculo]),/já atendida/);
  assert.throws(()=>f.atualizarFormacao(draft.id,{confirmarConflitos:true}),/já atendida/);
  assert.deepEqual(database.prepare('SELECT * FROM obras_formacao WHERE formacao_id=?').all(origem.id),antes);
  assert.ok(f.buscarFormacaoPorId(origem.id).obras[0].reescalacoes.some(t=>t.formacaoId===sucesso.id&&t.concluida));
  assert.equal(p.listarObrasPlanejadas().length,0);
`));

test('duas seleções concorrentes só podem concluir um atendimento; seleção inválida e duplicada sofrem rollback', () => executar(`
  const origem=criar();fechar(origem.id);
  const obra={...manual,reescalaObraId:origem.obras[0].id};
  for(const id of [0,-1,1.5,9999])assert.throws(()=>criar([{...obra,reescalaObraId:id}]));
  assert.throws(()=>criar([obra,obra]),/mesma pendência/);
  const a=criar([obra]),b=criar([obra]);
  for(const nova of [a,b])f.alterarConclusaoObra(nova.id,nova.obras[0].id,true);
  database.exec("CREATE TRIGGER falhar_encerramento BEFORE INSERT ON historico_formacoes_equipe BEGIN SELECT RAISE(ABORT,'falha simulada'); END");
  assert.throws(()=>fechar(a.id),/falha simulada/);assert.equal(listar().length,1);
  database.exec('DROP TRIGGER falhar_encerramento');fechar(a.id);
  const antes=f.buscarFormacaoPorId(b.id);assert.throws(()=>fechar(b.id),/já foi atendida/);
  assert.deepEqual(f.buscarFormacaoPorId(b.id),antes);assert.equal(listar().length,0);
  assert.equal(database.prepare('PRAGMA foreign_key_check').all().length,0);
`));

test('botão Escalar novamente preenche só a obra, propõe datas novas e abre o primeiro card', () => {
  const html=readFileSync(new URL('../public/equipes.html',import.meta.url),'utf8');
  const inicio=html.indexOf('    function iniciarReescala('), fim=html.indexOf('    $("#lista-obras-nao-concluidas").addEventListener',inicio);
  const campos=Object.fromEntries(['nome','servico','contratante','localizacaoNome','localizacaoUrl','observacoes'].map(c=>[c,{value:'antigo',focus(){}}]));
  const descricao={textContent:''},card={dataset:{},querySelector:()=>descricao,scrollIntoView(){this.rolou=true;}};
  let recursos={lider:99,veiculos:[12],integrantes:[1],terceirizados:[8],equipeTerceirizada:true,veiculoTerceirizado:true},datas=['2026-01-01','2026-01-05'],painel;
  const contexto=vm.createContext({$:()=>card,campoDaObra:(_c,k)=>campos[k],preencherServicoPrincipal(){},
    limparFormulario(){recursos={lider:null,veiculos:[],integrantes:[],terceirizados:[],equipeTerceirizada:false,veiculoTerceirizado:false};datas=['2026-10-19','2026-10-23'];},
    renderizarSeletores(){},abrirPainel:p=>{painel=p;}});
  vm.runInContext(html.slice(inicio,fim),contexto);
  contexto.iniciarReescala({obraId:5,formacaoId:3,nome:'Obra',servico:'CISTERNA',contratante:'Cliente',localizacaoNome:'Local',localizacaoUrl:'https://example.com',observacoes:'Obs',liderId:99,dataInicio:'2026-01-01'});
  assert.equal(campos.servico.value,'CISTERNA');assert.equal(campos.contratante.value,'Cliente');assert.equal(campos.observacoes.value,'Obs');
  assert.equal(card.dataset.reescalaObraId,'5');assert.equal(painel,'planejamento');assert.equal(card.rolou,true);
  assert.deepEqual(datas,['2026-10-19','2026-10-23']);assert.equal(recursos.lider,null);assert.deepEqual(recursos.veiculos,[]);assert.equal(recursos.equipeTerceirizada,false);
  assert.ok(html.indexOf('id="titulo-obras-nao-concluidas"')<html.indexOf('id="nova-obra-semana"'));
});

test('cadeias legadas permanecem rastreáveis e não permitem atendimento duplicado pela raiz ou por um elo intermediário',()=>executar(`
  const origem=criar();fechar(origem.id);
  const tentativa=criar([{...manual,reescalaObraId:origem.obras[0].id}]);fechar(tentativa.id);
  const legado=criar([{...manual,reescalaObraId:origem.obras[0].id}]);
  // Simula a cadeia que a versão anterior gravava a cada tentativa malsucedida.
  database.prepare('UPDATE obras_formacao SET reescala_obra_id=? WHERE id=?').run(tentativa.obras[0].id,legado.obras[0].id);
  f.atualizarFormacao(legado.id,{observacoes:'Revisão do elo legado',confirmarConflitos:true});
  assert.equal(listar().length,1);assert.equal(listar()[0].tentativas.length,2);
  const paralelo=criar([{...manual,reescalaObraId:origem.obras[0].id}]);
  for(const nova of [legado,paralelo])f.alterarConclusaoObra(nova.id,nova.obras[0].id,true);
  fechar(paralelo.id);assert.throws(()=>fechar(legado.id),/já foi atendida/);assert.equal(listar().length,0);
`));

test('reescalação planejada usa o snapshot da origem mesmo com nova versão do catálogo, sem alterar cadastro ou IDs',()=>executar(`
  const plano=p.cadastrarObraPlanejada({servico:'CISTERNA',contratante:'Cliente do plano'});
  const origem=criar([{...manual,obraPlanejadaId:plano.id,obraPlanejadaVersao:plano.versao}]);fechar(origem.id);
  const novo=p.atualizarObraPlanejada(plano.id,{versao:plano.versao,contratante:'Cadastro atualizado',confirmarVinculos:true});
  const tentativa=criar([{...manual,reescalaObraId:origem.obras[0].id}]);
  assert.equal(tentativa.obras[0].obraPlanejadaId,plano.id);
  assert.equal(tentativa.obras[0].obraPlanejadaVersao,plano.versao);
  assert.equal(tentativa.obras[0].contratante,'CLIENTE MANUAL');
  assert.equal(p.buscarObraPlanejada(plano.id).versao,novo.versao);
  f.alterarConclusaoObra(tentativa.id,tentativa.obras[0].id,true);fechar(tentativa.id);
  assert.equal(listar().length,0);assert.equal(f.buscarFormacaoPorId(origem.id).obras[0].concluida,false);
`));
