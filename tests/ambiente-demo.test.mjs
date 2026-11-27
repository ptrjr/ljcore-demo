import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, linkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

const launcher=fileURLToPath(new URL('../scripts/demo.mjs',import.meta.url));
const modulo=nome=>JSON.stringify(new URL('../dist/'+nome+'.js',import.meta.url).href);
function isolado(cenario){
  const pasta=mkdtempSync(join(tmpdir(),'ljcore-demo-teste-'));
  try { cenario(pasta); } finally {rmSync(pasta,{recursive:true,force:true});}
}
const executar=(pasta,args=[],input)=>spawnSync(process.execPath,[launcher,'--preparar',...args],{cwd:pasta,encoding:'utf8',input,timeout:30000});
const abrir=pasta=>new DatabaseSync(join(pasta,'.demo','controle-ponto-demo.db'),{readOnly:true});

test('demo usa somente SQLite próprio; semente idempotente contém cenários e não depende de .env ou banco empresarial',()=>isolado(pasta=>{
  mkdirSync(join(pasta,'data'));writeFileSync(join(pasta,'data','controle-ponto.db'),'SENTINELA FICTICIA NAO ABRIR');
  writeFileSync(join(pasta,'.env'),'SECULLUM_USUARIO=NAO_USAR\nKHRONOS_URL=https://nao-usar.invalid\nBACKUP_DESTINO_EXTERNO=destino-proibido\n');
  for(let rodada=0;rodada<2;rodada++){
    const r=executar(pasta);assert.equal(r.status,0,r.stderr+r.stdout);
    assert.equal(readFileSync(join(pasta,'data','controle-ponto.db'),'utf8'),'SENTINELA FICTICIA NAO ABRIR');
    const db=abrir(pasta);
    try {
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM funcionarios').get().n,8);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM formacoes_equipe').get().n,10);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM contratos_funcionario WHERE origem=\'RECONTRATACAO\'').get().n,1);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM funcionarios WHERE ativo=0').get().n,1);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM terceirizados').get().n,2);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM veiculos').get().n,3);
      const locais=db.prepare('SELECT nome,latitude,longitude FROM locais_referencia').all();
      assert.deepEqual(locais.map(local=>[local.nome,local.latitude,local.longitude]),[['Base Operacional DEMO',0.01,-140.01]]);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM obras_formacao WHERE equipe_extra=1').get().n,1);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM jornadas_rastreador WHERE origem=\'MANUAL\'').get().n,1);
      assert.ok(db.prepare("SELECT 1 FROM obras_formacao WHERE resultado_etapa='PARCIAL'").get());
      assert.ok(db.prepare("SELECT 1 FROM obras_formacao WHERE resultado_etapa='NAO_REALIZADA'").get());
      assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
    } finally {db.close();}
    assert.equal(existsSync(join(pasta,'backups')),false);assert.equal(existsSync(join(pasta,'destino-proibido')),false);
  }
}));

test('recriação exige frase explícita, preserva cancelamento e recomeça sem duplicatas',()=>isolado(pasta=>{
  assert.equal(executar(pasta).status,0);
  const caminho=join(pasta,'.demo','controle-ponto-demo.db');
  const db=new DatabaseSync(caminho);
  db.prepare("INSERT INTO configuracoes(chave,valor) VALUES ('teste_manual','preservar')").run();
  db.prepare("UPDATE demo_ambiente SET valor='LJCORE_FICTICIO_V1' WHERE chave='identidade'").run();
  db.close();
  const inicioLegado=executar(pasta);
  assert.notEqual(inicioLegado.status,0);
  assert.match(inicioLegado.stderr,/demo:recriar/);
  assert.equal(executar(pasta,['--recriar'],'CANCELAR\n').status,0);
  let copia=abrir(pasta);assert.equal(copia.prepare("SELECT valor FROM configuracoes WHERE chave='teste_manual'").get().valor,'preservar');copia.close();
  const recriada=executar(pasta,['--recriar'],'RECRIAR DEMO\n');assert.equal(recriada.status,0,recriada.stderr+recriada.stdout);
  copia=abrir(pasta);assert.equal(copia.prepare("SELECT valor FROM configuracoes WHERE chave='teste_manual'").get(),undefined);copia.close();
  assert.equal(existsSync(join(pasta,'data')),false);
}));

