import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../public/equipes.html", import.meta.url), "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const pagina = script.slice(0, script.lastIndexOf("definirSemanaComunicacao();"));
const planejada = { id: 17, versao: 3, nome: "INSTALAÇÃO DE GEOMEMBRANA", contratante: "EMPRESA A",
  servico: "APLICAÇÃO DE GEOMEMBRANA", observacoes: "LEVAR LONA", localizacaoNome: "LINHA TESTE",
  localizacaoUrl: "https://maps.example/AbC", dataInicio: "2026-10-19", dataFimPrevista: "2026-10-25",
  status: "PENDENTE", situacao: "ATIVA", vinculos: [], quantidadeEscalacoes: 0 };

function ambiente(comFluxo = false) {
  const elementos = new Map();
  const adicionais = [];
  function get(seletor) {
    if (!elementos.has(seletor)) elementos.set(seletor, {
      id: seletor.startsWith("#") ? seletor.slice(1) : "", value: "", dataset: {}, innerHTML: "", textContent: "",
      hidden: false, disabled: false, checked: false, listeners: {},
      addEventListener(tipo, callback) { (this.listeners[tipo] ??= []).push(callback); },
      querySelector(sub) { return get(`${seletor} ${sub}`); }, querySelectorAll() { return []; },
      reset() { if (this.id === 'formulario-formacao') { get('#data-inicio').value=''; get('#data-fim-prevista').value=''; } }, replaceChildren() {}, prepend() {}, dispatchEvent() {}, focus() { this.focused = true; }, scrollIntoView() { this.scrolled = true; }, matches() { return false; },
      showModal() { this.open = true; }, close() { this.open = false; for (const callback of this.listeners.close || []) callback(); },
    });
    return elementos.get(seletor);
  }
  class Hoje extends Date {
    constructor(...args) { super(...(args.length ? args : ["2026-10-13T12:00:00"])); }
  }
  const contexto = vm.createContext({ Date: Hoje, URLSearchParams, Event: class Event {},
    document: { querySelector: get, addEventListener() {}, createElement: () => ({}), querySelectorAll: seletor => seletor === ".obra-adicional" ? adicionais : [] },
    window: { confirm: () => true },
  });
  vm.runInContext(pagina, contexto);
  if (comFluxo) vm.runInContext(readFileSync(new URL("../public/assets/fluxo-operacional.js",import.meta.url),"utf8"),contexto);
  contexto.estado = vm.runInContext("estado", contexto);
  contexto.mostrarMensagem = () => {};
  contexto.requisitar = async url => ({ obras: url === "/api/obras-nao-concluidas" ? [] : [planejada] });
  get("#data-inicio").value = "2026-10-19";
  get("#data-fim-prevista").value = "2026-10-25";
  return { contexto, get, adicionais };
}

test("fluxo apresenta Nova entrega no parcial, montagem após entrega completa e histórico recolhido",()=>{
  const {contexto}=ambiente(true);
  const base={...planejada,fluxoGerenciado:true,fluxo:{tipoFluxo:'ENTREGA_COM_MONTAGEM',situacaoGeral:'ENTREGA_PARCIAL',proximaAcao:'ENTREGA',etapas:[{
    formacaoId:1,tipoExecucao:'ENTREGA',situacaoExecucao:'CONCLUIDA',resultadoEtapa:'PARCIAL',dataInicio:'2026-10-01',dataFimPrevista:'2026-10-05',materialEntregue:'FUNDO',equipeNome:'Equipe',liderNome:'Líder'}]}};
  const parcial=contexto.linhaPlanejamentoHtml(base);assert.match(parcial,/Nova entrega/);assert.doesNotMatch(parcial,/Escalar montagem/);
  assert.match(parcial,/Ver histórico das etapas/);assert.match(parcial,/Material: FUNDO/);assert.doesNotMatch(parcial,/<details[^>]* open/);
  const completa=contexto.linhaPlanejamentoHtml({...base,fluxo:{...base.fluxo,situacaoGeral:'PENDENTE_MONTAGEM',proximaAcao:'MONTAGEM_INSTALACAO'}});
  assert.match(completa,/Escalar montagem/);assert.doesNotMatch(completa,/Nova entrega/);
  const final=contexto.linhaPlanejamentoHtml({...base,fluxo:{...base.fluxo,situacaoGeral:'OBRA_CONCLUIDA',proximaAcao:null}});
  assert.match(final,/Obra finalizada/);assert.doesNotMatch(final,/data-escalar-etapa=/);
});

