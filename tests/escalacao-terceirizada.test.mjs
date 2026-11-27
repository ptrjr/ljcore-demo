import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

function executar(cenario){
  const pasta=mkdtempSync(join(tmpdir(),'ljcore-equipe-externa-'));
  const modulo=nome=>JSON.stringify(new URL(`../dist/${nome}.js`,import.meta.url).href);
  try{
    const resultado=spawnSync(process.execPath,['--input-type=module','-e',`
      import assert from 'node:assert/strict';
      const {database,inicializarBanco}=await import(${modulo('database/database')});
      const repo=await import(${modulo('database/formacao.repository')});
      const planos=await import(${modulo('database/obra-planejada.repository')});
      const rastreador=await import(${modulo('database/rastreador.repository')});
      const {analisarJornadaRastreador}=await import(${modulo('services/analise-jornada-rastreador.service')});
      const {planejarAnalisePeriodo}=await import(${modulo('services/periodo-analise-rastreador.service')});
      const {processarJornadasAutomaticasKhronos}=await import(${modulo('services/sincronizacao-khronos-automatica.service')});
      process.env.BACKUP_DESTINO_EXTERNO='';
      inicializarBanco();
      const equipeId=Number(database.prepare("INSERT INTO equipes(nome) VALUES ('Equipe teste')").run().lastInsertRowid);
      const veiculoId=Number(database.prepare("INSERT INTO veiculos(placa) VALUES ('TST1A23')").run().lastInsertRowid);
      const liderId=Number(database.prepare("INSERT INTO funcionarios(nome) VALUES ('Pessoa teste')").run().lastInsertRowid);
      const terceiroId=Number(database.prepare("INSERT INTO terceirizados(nome) VALUES ('Diarista teste')").run().lastInsertRowid);
      const planejada=planos.cadastrarObraPlanejada({contratante:'Cliente',servico:'CISTERNA'});
      const obra={servico:'CISTERNA',contratante:'Cliente',obraPlanejadaId:planejada.id,obraPlanejadaVersao:planejada.versao,dataInicio:'2025-10-13',dataFimPrevista:'2025-10-17'};
      const dados={equipeId,veiculosIds:[veiculoId],liderId,integrantesIds:[],terceirizadosIds:[terceiroId],dataInicio:obra.dataInicio,obras:[obra]};
      ${cenario}
      assert.equal(database.prepare('PRAGMA foreign_key_check').all().length,0);
      database.close();
    `],{cwd:pasta,encoding:'utf8'});
    assert.equal(resultado.status,0,resultado.stderr||resultado.stdout);
  }finally{rmSync(pasta,{recursive:true,force:true});}
}

test('controles independentes persistem sem referências fictícias e listagens preservam obras e histórico',()=>executar(`
  for(const [equipeTerceirizada,veiculoTerceirizado] of [[true,true],[true,false],[false,true],[false,false]]){
    const f=repo.cadastrarFormacao({...dados,equipeTerceirizada,veiculoTerceirizado,
      liderId:equipeTerceirizada?null:liderId,veiculosIds:veiculoTerceirizado?[]:[veiculoId],confirmarConflitos:true});
    assert.equal(f.equipeTerceirizada,equipeTerceirizada);assert.equal(f.veiculoTerceirizado,veiculoTerceirizado);
    assert.equal(f.liderId,equipeTerceirizada?null:liderId);assert.equal(f.veiculoId,veiculoTerceirizado?null:veiculoId);
    assert.equal(f.integrantes.length,equipeTerceirizada?0:1);assert.equal(f.veiculos.length,veiculoTerceirizado?0:1);
    assert.equal(f.terceirizados[0].id,terceiroId);
    if(equipeTerceirizada)assert.equal(f.liderNome,'Equipe terceirizada');
    if(veiculoTerceirizado)assert.equal(f.veiculoPlaca,'Veículo terceirizado');
    assert.ok(repo.listarFormacoes().some(item=>item.id===f.id));
    assert.ok(planos.buscarObraPlanejada(planejada.id).vinculos.some(v=>v.formacaoId===f.id));
    const criacao=JSON.parse(repo.listarHistoricoFormacao(f.id).find(h=>h.tipo==='CRIACAO').dadosNovosJson);
    assert.equal(criacao.equipeTerceirizada,equipeTerceirizada);assert.equal(criacao.veiculoTerceirizado,veiculoTerceirizado);
    inicializarBanco();assert.equal(repo.buscarFormacaoPorId(f.id).veiculoId,f.veiculoId);
  }
  assert.equal(database.prepare('SELECT COUNT(*) AS n FROM funcionarios').get().n,1);
  assert.equal(database.prepare('SELECT COUNT(*) AS n FROM veiculos').get().n,1);
`));

