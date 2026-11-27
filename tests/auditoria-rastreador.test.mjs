import test from 'node:test';
import { executar,modulo } from './helpers/banco-sintetico.mjs';

const contexto=`const f=await import(${modulo('database/formacao.repository')});
const r=await import(${modulo('database/rastreador.repository')});
const a=await import(${modulo('database/ajuste-rastreador.repository')});
const equipeId=Number(database.prepare("INSERT INTO equipes(nome) VALUES ('Equipe')").run().lastInsertRowid);
const liderId=Number(database.prepare("INSERT INTO funcionarios(nome,admissao) VALUES ('Pessoa teste','2025-01-01')").run().lastInsertRowid);
const veiculoId=Number(database.prepare("INSERT INTO veiculos(placa) VALUES ('TST1A23')").run().lastInsertRowid);
const formacao=f.cadastrarFormacao({equipeId,liderId,integrantesIds:[liderId],veiculosIds:[veiculoId],dataInicio:'2026-02-01',obras:[
{servico:'CISTERNA',contratante:'Cliente',dataInicio:'2026-02-02',dataFimPrevista:'2026-02-06'},
{servico:'CONSERTO',contratante:'Outro',dataInicio:'2026-02-12',dataFimPrevista:'2026-02-27'}]});
const dados={formacaoId:formacao.id,data:'2026-02-12',entrada1:'08:00',saida1:'12:00',entrada2:'13:00',saida2:'17:00',conferido:true};`;

test('A8 intervalo vazio, previsão e fim de semana exigem exceção explícita com motivo auditado',()=>executar(contexto+`
  for(const data of ['2026-02-09','2026-03-02','2026-02-14']) {
    assert.throws(()=>r.salvarJornadaRastreador({...dados,data}),/exceção/);
    assert.throws(()=>r.salvarJornadaRastreador({...dados,data,excecaoPeriodo:true}),/motivo/);
    const salva=r.salvarJornadaRastreador({...dados,data,excecaoPeriodo:true,motivoExcecao:'Serviço excepcional autorizado'});
    assert.equal(salva.excecaoPeriodo,1);assert.equal(salva.motivoExcecao,'Serviço excepcional autorizado');
    assert.equal(r.confirmarJornadaRastreador(salva.id).conferido,1);
  }
  const normal=r.salvarJornadaRastreador(dados);assert.equal(normal.excecaoPeriodo,0);
`));

test('A9 data impossível, inversão, sobreposição e pares incompletos nunca são conferidos',()=>executar(contexto+`
  for(const dadosRuins of [{data:'2026-02-31'},{data:'2026-02-29'},{entrada1:'17:00',saida1:'08:00'},{entrada2:'11:00'},{saida2:null},{entrada1:'25:00'}]) {
    assert.throws(()=>r.salvarJornadaRastreador({...dados,...dadosRuins}));
    assert.equal(database.prepare('SELECT COUNT(*) n FROM jornadas_rastreador').get().n,0);
  }
  const incompleta=r.salvarJornadaRastreador({...dados,saida2:null,conferido:false});
  assert.throws(()=>r.confirmarJornadaRastreador(incompleta.id),/complete o par/);
  assert.equal(r.buscarJornadaRastreador(formacao.id,dados.data).conferido,0);
  assert.throws(()=>a.salvarAjusteRastreador({jornadaRastreadorId:incompleta.id,funcionarioId:liderId,entrada1:'17:00',saida1:'08:00'}),/posterior/);
  r.salvarJornadaRastreador(dados);assert.equal(r.confirmarJornadaRastreador(incompleta.id).conferido,1);
`));

test('A9 jornada legada inválida é preservada, sinalizada e excluída de horas conferidas',()=>executar(contexto+`
  database.prepare('INSERT INTO configuracoes_funcionario(funcionario_id,usa_rastreador) VALUES (?,1)').run(liderId);
  const salva=r.salvarJornadaRastreador(dados);
  database.prepare("UPDATE jornadas_rastreador SET entrada_1='17:00',saida_1='08:00' WHERE id=?").run(salva.id);
  const {calcularCompetenciaMensal}=await import(${modulo('services/competencia.service')});
  const competencia=calcularCompetenciaMensal(liderId,2026,2);
  assert.ok(competencia.conferencia.diasRastreadorPendente.includes(dados.data));
  assert.equal(competencia.dias.find(d=>d.data===dados.data).rastreador.horasMinutos,null);
  assert.equal(r.buscarJornadaRastreador(formacao.id,dados.data).entrada1,'17:00');
`));
