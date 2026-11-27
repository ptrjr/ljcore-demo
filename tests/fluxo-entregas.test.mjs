import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

function executar(cenario) {
  const pasta=mkdtempSync(join(tmpdir(),'ljcore-fluxo-etapas-'));
  const modulo=nome=>JSON.stringify(new URL(`../dist/${nome}.js`,import.meta.url).href);
  try {
    const resultado=spawnSync(process.execPath,['--input-type=module','-e',`
      import assert from 'node:assert/strict';
      const {database,inicializarBanco}=await import(${modulo('database/database')});
      const p=await import(${modulo('database/obra-planejada.repository')});
      const f=await import(${modulo('database/formacao.repository')});
      const x=await import(${modulo('database/exclusao-operacional.repository')});
      const {fluxoDaObra}=await import(${modulo('database/fluxo-obra.repository')});
      const {gerarRelatorioOperacional:relatorio}=await import(${modulo('services/relatorio-operacional.service')});
      const {analisarJornadaRastreador}=await import(${modulo('services/analise-jornada-rastreador.service')});
      const rastreador=await import(${modulo('database/rastreador.repository')});
      process.env.BACKUP_DESTINO_EXTERNO='';
      inicializarBanco();
      const equipeId=Number(database.prepare("INSERT INTO equipes(nome) VALUES ('Equipe própria')").run().lastInsertRowid);
      const liderId=Number(database.prepare("INSERT INTO funcionarios(nome) VALUES ('Pessoa própria')").run().lastInsertRowid);
      const veiculoId=Number(database.prepare("INSERT INTO veiculos(placa) VALUES ('ABC1D23')").run().lastInsertRowid);
      const terceiroId=Number(database.prepare("INSERT INTO terceirizados(nome) VALUES ('Pessoa terceirizada')").run().lastInsertRowid);
      const planejar=(tipoFluxo='ENTREGA_COM_MONTAGEM',extra={})=>p.cadastrarObraPlanejada({servico:'CISTERNA',contratante:'Cliente',localizacaoNome:'Local',observacoes:'Orientação da obra',tipoFluxo,...extra});
      const obra=id=>{const o=p.buscarObraPlanejada(id);return {nome:o.nome,servico:o.servico,contratante:o.contratante,localizacaoNome:o.localizacaoNome,observacoes:o.observacoes,
        obraPlanejadaId:id,obraPlanejadaVersao:o.versao,dataInicio:'2025-10-01',dataFimPrevista:'2025-10-05'};};
      const criar=(plano,tipoExecucao='ENTREGA',extra={})=>f.cadastrarFormacao({equipeId,liderId,integrantesIds:[liderId],veiculosIds:[veiculoId],dataInicio:'2025-10-01',tipoExecucao,
        obras:(Array.isArray(plano)?plano:[plano]).map(o=>obra(o.id)),confirmarConflitos:true,...extra});
      const ler=id=>f.buscarFormacaoPorId(id);
      const resultado=(id,valores,extra={})=>f.registrarResultadosEtapas(id,{revisaoObras:ler(id).revisaoObras,
        obras:ler(id).obras.map((o,i)=>({obraId:o.id,resultado:Array.isArray(valores)?valores[i]:valores,materialEntregue:'Fundo, ferragem',observacao:'Observação do resultado',...extra}))});
      const fechar=id=>f.encerrarFormacao(id,'2025-10-05',null,null,{confirmarPendencias:true,revisaoObras:ler(id).revisaoObras});
      const finalizar=(id,r='COMPLETA',extra={})=>{resultado(id,r,extra);fechar(id);};
      const excluir=(id,selecao={escopo:'ISOLADA'})=>{const previa=x.previaExclusaoOperacional(id,selecao);return x.excluirOperacional(id,{...selecao,revisao:previa.revisao,palavra:'EXCLUIR',confirmar:true});};
      ${cenario}
      database.close();
    `],{cwd:pasta,encoding:'utf8'});
    assert.equal(resultado.status,0,resultado.stderr||resultado.stdout);
  }finally{rmSync(pasta,{recursive:true,force:true});}
}