test("nova entrega e montagem copiam só a obra e exigem que o gerente defina período e recursos",()=>{
  const {contexto,get}=ambiente(true);let recursos={lider:1,veiculos:[2],terceirizados:[3],equipeTerceirizada:true};
  contexto.limparFormulario=()=>{recursos={lider:null,veiculos:[],terceirizados:[],equipeTerceirizada:false};};contexto.renderizarSeletores=()=>{};contexto.abrirPainel=()=>{};
  for(const tipo of ['ENTREGA','MONTAGEM_INSTALACAO']){
    contexto.iniciarEtapaDaObra(planejada,tipo);assert.equal(get('#tipo-execucao').value,tipo);
    assert.equal(get('#contratante').value,planejada.contratante);assert.equal(get('#observacoes-obra').value,planejada.observacoes);
    assert.equal(get('#data-inicio').value,'');assert.equal(get('#data-fim-prevista').value,'');assert.equal(recursos.lider,null);assert.deepEqual(recursos.veiculos,[]);
    assert.equal(get('#obra-primeira').dataset.planejadaId,'17');
  }
});

test("cadastro registra fluxo estruturado e exclusão exige prévia com confirmação literal sem DELETE silencioso",()=>{
  const {contexto,get}=ambiente(true);
  get('#obra-semana-fluxo').value='ENTREGA_SEM_MONTAGEM';get('#obra-semana-entregas').value='PARCIAL';
  assert.deepEqual(JSON.parse(JSON.stringify(contexto.dadosPlanejamentoFluxo())),{tipoFluxo:'ENTREGA_SEM_MONTAGEM',modalidadeEntregas:'PARCIAL'});
  const js=readFileSync(new URL('../public/assets/fluxo-operacional.js',import.meta.url),'utf8');
  assert.match(html,/id="palavra-exclusao" required pattern="EXCLUIR"/);assert.match(js,/exclusao-previa/);assert.match(js,/revisao:atual.previa.revisao/);
  assert.match(js,/previa.bloqueios.length/);assert.match(js,/preservadas.map/);
});

test("filtro de etapa continua aplicado ao usar a busca e o agrupamento existentes",()=>{
  const {contexto,get}=ambiente(true);
  contexto.estado.obrasPlanejadas=[{...planejada,fluxoGerenciado:true,fluxo:{tipoFluxo:'ENTREGA_COM_MONTAGEM',situacaoGeral:'ENTREGA_PARCIAL',proximaAcao:'ENTREGA',etapas:[]}},
    {...planejada,id:18,contratante:'OUTRO CLIENTE',fluxoGerenciado:true,fluxo:{tipoFluxo:'ENTREGA_COM_MONTAGEM',situacaoGeral:'PENDENTE_MONTAGEM',proximaAcao:'MONTAGEM_INSTALACAO',etapas:[]}}];
  get('#filtro-fluxo-obra').value='ENTREGA_PARCIAL';get('#obras-semana-status').value='';get('#obras-semana-busca').value='empresa';
  get('#obras-semana-busca').listeners.input[0]();assert.match(get('#lista-obras-semana').innerHTML,/EMPRESA A/);assert.doesNotMatch(get('#lista-obras-semana').innerHTML,/OUTRO CLIENTE/);
});

test("Planejamento lista todos os clientes sem exigir ou filtrar por previsão de execução", async () => {
  const { contexto, get } = ambiente();
  const urls=[];
  contexto.requisitar = async endereco => { urls.push(endereco); return { obras: endereco === "/api/obras-nao-concluidas" ? [] : [{ ...planejada, dataInicio: null, dataFimPrevista: null }] }; };
  await contexto.carregarObrasSemana();
  assert.deepEqual(urls, ["/api/obras-planejadas", "/api/obras-nao-concluidas"]);
  assert.match(get("#lista-obras-semana").innerHTML, /EMPRESA A/);
  assert.match(get("#lista-obras-semana").innerHTML, /Coberturas/);
  assert.doesNotMatch(get("#lista-obras-semana").innerHTML, /Sem previsão|2026|19\/10/);
  const painel = html.match(/<section id="painel-obras-semana"[\s\S]*?(?=<section\s+id="painel-planejamento")/)[0];
  assert.doesNotMatch(painel, /type="date"|Semana que vem|Início previsto|Término previsto/);
});

test("seletor pesquisa o cadastro sem datas e preenche cliente e serviço com a versão atual", async () => {
  const { contexto, get } = ambiente();
  contexto.abrirSeletorObras(get("#obra-primeira"));
  let url;
  contexto.requisitar = async endereco => {
    url = endereco;
    return endereco === "/api/obras-planejadas/17" ? { obra: planejada } : { obras: [planejada] };
  };
  await contexto.carregarSeletorObras();
  assert.equal(url, "/api/obras-planejadas?disponiveis=true");
  get("#seletor-obras-busca").value = "instalacao";
  contexto.renderizarSeletorObras();
  assert.match(get("#seletor-obras-lista").innerHTML, /A escalar/);
  assert.match(get("#seletor-obras-lista").innerHTML, /EMPRESA A/);
  await get("#seletor-obras-lista").listeners.click[0]({ target: { closest: () => ({ dataset: { escolherPlanejada: "17" } }) } });
  assert.equal(url, "/api/obras-planejadas/17");
  assert.equal(get("#obra-nome").value, planejada.nome);
  assert.equal(get("#contratante").value, planejada.contratante);
  assert.equal(get("#obra-primeira").dataset.planejadaId, "17");
  assert.equal(get("#seletor-obras-planejadas").open, false);
  assert.equal(contexto.estado.cardSelecionandoObra, null);
});

