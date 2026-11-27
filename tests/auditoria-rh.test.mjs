import test from 'node:test';
import assert from 'node:assert/strict';
import { periodoCompetencia } from '../dist/services/periodo-competencia.service.js';
import { executar,modulo } from './helpers/banco-sintetico.mjs';

test('A1 corte 25–24 tem continuidade sem interseção por três anos, inclusive bissexto e dezembro',()=>{
  for(let ano=2024;ano<=2026;ano++) for(let mes=1;mes<=12;mes++) {
    const atual=periodoCompetencia(ano,mes), proxima=periodoCompetencia(mes===12?ano+1:ano,mes===12?1:mes+1);
    assert.ok(atual.periodoFim<proxima.periodoInicio);
    assert.equal(new Date(Date.parse(atual.periodoFim+'T12:00:00Z')+86400000).toISOString().slice(0,10),proxima.periodoInicio);
    assert.equal(atual.faixas[0].inicio,atual.periodoInicio);assert.equal(atual.faixas[1].fim,atual.periodoFim);
  }
});

const importar=`const {salvarImportacao}=await import(${modulo('database/importacao.repository')});
const dados={arquivo:'SINTETICO',periodo:'24/09/2026 a 25/10/2026',funcionario:{nome:'Pessoa teste',numeroFolha:'TESTE',admissao:'01/01/2026',funcao:null,departamento:null},marcacoes:['24/10/2026','25/10/2026'].map(data=>({data,entrada1:'08:00',saida1:'12:00',entrada2:'13:00',saida2:'17:00',entrada3:null,saida3:null,horasNormais:'08:00',horasExtras:null,faltas:null,dsr:null,carga:'08:00'}))};
const {funcionarioId:id}=salvarImportacao(dados);
const {calcularCompetenciaMensal}=await import(${modulo('services/competencia.service')});`;

test('A1 cada marcação de 24/25 soma em uma única competência e preserva cartão externo',()=>executar(importar+`
  assert.equal(calcularCompetenciaMensal(id,2026,10).resumo.horasRegistradasMinutos,480);
  assert.equal(calcularCompetenciaMensal(id,2026,11).resumo.horasRegistradasMinutos,480);
  assert.equal(database.prepare('SELECT COUNT(*) n FROM marcacoes_secullum').get().n,2);
`));

const fechar=`const {fecharCompetenciaMensal}=await import(${modulo('services/fechamento.service')});
database.prepare('UPDATE funcionarios SET admissao=? WHERE id=?').run('2026-10-24',id);
fecharCompetenciaMensal(id,2026,10);`;
test('A2 reimportação e exclusão após fechamento sofrem rollback integral; diagnóstico não grava',()=>executar(importar+fechar+`
  const antes=database.prepare('SELECT * FROM marcacoes_secullum').all(), snapshot=database.prepare('SELECT * FROM fechamentos_mensais').all();
  dados.marcacoes[0].entrada1='06:00';assert.throws(()=>salvarImportacao(dados),/Competência .*fechada/);
  assert.deepEqual(database.prepare('SELECT * FROM marcacoes_secullum').all(),antes);
  assert.deepEqual(database.prepare('SELECT * FROM fechamentos_mensais').all(),snapshot);
  assert.throws(()=>database.prepare('DELETE FROM marcacoes_secullum WHERE funcionario_id=?').run(id),/fechada/);
  const {diagnosticarFechamentosCorte}=await import(${modulo('services/diagnostico-fechamentos.service')});
  assert.equal(diagnosticarFechamentosCorte().length,0);
  assert.deepEqual(database.prepare('SELECT * FROM fechamentos_mensais').all(),snapshot);
`));

test('A4 desfazer desligamento e recontratar preservam contratos e excluem lacuna de cálculos',()=>executar(importar+`
  const {registrarDesligamento,reativarFuncionario,recontratarFuncionario}=await import(${modulo('database/funcionario.repository')});
  const {contratoValidoNaData,listarContratos,tipoForaContrato}=await import(${modulo('services/contrato-funcionario.service')});
  registrarDesligamento(id,'2026-10-15');assert.equal(contratoValidoNaData(id,'2026-10-24'),false);
  reativarFuncionario(id);assert.equal(contratoValidoNaData(id,'2026-10-24'),true);
  registrarDesligamento(id,'2026-10-15');recontratarFuncionario(id,'2026-11-10');
  assert.equal(listarContratos(id).length,2);assert.equal(listarContratos(id)[0].desligamento,'2026-10-15');
  assert.equal(tipoForaContrato(id,'2026-10-24'),'INTERVALO_ENTRE_CONTRATOS');
  assert.equal(contratoValidoNaData(id,'2026-11-10'),true);assert.equal(contratoValidoNaData(id,'2026-10-24'),false);
  assert.equal(calcularCompetenciaMensal(id,2026,10).resumo.horasRegistradasMinutos,0);
  process.env.BACKUP_DESTINO_EXTERNO='';
      inicializarBanco();assert.equal(listarContratos(id).length,2);
  assert.equal(database.prepare('SELECT COUNT(*) n FROM marcacoes_secullum').get().n,2);
  assert.throws(()=>recontratarFuncionario(id,'2026-11-01'),/Encerre|sobrepõe/);
`));