for (const tipo of ['ENTREGA','MONTAGEM_INSTALACAO']) test('equipe extra em '+tipo+' preserva etapa, resultado global e pendências da principal',()=>executar(`
  const plano=planejar(${JSON.stringify(tipo==='ENTREGA'?'ENTREGA_COM_MONTAGEM':'MONTAGEM_INSTALACAO')});
  const principal=criar(plano,${JSON.stringify(tipo)});
  const novoLider=Number(database.prepare("INSERT INTO funcionarios(nome) VALUES ('Líder extra')").run().lastInsertRowid);
  const novoVeiculo=Number(database.prepare("INSERT INTO veiculos(placa) VALUES ('EXT1A23')").run().lastInsertRowid);
  const extra=criar(plano,${JSON.stringify(tipo)},{obras:[{...obra(plano.id),equipeExtra:true}],liderId:novoLider,integrantesIds:[novoLider],veiculosIds:[novoVeiculo]});
  assert.notEqual(extra.id,principal.id);
  assert.ok(relatorio().itens[0].etapas.some(e=>e.formacaoId===extra.id && e.equipeExtra));
  finalizar(extra.id,'PARCIAL');
  assert.equal(ler(principal.id).situacaoExecucao,'PLANEJADA');
  assert.notEqual(fluxoDaObra(plano.id).situacaoGeral,'OBRA_CONCLUIDA');
  const {listarObrasNaoConcluidas}=await import(${JSON.stringify(new URL('../dist/database/obra-nao-concluida.repository.js',import.meta.url).href)});
  assert.equal(listarObrasNaoConcluidas().length,0);
  finalizar(principal.id,'PARCIAL',{confirmarEntregaParcial:true});
  assert.equal(listarObrasNaoConcluidas().length,1);
`));

test('reforço ativo permite outra extra e exclusão isolada não remove a original',()=>executar(`
  const plano=planejar('MONTAGEM_INSTALACAO'),principal=criar(plano,'MONTAGEM_INSTALACAO');
  const externos={equipeTerceirizada:true,veiculoTerceirizado:true,liderId:null,integrantesIds:[],veiculosIds:[]};
  const a=criar(plano,'MONTAGEM_INSTALACAO',{...externos,obras:[{...obra(plano.id),equipeExtra:true}]});
  f.alterarSituacaoFormacao(principal.id,'CANCELADA');
  const b=criar(plano,'MONTAGEM_INSTALACAO',{...externos,obras:[{...obra(plano.id),equipeExtra:true}]});
  assert.ok(b.obras[0].equipeExtra);assert.equal(b.obras[0].reescalaObraId,null);
  excluir(b.id);assert.ok(ler(a.id));assert.ok(ler(principal.id));
`));

test('A3 montagem gerenciada e manual usam resultados separados e encerram juntas',()=>executar(`
  const plano=planejar('MONTAGEM_INSTALACAO');
  const m={servico:'CONSERTO',contratante:'Manual',dataInicio:'2025-10-01',dataFimPrevista:'2025-10-05'};
  const etapa=criar(plano,'MONTAGEM_INSTALACAO',{obras:[obra(plano.id),m]});
  const [gerenciada,manual]=ler(etapa.id).obras;
  f.alterarConclusaoObra(etapa.id,manual.id,true);
  f.registrarResultadosEtapas(etapa.id,{revisaoObras:ler(etapa.id).revisaoObras,obras:[{obraId:gerenciada.id,resultado:'COMPLETA'}]});
  fechar(etapa.id);assert.equal(ler(etapa.id).situacaoExecucao,'CONCLUIDA');
  assert.equal(ler(etapa.id).obras[1].concluida,true);assert.equal(ler(etapa.id).obras[1].resultadoEtapa,null);
`));

for(const tipo of ['ENTREGA','MONTAGEM_INSTALACAO']) test('relatório de '+tipo+' lista próprios, terceiros e ausência histórica sem equipe inventada',()=>executar(`
  const plano=planejar(${JSON.stringify(tipo==='ENTREGA'?'ENTREGA_COM_MONTAGEM':'MONTAGEM_INSTALACAO')});
  const etapa=criar(plano,${JSON.stringify(tipo)},{terceirizadosIds:[terceiroId]});
  const e=relatorio({equipe:'Pessoa própria'}).itens[0].etapas[0];
  assert.match(e.equipeDescricao,/LÍDER: Pessoa própria/);assert.ok(e.equipeDescricao.includes('TERCEIRIZADOS / DIARISTAS: Pessoa terceirizada'));
  assert.equal(e.equipeDescricao.split('Pessoa própria').length,2);
  assert.equal(relatorio({equipe:'Pessoa terceirizada'}).itens.length,1);
  database.prepare('DELETE FROM integrantes_formacao WHERE formacao_id=?').run(etapa.id);
  database.prepare('UPDATE formacoes_equipe SET lider_id=NULL WHERE id=?').run(etapa.id);
  assert.doesNotMatch(relatorio().itens[0].etapas[0].equipeDescricao,/LÍDER:/);
  database.prepare('DELETE FROM terceirizados_formacao WHERE formacao_id=?').run(etapa.id);
  assert.equal(relatorio().itens[0].etapas[0].equipeDescricao,'INTEGRANTES NÃO REGISTRADOS NO HISTÓRICO');
`));