test('validações internas e conflitos reais continuam; dados contraditórios ou flags textuais são rejeitados',()=>executar(`
  assert.throws(()=>repo.cadastrarFormacao({...dados,liderId:null}),/líder/);
  assert.throws(()=>repo.cadastrarFormacao({...dados,veiculosIds:[]}),/veículo/);
  assert.throws(()=>repo.cadastrarFormacao({...dados,equipeTerceirizada:true}),/líder interno/);
  assert.throws(()=>repo.cadastrarFormacao({...dados,veiculoTerceirizado:true}),/veículo interno/);
  assert.throws(()=>repo.cadastrarFormacao({...dados,equipeTerceirizada:'true'}),/terceirização/);
  const externa=repo.cadastrarFormacao({...dados,equipeTerceirizada:true,liderId:null});
  assert.throws(()=>repo.cadastrarFormacao({...dados,terceirizadosIds:[]}),erro=>erro.conflitos.some(c=>c.tipo==='VEICULO'));
  const soTerceiros={...dados,equipeTerceirizada:true,liderId:null,veiculoTerceirizado:true,veiculosIds:[]};
  assert.throws(()=>repo.cadastrarFormacao(soTerceiros),erro=>erro.conflitos.some(c=>c.tipo==='TERCEIRIZADO'));
  repo.alterarSituacaoFormacao(externa.id,'CANCELADA');
  assert.doesNotThrow(()=>repo.cadastrarFormacao(soTerceiros));
`));

test('veículo terceirizado não entra no Khronos, na análise por período nem em gravações de jornadas',()=>executar(`
  const f=repo.cadastrarFormacao({...dados,veiculoTerceirizado:true,veiculosIds:[]});
  let chamadas=0;globalThis.fetch=async()=>{chamadas++;throw Error('Acesso externo proibido no teste');};
  assert.deepEqual(repo.listarFormacoesAtivasNaData('2025-10-14'),[]);
  assert.equal(processarJornadasAutomaticasKhronos('2025-10-14').quantidadeFormacoes,0);
  assert.throws(()=>analisarJornadaRastreador(f.id,'2025-10-14'),/Veículo terceirizado/);
  assert.throws(()=>planejarAnalisePeriodo(f,'2025-10-13','2025-10-17','2025-10-20'),/Veículo terceirizado/);
  assert.throws(()=>rastreador.salvarJornadaRastreador({formacaoId:f.id,data:'2025-10-14',entrada1:'08:00'}),/Veículo terceirizado/);
  assert.equal(chamadas,0);
`));