test("seleção no primeiro card e no adicional preserva os identificadores no payload e permite obra manual", () => {
  const { contexto, get, adicionais } = ambiente();
  contexto.aplicarObraPlanejada(get("#obra-primeira"), planejada);
  for (const [campo, esperado] of [["obra-nome", planejada.nome], ["contratante", planejada.contratante], ["servico", planejada.servico],
    ["localizacao-url", planejada.localizacaoUrl], ["observacoes-obra", planejada.observacoes]]) {
    assert.equal(get(`#${campo}`).value, esperado);
  }
  const card = get("#adicional-teste");
  adicionais.push(card);
  const outra = { ...planejada, id: 18, nome: "OUTRA OBRA" };
  contexto.aplicarObraPlanejada(card, outra);
  const obras = JSON.parse(JSON.stringify(contexto.obrasFormulario()));
  assert.deepEqual(obras.map(obra => [obra.obraPlanejadaId, obra.obraPlanejadaVersao]), [[17, 3], [18, 3]]);
  assert.equal(obras[1].nome, "OUTRA OBRA");
  assert.equal(obras[1].observacoes, planejada.observacoes);
  assert.throws(() => contexto.aplicarObraPlanejada(card, planejada), /outro card/);
  contexto.limparVinculoPlanejada(card);
  assert.equal(contexto.camposObra(card).obraPlanejadaId, null);
  assert.equal(contexto.camposObra(card).servico, planejada.servico);
  assert.equal(contexto.obrasFormulario()[0].obraPlanejadaId, 17);
});

test("selecionar cliente preserva as datas de execução, inclusive para cadastros antigos com outra previsão", () => {
  const { contexto, get } = ambiente();
  get("#data-inicio").value = "2026-11-02";
  get("#data-fim-prevista").value = "2026-11-06";
  contexto.aplicarObraPlanejada(get("#obra-primeira"), planejada);
  assert.equal(get("#data-inicio").value, "2026-11-02");
  assert.equal(get("#data-fim-prevista").value, "2026-11-06");
  contexto.aplicarObraPlanejada(get("#obra-primeira"), { ...planejada, dataInicio: null, dataFimPrevista: null });
  assert.equal(get("#data-inicio").value, "2026-11-02");
  assert.equal(get("#data-fim-prevista").value, "2026-11-06");
});

test("período padrão começa amanhã e termina na sexta futura, inclusive fins de semana e viradas", () => {
  const {contexto,get}=ambiente();
  for(const [hoje,inicio,fim] of [
    ['2025-10-13','2025-10-14','2025-10-17'],
    ['2025-10-14','2025-10-15','2025-10-17'],
    ['2025-10-15','2025-10-16','2025-10-17'],
    ['2025-10-16','2025-10-17','2025-10-17'],
    ['2025-10-17','2025-10-18','2025-10-24'],
    ['2025-10-18','2025-10-19','2025-10-24'],
    ['2025-10-19','2025-10-20','2025-10-24'],
    ['2025-10-31','2025-11-01','2025-11-07'],
    ['2025-12-31','2026-01-01','2026-01-02'],
    ['2024-02-28','2024-02-29','2024-03-01'],
  ]) {
    get('#data-inicio').value=''; get('#data-fim-prevista').value='';
    contexto.preencherPeriodoPadrao(new Date(hoje+'T12:00:00-03:00'));
    assert.equal(get('#data-inicio').value,inicio,hoje);
    assert.equal(get('#data-fim-prevista').value,fim,hoje);
    assert.ok(inicio<=fim);
  }
});

