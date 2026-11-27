import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync,readdirSync } from 'node:fs';
import { executar,modulo } from './helpers/banco-sintetico.mjs';
import { fetchKhronosComTimeout } from '../dist/services/http-khronos.service.js';

test('A12 timeout aborta chamadas, limita tentativas e recupera falha temporária',async()=>{
  const original=globalThis.fetch;let chamadas=0;
  try {
    globalThis.fetch=(_url,{signal})=>new Promise((_,reject)=>{chamadas++;signal.addEventListener('abort',()=>reject(signal.reason),{once:true});});
    // Mantém o loop ativo enquanto AbortSignal.timeout usa seu timer não referenciado.
    const manter=setInterval(()=>{},100);
    try{await assert.rejects(fetchKhronosComTimeout('https://khronos.invalid',{},5),/três tentativas/);}finally{clearInterval(manter);}
    assert.equal(chamadas,3);chamadas=0;
    globalThis.fetch=async()=>++chamadas<2?new Response('',{status:503}):Response.json({ok:true});
    assert.equal((await fetchKhronosComTimeout('https://khronos.invalid')).status,200);assert.equal(chamadas,2);
  }finally{globalThis.fetch=original;}
});

test('A12 cobertura persiste falha parcial, retenta com atraso, recupera dias perdidos e evita concorrência',()=>executar(`
  const servico=await import(${modulo('services/coleta-khronos.service')});
  const chamadas=[];let falhar=true;
  const deps={atualizarUnidades:async()=>{},listarUnidades:()=>[{idUnidadeRastreada:1,veiculoId:1,ativo:1},{idUnidadeRastreada:2,veiculoId:2,ativo:1}],
    importar:async(u,data)=>{chamadas.push([u,data]);if(u===2&&falhar)throw Error('falha simulada');return {quantidadePaginas:1,quantidadeEventos:3,quantidadeInserida:3,quantidadeAtualizada:0,quantidadeIgnorada:0};}};
  const agora=1000000;
  const [a,b]=await Promise.all([servico.coletarKhronosComCobertura('2026-10-05',deps,agora),servico.coletarKhronosComCobertura('2026-10-05',deps,agora)]);
  assert.equal(a,b);assert.equal(chamadas.length,2);assert.equal(a.quantidadePendentes,1);
  await servico.coletarKhronosComCobertura('2026-10-05',deps,agora+1000);assert.equal(chamadas.length,2);
  falhar=false;
  const reiniciado=await import(${modulo('services/coleta-khronos.service')}+'?reinicio');
  const recuperado=await reiniciado.coletarKhronosComCobertura('2026-10-07',deps,agora+20*60000);
  assert.equal(recuperado.quantidadePendentes,0);assert.equal(chamadas.filter(c=>c[1]==='2026-10-06').length,2);
  assert.equal(servico.coberturaKhronos().completas,6);assert.equal(database.prepare('SELECT COUNT(*) n FROM jornadas_rastreador').get().n,0);
`));

test('A12 desligamento prolongado mantém dias ainda não enfileirados visíveis até recuperar toda a lacuna',()=>executar(`
  const {coletarKhronosComCobertura:coletar,coberturaKhronos}=await import(${modulo('services/coleta-khronos.service')});
  const datas=new Set(),deps={atualizarUnidades:async()=>{},listarUnidades:()=>[{idUnidadeRastreada:1,veiculoId:1,ativo:1}],importar:async(u,data)=>{datas.add(data);return {quantidadePaginas:1,quantidadeEventos:0,quantidadeInserida:0,quantidadeAtualizada:0,quantidadeIgnorada:0};}};
  await coletar('2026-10-01',deps);const primeiro=await coletar('2026-10-20',deps);
  assert.ok(primeiro.quantidadePendentes>0);assert.ok(coberturaKhronos().diasARecuperar>0);
  const logs=await import(${modulo('database/sincronizacao-khronos.repository')});
  const log=logs.iniciarSincronizacaoKhronos('2026-10-20','AUTOMATICA');logs.finalizarSincronizacaoKhronos(log,primeiro,primeiro);
  assert.equal(logs.listarSincronizacoesKhronos()[0].status,'PARCIAL');
  await coletar('2026-10-20',deps);const ultimo=await coletar('2026-10-20',deps);
  assert.equal(ultimo.quantidadePendentes,0);assert.equal(coberturaKhronos().diasARecuperar,0);assert.equal(datas.size,20);
`));

