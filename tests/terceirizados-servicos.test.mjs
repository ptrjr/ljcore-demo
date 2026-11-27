import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

test("serviços e terceirizados persistem no rascunho e na edição sem virar funcionários", () => {
  const pasta = mkdtempSync(join(tmpdir(), "ljcore-terceiros-"));
  const modulo = nome => JSON.stringify(new URL(`../dist/${nome}.js`, import.meta.url).href);
  try {
    const resultado = spawnSync(process.execPath, ["--input-type=module", "-e", `
      import assert from "node:assert/strict";
      const { database, inicializarBanco } = await import(${modulo("database/database")});
      const repo = await import(${modulo("database/formacao.repository")});
      const terceiros = await import(${modulo("database/terceirizado.repository")});
      process.env.BACKUP_DESTINO_EXTERNO='';
      inicializarBanco();
      const equipeId = Number(database.prepare("INSERT INTO equipes (nome) VALUES ('Equipe teste')").run().lastInsertRowid);
      const veiculoId = Number(database.prepare("INSERT INTO veiculos (placa) VALUES ('ABC1D23')").run().lastInsertRowid);
      const outroVeiculoId = Number(database.prepare("INSERT INTO veiculos (placa) VALUES ('XYZ4E56')").run().lastInsertRowid);
      const liderId = Number(database.prepare("INSERT INTO funcionarios (nome) VALUES ('Líder')").run().lastInsertRowid);
      const outroLiderId = Number(database.prepare("INSERT INTO funcionarios (nome) VALUES ('Outro líder')").run().lastInsertRowid);
      const terceiro = terceiros.cadastrarTerceirizado('  Maria   da Silva  ');
      assert.equal(terceiro.nome, 'MARIA DA SILVA');
      assert.equal(terceiros.cadastrarTerceirizado('maria da silva').id, terceiro.id);
      assert.equal(database.prepare("SELECT COUNT(*) AS n FROM funcionarios").get().n, 2);
      const obra = { servico: '', servicos: [{nome:'LAGOA',quantidade:2},{nome:'CISTERNA FUNDO',quantidade:1}],
        contratante:'Cliente', localizacaoNome:'Fazenda', dataInicio:'2026-10-01', dataFimPrevista:'2026-10-02' };
      const dados = { rascunho:true, equipeId, veiculosIds:[veiculoId], liderId,
        integrantesIds:[liderId], terceirizadosIds:[terceiro.id], dataInicio:'2026-10-01', obras:[obra] };
      const criada = repo.cadastrarFormacao(dados);
      assert.equal(criada.statusAprovacao, 'RASCUNHO');
      assert.deepEqual(criada.obras[0].servicos, obra.servicos);
      assert.deepEqual(criada.terceirizados.map(p => p.id), [terceiro.id]);
      assert.equal(database.prepare("SELECT COUNT(*) AS n FROM integrantes_formacao WHERE formacao_id = ?").get(criada.id).n, 1);
      assert.throws(() => repo.cadastrarFormacao({...dados,veiculosIds:[outroVeiculoId],
        liderId:outroLiderId,integrantesIds:[outroLiderId]}),
        (erro) => erro.conflitos?.some((conflito) => conflito.tipo === 'TERCEIRIZADO'));
      inicializarBanco();
      assert.deepEqual(repo.buscarFormacaoPorId(criada.id).obras[0].servicos, obra.servicos);
      const editada = repo.atualizarFormacao(criada.id, {rascunho:true, obras:[{...obra,servicos:[{nome:'LAGOA',quantidade:3}]}],terceirizadosIds:[]});
      assert.deepEqual(editada.obras[0].servicos, [{nome:'LAGOA',quantidade:3}]);
      assert.deepEqual(editada.terceirizados, []);
      assert.throws(() => repo.atualizarFormacao(criada.id,{obras:[{...obra,servicos:[{nome:'LAGOA',quantidade:0}]}]}),/quantidade inválida/);
      assert.throws(() => repo.atualizarFormacao(criada.id,{terceirizadosIds:[99999]}),/não foram encontrados/);
      const preservada=repo.atualizarFormacao(criada.id,{rascunho:true,obras:editada.obras.map(item=>({...item,observacoes:'Só a observação mudou'}))});
      assert.deepEqual(preservada.obras[0].servicos,[{nome:'LAGOA',quantidade:3}]);
      const {servicos:legados,...simples}=preservada.obras[0];
      assert.throws(()=>repo.atualizarFormacao(criada.id,{rascunho:true,obras:[{...simples,servico:'  '}]}),/serviço e cliente/);
      const simplificada=repo.atualizarFormacao(criada.id,{rascunho:true,obras:[{...simples,servico:'encanamento'}]});
      assert.equal(simplificada.obras[0].id,preservada.obras[0].id);
      assert.equal(simplificada.obras[0].servico,'ENCANAMENTO');
      assert.equal(simplificada.obras[0].servicos,undefined);
      assert.equal(database.prepare('SELECT servicos_json FROM obras_formacao WHERE id=?').get(simples.id).servicos_json,null);
      const historico=repo.listarHistoricoFormacao(criada.id).find(item=>item.tipo==='ALTERACAO');
      assert.equal(JSON.parse(historico.dadosNovosJson).obras[0].servico,'ENCANAMENTO');
      inicializarBanco();
      assert.equal(repo.buscarFormacaoPorId(criada.id).obras[0].servico,'ENCANAMENTO');
      repo.excluirFormacao(criada.id);
      assert.equal(database.prepare("SELECT COUNT(*) AS n FROM terceirizados_formacao").get().n, 0);
      assert.equal(terceiros.listarTerceirizados().length, 1);
      database.close();
    `], { cwd: pasta, encoding: "utf8" });
    assert.equal(resultado.status, 0, resultado.stderr || resultado.stdout);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});