test("novo formulário e Limpar recebem sugestão; edição e planejamento selecionado preservam datas manuais", () => {
  const {contexto,get}=ambiente();
  get('#data-inicio').value=''; get('#data-fim-prevista').value='';
  contexto.preencherPeriodoPadrao(); // Relógio da página: terça 13/10/2026.
  assert.equal(get('#data-inicio').value,'2026-10-14');
  assert.equal(get('#data-fim-prevista').value,'2026-10-16');
  get('#data-inicio').value='2026-11-02';
  get('#data-fim-prevista').value='2026-11-06';
  contexto.estado.editandoId=33;
  contexto.preencherPeriodoPadrao();
  assert.equal(get('#data-inicio').value,'2026-11-02');
  contexto.estado.editandoId=null;
  contexto.aplicarObraPlanejada(get('#obra-primeira'),planejada);
  contexto.preencherPeriodoPadrao();
  assert.equal(get('#data-inicio').value,'2026-11-02');
  assert.equal(get('#data-fim-prevista').value,'2026-11-06');
  contexto.estado.editandoId=33;
  contexto.limparFormulario();
  assert.equal(contexto.estado.editandoId,null);
  assert.equal(get('#obra-primeira').dataset.planejadaId,undefined);
  assert.equal(get('#data-inicio').value,'2026-10-14');
  assert.equal(get('#data-fim-prevista').value,'2026-10-16');
  get('#data-inicio').value='2026-11-10';
  get('#data-fim-prevista').value='2026-11-11';
  get('#servico').value='CISTERNA';
  assert.equal(contexto.obrasFormulario()[0].dataInicio,'2026-11-10');
  assert.equal(contexto.obrasFormulario()[0].dataFimPrevista,'2026-11-11');
});

test('data padrão usa o dia brasileiro e não sobrescreve um período já digitado',()=>{
  const {contexto,get}=ambiente();get('#data-inicio').value='';get('#data-fim-prevista').value='';
  contexto.preencherPeriodoPadrao(new Date('2026-01-01T01:00:00Z'));
  assert.equal(get('#data-inicio').value,'2026-01-01');assert.equal(get('#data-fim-prevista').value,'2026-01-02');
  get('#data-inicio').value='2026-02-10';get('#data-fim-prevista').value='2026-02-11';contexto.preencherPeriodoPadrao();
  assert.equal(get('#data-inicio').value,'2026-02-10');assert.equal(get('#data-fim-prevista').value,'2026-02-11');
});

test("cadastro rápido salva só cliente e serviço, mantém o serviço para o próximo cliente e não envia previsões", async () => {
  const { contexto, get } = ambiente();
  get("#obra-semana-cliente").value = "Cliente novo";
  get("#obra-semana-servico").value = "CISTERNA";
  let corpo;
  contexto.requisitar = async (_url, opcoes) => {
    corpo = JSON.parse(opcoes.body);
    return { obra: { ...planejada, nome: "CISTERNA", servico: "CISTERNA", contratante: "CLIENTE NOVO", dataInicio: null, dataFimPrevista: null }, mensagem: "Salvo" };
  };
  contexto.carregarObrasSemana = async () => {};
  contexto.atualizarPlanejamentoNasTelas = async () => {};
  contexto.atualizarDisponibilidadePlanejadas = async () => {};
  contexto.abrirCadastroObra = () => { get("#obra-semana-cliente").value = ""; get("#obra-semana-servico").value = ""; };
  await get("#formulario-obra-semana").listeners.submit[0]({ preventDefault() {} });
  assert.equal(corpo.contratante, "Cliente novo");
  assert.equal(corpo.servico, "CISTERNA");
  assert.equal(corpo.nome, null);
  assert.ok(!("dataInicio" in corpo) && !("dataFimPrevista" in corpo));
  assert.equal(get("#obra-semana-cliente").value, "");
  assert.equal(get("#obra-semana-servico").value, "CISTERNA");
});

test("lista agrupa serviços como no papel e pesquisa por localização sem acento", () => {
  const { contexto, get } = ambiente();
  contexto.estado.obrasPlanejadas = [
    { ...planejada, id: 1, contratante: "CLIENTE CISTERNA", servico: "CISTERNA", localizacaoNome: "São João" },
    { ...planejada, id: 2, contratante: "CLIENTE CALHA", servico: "CALHA" },
    { ...planejada, id: 3, contratante: "CLIENTE BIO", servico: "BIODIGESTOR FUNDO" },
  ];
  get("#obras-semana-visualizacao").value = "grupos";
  contexto.renderizarObrasSemana();
  assert.match(get("#lista-obras-semana").innerHTML, /Cisternas a fazer \(1\)/);
  assert.match(get("#lista-obras-semana").innerHTML, /Calhas e encanamentos \(1\)/);
  assert.match(get("#lista-obras-semana").innerHTML, /Biodigestor \(1\)/);
  get("#obras-semana-busca").value = "sao joao";
  contexto.renderizarObrasSemana();
  assert.match(get("#lista-obras-semana").innerHTML, /CLIENTE CISTERNA/);
  assert.doesNotMatch(get("#lista-obras-semana").innerHTML, /CLIENTE CALHA|CLIENTE BIO/);
});

