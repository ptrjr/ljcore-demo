import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

function executarIsolado(cenario) {
  const pasta = mkdtempSync(join(tmpdir(), "ljcore-obras-"));
  const modulo = nome => JSON.stringify(new URL(`../dist/${nome}.js`, import.meta.url).href);
  try {
    const resultado = spawnSync(process.execPath, ["--input-type=module", "-e", `
      import assert from "node:assert/strict";
      import vm from "node:vm";
      import { readFileSync } from "node:fs";
      import { stripTypeScriptTypes } from "node:module";
      const { database, inicializarBanco } = await import(${modulo("database/database")});
      const repo = await import(${modulo("database/formacao.repository")});
      process.env.BACKUP_DESTINO_EXTERNO='';
      inicializarBanco();
      const equipeId = Number(database.prepare("INSERT INTO equipes (nome) VALUES ('Equipe teste')").run().lastInsertRowid);
      const veiculoId = Number(database.prepare("INSERT INTO veiculos (placa) VALUES ('ABC1D23')").run().lastInsertRowid);
      const liderId = Number(database.prepare("INSERT INTO funcionarios (nome) VALUES ('Líder teste')").run().lastInsertRowid);
      const obras = Array.from({length:5}, (_, i) => ({servico:'Serviço ' + i, contratante:'Cliente ' + i,
        dataInicio:'2026-10-01', dataFimPrevista:'2026-10-05'}));
      const dados = { equipeId, veiculosIds:[veiculoId], liderId, integrantesIds:[liderId], dataInicio:'2026-10-01', obras };
      const formacao = repo.cadastrarFormacao(dados);
      const ler = () => repo.buscarFormacaoPorId(formacao.id);
      const fonteServidor = stripTypeScriptTypes(readFileSync(new URL(${JSON.stringify(new URL("../src/server.ts", import.meta.url).href)}), "utf8").split(String.fromCharCode(13)).join(""));
      ${cenario}
      database.close();
    `], { cwd: pasta, encoding: "utf8" });
    assert.equal(resultado.status, 0, resultado.stderr || resultado.stdout);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
}

test("conclusão parcial persiste, permite desmarcar e não encerra nem libera os recursos da escalação", () => executarIsolado(`
  assert.ok(ler().obras.every(obra=>obra.concluida===false));
  for (const obra of formacao.obras.slice(0,3)) repo.alterarConclusaoObra(formacao.id, obra.id, true);
  inicializarBanco();
  assert.deepEqual(ler().obras.map(obra=>obra.concluida), [true,true,true,false,false]);
  assert.equal(ler().situacaoExecucao,'PLANEJADA');
  assert.equal(ler().dataFim,null);
  assert.throws(()=>repo.cadastrarFormacao(dados),repo.ConflitoFormacaoError);
  const historicoAntes = repo.listarHistoricoFormacao(formacao.id).length;
  repo.alterarConclusaoObra(formacao.id,formacao.obras[0].id,true);
  assert.equal(repo.listarHistoricoFormacao(formacao.id).length,historicoAntes);
  repo.alterarConclusaoObra(formacao.id,formacao.obras[0].id,false);
  assert.deepEqual(ler().obras.map(obra=>obra.concluida), [false,true,true,false,false]);
  for (const obra of ler().obras) repo.alterarConclusaoObra(formacao.id,obra.id,true);
  assert.equal(ler().situacaoExecucao,'PLANEJADA');
  assert.equal(ler().dataFim,null);
`));

test("rota real devolve 409 com pendências atuais e só grava com confirmação e revisão corretas", () => executarIsolado(`
  const inicio=fonteServidor.indexOf('app.patch(\\n  "/api/formacoes/:id/encerramento"');
  const fim=fonteServidor.indexOf('\\napp.',inicio+1);
  assert.ok(inicio>0 && fim>inicio);
  let handler;
  vm.runInNewContext(fonteServidor.slice(inicio,fim),{...repo,Error,app:{patch:(_url,fn)=>{handler=fn;}}});
  const chamar=corpo=>{
    const resposta={statusCode:200,status(code){this.statusCode=code;return this;},json(body){this.body=body;}};
    handler({params:{id:String(formacao.id)},body:corpo},resposta);
    return resposta;
  };
  const antes=ler();
  const recusada=chamar({dataFim:'2026-10-05'});
  assert.equal(recusada.statusCode,400);
  assert.match(recusada.body.erro,/Confirme explicitamente/);
  assert.deepEqual(ler(),antes);
  repo.alterarConclusaoObra(formacao.id,formacao.obras[0].id,true);
  const resultados=ler().obras.map(o=>({obraId:o.id,resultado:o.concluida?'COMPLETA':'NAO_REALIZADA'}));
  const desatualizada=chamar({dataFim:'2026-10-05',confirmar:true,obras:resultados,revisaoObras:antes.revisaoObras});
  assert.equal(desatualizada.statusCode,409);
  assert.equal(desatualizada.body.codigo,'CONFIRMACAO_OBRAS_DESATUALIZADA');
  assert.equal(desatualizada.body.obrasPendentes.length,4);
  assert.equal(chamar({dataFim:'2026-10-05',confirmar:true,obras:resultados,revisaoObras:ler().revisaoObras}).statusCode,200);
  assert.deepEqual(ler().obras.map(o=>o.concluida),[true,false,false,false,false]);
`));

test("edição, reordenação e prorrogação preservam identidade e checks inclusive com formulário antigo", () => executarIsolado(`
  const antesDoCheck = ler();
  repo.alterarConclusaoObra(formacao.id,formacao.obras[0].id,true);
  const editada = repo.atualizarFormacao(formacao.id,{obras:[
    {...antesDoCheck.obras[1],observacoes:'Alterada'},
    {...antesDoCheck.obras[0],concluida:false},
    ...antesDoCheck.obras.slice(2),
  ]});
  assert.equal(editada.obras[1].id,formacao.obras[0].id);
  assert.equal(editada.obras[1].concluida,true);
  assert.equal(editada.obras[0].observacoes,'ALTERADA');
  const prorrogada = repo.prorrogarFormacao(formacao.id,'2026-10-08');
  assert.deepEqual(prorrogada.obras.map(obra=>obra.id),editada.obras.map(obra=>obra.id));
  assert.equal(prorrogada.obras[1].concluida,true);
  const adicionada = repo.atualizarFormacao(formacao.id,{obras:[...prorrogada.obras.slice(0,4), obras[4]]});
  assert.equal(adicionada.obras[1].concluida,true);
  assert.equal(adicionada.obras[4].concluida,false);
  assert.notEqual(adicionada.obras[4].id,formacao.obras[4].id);
  assert.throws(()=>repo.alterarConclusaoObra(formacao.id,formacao.obras[4].id,true),/não pertence/);
`));

test("IDs inválidos, obras de outra escalação, duplicatas e remoção de concluídas são recusados sem perder dados", () => executarIsolado(`
  const outra = repo.cadastrarFormacao({...dados,confirmarConflitos:true});
  repo.alterarConclusaoObra(formacao.id,formacao.obras[0].id,true);
  const anterior = ler();
  for (const id of [0,-1,1.5,NaN]) assert.throws(()=>repo.alterarConclusaoObra(formacao.id,id,true),/inválid/);
  for (const valor of [undefined,null,0,1,'true']) assert.throws(()=>repo.alterarConclusaoObra(formacao.id,formacao.obras[0].id,valor),/Informe/);
  assert.throws(()=>repo.alterarConclusaoObra(formacao.id,outra.obras[0].id,true),/não pertence/);
  for (const lista of [anterior.obras.slice(1), obras, [anterior.obras[0], anterior.obras[0]], [outra.obras[0]]]) {
    assert.throws(()=>repo.atualizarFormacao(formacao.id,{obras:lista,confirmarConflitos:true}),/concluída|identificadores/);
    assert.deepEqual(ler(),anterior);
  }
  assert.throws(()=>repo.cadastrarFormacao({...dados,obras:anterior.obras,confirmarConflitos:true}),/identificadores/);
  const rascunho = repo.cadastrarFormacao({...dados,rascunho:true,confirmarConflitos:true});
  assert.throws(()=>repo.alterarConclusaoObra(rascunho.id,rascunho.obras[0].id,true),/Salve/);
  repo.alterarSituacaoFormacao(outra.id,'CANCELADA');
  assert.throws(()=>repo.alterarConclusaoObra(outra.id,outra.obras[0].id,true),/cancelada/);
`));

test("encerramento parcial exige confirmação atual e preserva checks, histórico e bloqueios", () => executarIsolado(`
  repo.alterarConclusaoObra(formacao.id,formacao.obras[0].id,true);
  const parcial = ler();
  const confirmacao = {confirmarPendencias:true,revisaoObras:parcial.revisaoObras};
  const fechar = data => repo.encerrarFormacao(formacao.id,data,undefined,undefined,confirmacao);
  for (const valor of [undefined, false, 'true', 1]) {
    assert.throws(()=>repo.encerrarFormacao(formacao.id,'2026-10-05',null,null,{confirmarPendencias:valor}),
      erro=>erro instanceof repo.PendenciasEncerramentoError && erro.codigo==='OBRAS_PENDENTES' && erro.formacao.obras.filter(o=>!o.concluida).length===4);
    assert.deepEqual(ler(),parcial);
  }
  assert.throws(()=>repo.encerrarFormacao(formacao.id,'2026-10-05',null,null,{confirmarPendencias:true}),
    erro=>erro.codigo==='CONFIRMACAO_OBRAS_DESATUALIZADA');
  for (const data of ['2026-02-31','2026-09-30','02/10/2026']) {
    assert.throws(()=>fechar(data));
    assert.deepEqual(ler(),parcial);
  }
  database.exec("CREATE TRIGGER falhar_historico BEFORE INSERT ON historico_formacoes_equipe BEGIN SELECT RAISE(ABORT, 'Falha de teste'); END");
  assert.throws(()=>repo.alterarConclusaoObra(formacao.id,formacao.obras[1].id,true),/Falha de teste/);
  assert.deepEqual(ler(),parcial);
  assert.throws(()=>fechar('2026-10-05'),/Falha de teste/);
  assert.deepEqual(ler(),parcial);
  database.exec('DROP TRIGGER falhar_historico');
  fechar('2026-10-05');
  assert.deepEqual(ler().obras.map(o=>o.concluida),[true,false,false,false,false]);
  inicializarBanco();
  assert.deepEqual(ler().obras.map(o=>o.concluida),[true,false,false,false,false]);
  const encerramento=repo.listarHistoricoFormacao(formacao.id).find(h=>h.tipo==='CONCLUSAO');
  assert.deepEqual(JSON.parse(encerramento.dadosAnterioresJson).obras,JSON.parse(encerramento.dadosNovosJson).obras);
  assert.equal(ler().situacaoExecucao,'CONCLUIDA');
  assert.equal(ler().dataFim,'2026-10-05');
  const quantidade = repo.listarHistoricoFormacao(formacao.id).length;
  repo.encerrarFormacao(formacao.id,'2026-10-05');
  assert.equal(repo.listarHistoricoFormacao(formacao.id).length,quantidade);
  assert.throws(()=>repo.encerrarFormacao(formacao.id,'2026-10-06'),/já foi concluída/);
  assert.throws(()=>repo.alterarConclusaoObra(formacao.id,formacao.obras[0].id,false),/concluída/);
  assert.throws(()=>repo.alterarConclusaoObra(formacao.id,formacao.obras[1].id,true),/concluída/);
  assert.throws(()=>repo.atualizarFormacao(formacao.id,{}),/concluída/);
`));

test("nenhuma executada pode ser encerrada explicitamente; todas executadas dispensam confirmação", () => executarIsolado(`
  assert.throws(()=>repo.encerrarFormacao(formacao.id,'2026-10-05'),erro=>erro.codigo==='OBRAS_PENDENTES');
  repo.encerrarFormacao(formacao.id,'2026-10-05',null,null,{confirmarPendencias:true,revisaoObras:ler().revisaoObras});
  assert.ok(ler().obras.every(o=>!o.concluida));
  const outra=repo.cadastrarFormacao({...dados,confirmarConflitos:true});
  for(const obra of outra.obras) repo.alterarConclusaoObra(outra.id,obra.id,true);
  repo.encerrarFormacao(outra.id,'2026-10-05');
  assert.ok(repo.buscarFormacaoPorId(outra.id).obras.every(o=>o.concluida));
`));

test("mudança das pendências ou sua identificação exige nova revisão, inclusive quando todas passam a concluídas", () => executarIsolado(`
  const revisaoAntiga=ler().revisaoObras;
  repo.alterarConclusaoObra(formacao.id,formacao.obras[0].id,true);
  const antes=ler();
  assert.throws(()=>repo.encerrarFormacao(formacao.id,'2026-10-05',null,null,{confirmarPendencias:true,revisaoObras:revisaoAntiga}),
    erro=>erro.codigo==='CONFIRMACAO_OBRAS_DESATUALIZADA' && erro.formacao.revisaoObras===antes.revisaoObras);
  assert.deepEqual(ler(),antes);
  for(const obra of ler().obras) repo.alterarConclusaoObra(formacao.id,obra.id,true);
  assert.throws(()=>repo.encerrarFormacao(formacao.id,'2026-10-05',null,null,{confirmarPendencias:true,revisaoObras:antes.revisaoObras}),
    erro=>erro.codigo==='CONFIRMACAO_OBRAS_DESATUALIZADA');
  repo.encerrarFormacao(formacao.id,'2026-10-05');
`));

test("migração reconhece escalações concluídas antigas e não sobrescreve a conclusão parcial ao reiniciar", () => executarIsolado(`
  const concluida = repo.cadastrarFormacao({...dados,confirmarConflitos:true});
  for (const obra of concluida.obras) repo.alterarConclusaoObra(concluida.id,obra.id,true);
  repo.encerrarFormacao(concluida.id,'2026-10-05');
  database.exec('ALTER TABLE obras_formacao DROP COLUMN concluida');
  inicializarBanco();
  assert.ok(repo.buscarFormacaoPorId(concluida.id).obras.every(obra=>obra.concluida===true));
  assert.ok(ler().obras.every(obra=>obra.concluida===false));
  repo.alterarConclusaoObra(formacao.id,formacao.obras[0].id,true);
  inicializarBanco();
  assert.deepEqual(ler().obras.map(obra=>obra.concluida),[true,false,false,false,false]);
`));

test("planejamento apresenta os cinco cards na ordem solicitada", () => {
  const html = readFileSync(new URL("../public/equipes.html", import.meta.url), "utf8");
  const form = html.match(/<form id="formulario-formacao">([\s\S]*?)<\/form>/)?.[1];
  assert.ok(form);
  const titulos = [...form.matchAll(/<span class="passo">(\d)<\/span>([^<]+)/g)]
    .map(([, passo, titulo]) => [passo, titulo.trim()]);
  assert.deepEqual(titulos, [["1", "Obra 1 e período"], ["2", "Equipe / pessoas"],
    ["3", "Terceirizados / Diaristas"], ["4", "Veículos"], ["5", "Observações gerais"]]);
});

for (const resultados of [
  ['COMPLETA','NAO_REALIZADA','COMPLETA','COMPLETA','COMPLETA'],
  ['COMPLETA','PARCIAL','COMPLETA','COMPLETA','COMPLETA'],
  Array(5).fill('COMPLETA'), Array(5).fill('NAO_REALIZADA'),
]) test('conclusão atômica cria somente as pendências explícitas: '+resultados.join(','),()=>executarIsolado(`
  const pendencias=await import(${JSON.stringify(new URL('../dist/database/obra-nao-concluida.repository.js',import.meta.url).href)});
  const resultados=${JSON.stringify(resultados)};
  repo.concluirOuRetificarFormacao(formacao.id,{confirmar:true,dataFim:'2026-10-05',revisaoObras:ler().revisaoObras,
    obras:ler().obras.map((o,i)=>({obraId:o.id,resultado:resultados[i]}))});
  assert.equal(ler().situacaoExecucao,'CONCLUIDA');
  assert.deepEqual(pendencias.listarObrasNaoConcluidas().map(o=>o.obraId).sort(),ler().obras.filter((o,i)=>resultados[i]!=='COMPLETA').map(o=>o.id).sort());
`));

test('retificação reativa e arquiva pendência sem duplicidade, mantém histórico e recusa revisão obsoleta',()=>executarIsolado(`
  const pendencias=await import(${JSON.stringify(new URL('../dist/database/obra-nao-concluida.repository.js',import.meta.url).href)});
  const payload=resultado=>({confirmar:true,dataFim:'2026-10-05',justificativa:'Resultado informado incorretamente; obra concluída.',revisaoObras:ler().revisaoObras,
    obras:ler().obras.map((o,i)=>({obraId:o.id,resultado:i===0?resultado:'COMPLETA'}))});
  repo.concluirOuRetificarFormacao(formacao.id,payload('PARCIAL'));
  assert.equal(pendencias.listarObrasNaoConcluidas().length,1);
  const velha=payload('COMPLETA');
  repo.concluirOuRetificarFormacao(formacao.id,velha,true);
  assert.equal(pendencias.listarObrasNaoConcluidas().length,0);
  assert.throws(()=>repo.concluirOuRetificarFormacao(formacao.id,velha,true),/alteradas/);
  repo.concluirOuRetificarFormacao(formacao.id,payload('PARCIAL'),true);
  repo.concluirOuRetificarFormacao(formacao.id,payload('PARCIAL'),true);
  assert.equal(pendencias.listarObrasNaoConcluidas().length,1);
  assert.equal(repo.listarHistoricoFormacao(formacao.id).filter(h=>h.tipo==='RETIFICACAO_RESULTADO').length,3);
`));

test('data inválida, obra ausente, resultado inválido, justificativa ausente e falha no histórico revertem tudo',()=>executarIsolado(`
  const antes=ler();
  const payload={confirmar:true,dataFim:'2026-10-05',revisaoObras:antes.revisaoObras,obras:antes.obras.map(o=>({obraId:o.id,resultado:'PARCIAL'}))};
  for(const invalida of [{...payload,dataFim:'2026-02-30'},{...payload,confirmar:false},{...payload,obras:payload.obras.slice(1)},
    {...payload,obras:payload.obras.map((o,i)=>i?o:{...o,resultado:'INVALIDO'})}]) {
    assert.throws(()=>repo.concluirOuRetificarFormacao(formacao.id,invalida)); assert.deepEqual(ler(),antes);
  }
  database.exec("CREATE TRIGGER falha_conclusao BEFORE INSERT ON historico_formacoes_equipe WHEN NEW.tipo='CONCLUSAO' BEGIN SELECT RAISE(ABORT,'falha simulada'); END");
  assert.throws(()=>repo.concluirOuRetificarFormacao(formacao.id,payload),/falha simulada/);assert.deepEqual(ler(),antes);
  database.exec('DROP TRIGGER falha_conclusao');
  repo.concluirOuRetificarFormacao(formacao.id,payload);
  const encerrada=ler();assert.throws(()=>repo.concluirOuRetificarFormacao(formacao.id,{...payload,revisaoObras:encerrada.revisaoObras},true),/justificativa/);
  assert.deepEqual(ler(),encerrada);
  database.exec("CREATE TRIGGER falha_retificacao BEFORE INSERT ON historico_formacoes_equipe WHEN NEW.tipo='RETIFICACAO_RESULTADO' BEGIN SELECT RAISE(ABORT,'falha retificacao'); END");
  assert.throws(()=>repo.concluirOuRetificarFormacao(formacao.id,{...payload,revisaoObras:encerrada.revisaoObras,
    justificativa:'Resultado informado incorretamente.',obras:payload.obras.map(o=>({...o,resultado:'COMPLETA'}))},true),/falha retificacao/);
  assert.deepEqual(ler(),encerrada);
`));