for(const tipo of ['ENTREGA','MONTAGEM_INSTALACAO'])test('A6 cadastro cancelado permite encerrar '+tipo+' existente e impede novas etapas',()=>executar(`
  const plano=planejar('${tipo==='ENTREGA'?'ENTREGA_COM_MONTAGEM':'MONTAGEM_INSTALACAO'}');const etapa=criar(plano,'${tipo}');
  const atual=p.buscarObraPlanejada(plano.id);p.atualizarObraPlanejada(plano.id,{versao:atual.versao,acao:'CANCELAR',confirmarVinculos:true});
  finalizar(etapa.id);assert.equal(ler(etapa.id).situacaoExecucao,'CONCLUIDA');
  assert.equal(fluxoDaObra(plano.id).situacaoGeral,'CANCELADA');assert.equal(fluxoDaObra(plano.id).proximaAcao,null);
  assert.throws(()=>criar(p.buscarObraPlanejada(plano.id),'${tipo}'),/cancelad/i);
`));

test('A10 entrega única recusa duplicata ativa e preserva a primeira viagem',()=>executar(`
  const plano=planejar(),a=criar(plano);assert.throws(()=>criar(plano),/entrega única já aberta/);
  assert.equal(fluxoDaObra(plano.id).etapas.length,1);assert.equal(ler(a.id).situacaoExecucao,'PLANEJADA');
`));

test('A10 viagens múltiplas encerram fora de ordem e montagem espera todas as abertas',()=>executar(`
  const plano=planejar('ENTREGA_COM_MONTAGEM',{modalidadeEntregas:'PARCIAL'}),a=criar(plano),b=criar(plano);
  assert.throws(()=>resultado(b.id,'COMPLETA'),/outras viagens abertas/);
  finalizar(b.id,'COMPLETA',{confirmarOutrasEntregas:true});
  assert.equal(fluxoDaObra(plano.id).montagemLiberada,false);assert.throws(()=>criar(plano,'MONTAGEM_INSTALACAO'),/entrega completa/);
  finalizar(a.id,'NAO_REALIZADA');assert.equal(fluxoDaObra(plano.id).montagemLiberada,true);
  const montagem=criar(plano,'MONTAGEM_INSTALACAO');finalizar(montagem.id);assert.equal(fluxoDaObra(plano.id).situacaoGeral,'OBRA_CONCLUIDA');
  assert.equal(ler(a.id).obras[0].resultadoEtapa,'NAO_REALIZADA');
`));

test('A5 revisão antiga não sobrescreve observações, recursos ou conclusão concorrente',()=>executar(`
  const plano=planejar('MONTAGEM_INSTALACAO'),etapa=criar(plano,'MONTAGEM_INSTALACAO'),antiga=ler(etapa.id);
  const nova=f.atualizarFormacao(etapa.id,{revisaoObras:antiga.revisaoObras,observacoes:'Nova observação'});
  assert.notEqual(nova.revisaoObras,antiga.revisaoObras);
  for(const dados of [{observacoes:'Antiga'},{veiculosIds:[]},{integrantesIds:[]},{obras:antiga.obras}]) {
    assert.throws(()=>f.atualizarFormacao(etapa.id,{...dados,revisaoObras:antiga.revisaoObras}),e=>e.codigo==='REVISAO_FORMACAO_DESATUALIZADA'&&e.formacao.observacoes==='NOVA OBSERVAÇÃO');
    assert.equal(ler(etapa.id).observacoes,'NOVA OBSERVAÇÃO');
  }
  finalizar(etapa.id);assert.throws(()=>f.atualizarFormacao(etapa.id,{revisaoObras:nova.revisaoObras,observacoes:'Antiga'}),e=>e.codigo==='REVISAO_FORMACAO_DESATUALIZADA');
`));

for (const tipo of ['ENTREGA_SEM_MONTAGEM','ENTREGA_COM_MONTAGEM','MONTAGEM_INSTALACAO']) {
  test(`cadastro estruturado ${tipo} conserva cliente/serviço e define a etapa sem inferir pelo nome`,()=>executar(`
    const plano=planejar(${JSON.stringify(tipo)},{servico:'OUTROS SERVIÇOS',modalidadeEntregas:'PARCIAL'});
    assert.equal(plano.tipoFluxo,${JSON.stringify(tipo)});assert.equal(plano.fluxoGerenciado,true);
    assert.equal(plano.fluxo.situacaoGeral,${JSON.stringify(tipo==='MONTAGEM_INSTALACAO'?'PENDENTE_MONTAGEM':'PENDENTE_ENTREGA')});
    inicializarBanco();assert.equal(p.buscarObraPlanejada(plano.id).modalidadeEntregas,'PARCIAL');
  `));
}

test('entrega não realizada mantém entrega pendente e não habilita montagem',()=>executar(`
  const plano=planejar();const entrega=criar(plano);finalizar(entrega.id,'NAO_REALIZADA');
  assert.equal(fluxoDaObra(plano.id).situacaoGeral,'PENDENTE_ENTREGA');assert.equal(fluxoDaObra(plano.id).proximaAcao,'ENTREGA');
  assert.throws(()=>criar(plano,'MONTAGEM_INSTALACAO'),/entrega completa/);
`));