test('demo recusa arquivo sem identidade e hardlink antes de abrir ou recriar',()=>isolado(pasta=>{
  mkdirSync(join(pasta,'.demo'));mkdirSync(join(pasta,'data'));
  const alvo=join(pasta,'data','controle-ponto.db');writeFileSync(alvo,'SENTINELA FICTICIA');
  const caminho=join(pasta,'.demo','controle-ponto-demo.db');linkSync(alvo,caminho);
  const r=executar(pasta,['--recriar'],'RECRIAR DEMO\n');assert.notEqual(r.status,0);assert.match(r.stderr,/inseguro/);
  assert.equal(readFileSync(alvo,'utf8'),'SENTINELA FICTICIA');
  rmSync(caminho);const db=new DatabaseSync(caminho);db.exec('CREATE TABLE outra_coisa(id INTEGER)');db.close();
  const recusa=executar(pasta,['--recriar'],'RECRIAR DEMO\n');assert.notEqual(recusa.status,0);assert.match(recusa.stderr,/sem identifica/);
}));

test('servidor demo usa porta 3000 local, bloqueia integrações e não inicia agendadores',()=>isolado(pasta=>{
  const fonte=`
    import assert from 'node:assert/strict';
    import express from ${JSON.stringify(new URL('../node_modules/express/index.js',import.meta.url).href)};
    const fetchLocal=globalThis.fetch, ouvir=express.application.listen, intervalo=globalThis.setInterval;
    let iniciou=false;
    globalThis.setInterval=()=>{throw Error('Agendador não pode iniciar no demo');};
    express.application.listen=function(porta,host,callback){
      assert.equal(porta,3000);assert.equal(host,'127.0.0.1');iniciou=true;
      const server=ouvir.call(this,0,host,async()=>{
        try {
          globalThis.setInterval=intervalo;
          const base='http://127.0.0.1:'+server.address().port;
          const ambiente=await (await fetchLocal(base+'/api/ambiente')).json();assert.equal(ambiente.demo,true);assert.ok(ambiente.periodo);
          const formacoes=await (await fetchLocal(base+'/api/formacoes/periodo/2000-01-01/2099-12-31')).json();assert.equal(formacoes.formacoes.length,10);
          const pendencias=await (await fetchLocal(base+'/api/obras-nao-concluidas')).json();assert.equal(pendencias.obras.length,3);
          for(const caminho of ['/api/integracoes/khronos/teste','/api/integracoes/secullum/teste','/api/backup','/api/notificacoes-ponto']) assert.equal((await fetchLocal(base+caminho)).status,403);
          assert.equal(process.env.SECULLUM_USUARIO,undefined);assert.equal(process.env.KHRONOS_URL,undefined);
          await assert.rejects(()=>globalThis.fetch('https://nunca-acessar.invalid'),/desativadas/);
          const {listarObrasPlanejadas}=await import(${modulo('database/obra-planejada.repository')});
          const planos=listarObrasPlanejadas();assert.ok(planos.some(p=>p.fluxo.situacaoGeral==='ENTREGA_PARCIAL'));
          assert.ok(planos.some(p=>p.fluxo.situacaoGeral==='PENDENTE_MONTAGEM'));
        } catch(e){console.error(e);process.exitCode=1;}
        finally {server.close();server.closeAllConnections();}
      });return server;
    };
    await import(${JSON.stringify(new URL('../scripts/demo.mjs',import.meta.url).href)});
    assert.equal(iniciou,true);
  `;
  // Inicializa uma vez; o processo abaixo inicia o servidor real com a semente existente.
  assert.equal(executar(pasta).status,0);
  const r=spawnSync(process.execPath,['--input-type=module','-e',fonte],{cwd:pasta,encoding:'utf8',timeout:30000,env:{...process.env,SECULLUM_USUARIO:'FICTICIO_NAO_USAR',KHRONOS_URL:'https://nunca-acessar.invalid'}});
  assert.equal(r.status,0,r.stderr+r.stdout);assert.equal(existsSync(join(pasta,'data')),false);
}));
