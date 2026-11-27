import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

function executar(cenario) {
  const pasta = mkdtempSync(join(tmpdir(), "ljcore-troca-"));
  const modulo = nome => JSON.stringify(new URL(`../dist/${nome}.js`, import.meta.url).href);
  try {
    const resultado = spawnSync(process.execPath, ["--input-type=module", "-e", `
      import assert from "node:assert/strict";
      import vm from "node:vm";
      import { readFileSync } from "node:fs";
      import { stripTypeScriptTypes } from "node:module";
      const { database, inicializarBanco } = await import(${modulo("database/database")});
      const repo = await import(${modulo("database/formacao.repository")});
      const rastreador = await import(${modulo("database/rastreador.repository")});
      const { calcularCompetenciaMensal } = await import(${modulo("services/competencia.service")});
      const { analisarJornadaRastreador } = await import(${modulo("services/analise-jornada-rastreador.service")});
      const { processarJornadasAutomaticasKhronos } = await import(${modulo("services/sincronizacao-khronos-automatica.service")});
      const { formacaoNoPeriodo } = await import(${modulo("services/periodo-formacao.service")});
      process.env.BACKUP_DESTINO_EXTERNO='';
      inicializarBanco();
      let sequencia=0;
      function preparar() {
        const numero=++sequencia;
        const equipeId=Number(database.prepare("INSERT INTO equipes(nome) VALUES (?)").run('Equipe '+numero).lastInsertRowid);
        const veiculos=[0,1].map(i=>Number(database.prepare("INSERT INTO veiculos(placa) VALUES (?)").run('TST'+numero+i).lastInsertRowid));
        const pessoas=[0,1,2,3].map(i=>Number(database.prepare("INSERT INTO funcionarios(nome,numero_folha) VALUES (?,?)").run('Pessoa '+numero+i,'F'+numero+i).lastInsertRowid));
        const terceiros=[0,1].map(i=>Number(database.prepare("INSERT INTO terceirizados(nome) VALUES (?)").run('Diarista '+numero+i).lastInsertRowid));
        const dados=(inicio='2026-10-10',fim='2026-10-14',indice=0,extras={})=>({
          equipeId,veiculosIds:[veiculos[indice]],liderId:pessoas[indice*2],integrantesIds:[pessoas[indice*2+1]],terceirizadosIds:[terceiros[indice]],
          dataInicio:inicio,obras:[{servico:'CISTERNA',contratante:'Cliente',dataInicio:inicio,dataFimPrevista:fim}],...extras,
        });
        return {veiculos,pessoas,terceiros,dados};
      }
      function encerrar(formacao,data='2026-10-14') {
        for (const obra of formacao.obras) repo.alterarConclusaoObra(formacao.id,obra.id,true);
        repo.encerrarFormacao(formacao.id,data);
      }
      ${cenario}
      assert.equal(database.prepare('PRAGMA foreign_key_check').all().length,0);
      database.close();
    `], { cwd: pasta, encoding: "utf8" });
    assert.equal(resultado.status, 0, resultado.stderr || resultado.stdout);
  } finally { rmSync(pasta, { recursive: true, force: true }); }
}

for (const tipo of ["VEICULO", "FUNCIONARIO", "TERCEIRIZADO"]) {
  test(`${tipo}: troca exata permite; previsão, pausa, abertura e sobreposição real continuam com conflito`, () => executar(`
    for (const caso of ['TROCA','PREVISAO','PAUSADA','MESMO_INICIO_ABERTA','TERMINO_15','INICIO_13','SEM_FIM_REAL','CANCELADA']) {
      const {veiculos,pessoas,terceiros,dados}=preparar();
      const antiga=repo.cadastrarFormacao(dados(caso==='MESMO_INICIO_ABERTA'?'2026-10-14':'2026-10-10'));
      if (['TROCA','TERMINO_15','INICIO_13'].includes(caso)) encerrar(antiga,caso==='TERMINO_15'?'2026-10-15':'2026-10-14');
      if (caso==='CANCELADA') repo.alterarSituacaoFormacao(antiga.id,'CANCELADA');
      if (caso==='PAUSADA') {repo.alterarSituacaoFormacao(antiga.id,'EM_ANDAMENTO');repo.alterarSituacaoFormacao(antiga.id,'PAUSADA');}
      if (caso==='SEM_FIM_REAL') database.prepare("UPDATE formacoes_equipe SET situacao_execucao='CONCLUIDA',data_fim=NULL WHERE id=?").run(antiga.id);
      const extras=${JSON.stringify(tipo)}==='VEICULO'?{veiculosIds:[veiculos[0]]}
        :${JSON.stringify(tipo)}==='FUNCIONARIO'?{integrantesIds:[pessoas[1]]}:{terceirizadosIds:[terceiros[0]]};
      const nova=dados(caso==='INICIO_13'?'2026-10-13':'2026-10-14','2026-10-16',1,extras);
      if (['TROCA','CANCELADA'].includes(caso)) {
        assert.doesNotThrow(()=>repo.cadastrarFormacao(nova),caso);
      } else {
        assert.throws(()=>repo.cadastrarFormacao(nova),erro=>erro instanceof repo.ConflitoFormacaoError
          && erro.conflitos.length===1 && erro.conflitos[0].tipo===${JSON.stringify(tipo)},caso);
        assert.equal(repo.cadastrarFormacao({...nova,confirmarConflitos:true}).statusAprovacao,'LIBERADA');
      }
    }
  `));
}