test('entrega única exige confirmação para virar parcial; múltiplas parciais preservam ordem, materiais e histórico',()=>executar(`
  const plano=planejar(),a=criar(plano);
  assert.throws(()=>resultado(a.id,'PARCIAL'),/Confirme/);assert.equal(ler(a.id).obras[0].resultadoEtapa,null);
  finalizar(a.id,'PARCIAL',{confirmarEntregaParcial:true});
  assert.equal(p.buscarObraPlanejada(plano.id).modalidadeEntregas,'PARCIAL');assert.equal(fluxoDaObra(plano.id).situacaoGeral,'ENTREGA_PARCIAL');
  assert.equal(fluxoDaObra(plano.id).proximaAcao,'ENTREGA');
  const b=criar(plano);finalizar(b.id,'PARCIAL');const c=criar(plano);finalizar(c.id,'PARCIAL');
  assert.deepEqual(fluxoDaObra(plano.id).etapas.map(e=>e.formacaoId),[a.id,b.id,c.id]);
  assert.ok(fluxoDaObra(plano.id).etapas.every(e=>e.materialEntregue==='FUNDO, FERRAGEM'));
  assert.ok(p.listarHistoricoObraPlanejada(plano.id).some(h=>h.tipo==='ENTREGA_PARCIAL'));
  assert.throws(()=>criar(plano,'MONTAGEM_INSTALACAO'),/entrega completa/);
`));

test('entrega completa habilita montagem sem finalizar obra; montagem preserva vínculo com a entrega e completa a obra',()=>executar(`
  const plano=planejar(),entrega=criar(plano);resultado(entrega.id,'COMPLETA');
  assert.equal(fluxoDaObra(plano.id).entregaCompleta,false);assert.throws(()=>criar(plano,'MONTAGEM_INSTALACAO'),/entrega completa/);
  fechar(entrega.id);assert.equal(fluxoDaObra(plano.id).situacaoGeral,'PENDENTE_MONTAGEM');
  assert.equal(relatorio().resumo.obrasConcluidas,0);
  const montagem=criar(plano,'MONTAGEM_INSTALACAO');assert.equal(montagem.obras[0].entregaOrigemObraId,entrega.obras[0].id);
  assert.throws(()=>criar(plano,'MONTAGEM_INSTALACAO'),/montagem ativa/);
  finalizar(montagem.id);assert.equal(fluxoDaObra(plano.id).situacaoGeral,'OBRA_CONCLUIDA');
  assert.equal(relatorio().resumo.obrasConcluidas,1);assert.throws(()=>criar(plano),/finalizada/);
`));

test('entrega completa sem montagem finaliza a obra e impede nova entrega ou montagem',()=>executar(`
  const plano=planejar('ENTREGA_SEM_MONTAGEM'),entrega=criar(plano);finalizar(entrega.id);
  assert.equal(fluxoDaObra(plano.id).situacaoGeral,'OBRA_CONCLUIDA');assert.equal(fluxoDaObra(plano.id).proximaAcao,null);
  assert.throws(()=>criar(plano),/finalizada/);assert.throws(()=>criar(plano,'MONTAGEM_INSTALACAO'),/finalizada/);
`));

for(const valor of ['PARCIAL','NAO_REALIZADA']) {
  test(`montagem ${valor} permanece na etapa de montagem e pode ser reescalada`,()=>executar(`
    const plano=planejar();finalizar(criar(plano).id);const montagem=criar(plano,'MONTAGEM_INSTALACAO');finalizar(montagem.id,${JSON.stringify(valor)});
    const fluxo=fluxoDaObra(plano.id);assert.equal(fluxo.proximaAcao,'MONTAGEM_INSTALACAO');
    assert.notEqual(fluxo.situacaoGeral,'OBRA_CONCLUIDA');assert.equal(fluxo.entregaCompleta,true);
    assert.throws(()=>criar(plano,'ENTREGA'),/nova entrega/);
    const outra=criar(plano,'MONTAGEM_INSTALACAO');assert.equal(outra.obras[0].reescalaObraId,montagem.obras[0].id);finalizar(outra.id);
    assert.equal(fluxoDaObra(plano.id).situacaoGeral,'OBRA_CONCLUIDA');
  `));
}

test('várias obras na mesma entrega avançam individualmente conforme o resultado real',()=>executar(`
  const a=planejar(),b=planejar(),c=planejar('ENTREGA_SEM_MONTAGEM');const entrega=criar([a,b,c]);
  finalizar(entrega.id,['NAO_REALIZADA','PARCIAL','COMPLETA'],{confirmarEntregaParcial:true});
  assert.equal(fluxoDaObra(a.id).situacaoGeral,'PENDENTE_ENTREGA');assert.equal(fluxoDaObra(b.id).situacaoGeral,'ENTREGA_PARCIAL');
  assert.equal(fluxoDaObra(c.id).situacaoGeral,'OBRA_CONCLUIDA');assert.equal(relatorio().resumo.obrasConcluidas,1);
`));