test("pendência de reescalação entra no filtro padrão e abre uma nova escalação sem reaproveitar recursos", async () => {
  const {contexto,get}=ambiente();
  const pendente={...planejada,status:"PENDENTE_REESCALACAO",pendenciasReescalacao:[{formacaoId:10,obraId:20}]};
  contexto.estado.obrasPlanejadas=[pendente,{...planejada,id:18,status:"ESCALADA",contratante:"JÁ EXECUTADA"}];
  get("#obras-semana-status").value="PENDENTES";
  contexto.renderizarObrasSemana();
  assert.match(get("#lista-obras-semana").innerHTML,/Pendente de reescalação/);
  assert.match(get("#lista-obras-semana").innerHTML,/data-acao-obra="escalar"/);
  assert.doesNotMatch(get("#lista-obras-semana").innerHTML,/JÁ EXECUTADA/);
  const chamadas=[];
  contexto.estado.editandoId=10;
  contexto.limparFormulario=()=>{chamadas.push("limpar");contexto.estado.editandoId=null;get("#data-inicio").value="2026-11-02";get("#formacao-lider").value="";contexto.estado.veiculosSelecionados=[];};
  contexto.renderizarSeletores=()=>chamadas.push("seletores");
  contexto.abrirPainel=nome=>chamadas.push(nome);
  contexto.requisitar=async()=>({obra:pendente});
  const botao={dataset:{acaoObra:"escalar",id:"17"}};
  const evento={target:{closest:seletor=>seletor==="[data-novo-servico]"?null:botao}};
  contexto.window.confirm=()=>false;
  await get("#lista-obras-semana").listeners.click[0](evento);
  assert.equal(contexto.estado.editandoId,10);
  assert.deepEqual(chamadas,[]);
  contexto.window.confirm=()=>true;
  await get("#lista-obras-semana").listeners.click[0](evento);
  assert.deepEqual(chamadas,["limpar","seletores","planejamento"]);
  assert.equal(get("#obra-primeira").dataset.planejadaId,"17");
  assert.equal(get("#contratante").value,pendente.contratante);
  assert.equal(get("#observacoes-obra").value,pendente.observacoes);
  assert.equal(get("#data-inicio").value,"2026-11-02");
  assert.equal(get("#formacao-lider").value,"");
  assert.deepEqual(contexto.estado.veiculosSelecionados,[]);
});

test("serviço principal é preenchido automaticamente e alterações do plano apenas atualizam os avisos", async () => {
  const { contexto, get } = ambiente();
  contexto.aplicarObraPlanejada(get("#obra-primeira"), { ...planejada, servico: "LAGOA" });
  assert.equal(get("#servico").value, "LAGOA");
  assert.equal(contexto.obrasFormulario()[0].servico,"LAGOA");
  assert.equal(contexto.obrasFormulario()[0].servicos,undefined);
  contexto.carregarFormacoesDoPeriodo = async () => {};
  await contexto.atualizarPlanejamentoNasTelas({ ...planejada, situacao: "CANCELADA", versao: 4, nome: "ALTERADO" });
  assert.equal(get("#obra-nome").value, planejada.nome);
  assert.equal(get("#obra-primeira").dataset.planejadaVersao, "3");
  assert.match(get("#obra-primeira [data-vinculo-planejada]").textContent, /cancelado; dados da escalação preservados/);
  assert.throws(() => contexto.aplicarObraPlanejada(get("#obra-primeira"), { ...planejada, situacao: "CANCELADA" }), /cancelada/);
});

test("escalação de uma semana futura aparece na consulta logo após salvar", async () => {
  const { contexto, get } = ambiente();
  get("#filtro-data-inicio").value = "2026-10-12";
  get("#filtro-data-fim").value = "2026-10-16";
  contexto.salvarFormacao = async () => ({ mensagem: "Salva", formacao: {
    dataInicio: "2026-10-19", dataFimPrevista: "2026-10-25",
  } });
  contexto.limparFormulario = () => {};
  let periodoCarregado;
  contexto.carregarTudo = async () => { periodoCarregado = [get("#filtro-data-inicio").value, get("#filtro-data-fim").value]; };
  let painel;
  contexto.abrirPainel = nome => { painel = nome; };
  await get("#formulario-formacao").listeners.submit[0]({ preventDefault() {}, submitter: get("#salvar-escalacao") });
  assert.deepEqual(periodoCarregado, ["2026-10-19", "2026-10-25"]);
  assert.equal(painel, "escalacoes");
});

test("nove grupos seguem a ordem solicitada e classificam serviços existentes sem alterar cadastros", () => {
  const {contexto}=ambiente();
  assert.deepEqual(Array.from(vm.runInContext("GRUPOS_PLANEJAMENTO",contexto),g=>g.nome),[
    "Cisternas a fazer","Coberturas","Lagoas / Esterqueiras","Biodigestor","Calhas e encanamentos",
    "Consertos e pendências","Aterro","Pontaletes","Outros serviços",
  ]);
  for(const [servicos,grupo] of [
    [["CISTERNA","cisterna fundo"],"Cisternas a fazer"],
    [["Cobertura","CISTERNA COBERTURA"],"Coberturas"],
    [["LAGOA","Esterqueira","Lagoas e esterqueiras"],"Lagoas / Esterqueiras"],
    [["BIO","Biodigestor fundo","BIODIGESTOR COBERTURA"],"Biodigestor"],
    [["CALHA","Encanamento","Tubulação","Canalização","Serviço hidráulico"],"Calhas e encanamentos"],
    [["Conserto de cobertura","Reparo na lagoa","Manutenção de bio","Pendência na cisterna","Obra pendente","Correção de calha","Reforma"],"Consertos e pendências"],
    [["ATERRO","aterro compactado"],"Aterro"],[["PONTALETES"],"Pontaletes"],
    [["ENTREGA","Serviço novo",""],"Outros serviços"],
  ]) for(const servico of servicos) assert.equal(contexto.grupoDoServico(servico),grupo,servico);
  const antes=JSON.stringify(planejada);
  contexto.grupoDoServico(planejada.servico);
  assert.equal(JSON.stringify(planejada),antes);
});