test('A2 jornada, confirmação, ajuste e alteração contratual protegem competência fechada',()=>executar(importar+`
  const f=await import(${modulo('database/formacao.repository')});const r=await import(${modulo('database/rastreador.repository')});const a=await import(${modulo('database/ajuste-rastreador.repository')});
  const equipeId=Number(database.prepare("INSERT INTO equipes(nome) VALUES ('Teste')").run().lastInsertRowid),veiculoId=Number(database.prepare("INSERT INTO veiculos(placa) VALUES ('TST1A23')").run().lastInsertRowid);
  const formacao=f.cadastrarFormacao({equipeId,liderId:id,integrantesIds:[id],veiculosIds:[veiculoId],dataInicio:'2026-10-24',obras:[{servico:'CISTERNA',contratante:'Teste',dataInicio:'2026-10-24',dataFimPrevista:'2026-10-24'}]});
  const dadosJornada={formacaoId:formacao.id,data:'2026-10-24',entrada1:'08:00',saida1:'12:00',conferido:true,excecaoPeriodo:true,motivoExcecao:'Trabalho excepcional conferido'};
  const jornada=r.salvarJornadaRastreador(dadosJornada);
  a.salvarAjusteRastreador({jornadaRastreadorId:jornada.id,funcionarioId:id,entrada1:'08:00',saida1:'12:00'});
  ${fechar}
  const antes=database.prepare('SELECT * FROM jornadas_rastreador').all(),ajustes=database.prepare('SELECT * FROM ajustes_rastreador_funcionario').all();
  for(const operacao of [()=>r.salvarJornadaRastreador({...dadosJornada,entrada1:'07:00'}),()=>r.confirmarJornadaRastreador(jornada.id),()=>a.salvarAjusteRastreador({jornadaRastreadorId:jornada.id,funcionarioId:id,entrada1:'07:00',saida1:'12:00'}),()=>a.excluirAjusteRastreador(jornada.id,id),()=>database.prepare("UPDATE funcionarios SET admissao='2026-10-25' WHERE id=?").run(id)])assert.throws(operacao,/fechada/);
  assert.deepEqual(database.prepare('SELECT * FROM jornadas_rastreador').all(),antes);assert.deepEqual(database.prepare('SELECT * FROM ajustes_rastreador_funcionario').all(),ajustes);
`));

test('A1/A2 diagnóstico preserva snapshot legado e protege também o dia fora do corte novo',()=>executar(importar+`
  const dadosLegados=JSON.stringify({competencia:{inicio:'2026-09-24',fim:'2026-10-25'},resumo:{horasRegistradasMinutos:960}});
  database.prepare("INSERT INTO fechamentos_mensais(funcionario_id,ano,mes,fonte_horas_efetivas,carga_obrigatoria_minutos,horas_efetivas_minutos,horas_secullum_minutos,horas_rastreador_minutos,horas_extras_minutos,faltas_minutos,diferenca_rastreador_secullum_minutos,saldo_mensal_minutos,dados_json) VALUES (?,2026,10,'SECULLUM',0,960,960,0,0,0,0,960,?)").run(id,dadosLegados);
  const antes=database.prepare('SELECT * FROM fechamentos_mensais').all();
  const {diagnosticarFechamentosCorte}=await import(${modulo('services/diagnostico-fechamentos.service')});
  const diagnostico=diagnosticarFechamentosCorte();assert.equal(diagnostico.length,1);assert.equal(diagnostico[0].periodoDocumentado.inicio,'2026-09-24');
  assert.throws(()=>database.prepare("UPDATE funcionarios SET admissao='2026-09-25' WHERE id=?").run(id),/fechada/);
  assert.deepEqual(database.prepare('SELECT * FROM fechamentos_mensais').all(),antes);
`));