test('cancelar entrega com resultado completo ainda não encerrado mantém entrega pendente e histórico',()=>executar(`
  const plano=planejar(),entrega=criar(plano);resultado(entrega.id,'COMPLETA');f.alterarSituacaoFormacao(entrega.id,'CANCELADA');
  assert.equal(fluxoDaObra(plano.id).situacaoGeral,'PENDENTE_ENTREGA');assert.equal(fluxoDaObra(plano.id).montagemLiberada,false);
  assert.throws(()=>f.enviarFormacaoParaAprovacao(entrega.id),/cancelada/);
  assert.throws(()=>f.alterarSituacaoFormacao(entrega.id,'EM_ANDAMENTO'),/cancelada/);
  assert.ok(f.listarHistoricoFormacao(entrega.id).some(h=>h.tipo==='SITUACAO_EXECUCAO'));
  assert.equal(relatorio().itens[0].etapas.length,0);assert.equal(relatorio().resumo.entregasPendentes,1);assert.equal(relatorio({situacao:'CANCELADA'}).resumo.etapasCanceladas,1);
`));

for (const [nome,extra,esperado] of [
  ['própria',{},true],['mista',{terceirizadosIds:[1]},true],['totalmente terceirizada',{equipeTerceirizada:true,liderId:null,integrantesIds:[],terceirizadosIds:[1]},false],
  ['veículo terceirizado',{veiculoTerceirizado:true,veiculosIds:[]},false],['transportadora',{modalidadeEntrega:'TRANSPORTADORA',operadorEntrega:'Transporte teste',liderId:null,integrantesIds:[],veiculosIds:[]},false],
  ['fornecedor',{modalidadeEntrega:'FORNECEDOR',operadorEntrega:'Fornecedor teste',liderId:null,integrantesIds:[],veiculosIds:[]},false],
  ['sem veículo',{modalidadeEntrega:'SEM_VEICULO',veiculosIds:[]},false],['somente veículo',{modalidadeEntrega:'SOMENTE_VEICULO',liderId:null,integrantesIds:[]},false],
]) {
  test(`entrega ${nome}: recursos opcionais e aplicabilidade do Rastreador`,()=>executar(`
    const plano=planejar(),entrega=criar(plano,'ENTREGA',${JSON.stringify(extra)});
    assert.equal(entrega.rastreamento.aplicavel,${esperado});
    let chamadas=0;globalThis.fetch=async()=>{chamadas++;throw Error('API externa proibida no teste');};
    if(!${esperado}){
      assert.ok(!f.listarFormacoesAtivasNaData('2025-10-02').some(item=>item.id===entrega.id));
      assert.throws(()=>analisarJornadaRastreador(entrega.id,'2025-10-02'),/não aplicável/);
      assert.throws(()=>rastreador.salvarJornadaRastreador({formacaoId:entrega.id,data:'2025-10-02',entrada1:'08:00'}),/não aplicável/);
    }else assert.ok(f.listarFormacoesAtivasNaData('2025-10-02').some(item=>item.id===entrega.id));
    assert.equal(chamadas,0);assert.equal(database.prepare('SELECT COUNT(*) AS n FROM funcionarios').get().n,1);
  `));
}

test('migração idempotente preserva IDs, datas e conclusões antigas sem entregas artificiais',()=>executar(`
  const plano=p.cadastrarObraPlanejada({servico:'Antigo',contratante:'Antigo'});
  const antiga=criar(plano,'MONTAGEM_INSTALACAO');f.alterarConclusaoObra(antiga.id,antiga.obras[0].id,true);fechar(antiga.id);
  const antes=ler(antiga.id);inicializarBanco();inicializarBanco();assert.deepEqual(ler(antiga.id),antes);
  assert.equal(antes.tipoExecucao,'MONTAGEM_INSTALACAO');assert.equal(p.buscarObraPlanejada(plano.id).fluxoGerenciado,false);
  assert.equal(database.prepare("SELECT COUNT(*) AS n FROM formacoes_equipe WHERE tipo_execucao='ENTREGA'").get().n,0);
  assert.equal(database.prepare('PRAGMA foreign_key_check').all().length,0);
`));

test('seleção obsoleta e encerramento sem resultado são recusados sem avançar a obra',()=>executar(`
  const plano=planejar(),entrega=criar(plano),antes=ler(entrega.id);
  assert.throws(()=>fechar(entrega.id),/resultado real/);
  resultado(entrega.id,'COMPLETA');
  assert.throws(()=>f.registrarResultadosEtapas(entrega.id,{revisaoObras:antes.revisaoObras,obras:[{obraId:entrega.obras[0].id,resultado:'PARCIAL',confirmarEntregaParcial:true}]}),e=>e.codigo==='CONFIRMACAO_OBRAS_DESATUALIZADA');
  assert.throws(()=>f.encerrarFormacao(entrega.id,'2025-10-05',null,null,{confirmarPendencias:true,revisaoObras:antes.revisaoObras}),e=>e.codigo==='CONFIRMACAO_OBRAS_DESATUALIZADA');
  assert.equal(fluxoDaObra(plano.id).entregaCompleta,false);
`));