function campoTextual(campo,tipo="text") {
  Object.assign(campo,{type:tipo,selectionStart:0,selectionEnd:0,selectionDirection:"forward",
    matches:()=>tipo==="text"||tipo==="textarea",
    setSelectionRange(inicio,fim,direcao){this.selectionStart=inicio;this.selectionEnd=fim;this.selectionDirection=direcao;},
  });
  return campo;
}

test("caixa alta compartilhada trata digitação, colagem e composição no celular sem converter buscas e URLs", () => {
  const {contexto,get}=ambiente();
  const campo=campoTextual(get('#obra-semana-cliente'));
  const emitir=(tipo,evento)=>get('#formulario-obra-semana').listeners[tipo].forEach(fn=>fn(evento));
  campo.value='joão ação';campo.selectionStart=4;campo.selectionEnd=4;
  emitir('input',{target:campo});
  assert.equal(campo.value,'JOÃO AÇÃO');assert.equal(campo.selectionStart,4);
  campo.value='pré-moldado em são josé';campo.selectionStart=22;campo.selectionEnd=22;
  emitir('input',{target:campo,inputType:'insertFromPaste'});
  assert.equal(campo.value,'PRÉ-MOLDADO EM SÃO JOSÉ');assert.equal(campo.selectionStart,22);
  campo.value='ação';emitir('input',{target:campo,isComposing:true});
  assert.equal(campo.value,'ação');
  emitir('compositionend',{target:campo});assert.equal(campo.value,'AÇÃO');
  for(const tipo of ['search','url','date','hidden','number']) {
    const protegido=campoTextual({value:'https://Maps.example/AbC?q=xY'},tipo);
    emitir('input',{target:protegido});assert.equal(protegido.value,'https://Maps.example/AbC?q=xY');
  }
  const busca=campoTextual({value:'joão'},'search');
  get('#formulario-formacao').listeners.input.forEach(fn=>fn({target:busca}));
  assert.equal(busca.value,'joão');
});

test("cadastro e edição do planejamento normalizam os textos antes de salvar e preservam o mapa", async () => {
  const {contexto,get}=ambiente();
  const ids=['cliente','servico','nome','local','observacoes','mapa'];
  const campos=ids.map(id=>campoTextual(get('#obra-semana-'+id),id==='mapa'?'url':'text'));
  get('#formulario-obra-semana').querySelectorAll=()=>campos;
  const original={...planejada,contratante:'João',servico:'Tubulação',nome:'Obra são josé',localizacaoNome:'Água doce',observacoes:'Levar proteção'};
  contexto.abrirCadastroObra(original);
  assert.equal(get('#obra-semana-cliente').value,'JOÃO');
  assert.equal(get('#obra-semana-local').value,'ÁGUA DOCE');
  const requisicoes=[];
  contexto.requisitar=async(url,opcoes)=>{requisicoes.push({url,body:JSON.parse(opcoes.body)});return {obra:planejada,mensagem:'Salvo'};};
  contexto.carregarObrasSemana=async()=>{};contexto.atualizarPlanejamentoNasTelas=async()=>{};contexto.atualizarDisponibilidadePlanejadas=async()=>{};
  for(const editando of [false,true]) {
    contexto.estado.editandoObraPlanejada=editando?planejada:null;
    get('#obra-semana-cliente').value='José ação';get('#obra-semana-servico').value='manutenção';
    get('#obra-semana-mapa').value='https://maps.example/AbC?q=xY';
    await get('#formulario-obra-semana').listeners.submit[0]({preventDefault(){}});
  }
  assert.equal(requisicoes[0].url,'/api/obras-planejadas');
  assert.equal(requisicoes[1].url,'/api/obras-planejadas/17');
  for(const {body} of requisicoes) {
    assert.equal(body.contratante,'JOSÉ AÇÃO');assert.equal(body.servico,'MANUTENÇÃO');
    assert.equal(body.localizacaoUrl,'https://maps.example/AbC?q=xY');
  }
});