test('A13 falha no backup obrigatório interrompe inicialização antes da mutação de esquema',()=>executar(`
  const fs=await import('node:fs');database.exec('PRAGMA user_version=0');
  const antes=database.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name").all();
  fs.writeFileSync('destino-sem-acesso','arquivo');process.env.BACKUP_DESTINO_EXTERNO='destino-sem-acesso';
  assert.throws(inicializarBanco);assert.equal(database.prepare('PRAGMA user_version').get().user_version,0);
  assert.deepEqual(database.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name").all(),antes);
  assert.ok(fs.readdirSync('backups').some(n=>n.includes('pre-migracao')&&n.endsWith('.db')));
`));

test('A12 agendador inicia uma única vez e encerra o temporizador sem consultar serviços externos',()=>executar(`
  const scheduler=await import(${modulo('services/sincronizacao-khronos-automatica.service')});
  const intervalo=globalThis.setInterval,limpar=globalThis.clearInterval;let criados=0,removidos=0;
  globalThis.setInterval=(...args)=>{criados++;return intervalo(...args);};globalThis.clearInterval=(...args)=>{removidos++;return limpar(...args);};
  try{scheduler.iniciarAgendadorSincronizacaoKhronos();scheduler.iniciarAgendadorSincronizacaoKhronos();assert.equal(criados,1);await scheduler.pararAgendadorSincronizacaoKhronos();assert.equal(removidos,1);}
  finally{globalThis.setInterval=intervalo;globalThis.clearInterval=limpar;}
`));

test('A13 retenção remove apenas excedentes válidos após criar cópia validada',()=>executar(`
  const fs=await import('node:fs');const {criarBackupDoBanco}=await import(${modulo('services/backup.service')});
  const {verificarSnapshot}=await import(${modulo('services/snapshot-sqlite.service')});
  const original=criarBackupDoBanco();for(let n=0;n<34;n++){const destino='backups/controle-ponto-antigo-'+n+'.db';fs.copyFileSync(original,destino);fs.utimesSync(destino,new Date('2000-01-01'),new Date('2000-01-01'));}
  fs.writeFileSync('backups/controle-ponto-invalido.db','cópia incompleta');
  const nova=criarBackupDoBanco();verificarSnapshot(nova);
  const validos=fs.readdirSync('backups').filter(n=>n.endsWith('.db')&&!n.includes('invalido'));assert.equal(validos.length,30);assert.ok(fs.existsSync(nova));
`));

test('A13 versão antiga do aplicativo recusa banco mais novo sem alterar seu esquema',()=>executar(`
  database.exec('PRAGMA user_version=20261021');const antes=database.prepare('SELECT name,sql FROM sqlite_master ORDER BY name').all();
  assert.throws(inicializarBanco,/mais recente/);assert.equal(database.prepare('PRAGMA user_version').get().user_version,20261021);
  assert.deepEqual(database.prepare('SELECT name,sql FROM sqlite_master ORDER BY name').all(),antes);
`));

test('A12 reimportar eventos da mesma unidade/data preserva IDs sem duplicar eventos ou gerar jornadas',()=>executar(`
  const {importarEventosKhronos}=await import(${modulo('database/khronos.repository')});
  const eventos=[{IdPosicao:900,IdUnidadeRastreada:1,DataEvento:'2026-10-15T11:00:00Z',Placa:'TST1A23',Latitude:-27,Longitude:-52,NomeEvento:'Evento sintético',GPSValido:true,Ignicao:true}];
  importarEventosKhronos(eventos);const antes=database.prepare('SELECT id_posicao FROM eventos_khronos').all();
  importarEventosKhronos(eventos);assert.deepEqual(database.prepare('SELECT id_posicao FROM eventos_khronos').all(),antes);assert.equal(antes.length,1);
  assert.equal(database.prepare('SELECT COUNT(*) n FROM jornadas_rastreador').get().n,0);
`));