test('falhas no histórico desfazem conclusão, conversão parcial e cancelamento',()=>executar(`
  const plano=planejar(),entrega=criar(plano),antes=ler(entrega.id);
  database.exec("CREATE TRIGGER falhar_historico BEFORE INSERT ON historico_formacoes_equipe BEGIN SELECT RAISE(ABORT,'falha simulada'); END");
  assert.throws(()=>resultado(entrega.id,'PARCIAL',{confirmarEntregaParcial:true}),/falha simulada/);
  assert.equal(p.buscarObraPlanejada(plano.id).modalidadeEntregas,'UNICA');assert.deepEqual(ler(entrega.id),antes);
  assert.throws(()=>f.alterarSituacaoFormacao(entrega.id,'CANCELADA'),/falha simulada/);assert.deepEqual(ler(entrega.id),antes);
  database.exec('DROP TRIGGER falhar_historico');resultado(entrega.id,'COMPLETA');
  const pronto=ler(entrega.id);database.exec("CREATE TRIGGER falhar_conclusao BEFORE INSERT ON historico_obras_planejadas BEGIN SELECT RAISE(ABORT,'falha ao concluir'); END");
  assert.throws(()=>fechar(entrega.id),/falha ao concluir/);assert.deepEqual(ler(entrega.id),pronto);assert.equal(fluxoDaObra(plano.id).entregaCompleta,false);
`));

test('exclusão isolada exige prévia e EXCLUIR; cadastros de obra/pessoas/veículos ficam preservados',()=>executar(`
  const plano=planejar(),a=criar(plano),b=criar(planejar());
  const previa=x.previaExclusaoOperacional(a.id,{escopo:'ISOLADA'});assert.equal(previa.bloqueios.length,0);
  assert.throws(()=>x.excluirOperacional(a.id,{escopo:'ISOLADA',revisao:previa.revisao,palavra:'excluir',confirmar:true}),/EXCLUIR/);
  assert.throws(()=>x.excluirOperacional(a.id,{escopo:'ISOLADA',revisao:'antiga',palavra:'EXCLUIR',confirmar:true}),/seleção mudou/);
  excluir(a.id);assert.equal(ler(a.id),undefined);assert.ok(ler(b.id));assert.ok(p.buscarObraPlanejada(plano.id));
  assert.equal(database.prepare('SELECT COUNT(*) AS n FROM veiculos').get().n,1);assert.equal(database.prepare('SELECT COUNT(*) AS n FROM funcionarios').get().n,1);
  assert.equal(database.prepare('SELECT COUNT(*) AS n FROM exclusoes_operacionais').get().n,1);
  assert.equal(database.prepare('PRAGMA foreign_key_check').all().length,0);
`));

test('exclusão de cadeia principal preserva extras e extra não pode excluir a cadeia original',()=>executar(`
  const plano=planejar('MONTAGEM_INSTALACAO'),principal=criar(plano,'MONTAGEM_INSTALACAO');
  const extra=criar(plano,'MONTAGEM_INSTALACAO',{equipeTerceirizada:true,veiculoTerceirizado:true,liderId:null,integrantesIds:[],veiculosIds:[],obras:[{...obra(plano.id),equipeExtra:true}]});
  const selecao={escopo:'CADEIA',obraPlanejadaId:plano.id};
  const previa=x.previaExclusaoOperacional(principal.id,selecao);
  assert.deepEqual(previa.formacoes.map(f=>f.id),[principal.id]);
  assert.throws(()=>x.previaExclusaoOperacional(extra.id,selecao),/exclusão isolada/);
  excluir(principal.id,selecao);assert.equal(ler(principal.id),undefined);assert.ok(ler(extra.id));
`));

test('exclusão da cadeia remove todas as etapas e mantém outra obra que divide a mesma escalação',()=>executar(`
  const a=planejar(),b=planejar('ENTREGA_SEM_MONTAGEM'),entrega=criar([a,b]);finalizar(entrega.id,['COMPLETA','COMPLETA']);
  const montagem=criar(a,'MONTAGEM_INSTALACAO');finalizar(montagem.id);
  const isolada=x.previaExclusaoOperacional(entrega.id,{escopo:'ISOLADA'});assert.ok(isolada.bloqueios.length);
  const selecao={escopo:'CADEIA',obraPlanejadaId:a.id},previa=x.previaExclusaoOperacional(entrega.id,selecao);
  assert.equal(previa.formacoes.length,2);assert.equal(previa.formacoes[0].preservadas.length,1);
  excluir(entrega.id,selecao);assert.equal(ler(montagem.id),undefined);assert.equal(ler(entrega.id).obras.length,1);
  assert.equal(ler(entrega.id).obras[0].obraPlanejadaId,b.id);assert.equal(fluxoDaObra(b.id).situacaoGeral,'OBRA_CONCLUIDA');
  assert.equal(fluxoDaObra(a.id).situacaoGeral,'PENDENTE_ENTREGA');assert.equal(database.prepare('PRAGMA foreign_key_check').all().length,0);
`));