test('edição troca recursos explícitos, protege jornadas e encerramento mantém pendência de planejamento',()=>executar(`
  const f=repo.cadastrarFormacao(dados);
  const externa=repo.atualizarFormacao(f.id,{equipeTerceirizada:true,liderId:null,integrantesIds:[],veiculoTerceirizado:true,veiculosIds:[]});
  assert.equal(externa.id,f.id);assert.equal(externa.liderId,null);assert.equal(externa.veiculoId,null);
  const antes=repo.buscarFormacaoPorId(f.id);
  assert.throws(()=>repo.encerrarFormacao(f.id,'2025-10-17'),erro=>erro.codigo==='OBRAS_PENDENTES');
  assert.deepEqual(repo.buscarFormacaoPorId(f.id),antes);
  repo.encerrarFormacao(f.id,'2025-10-17',null,null,{confirmarPendencias:true,revisaoObras:antes.revisaoObras});
  assert.equal(repo.buscarFormacaoPorId(f.id).obras[0].concluida,false);
  assert.equal(planos.buscarObraPlanejada(planejada.id).status,'PENDENTE_REESCALACAO');
  assert.throws(()=>repo.atualizarFormacao(f.id,{}),/concluída/);
  const outra=repo.cadastrarFormacao({...dados,confirmarConflitos:true});
  rastreador.salvarJornadaRastreador({formacaoId:outra.id,data:'2025-10-14',entrada1:'08:00'});
  assert.throws(()=>repo.atualizarFormacao(outra.id,{veiculoTerceirizado:true,veiculosIds:[],confirmarConflitos:true}),/preservar os horários/);
`));

test('migração do esquema antigo preserva IDs, filhos, sequência, índices, triggers e valores',()=>executar(`
  const f=repo.cadastrarFormacao(dados);
  rastreador.salvarJornadaRastreador({formacaoId:f.id,data:'2025-10-14',entrada1:'08:00'});
  const antes=repo.buscarFormacaoPorId(f.id);
  const historico=repo.listarHistoricoFormacao(f.id);
  let sql=database.prepare("SELECT sql FROM sqlite_master WHERE name='formacoes_equipe'").get().sql;
  sql=sql.replace(/CREATE TABLE [^(]+/,'CREATE TABLE formacoes_legadas ')
    .replace(/veiculo_id INTEGER/,'veiculo_id INTEGER NOT NULL').replace(/lider_id INTEGER/,'lider_id INTEGER NOT NULL');
  const colunas=database.prepare('PRAGMA table_info(formacoes_equipe)').all().map(c=>c.name).join(',');
  // Reconstrói a versão legada sem validar referências enquanto a tabela recebe seu nome original.
  database.exec('PRAGMA legacy_alter_table=ON; PRAGMA foreign_keys=OFF; BEGIN');
  database.exec(sql);database.exec('INSERT INTO formacoes_legadas ('+colunas+') SELECT '+colunas+' FROM formacoes_equipe');
  database.exec('DROP TABLE formacoes_equipe; ALTER TABLE formacoes_legadas RENAME TO formacoes_equipe; COMMIT; PRAGMA foreign_keys=ON');
  database.exec('ALTER TABLE formacoes_equipe DROP COLUMN equipe_terceirizada; ALTER TABLE formacoes_equipe DROP COLUMN veiculo_terceirizado');
  database.exec('CREATE INDEX indice_teste_legado ON formacoes_equipe(data_inicio)');
  database.exec('CREATE TRIGGER trigger_teste_legado AFTER UPDATE ON formacoes_equipe BEGIN SELECT 1; END');
  database.prepare("UPDATE sqlite_sequence SET seq=900 WHERE name='formacoes_equipe'").run();
  inicializarBanco();
  assert.deepEqual(repo.buscarFormacaoPorId(f.id),antes);assert.deepEqual(repo.listarHistoricoFormacao(f.id),historico);
  assert.equal(rastreador.listarJornadasRastreador(f.id).length,1);
  assert.equal(database.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('indice_teste_legado','trigger_teste_legado')").get().n,2);
  const nova=repo.cadastrarFormacao({...dados,equipeTerceirizada:true,liderId:null,integrantesIds:[],veiculoTerceirizado:true,veiculosIds:[],terceirizadosIds:[]});
  assert.ok(nova.id>900);inicializarBanco();assert.equal(repo.buscarFormacaoPorId(nova.id).liderId,null);
`));
