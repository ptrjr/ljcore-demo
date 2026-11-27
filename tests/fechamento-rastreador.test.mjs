import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { planejarAnalisePeriodo } from '../dist/services/periodo-analise-rastreador.service.js';

const formacao = {
  id:32,veiculoId:1,veiculoPlaca:'ABC1D23',
  dataInicio:'2026-09-28',dataFimPrevista:'2026-10-09',dataFim:null,
  statusAprovacao:'LIBERADA',situacaoExecucao:'PLANEJADA',
  obras:[{dataInicio:'2026-09-28',dataFimPrevista:'2026-10-02'},
    {dataInicio:'2026-10-08',dataFimPrevista:'2026-10-09'}],
};
const planejar = (dados=formacao,inicio='2026-10-01',fim='2026-10-09',hoje='2026-11-01') =>
  planejarAnalisePeriodo(dados,inicio,fim,hoje);
const elegiveis = lista => lista.filter(dia=>!dia.motivo).map(dia=>dia.data);

test('fechamento cruza meses, respeita cada obra e ignora o intervalo sem obra',()=>{
  assert.deepEqual(elegiveis(planejar()),['2026-10-01','2026-10-02','2026-10-08','2026-10-09']);
  assert.deepEqual(elegiveis(planejar(formacao,'2026-09-01','2026-09-30')),['2026-09-28','2026-09-29','2026-09-30']);
  assert.deepEqual(elegiveis(planejar(formacao,'2026-10-05','2026-10-07')),[]);
});

test('fim de semana, encerramento real, dias futuros e dia atual não geram jornadas',()=>{
  const continua={...formacao,obras:[{dataInicio:'2026-09-28',dataFimPrevista:'2026-10-09'}]};
  const plano=planejar(continua);
  assert.match(plano.find(d=>d.data==='2026-10-03').motivo,/Fim de semana/);
  assert.match(plano.find(d=>d.data==='2026-10-04').motivo,/Fim de semana/);
  assert.deepEqual(elegiveis(planejar({...continua,dataFim:'2026-10-02',situacaoExecucao:'CONCLUIDA'})),['2026-10-01','2026-10-02']);
  assert.deepEqual(elegiveis(planejar(continua,'2026-10-01','2026-10-09','2026-10-07')),['2026-10-01','2026-10-02','2026-10-05','2026-10-06']);
  const prorrogada={...formacao,dataFim:'2026-10-12'};
  assert.deepEqual(elegiveis(planejar(prorrogada,'2026-10-08','2026-10-13')),['2026-10-08','2026-10-09','2026-10-12']);
});

test('fechamento recusa datas impossíveis, período invertido, mais de 62 dias e escalações não salvas',()=>{
  for(const [inicio,fim] of [['2026-02-31','2026-03-02'],['2026-10-09','2026-10-01'],['2026-07-01','2026-10-01']]) {
    assert.throws(()=>planejar(formacao,inicio,fim));
  }
  for(const statusAprovacao of ['RASCUNHO','REJEITADA','AGUARDANDO_APROVACAO']) {
    assert.throws(()=>planejar({...formacao,statusAprovacao}),/salva e não cancelada/);
  }
  assert.throws(()=>planejar({...formacao,situacaoExecucao:'CANCELADA'}),/salva e não cancelada/);
  assert.equal(planejar({...formacao,obras:[]},'2026-10-01','2026-10-02').length,2);
});

function ambienteRota() {
  const fonte=readFileSync(new URL('../src/server.ts',import.meta.url),'utf8').replace(/\r\n/g,'\n');
  const inicio=fonte.indexOf('app.post(\n  "/api/rastreador/periodo/');
  const fim=fonte.indexOf('app.put(',inicio);
  assert.ok(inicio>=0&&fim>inicio);
  let handler;
  let atual=structuredClone(formacao);
  const importados=[];const analisados=[];
  const contexto=vm.createContext({
    app:{post:(_rota,fn)=>handler=fn},planejarAnalisePeriodo,
    obterDataBrasil:()=> '2026-11-01',buscarFormacaoPorId:()=>atual,
    listarUnidadesKhronos:()=>[{ativo:1,veiculoId:1,idUnidadeRastreada:123}],
    sincronizarUnidadesKhronos:async()=>{},
    sincronizarHistoricoKhronos:async(_unidade,data)=>{importados.push(data);return {quantidadeEventos:4};},
    analisarESalvarJornadaRastreador:(_id,data)=>{
      analisados.push(data);
      if(data==='2026-10-09') throw new Error('Sem eventos confiáveis');
      return {salvamento:{acao:data==='2026-10-01'?'PRESERVADA_CONFERIDA':'CRIADA'}};
    },
  });
  vm.runInContext(stripTypeScriptTypes(fonte.slice(inicio,fim)),contexto);
  return {importados,analisados,setFormacao:f=>atual=f,async chamar(inicio='2026-10-01',fim='2026-10-09'){
    let status=200,body;
    await handler({params:{formacaoId:'32',inicio,fim}}, {status(c){status=c;return this;},json(d){body=d;return this;}});
    return {status,body};
  }};
}