test('exclusão bloqueia jornadas e sugestões consolidadas; falha na auditoria faz rollback completo',()=>executar(`
  const plano=planejar(),a=criar(plano);rastreador.salvarJornadaRastreador({formacaoId:a.id,data:'2025-10-02',entrada1:'08:00',saida1:'12:00',conferido:true});
  assert.ok(x.previaExclusaoOperacional(a.id,{escopo:'CADEIA',obraPlanejadaId:plano.id}).bloqueios.length);
  assert.throws(()=>excluir(a.id),/Rastreador/);assert.ok(ler(a.id));
  const outro=criar(planejar()),antes=ler(outro.id);
  database.exec("CREATE TRIGGER falhar_exclusao BEFORE INSERT ON exclusoes_operacionais BEGIN SELECT RAISE(ABORT,'falha de auditoria'); END");
  assert.throws(()=>excluir(outro.id),/falha de auditoria/);assert.deepEqual(ler(outro.id),antes);
  assert.equal(database.prepare('PRAGMA foreign_key_check').all().length,0);
`));

test('prévia de exclusão desatualizada não remove alteração concorrente e relatórios filtram etapa/período/cliente/equipe/veículo',()=>executar(`
  const plano=planejar(),a=criar(plano),previa=x.previaExclusaoOperacional(a.id,{escopo:'ISOLADA'});
  resultado(a.id,'COMPLETA');
  assert.throws(()=>x.excluirOperacional(a.id,{escopo:'ISOLADA',palavra:'EXCLUIR',confirmar:true,revisao:previa.revisao}),/seleção mudou/);
  fechar(a.id);assert.equal(relatorio({etapa:'ENTREGA',cliente:'cliente',equipe:'propria',veiculo:'ABC1',inicio:'2025-10-01',fim:'2025-10-05'}).resumo.entregasCompletas,1);
  assert.equal(relatorio().resumo.obrasConcluidas,0);assert.equal(relatorio({etapa:'MONTAGEM_INSTALACAO'}).resumo.aguardandoMontagem,1);
  assert.equal(relatorio({inicio:'2025-12-01',fim:'2025-12-10'}).itens.length,0);
`));

test('análise/sugestão e fechamento bloqueiam exclusão mesmo sem jornadas gravadas',()=>executar(`
  const a=criar(planejar());
  database.prepare("INSERT INTO sugestoes_jornada_rastreador(formacao_id,data,status) VALUES (?,'2025-10-02','CONFIAVEL')").run(a.id);
  assert.match(x.previaExclusaoOperacional(a.id,{escopo:'ISOLADA'}).bloqueios.join(' '),/Rastreador/);
  const b=criar(planejar());
  database.prepare("INSERT INTO fechamentos_mensais(funcionario_id,ano,mes,fonte_horas_efetivas,carga_obrigatoria_minutos,horas_efetivas_minutos,horas_secullum_minutos,horas_rastreador_minutos,horas_extras_minutos,faltas_minutos,diferenca_rastreador_secullum_minutos,saldo_mensal_minutos,dados_json) VALUES (?,2025,10,'SECULLUM',0,0,0,0,0,0,0,0,'{}')").run(liderId);
  assert.match(x.previaExclusaoOperacional(b.id,{escopo:'ISOLADA'}).bloqueios.join(' '),/fechamento/);
  assert.throws(()=>excluir(b.id),/fechamento/);assert.ok(ler(b.id));
`));