test("Escalar equipe abre Obra 1 com foco e usa somente o cadastro planejado e datas novas", async () => {
  const {contexto,get,adicionais}=ambiente();
  contexto.estado.equipes=[{id:1,ativo:1}];
  contexto.estado.funcionarios=[{id:2,nome:'Pessoa',ativo:1}];
  contexto.estado.veiculos=[{id:3,placa:'ABC1D23',ativo:1}];
  contexto.estado.editandoId=99;contexto.estado.veiculosSelecionados=[3];
  get('#formacao-lider').value='2';get('#data-inicio').value='2027-02-01';get('#servico').value='Obra anterior';
  get('#obra-primeira').dataset.obraId='55';
  get('#formulario-formacao').reset=()=>{for(const id of ['data-inicio','data-fim-prevista','formacao-lider','servico','contratante','obra-nome','observacoes','observacoes-obra'])get('#'+id).value='';};
  get('#obras-adicionais').replaceChildren=()=>{adicionais.length=0;};
  contexto.requisitar=async url=>url==='/api/obras-planejadas/17'?{obra:planejada}:{obras:[planejada]};
  let painel;contexto.abrirPainel=nome=>{painel=nome;};
  const botao={dataset:{acaoObra:'escalar',id:'17'}};
  await get('#lista-obras-semana').listeners.click[0]({target:{closest:s=>s==='[data-novo-servico]'?null:botao}});
  assert.equal(painel,'planejamento');assert.equal(get('#obra-primeira').scrolled,true);
  assert.equal(get('#servico').focused,true);assert.equal(get('#servico').value,planejada.servico);
  assert.equal(get('#obra-primeira').dataset.obraId,undefined);
  assert.equal(get('#obra-primeira').dataset.planejadaId,'17');
  assert.equal(contexto.estado.editandoId,null);assert.equal(get('#formacao-lider').value,'');
  assert.deepEqual(Array.from(contexto.estado.veiculosSelecionados),[]);
  assert.equal(get('#data-inicio').value,'2026-10-14');assert.equal(get('#data-fim-prevista').value,'2026-10-16');
});

test("serviço simples obrigatório funciona em Obra 1 e adicionais; edição mantém serviços antigos enquanto não forem substituídos", () => {
  const {contexto,get,adicionais}=ambiente();
  const card=get('#adicional-teste');adicionais.push(card);
  get('#servico').value='ENCANAMENTO';
  card.querySelector('[data-obra="servico"]').value='Novo serviço manual';
  let obras=contexto.obrasFormulario();
  assert.deepEqual(Array.from(obras,o=>o.servico),['ENCANAMENTO','Novo serviço manual']);
  assert.ok(obras.every(o=>!Object.hasOwn(o,'servicos')));
  card.querySelector('[data-obra="servico"]').value='  ';
  assert.throws(()=>contexto.obrasFormulario(),/serviço principal/);
  const antiga={servico:'2 LAGOA, 3 CALHA',servicos:[{nome:'LAGOA',quantidade:2},{nome:'CALHA',quantidade:3}]};
  contexto.preencherServicoPrincipal(card,antiga);
  assert.match(card.querySelector('[data-servicos-anteriores]').textContent,/2 LAGOA, 3 CALHA/);
  obras=contexto.obrasFormulario();
  assert.equal(JSON.stringify(obras[1].servicos),JSON.stringify(antiga.servicos));
  card.querySelector('[data-obra="servico"]').value='CONSERTO';
  assert.equal(contexto.obrasFormulario()[1].servicos,undefined);
  contexto.preencherServicoPrincipal(get('#obra-primeira'),antiga);
  assert.equal(JSON.stringify(contexto.obrasFormulario()[0].servicos),JSON.stringify(antiga.servicos));
  contexto.aplicarObraPlanejada(get('#obra-primeira'),planejada);
  assert.equal(contexto.obrasFormulario()[0].servicos,undefined);
  assert.equal(get('#obra-primeira [data-servicos-anteriores]').hidden,true);
  const form=html.match(/<form id="formulario-formacao">([\s\S]*?)<\/form>/)[1];
  assert.match(form,/<input id="servico"[^>]*list="servicos-planejados"[^>]*required/);
  assert.match(script,/<input data-obra="servico"[^>]*list="servicos-planejados"[^>]*required/);
  assert.doesNotMatch(form,/Serviços e quantidades|Outro serviço|data-servico=/);
});