test("troca prioriza nova escalação no Rastreador e na competência mesmo com jornada antiga mais recente", () => executar(`
  const {veiculos,pessoas,dados}=preparar();
  const antiga=repo.cadastrarFormacao(dados('2025-10-10','2025-10-14'));
  encerrar(antiga,'2025-10-14');
  const jornadaAntiga=rastreador.salvarJornadaRastreador({formacaoId:antiga.id,data:'2025-10-14',entrada1:'06:00',saida1:'12:00',conferido:true});
  const nova=repo.cadastrarFormacao(dados('2025-10-14','2025-10-16',1,{veiculosIds:[veiculos[0]],integrantesIds:[pessoas[0]]}));
  assert.equal(calcularCompetenciaMensal(pessoas[0],2025,10).dias.find(d=>d.data==='2025-10-14').rastreador,null);
  const novaJornada=rastreador.salvarJornadaRastreador({formacaoId:nova.id,data:'2025-10-14',entrada1:'08:00',saida1:'12:00',conferido:true});
  // Recria apenas no banco isolado uma jornada antiga com ID maior que o da nova.
  database.prepare('DELETE FROM jornadas_rastreador WHERE id=?').run(jornadaAntiga.id);
  // Evidência legada: a API agora impede gravar na escalação que cedeu o veículo.
  assert.throws(()=>rastreador.salvarJornadaRastreador({formacaoId:antiga.id,data:'2025-10-14',entrada1:'05:00',saida1:'12:00',conferido:true}),/transferido/);
  const antigaMaisRecente={id:Number(database.prepare("INSERT INTO jornadas_rastreador(formacao_id,data,entrada_1,saida_1,conferido) VALUES (?,'2025-10-14','05:00','12:00',1)").run(antiga.id).lastInsertRowid)};
  assert.ok(antigaMaisRecente.id>novaJornada.id);
  const dia=calcularCompetenciaMensal(pessoas[0],2025,10).dias.find(d=>d.data==='2025-10-14');
  assert.equal(dia.rastreador.formacaoId,nova.id);
  assert.equal(dia.rastreador.entrada1,'08:00');
  // O integrante que não mudou de escalação conserva a jornada da antiga.
  assert.equal(calcularCompetenciaMensal(pessoas[1],2025,10).dias.find(d=>d.data==='2025-10-14').rastreador.formacaoId,antiga.id);
  assert.ok(rastreador.buscarJornadaRastreador(antiga.id,'2025-10-14'));
  assert.deepEqual(repo.listarFormacoesAtivasNaData('2025-10-14').map(f=>f.id),[nova.id]);
  assert.deepEqual(repo.listarFormacoesAtivasNaData('2025-10-13').map(f=>f.id),[antiga.id]);
  assert.throws(()=>analisarJornadaRastreador(antiga.id,'2025-10-14'),/veículo foi transferido/);
  database.prepare("INSERT INTO locais_referencia(nome,tipo,latitude,longitude) VALUES ('Sede','EMPRESA',-27,-52)").run();
  assert.equal(analisarJornadaRastreador(nova.id,'2025-10-14').formacaoId,nova.id);
  const processamento=processarJornadasAutomaticasKhronos('2025-10-14');
  assert.equal(processamento.quantidadeFormacoes,1);
  repo.alterarSituacaoFormacao(nova.id,'CANCELADA');
  assert.equal(calcularCompetenciaMensal(pessoas[0],2025,10).dias.find(d=>d.data==='2025-10-14').rastreador.formacaoId,antiga.id);
  assert.ok(repo.listarFormacoesAtivasNaData('2025-10-14').some(f=>f.id===antiga.id));
`));