test('rotas reais de resultados e exclusão revalidam a seleção e exigem confirmação literal',()=>executar(`
  const vm=await import('node:vm');const {readFileSync}=await import('node:fs');const {stripTypeScriptTypes}=await import('node:module');
  const fonte=stripTypeScriptTypes(readFileSync(new URL(${JSON.stringify(new URL('../src/server.ts',import.meta.url).href)}),'utf8').replaceAll('\\r\\n','\\n'));
  const handlers=new Map(),app={get:(url,fn)=>handlers.set('GET '+url,fn),post:(url,fn)=>handlers.set('POST '+url,fn),patch:(url,fn)=>handlers.set('PATCH '+url,fn)};
  const inicio=fonte.indexOf('app.get("/api/formacoes/:id/exclusao-previa"'),fim=fonte.indexOf('app.get("/api/obras-planejadas"',inicio);
  vm.runInNewContext(fonte.slice(inicio,fim),{app,...f,...x});
  const chamar=(metodo,url,req)=>{const res={codigo:200,status(n){this.codigo=n;return this;},json(body){this.body=body;return this;}};handlers.get(metodo+' '+url)(req,res);return res;};
  const plano=planejar(),a=criar(plano);
  const previa=chamar('GET','/api/formacoes/:id/exclusao-previa',{params:{id:String(a.id)},query:{escopo:'ISOLADA'}});assert.equal(previa.codigo,200);
  const negada=chamar('POST','/api/formacoes/:id/exclusao',{params:{id:String(a.id)},body:{escopo:'ISOLADA',revisao:previa.body.revisao,palavra:'excluir',confirmar:true}});assert.equal(negada.codigo,400);assert.ok(ler(a.id));
  const antigo=ler(a.id).revisaoObras;resultado(a.id,'COMPLETA');
  const stale=chamar('PATCH','/api/formacoes/:id/resultados-etapas',{params:{id:String(a.id)},body:{revisaoObras:antigo,obras:[{obraId:a.obras[0].id,resultado:'NAO_REALIZADA'}]}});assert.equal(stale.codigo,409);
  assert.equal(ler(a.id).obras[0].resultadoEtapa,'COMPLETA');
`));

test('resultado parcial não pode ser transferido silenciosamente para outra obra ou removido; cancelamento obsoleto é recusado',()=>executar(`
  const plano=planejar(),outro=planejar(),a=criar(plano),antiga=ler(a.id).revisaoObras;
  resultado(a.id,'PARCIAL',{confirmarEntregaParcial:true});const antes=ler(a.id);
  assert.throws(()=>f.atualizarFormacao(a.id,{obras:[{...antes.obras[0],...obra(outro.id)}],confirmarConflitos:true}),/preservar a origem/);
  assert.throws(()=>f.atualizarFormacao(a.id,{obras:[obra(outro.id)],confirmarConflitos:true}),/exclusão com prévia/);
  assert.throws(()=>f.alterarSituacaoFormacao(a.id,'CANCELADA',null,null,antiga),e=>e.codigo==='CONFIRMACAO_OBRAS_DESATUALIZADA');
  assert.deepEqual(ler(a.id),antes);f.alterarSituacaoFormacao(a.id,'CANCELADA',null,null,antes.revisaoObras);
`));

test('mudança concorrente de situação ou recursos invalida a confirmação operacional',()=>executar(`
  const plano=planejar(),a=criar(plano),primeira=ler(a.id).revisaoObras;
  f.alterarSituacaoFormacao(a.id,'EM_ANDAMENTO',null,null,primeira);
  assert.notEqual(ler(a.id).revisaoObras,primeira);
  assert.throws(()=>f.alterarSituacaoFormacao(a.id,'CANCELADA',null,null,primeira),e=>e.codigo==='CONFIRMACAO_OBRAS_DESATUALIZADA');
  const segunda=ler(a.id).revisaoObras;
  f.atualizarFormacao(a.id,{veiculosIds:[],confirmarConflitos:true});
  assert.notEqual(ler(a.id).revisaoObras,segunda);
  assert.throws(()=>f.registrarResultadosEtapas(a.id,{revisaoObras:segunda,obras:[{obraId:a.obras[0].id,resultado:'COMPLETA'}]}),e=>e.codigo==='CONFIRMACAO_OBRAS_DESATUALIZADA');
  assert.equal(ler(a.id).obras[0].resultadoEtapa,null);
`));

test('rascunhos não avançam etapas e somente uma montagem pode ser liberada; Aprovações não contornam o fluxo',()=>executar(`
  const plano=planejar(),draftAntes=criar(plano,'MONTAGEM_INSTALACAO',{rascunho:true});
  assert.throws(()=>f.atualizarFormacao(draftAntes.id,{confirmarConflitos:true}),/entrega completa/);
  assert.equal(ler(draftAntes.id).statusAprovacao,'RASCUNHO');assert.throws(()=>f.enviarFormacaoParaAprovacao(draftAntes.id),/não utilizam Aprovações/);
  const entrega=criar(plano);assert.throws(()=>f.alterarConclusaoObra(entrega.id,entrega.obras[0].id,true),/resultado real/);
  assert.throws(()=>f.atualizarFormacao(entrega.id,{tipoExecucao:'MONTAGEM_INSTALACAO',confirmarConflitos:true}),/etapa.*não pode/);
  finalizar(entrega.id);const outro=criar(plano,'MONTAGEM_INSTALACAO',{rascunho:true});
  f.atualizarFormacao(draftAntes.id,{confirmarConflitos:true});assert.throws(()=>f.atualizarFormacao(outro.id,{confirmarConflitos:true}),/montagem ativa/);
  assert.equal(ler(outro.id).statusAprovacao,'RASCUNHO');
`));