test("pesquisa por placa oculta sem desmarcar e payload preserva o primeiro veículo escolhido", async () => {
  const {contexto,get}=ambiente();
  const opcoes=['ABC-1D23','XYZ 4E56','AAA0A00'].map((placa,i)=>({dataset:{placa},hidden:false,campo:{value:String(i+1),checked:false,disabled:i===1}}));
  get('#lista-veiculos-formacao').querySelectorAll=()=>opcoes;
  contexto.document.querySelectorAll=s=>s==='[name="veiculo-formacao"]:checked'?opcoes.filter(o=>o.campo.checked).map(o=>o.campo):[];
  const selecionar=async(i,checked)=>{opcoes[i].campo.checked=checked;await get('#lista-veiculos-formacao').listeners.change[0]({target:opcoes[i].campo});};
  await selecionar(1,true);await selecionar(0,true);
  get('#pesquisa-veiculo').value='aBc 1-d';get('#pesquisa-veiculo').listeners.input[0]();
  assert.deepEqual(opcoes.map(o=>o.hidden),[false,true,true]);
  assert.equal(opcoes[1].campo.checked,true);assert.equal(opcoes[1].campo.disabled,true);
  assert.deepEqual(Array.from(contexto.estado.veiculosSelecionados),[2,1]);
  get('#servico').value='CISTERNA';get('#contratante').value='Cliente';
  get('#formacao-equipe').value='1';get('#formacao-lider').value='1';
  let corpo;contexto.requisitar=async(_url,opcoes)=>{corpo=JSON.parse(opcoes.body);return {mensagem:'OK'};};
  await contexto.salvarFormacao();
  assert.deepEqual(corpo.veiculosIds,[2,1]);
  get('#pesquisa-veiculo').value='';get('#pesquisa-veiculo').listeners.input[0]();
  assert.ok(opcoes.every(o=>!o.hidden));
  assert.deepEqual(opcoes.map(o=>o.campo.checked),[true,true,false]);
});

test("controles terceirizados são independentes, dispensam os campos certos e enviam vínculos explícitos", async () => {
  const {contexto,get}=ambiente();
  const veiculo={value:'1',checked:true,disabled:false};
  get('#lista-veiculos-formacao').querySelectorAll=s=>s==='input'?[veiculo]:[];
  contexto.document.querySelectorAll=s=>s==='[name="veiculo-formacao"]:checked'?[veiculo]:[];
  get('#servico').value='CISTERNA';get('#contratante').value='Cliente';get('#formacao-equipe').value='1';get('#formacao-lider').value='2';
  contexto.estado.veiculosSelecionados=[1];
  let corpo;contexto.requisitar=async(_url,opcoes)=>{corpo=JSON.parse(opcoes.body);return {mensagem:'OK'};};
  for(const [equipe,carro] of [[true,true],[true,false],[false,true],[false,false]]){
    get('#equipe-terceirizada').checked=equipe;get('#veiculo-terceirizado').checked=carro;
    contexto.atualizarControlesTerceirizados();
    assert.equal(get('#formacao-lider').required,!equipe);assert.equal(get('#formacao-lider').disabled,equipe);
    assert.equal(veiculo.disabled,carro);assert.equal(get('#aviso-veiculo-terceirizado').hidden,!carro);
    await contexto.salvarFormacao();
    assert.equal(corpo.equipeTerceirizada,equipe);assert.equal(corpo.veiculoTerceirizado,carro);
    assert.equal(corpo.liderId,equipe?null:2);assert.deepEqual(corpo.veiculosIds,carro?[]:[1]);
    assert.deepEqual(corpo.integrantesIds,equipe?[]:[2]);
  }
  contexto.estado.recursosProtegidos=true;contexto.atualizarControlesTerceirizados();
  assert.equal(get('#equipe-terceirizada').disabled,true);assert.equal(get('#veiculo-terceirizado').disabled,true);
});

test("edição de escalação terceirizada restaura flags e mantém as datas, obras e identificador", async () => {
  const {contexto,get}=ambiente();
  contexto.estado.equipes=[{id:1,ativo:1}];contexto.estado.funcionarios=[];contexto.estado.veiculos=[];
  const formacao={id:55,equipeId:1,equipeTerceirizada:true,veiculoTerceirizado:true,liderId:null,
    veiculos:[],integrantes:[],terceirizados:[],situacaoExecucao:'PLANEJADA',statusAprovacao:'LIBERADA',
    obras:[{id:8,servico:'CISTERNA',contratante:'Cliente',dataInicio:'2026-11-02',dataFimPrevista:'2026-11-06'}]};
  contexto.requisitar=async url=>url.endsWith('/rastreador')?{jornadas:[]}:url==='/api/formacoes/55'?{formacao}:{obras:[]};
  contexto.abrirPainel=()=>{};
  await contexto.editarFormacao(55);
  assert.equal(contexto.estado.editandoId,55);assert.equal(get('#obra-primeira').dataset.obraId,'8');
  assert.equal(get('#equipe-terceirizada').checked,true);assert.equal(get('#veiculo-terceirizado').checked,true);
  assert.equal(get('#formacao-lider').value,'');assert.equal(get('#formacao-lider').required,false);
  assert.equal(get('#data-inicio').value,'2026-11-02');assert.equal(get('#data-fim-prevista').value,'2026-11-06');
});