test("troca só de integrante preserva análise do veículo antigo; rascunho não toma prioridade", () => executar(`
  const {pessoas,dados}=preparar();
  const antiga=repo.cadastrarFormacao(dados()); encerrar(antiga);
  rastreador.salvarJornadaRastreador({formacaoId:antiga.id,data:'2026-10-14',entrada1:'06:00',saida1:'12:00',conferido:true});
  const nova=repo.cadastrarFormacao(dados('2026-10-14','2026-10-16',1,{integrantesIds:[pessoas[1]],rascunho:true}));
  assert.equal(calcularCompetenciaMensal(pessoas[1],2026,10).dias.find(d=>d.data==='2026-10-14').rastreador.formacaoId,antiga.id);
  repo.atualizarFormacao(nova.id,{});
  assert.equal(calcularCompetenciaMensal(pessoas[1],2026,10).dias.find(d=>d.data==='2026-10-14').rastreador,null);
  assert.deepEqual(repo.listarFormacoesAtivasNaData('2026-10-14').map(f=>f.id),[nova.id,antiga.id]);
`));

test("trocas sucessivas que começam e terminam no mesmo dia não eliminam a última escalação", () => executar(`
  const {pessoas,dados}=preparar();
  const primeira=repo.cadastrarFormacao(dados('2026-10-14','2026-10-14'));
  encerrar(primeira);
  const segunda=repo.cadastrarFormacao(dados('2026-10-14','2026-10-14'));
  encerrar(segunda);
  assert.deepEqual(repo.listarFormacoesAtivasNaData('2026-10-14').map(f=>f.id),[segunda.id]);
  const ultima=repo.cadastrarFormacao(dados('2026-10-14','2026-10-14'));
  encerrar(ultima);
  rastreador.salvarJornadaRastreador({formacaoId:ultima.id,data:'2026-10-14',entrada1:'09:00',saida1:'12:00',conferido:true});
  assert.throws(()=>rastreador.salvarJornadaRastreador({formacaoId:primeira.id,data:'2026-10-14',entrada1:'06:00',saida1:'12:00',conferido:true}),/transferido/);
  database.prepare("INSERT INTO jornadas_rastreador(formacao_id,data,entrada_1,saida_1,conferido) VALUES (?,'2026-10-14','06:00','12:00',1)").run(primeira.id);
  assert.deepEqual(repo.listarFormacoesAtivasNaData('2026-10-14').map(f=>f.id),[ultima.id]);
  assert.equal(calcularCompetenciaMensal(pessoas[0],2026,10).dias.find(d=>d.data==='2026-10-14').rastreador.formacaoId,ultima.id);
`));

test("edição preserva ordem de criação, inclusive na rota por período, sem mudar IDs", () => executar(`
  const {dados}=preparar();
  const primeira=repo.cadastrarFormacao(dados('2026-10-14','2026-10-16'));
  const segunda=repo.cadastrarFormacao(dados('2026-10-01','2026-10-02',1));
  assert.deepEqual(repo.listarFormacoes().map(f=>f.id),[segunda.id,primeira.id]);
  database.prepare("UPDATE formacoes_equipe SET atualizado_em='2000-01-01 00:00:00'").run();
  const editada=repo.atualizarFormacao(primeira.id,{observacoes:'Revisada'});
  assert.equal(editada.id,primeira.id);
  assert.equal(editada.criadoEm,primeira.criadoEm);
  assert.deepEqual(repo.listarFormacoes().map(f=>f.id),[segunda.id,primeira.id]);
  const fonte=stripTypeScriptTypes(readFileSync(new URL(${JSON.stringify(new URL("../src/server.ts", import.meta.url).href)}),'utf8').split(String.fromCharCode(13)).join(''));
  const inicio=fonte.indexOf('app.get(\\n  "/api/formacoes/periodo/:inicio/:fim"');
  const fim=fonte.indexOf('\\napp.',inicio+1);
  assert.ok(inicio>0&&fim>inicio);
  let handler;
  vm.runInNewContext(fonte.slice(inicio,fim),{...repo,formacaoNoPeriodo,app:{get:(_url,fn)=>handler=fn}});
  const consultar=(inicio,fim)=>{let resultado;handler({params:{inicio,fim}},{json:body=>resultado=body,status(){return this;}});return resultado.formacoes;};
  assert.deepEqual(Array.from(consultar('2026-10-01','2026-10-31'),f=>f.id),[segunda.id,primeira.id]);
  assert.deepEqual(Array.from(consultar('2026-10-01','2026-10-02'),f=>f.id),[segunda.id]);
  database.prepare("UPDATE formacoes_equipe SET atualizado_em='2001-01-01 00:00:00'").run();
  assert.deepEqual(repo.listarFormacoes().map(f=>f.id),[segunda.id,primeira.id]);
`));