test('A13 snapshot WAL, cópia externa e restauração validam IDs, vínculos e totais sem sobrescrever',()=>executar(`
  const {DatabaseSync}=await import('node:sqlite');const fs=await import('node:fs');
  database.exec("INSERT INTO funcionarios(id,nome,admissao) VALUES (71,'Pessoa teste','2026-01-01')");
  const {criarBackupDoBanco,estadoBackup}=await import(${modulo('services/backup.service')});
  const {copiarSnapshot,verificarSnapshot}=await import(${modulo('services/snapshot-sqlite.service')});
  process.env.BACKUP_DESTINO_EXTERNO='destino-externo';const caminho=criarBackupDoBanco();
  assert.equal(fs.readdirSync('destino-externo').filter(n=>n.endsWith('.db')).length,1);
  copiarSnapshot(caminho,'restauracao/ensaio.db');verificarSnapshot('restauracao/ensaio.db');
  const copia=new DatabaseSync('restauracao/ensaio.db',{readOnly:true});assert.equal(copia.prepare('SELECT id FROM funcionarios').get().id,71);assert.equal(copia.prepare('SELECT COUNT(*) n FROM contratos_funcionario').get().n,1);copia.close();
  assert.throws(()=>copiarSnapshot(caminho,'restauracao/ensaio.db'),/arquivo novo/);
  fs.writeFileSync('destino-invalido','arquivo');process.env.BACKUP_DESTINO_EXTERNO='destino-invalido';
  assert.throws(criarBackupDoBanco,/local preservado/);assert.ok(estadoBackup().ultimoErro);
  assert.ok(fs.existsSync(caminho));assert.equal(database.prepare('SELECT COUNT(*) n FROM funcionarios').get().n,1);
`));

test('A13 backup precede primeira mutação da migração, falha aborta e reinicialização é idempotente',()=>executar(`
  const fs=await import('node:fs');const {DatabaseSync}=await import('node:sqlite');
  database.exec("INSERT INTO funcionarios(id,nome) VALUES (99,'Legado teste'); PRAGMA user_version=0");
  const execOriginal=database.exec.bind(database);
  database.exec=sql=>{if(sql.includes('CREATE TABLE'))throw Error('falha de migração simulada');return execOriginal(sql);};
  assert.throws(inicializarBanco,/falha de migração/);
  const arquivo=fs.readdirSync('backups').find(n=>n.includes('pre-migracao'));
  assert.ok(arquivo);const copia=new DatabaseSync('backups/'+arquivo,{readOnly:true});assert.equal(copia.prepare('SELECT id FROM funcionarios').get().id,99);assert.equal(copia.prepare('PRAGMA user_version').get().user_version,0);copia.close();
  database.exec=execOriginal;process.env.BACKUP_DESTINO_EXTERNO='';
      inicializarBanco();const quantidade=fs.readdirSync('backups').length;inicializarBanco();assert.equal(fs.readdirSync('backups').length,quantidade);
  assert.equal(database.prepare('SELECT id FROM funcionarios').get().id,99);
`));

test('A14 Aprovações permanece no módulo e sai de todos os menus gerais',()=>{
  for(const nome of readdirSync(new URL('../public/',import.meta.url)).filter(n=>n.endsWith('.html')&&n!=='aprovacoes.html'))assert.doesNotMatch(readFileSync(new URL('../public/'+nome,import.meta.url),'utf8'),/href="\/aprovacoes.html"/,nome);
  assert.match(readFileSync(new URL('../public/aprovacoes.html',import.meta.url),'utf8'),/Aprovações/);
});