test('API consulta somente os dias elegíveis e distingue preservadas, ignoradas e erros',async()=>{
  const api=ambienteRota();
  const {status,body}=await api.chamar();
  assert.equal(status,200);
  assert.deepEqual(api.importados,['2026-10-01','2026-10-02','2026-10-08','2026-10-09']);
  assert.deepEqual(api.analisados,api.importados);
  assert.equal(body.resultado.quantidadeSalvas,2);
  assert.equal(body.resultado.quantidadePreservadas,1);
  assert.equal(body.resultado.quantidadeErros,1);
  assert.equal(body.resultado.quantidadeIgnoradas,5);
});

test('API não busca Khronos quando o período não tem obra ou a escalação está cancelada',async()=>{
  const api=ambienteRota();
  assert.equal((await api.chamar('2026-10-05','2026-10-07')).status,400);
  api.setFormacao({...formacao,situacaoExecucao:'CANCELADA'});
  assert.equal((await api.chamar()).status,400);
  api.setFormacao(null);
  assert.equal((await api.chamar()).status,404);
  assert.deepEqual(api.importados,[]);
});

test('agendador ativo coleta eventos, não analisa nem salva jornadas e evita duplicar execução',async()=>{
  const fonte=readFileSync(new URL('../src/services/sincronizacao-khronos-automatica.service.ts',import.meta.url),'utf8');
  const inicio=fonte.indexOf('export async function executarSincronizacaoAutomatica');
  const fim=fonte.indexOf('export function iniciarAgendador',inicio);
  let coleta=0;
  const config=new Map([['sincronizacao_khronos_automatica_ativa','1']]);
  const contexto=vm.createContext({
    console:{log(){},error(){}},
    obterConfiguracaoKhronos:chave=>config.get(chave),salvarConfiguracaoKhronos:(chave,valor)=>config.set(chave,valor),
    obterDataHoraBrasil:()=>({data:'2026-10-07',horario:'07:00'}),horarioValido:()=>true,
    sincronizarHistoricosD1Khronos:async()=>{coleta++;return {quantidadeUnidades:1,quantidadeEventos:4,quantidadeErros:0};},
    processarJornadasAutomaticasKhronos:()=>assert.fail('Coleta não deve analisar jornadas'),
    mensagemDoErro:e=>e.message,
  });
  const codigo=stripTypeScriptTypes(fonte.slice(inicio,fim).replace('export async','async'));
  vm.runInContext('let sincronizacaoEmAndamento=false,coletaPendente=null;\n'+codigo,contexto);
  assert.equal(await contexto.executarSincronizacaoAutomaticaKhronosSeNecessaria(),true);
  assert.equal(coleta,1);
  assert.equal(await contexto.executarSincronizacaoAutomaticaKhronosSeNecessaria(),false);
  assert.equal(coleta,1);
});

const html=readFileSync(new URL('../public/rastreador.html',import.meta.url),'utf8');
test('pesquisa do Rastreador encontra obras adicionais e nomes sem acento; número identifica a escalação exata',()=>{
  const inicio=html.indexOf('    function normalizarPesquisa');
  const fim=html.indexOf('    async function renderizarSeletorFormacoes',inicio);
  const contexto=vm.createContext({});vm.runInContext(html.slice(inicio,fim),contexto);
  const item={id:1,veiculoPlaca:'ABC1D23',liderNome:'JOÃO',integrantes:[{nome:'Técnico'}],
    obras:[{contratante:'CLIENTE ÁGUA',servico:'Cobertura',observacoes:'Proteção'}]};
  for(const termo of ['agua','joao','tecnico','cobertura','protecao','#1','1']) assert.equal(contexto.correspondePesquisa(item,termo),true,termo);
  assert.equal(contexto.correspondePesquisa({...item,id:2},'#1'),false);
  assert.equal(contexto.correspondePesquisa(item,'inexistente'),false);
});

test('filtro mensal considera o calendário brasileiro e os finais de fevereiro e dezembro',()=>{
  const inicio=html.indexOf('    function dataBrasil()');
  const fim=html.indexOf('    function normalizarPesquisa',inicio);
  const fixa=new Date('2026-10-07T01:00:00Z');
  class DataTeste extends Date {constructor(...args){super(...(args.length?args:[fixa]));}}
  const contexto=vm.createContext({Date:DataTeste,mesEscalacoes:{},escalacoesInicio:{},escalacoesFim:{},todasEscalacoes:true});
  vm.runInContext(html.slice(inicio,fim),contexto);
  assert.equal(contexto.dataBrasil(),'2026-10-06');
  for(const [mes,ultimo] of [['2026-02','2026-02-28'],['2028-02','2028-02-29'],['2026-12','2026-12-31']]){
    contexto.definirMesEscalacoes(mes);
    assert.equal(contexto.escalacoesInicio.value,mes+'-01');
    assert.equal(contexto.escalacoesFim.value,ultimo);
    assert.equal(contexto.todasEscalacoes,false);
  }
});
