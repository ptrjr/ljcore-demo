import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../public/equipes.html", import.meta.url), "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
// Carrega os handlers reais, sem disparar as requisições iniciais da página.
const inicioCarga = script.lastIndexOf("definirSemanaComunicacao();");
assert.ok(inicioCarga > 0);
const pagina = script.slice(0, inicioCarga);
const item = {
  id: 33, equipeNome: "Equipe teste", liderNome: "Líder teste",
  integrantes: [{ nome: "Integrante teste" }], veiculos: [{ placa: "ABC1D23" }],
  statusAprovacao: "LIBERADA", situacaoExecucao: "PLANEJADA", observacoes: "Observação geral",
  obras: [
    { servico: "Cisterna", contratante: "Cliente inicial", dataInicio: "2026-10-01", dataFimPrevista: "2026-10-05", observacoes: "Orientação inicial" },
    { servico: "Cobertura", contratante: "Cliente adicional", localizacaoNome: "Local adicional", dataInicio: "2026-10-20", dataFimPrevista: "2026-10-25", observacoes: "Orientação exclusiva" },
  ],
};

function ambiente() {
  const elementos = new Map();
  const get = seletor => {
    if (!elementos.has(seletor)) elementos.set(seletor, {
      value: "", innerHTML: "", textContent: "", listeners: {}, dataset: {},
      addEventListener(tipo, callback) { this.listeners[tipo] = callback; },
      querySelectorAll() { return []; },
      focus() { this.focused = true; },
      showModal() { this.open = true; },
      close(valor = "") { this.returnValue = valor; this.open = false; this.listeners.close?.(); },
    });
    return elementos.get(seletor);
  };
  const removidos = [];
  const copias = [];
  const mensagens = [];
  const contexto = vm.createContext({
    navigator: { clipboard: { writeText: async texto => copias.push(texto) } },
    document: {
      querySelector: get,
      querySelectorAll: () => [],
      body: { appendChild() {} },
      createElement: () => ({ style: {}, select() {}, remove() { removidos.push(true); } }),
      execCommand: () => true,
    },
  });
  vm.runInContext(pagina, contexto);
  contexto.estado = vm.runInContext("estado", contexto);
  contexto.estado.formacoes = [item];
  contexto.estado.formacoesComunicacao = [item];
  contexto.mostrarMensagem = (texto, tipo) => mensagens.push({ texto, tipo });
  contexto.requisitar = async () => ({ formacao: item });
  get("#comunicacao-inicio").value = "2026-10-01";
  get("#comunicacao-fim").value = "2026-10-25";
  return { contexto, get, removidos, copias, mensagens };
}

test('A11 entrega parcial é execução com continuidade; confirmação distingue todos os resultados',async()=>{
  const {contexto,get}=ambiente();
  const obras=['COMPLETA','PARCIAL','NAO_REALIZADA',null].map((resultadoEtapa,i)=>({id:i+1,fluxoGerenciado:true,resultadoEtapa,concluida:resultadoEtapa==='COMPLETA',servico:'Serviço '+i,contratante:'Cliente '+i}));
  const promessa=contexto.confirmarObrasPendentes({...item,tipoExecucao:'ENTREGA',obras});
  const aviso=get('#aviso-encerramento').textContent;
  assert.match(aviso,/desta entrega/);assert.match(aviso,/Completas: 1; Parciais: 1; Não realizadas: 1; Sem resultado informado: 1/);
  assert.match(aviso,/Parciais tiveram execução/);assert.doesNotMatch(aviso,/Nenhuma obra|checks|checkbox/);
  assert.match(get('#pendencias-encerramento').innerHTML,/Cliente 1/);
  get('#confirmar-encerramento').close('revisar');assert.equal(await promessa,false);
});

const rotulosAdministrativos = /OBRA \d|SERVIÇO:|CLIENTE:|LOCAL:|SITUAÇÃO:|EQUIPE:|MONTAGEM\/INSTALAÇÃO|ENTREGA —|ESCALAÇÃO #|VEÍCULO:|LÍDER:|INTEGRANTES:|TERCEIRIZADOS \/ DIARISTAS:|OBSERVAÇÕES GERAIS:/i;

test('prévia e handlers de cópia individual e geral usam o mesmo gerador', async () => {
  const { contexto, get, copias } = ambiente();
  const esperada = contexto.textoEscalacaoComunicacao(item);
  for (const [seletor, dataset] of [['#lista-formacoes', { acao: 'copiar', id: '33' }], ['#lista-comunicacao-operacional', { id: '33' }]]) {
    await get(seletor).listeners.click({ target: { closest: () => ({ dataset }) } });
  }
  contexto.renderizarComunicacaoOperacional();
  assert.equal(get('#resumo-whatsapp-operacional').value, esperada);
  await contexto.copiarResumoComunicacao();
  assert.deepEqual(copias, [esperada, esperada, esperada]);
  assert.doesNotMatch(esperada, rotulosAdministrativos);
  contexto.estado.formacoesComunicacao = [];
  contexto.renderizarComunicacaoOperacional();
  assert.equal(get('#resumo-whatsapp-operacional').value, 'Nenhuma escalação salva para comunicar.');
});

test('mensagem operacional segue o exemplo, deduplica líder e mantém observações com quebras', () => {
  const { contexto } = ambiente();
  const obra = { nome:'LAGOA', servico:'LAGOA', contratante:'MARCIEL', localizacaoNome:'ITAPIRANGA', dataInicio:'2026-10-20', dataFimPrevista:'2026-10-23', observacoes:'Canopla no fundo da lagoa 150 mm.' };
  const exemplo = { ...item, liderId:1, liderNome:'ADENILSON DA ROSA BRUN', integrantes:[{id:1,nome:'ADENILSON DA ROSA BRUN'},{id:2,nome:'MAEL COMPLETO'},{id:3,nome:'WILIAN COMPLETO'}], obras:[obra,{...obra,nome:'COBERTURA',contratante:'ODIRLEI',observacoes:null}], observacoes:'Levar roupas pro resto da semana.\nLevar bomba.' };
  const texto = contexto.textoEscalacaoComunicacao(exemplo);
  assert.equal(texto, 'Opa, Adenilson, Mael e Wilian!\n\nPeríodo: 20/10 a 23/10\n\nLagoa — Marciel — Itapiranga\nCanopla no fundo da lagoa 150 mm.\n\nCobertura — Odirlei — Itapiranga\n\nLevar roupas pro resto da semana.\nLevar bomba.');
  assert.doesNotMatch(texto,rotulosAdministrativos);
});

test('saudações próprias, terceirizadas, mistas e sem nomes usam somente os nomes disponíveis', () => {
  const { contexto } = ambiente();
  for (const [extra, saudacao] of [
    [{liderId:1,liderNome:'JOÃO SILVA',integrantes:[{id:1,nome:'JOÃO SILVA'},{id:2,nome:'MARIA SILVA'}]},'Opa, João e Maria!'],
    [{equipeTerceirizada:true,liderId:null,liderNome:null,integrantes:[],terceirizados:[{nome:'LUCAS TESTE'},{nome:'JOSÉ TESTE'}]},'Opa, Lucas e José!'],
    [{liderId:1,liderNome:'JOÃO SILVA',integrantes:[{id:1,nome:'JOÃO SILVA'},{id:2,nome:'MARIA SILVA'}],terceirizados:[{id:1,nome:'LUCAS TESTE'}]},'Opa, João, Maria e Lucas!'],
    [{equipeTerceirizada:true,liderNome:null,integrantes:[],terceirizados:[]},'Opa, Equipe terceirizada!'],
    [{liderNome:null,integrantes:[],terceirizados:[]},'Opa, Equipe!'],
    [{liderNome:'JOÃO SILVA',integrantes:[{nome:'João Silva'}]},'Opa, João!'],
  ]) {
    const texto = contexto.textoEscalacaoComunicacao({...item,...extra});
    assert.equal(texto.split('\n')[0],saudacao);
    assert.doesNotMatch(texto,/null|undefined|\n{3}/i);
  }
});

test('período comum, individual, data única e virada de ano são inequívocos', () => {
  const {contexto} = ambiente();
  const obra = {...item.obras[0],dataInicio:'2026-10-20',dataFimPrevista:'2026-10-23'};
  for (const [obras, periodos] of [
    [[obra,{...obra,servico:'Cobertura'}],['Período: 20/10 a 23/10']],
    [[obra,{...obra,servico:'Cobertura',dataInicio:'2026-10-24',dataFimPrevista:'2026-10-24'}],['Período: 20/10 a 23/10','Período: 24/10/2026']],
    [[{...obra,dataFimPrevista:'2026-10-20'}],['Período: 20/10/2026']],
    [[{...obra,dataInicio:'2026-12-30',dataFimPrevista:'2027-01-02'}],['Período: 30/12/2026 a 02/01/2027']],
  ]) {
    const texto=contexto.textoEscalacaoComunicacao({...item,obras});
    assert.deepEqual(texto.match(/Período: [^\n]+/g),periodos);
    if(periodos.length>1)assert.ok(texto.indexOf('Cisterna')<texto.indexOf(periodos[0]) && texto.indexOf('Cobertura')<texto.indexOf(periodos[1]));
  }
});

test('mensagem remove campos vazios, separadores sobrando e mapa automático, preservando URLs nas observações', () => {
  const {contexto}=ambiente();const url='https://example.com/AbC?q=XyZ';
  const obra={...item.obras[0],nome:'LAGOA',contratante:'LAGOA',localizacaoNome:null,localizacaoUrl:'https://maps.example/Mapa',observacoes:'ACESSAR '+url+'\nLEVAR BOMBA.'};
  const texto=contexto.textoEscalacaoComunicacao({...item,obras:[obra],observacoes:'Conferir '+url});
  assert.ok(texto.includes(url));assert.equal(texto.split(url).length-1,2);
  assert.doesNotMatch(texto,/maps\.example| — |null|undefined|OBSERVAÇÕES|MAPA:/i);
  assert.ok(texto.includes('\n\nLagoa\n'));assert.ok(texto.includes('\nLevar bomba.'));
});

test("escalações mostram o resumo e não oferecem checkbox ambíguo", () => {
  const { contexto, get } = ambiente();
  const parcial = { ...item, obras: item.obras.map((obra, i) => ({ ...obra, id: i + 1, concluida: i === 0 })) };
  contexto.estado.formacoes = [parcial];
  contexto.renderizarFormacoes();
  assert.match(get("#lista-formacoes").innerHTML, /1 de 2 concluídas/);
  assert.doesNotMatch(contexto.listaObrasHtml(parcial, true), /data-conclusao-obra|type="checkbox"/);
  assert.doesNotMatch(contexto.listaObrasHtml(parcial), /data-conclusao-obra/);
  for (const bloqueada of [{ ...parcial, situacaoExecucao: "CONCLUIDA" }, { ...parcial, situacaoExecucao: "CANCELADA" }, { ...parcial, statusAprovacao: "RASCUNHO" }]) {
    assert.doesNotMatch(contexto.listaObrasHtml(bloqueada, true), /data-conclusao-obra/);
  }
});

test("check salva uma única obra, sincroniza as abas e restaura o estado quando a API falha", async () => {
  const { contexto, get, mensagens } = ambiente();
  const botao = { disabled: false };
  const campo = { checked: true, disabled: false, dataset: { formacaoId: "33", conclusaoObra: "2" },
    matches: () => true, closest: () => ({ querySelectorAll: () => [campo, botao] }) };
  const atualizada = { ...item, obras: [{ ...item.obras[0], id: 2, concluida: true }] };
  contexto.requisitar = async (url, opcoes) => {
    assert.equal(url, "/api/formacoes/33/obras/2/conclusao");
    assert.deepEqual(JSON.parse(opcoes.body), { concluida: true });
    assert.equal(campo.disabled, true);
    assert.equal(botao.disabled, true);
    return { formacao: atualizada };
  };
  await get("#lista-formacoes").listeners.change({ target: campo });
  assert.equal(contexto.estado.formacoes[0], atualizada);
  assert.equal(contexto.estado.formacoesComunicacao[0], atualizada);
  assert.equal(botao.disabled, false);
  campo.checked = false;
  contexto.requisitar = async () => { throw new Error("Falha ao salvar"); };
  await get("#lista-formacoes").listeners.change({ target: campo });
  assert.equal(campo.checked, true);
  assert.equal(campo.disabled, false);
  assert.equal(mensagens.at(-1).tipo, "erro");
});

test("concluir consulta os checks reais, identifica pendências e nunca prossegue ao revisar ou cancelar a data", async () => {
  const { contexto, get } = ambiente();
  const parcial = { ...item, revisaoObras: "revisao-real", obras: item.obras.map((obra, i) => ({ ...obra, id: i + 1, concluida: i === 0 })) };
  const requisicoes = [];
  contexto.requisitar = async (url, opcoes) => { requisicoes.push({url,opcoes}); return { formacao: parcial }; };
  contexto.window = { prompt() { throw new Error("Não deve pedir a data ao revisar"); } };
  const botao = { dataset: { id: "33", acao: "encerrar" } };
  const clicar = () => get("#lista-formacoes").listeners.click({ target: { closest: () => botao } });
  let tarefa = clicar();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(get("#confirmar-encerramento").open, true);
  assert.equal(get("#revisar-encerramento").focused, true);
  assert.match(get("#aviso-encerramento").textContent,/Completas: 1; Parciais: 0; Não realizadas: 1/);
  assert.match(get("#pendencias-encerramento").innerHTML,/Cliente adicional/);
  assert.match(get("#pendencias-encerramento").innerHTML,/Completas — Cisterna · Cliente inicial/);
  assert.deepEqual(contexto.estado.formacoes[0].obras.map(o=>o.concluida),[true,false]);
  get("#revisar-encerramento").listeners.click();
  await tarefa;
  assert.equal(requisicoes.length,1);
  for (const resposta of [null,"31/02/2026"]) {
    contexto.window = { prompt: () => resposta };
    tarefa=clicar(); await new Promise(resolve=>setImmediate(resolve));
    get("#aceitar-encerramento").listeners.click();
    await tarefa;
    assert.ok(requisicoes.every(r=>!r.opcoes));
    assert.deepEqual(contexto.estado.formacoes[0].obras.map(o=>o.concluida),[true,false]);
  }
});

test("modal avisa nenhuma executada e Esc cancela; falha de resposta recarrega os checks persistidos", async () => {
  const { contexto, get } = ambiente();
  let persistida={...item,revisaoObras:"abc",obras:item.obras.map((obra,i)=>({...obra,id:i+1,concluida:false}))};
  let patches=0;
  let planejamentoAtualizado=0;
  contexto.carregarObrasSemana=async()=>{planejamentoAtualizado++;};
  contexto.requisitar=async (_url,opcoes)=>{
    if(!opcoes)return {formacao:persistida};
    patches++;
    persistida={...persistida,situacaoExecucao:"CONCLUIDA"};
    throw new Error("Resposta perdida após gravação");
  };
  contexto.window={prompt:()=>"05/10/2026"};
  let tarefa=contexto.encerrarFormacaoNaTela(33); await new Promise(resolve=>setImmediate(resolve));
  assert.match(get("#aviso-encerramento").textContent,/Nenhuma obra foi registrada como executada/);
  get("#confirmar-encerramento").close(); // Fechamento por Esc sem valor de aceite.
  await tarefa;
  assert.equal(patches,0);
  tarefa=contexto.encerrarFormacaoNaTela(33); await new Promise(resolve=>setImmediate(resolve));
  get("#aceitar-encerramento").listeners.click(); await tarefa;
  assert.equal(patches,1);
  assert.equal(planejamentoAtualizado,1);
  assert.equal(contexto.estado.formacoes[0].situacaoExecucao,"CONCLUIDA");
  assert.doesNotMatch(get("#lista-formacoes").innerHTML,/data-conclusao-obra/);
  assert.doesNotMatch(contexto.listaObrasHtml(persistida,true),/data-conclusao-obra/);
});

test("409 pede outra confirmação com a revisão atual; cancelamento impede nova gravação", async () => {
  const { contexto,get }=ambiente();
  let atual={...item,revisaoObras:"antiga",obras:item.obras.map((o,i)=>({...o,id:i+1,concluida:false}))};
  let patches=0;
  let proximoModal;
  const modalAberto=new Promise(resolve=>{proximoModal=resolve;});
  const mostrar=get("#confirmar-encerramento").showModal;
  let modais=0;
  get("#confirmar-encerramento").showModal=function(){mostrar.call(this);if(++modais===2)proximoModal();};
  contexto.requisitar=async (_url,opcoes)=>{
    if(!opcoes)return {formacao:atual};
    patches++;
    assert.equal(JSON.parse(opcoes.body).revisaoObras,"antiga");
    atual={...atual,revisaoObras:"nova",obras:atual.obras.map((o,i)=>({...o,concluida:i===0}))};
    throw Object.assign(new Error("Mudou"),{resultado:{codigo:"CONFIRMACAO_OBRAS_DESATUALIZADA"}});
  };
  contexto.window={prompt:()=>"05/10/2026"};
  const tarefa=contexto.encerrarFormacaoNaTela(33);await new Promise(resolve=>setImmediate(resolve));
  get("#aceitar-encerramento").listeners.click();
  await modalAberto;
  assert.match(get("#aviso-encerramento").textContent,/Não realizadas: 1/);
  get("#revisar-encerramento").listeners.click();await tarefa;
  assert.equal(patches,1);
  assert.equal(contexto.estado.formacoes[0].revisaoObras,"nova");
});

test("pesquisa de integrantes filtra nomes sem acentos e preserva os checkboxes marcados", () => {
  const { contexto, get } = ambiente();
  const opcoes = [
    { dataset: { nome: "cleiton finco" }, hidden: false, checked: true },
    { dataset: { nome: "joão teste" }, hidden: false, checked: true },
  ];
  get("#lista-integrantes").querySelectorAll = () => opcoes;
  get("#lista-integrantes").scrollTop = 200;
  get("#pesquisa-integrante").value = "Cleiton";
  get("#pesquisa-integrante").listeners.input();
  assert.deepEqual(opcoes.map(item => item.hidden), [false, true]);
  assert.equal(get("#lista-integrantes").scrollTop, 0);
  get("#pesquisa-integrante").value = "joao";
  contexto.filtrarIntegrantes();
  assert.deepEqual(opcoes.map(item => item.hidden), [true, false]);
  get("#pesquisa-integrante").value = "";
  contexto.filtrarIntegrantes();
  assert.ok(opcoes.every(item => !item.hidden && item.checked));
});

test("ações de cópia e aproveitamento respeitam o estado da escalação", () => {
  const { contexto } = ambiente();
  const rascunho = { ...item, statusAprovacao: "RASCUNHO", situacaoExecucao: "PLANEJADA" };
  assert.match(contexto.botoesFormacao(rascunho), /data-acao="copiar"/);
  assert.match(contexto.botoesFormacao(rascunho), /data-acao="aproveitar"/);
  assert.equal((contexto.botoesFormacao(rascunho).match(/data-acao="aproveitar"/g) || []).length, 2);
  const concluida = { ...item, situacaoExecucao: "CONCLUIDA" };
  assert.match(contexto.botoesFormacao(concluida), /data-acao="copiar"/);
  assert.doesNotMatch(contexto.botoesFormacao(concluida), /data-acao="editar"/);
  assert.doesNotMatch(contexto.botoesFormacao({ ...item, situacaoExecucao: "CANCELADA" }), /data-acao=/);
  assert.match(contexto.botoesFormacao({ ...item, situacaoExecucao: "CANCELADA" }), /data-exclusao-segura/);
  const texto = contexto.textoEscalacaoComunicacao({ ...item,
    terceirizados: [{ nome: "MARIA" }],
    obras: [{ ...item.obras[0], servicos: [{ nome: "LAGOA", quantidade: 2 }] }],
  });
  assert.match(texto, /2 lagoa/i);
  assert.match(texto, /Opa, Líder, Integrante e Maria!/);
});

test('entregas, montagens e equipes extras compartilham formato simples e conservam cards administrativos',()=>{
  const {contexto,get}=ambiente();
  for(const tipoExecucao of ['ENTREGA','MONTAGEM_INSTALACAO']) {
    const entrega={...item,tipoExecucao,modalidadeEntrega:'TRANSPORTADORA',operadorEntrega:'TRANSPORTE TESTE',obras:[{...item.obras[0],equipeExtra:true,materialEntregue:'FUNDO, FERRAGEM',resultadoEtapa:'PARCIAL',observacaoEtapa:'FALTA COBERTURA'}]};
    const texto=contexto.textoEscalacaoComunicacao(entrega);
    assert.doesNotMatch(texto,rotulosAdministrativos);
    assert.doesNotMatch(texto,/TRANSPORTE TESTE|FUNDO, FERRAGEM|FALTA COBERTURA|EQUIPE EXTRA/);
    contexto.estado.formacoesComunicacao=[entrega,{...entrega,id:999,situacaoExecucao:'CANCELADA'}];
    assert.equal(contexto.gerarResumoComunicacao(),texto);
    assert.match(contexto.listaObrasHtml(entrega),/FUNDO, FERRAGEM/);
  }
  const externa={...item,equipeTerceirizada:true,veiculoTerceirizado:true,liderNome:null,liderId:null,veiculoId:null,veiculos:[],integrantes:[],terceirizados:[{nome:'Diarista teste'}]};
  const texto=contexto.textoEscalacaoComunicacao(externa);
  assert.ok(texto.startsWith('Opa, Diarista!'));assert.doesNotMatch(texto,rotulosAdministrativos);
  contexto.estado.formacoes=[externa];contexto.renderizarFormacoes();
  assert.match(get('#lista-formacoes').innerHTML,/Veículo terceirizado/);
  assert.match(get('#lista-formacoes').innerHTML,/Equipe terceirizada/);
});

test("caixa alta altera o texto digitado e preserva a posição do cursor, links e datas", () => {
  const { contexto } = ambiente();
  const texto = { value: "joão ação", selectionStart: 4, selectionEnd: 4,
    matches: () => true, setSelectionRange(inicio, fim) { this.selectionStart = inicio; this.selectionEnd = fim; } };
  contexto.converterCampoParaCaixaAlta(texto);
  assert.equal(texto.value, "JOÃO AÇÃO");
  assert.equal(texto.selectionStart, 4);
  const url = { value: "https://maps.example/AbC?q=XyZ", matches: () => false };
  const data = { value: "2026-10-07", matches: () => false };
  contexto.converterCampoParaCaixaAlta(url);
  contexto.converterCampoParaCaixaAlta(data);
  assert.equal(url.value, "https://maps.example/AbC?q=XyZ");
  assert.equal(data.value, "2026-10-07");
});

test("concluir pede data brasileira e envia ISO à API", async () => {
  const { contexto, get, mensagens } = ambiente();
  const requisicoes = [];
  let resposta = "02/10/2026";
  contexto.window = { prompt(mensagem, padrao) {
    assert.match(mensagem, /DD\/MM\/AAAA/);
    assert.match(padrao, /^\d{2}\/\d{2}\/\d{4}$/);
    return resposta;
  } };
  contexto.requisitar = async (url, opcoes) => {
    if (!opcoes) return {formacao:{...item,obras:item.obras.map(obra=>({...obra,concluida:true}))}};
    requisicoes.push({ url, corpo: JSON.parse(opcoes.body) });
    return { mensagem: "OK",formacao:{...item,situacaoExecucao:"CONCLUIDA"} };
  };
  contexto.carregarObrasSemana = async () => {};
  for (const acao of ["encerrar"]) {
    const botao = { dataset: { id: "33", acao } };
    await get("#lista-formacoes").listeners.click({ target: { closest: () => botao } });
  }
  assert.deepEqual(requisicoes, [
    { url: "/api/formacoes/33/encerramento", corpo: { dataFim: "2026-10-02" } },
  ]);
  for (resposta of ["31/02/2026", "2026-10-02", "", "29/02/2025"]) {
    assert.equal(contexto.solicitarDataBrasileira("Data", "2026-10-02"), null);
    assert.equal(mensagens.at(-1).tipo, "erro");
  }
  resposta = "29/02/2024";
  assert.equal(contexto.solicitarDataBrasileira("Data", "2026-10-02"), "2024-02-29");
  resposta = null;
  assert.equal(contexto.solicitarDataBrasileira("Data", "2026-10-02"), null);
});

test("busca encontra cliente, serviço, localização, observação de obras adicionais e número", () => {
  const { contexto, get } = ambiente();
  for (const termo of ["Cliente adicional", "Cobertura", "Local adicional", "Orientação exclusiva", "33", "Observação geral"]) {
    get("#filtro-texto").value = termo;
    contexto.renderizarFormacoes();
    assert.match(get("#lista-formacoes").innerHTML, /data-id="33"/);
  }
  get("#filtro-texto").value = "inexistente";
  contexto.renderizarFormacoes();
  assert.doesNotMatch(get("#lista-formacoes").innerHTML, /data-id="33"/);
});

test("cards mantêm ordem de criação após alterações e conclusão", () => {
  const {contexto,get}=ambiente();
  const antiga={...item,id:10,criadoEm:'2026-10-14 08:00:00.100'};
  const nova={...item,id:20,criadoEm:'2026-10-14 09:00:00.100'};
  contexto.estado.formacoes=[antiga,nova];
  contexto.renderizarFormacoes();
  const posicao=id=>get('#lista-formacoes').innerHTML.indexOf(`data-id="${id}"`);
  assert.ok(posicao(20)<posicao(10));
  contexto.sincronizarFormacao({...antiga,atualizadoEm:'2026-10-14 10:00:00.100'});
  assert.ok(posicao(20)<posicao(10));
  contexto.sincronizarFormacao({...nova,atualizadoEm:'2026-10-14 10:00:00.100'});
  assert.ok(posicao(20)<posicao(10));
});

test("canceladas aparecem somente no filtro explícito, com exclusão protegida e sem ações operacionais, contadores ou comunicação", () => {
  const { contexto, get } = ambiente();
  const cancelada = { ...item, id: 34, situacaoExecucao: "CANCELADA", statusAprovacao: "AGUARDANDO_APROVACAO" };
  contexto.estado.formacoes.push(cancelada);
  contexto.estado.formacoesComunicacao.push(cancelada);
  contexto.renderizarFormacoes();
  assert.doesNotMatch(get("#lista-formacoes").innerHTML, /Escalação #34/);
  get("#filtro-situacao").value = "CANCELADA";
  contexto.renderizarFormacoes();
  assert.match(get("#lista-formacoes").innerHTML, /Escalação #34/);
  assert.doesNotMatch(contexto.botoesFormacao(cancelada), /data-acao=/);
  assert.match(contexto.botoesFormacao(cancelada), /data-exclusao-segura/);
  contexto.atualizarResumos();
  assert.equal(get("#resumo-planejadas").textContent, 1);
  assert.equal(contexto.escalacoesAprovadasComunicacao().length, 1);
});

test("cópias individual e geral incluem todas as obras e observações", async () => {
  const { contexto, copias } = ambiente();
  const individual = contexto.resumoIndividualComunicacao(item);
  const geral = contexto.gerarResumoComunicacao();
  for (const texto of [individual, geral]) {
    for (const trecho of ["Opa, Líder e Integrante!", "Cisterna", "Cobertura", "Orientação inicial", "Orientação exclusiva", "Observação geral"]) {
      assert.ok(texto.includes(trecho), trecho);
    }
  }
  contexto.renderizarComunicacaoOperacional();
  assert.match(contexto.document.querySelector("#lista-comunicacao-operacional").innerHTML, /Observações gerais/);
  assert.match(contexto.document.querySelector("#lista-comunicacao-operacional").innerHTML, /Observação geral/);
  await contexto.copiarTextoComunicacao(individual);
  assert.equal(copias[0], individual);
});

test("fallback de cópia limpa o campo temporário no sucesso e na recusa", async () => {
  const { contexto, removidos } = ambiente();
  contexto.navigator.clipboard.writeText = async () => { throw new Error("Recusado"); };
  await contexto.copiarTextoComunicacao("Resumo");
  assert.equal(removidos.length, 1);
  contexto.document.execCommand = () => false;
  await assert.rejects(contexto.copiarTextoComunicacao("Resumo"), /Não foi possível copiar/);
  assert.equal(removidos.length, 2);
  contexto.document.execCommand = () => { throw new Error("Bloqueado"); };
  await assert.rejects(contexto.copiarTextoComunicacao("Resumo"), /Bloqueado/);
  assert.equal(removidos.length, 3);
});

test("cópia geral e clique individual mostram erro quando o navegador recusa", async () => {
  const { contexto, get, mensagens } = ambiente();
  contexto.navigator.clipboard = undefined;
  contexto.document.execCommand = () => false;
  await contexto.copiarResumoComunicacao();
  assert.equal(mensagens.at(-1).tipo, "erro");
  await get("#lista-comunicacao-operacional").listeners.click({
    target: { closest: () => ({ dataset: { id: "33" } }) },
  });
  assert.equal(mensagens.at(-1).tipo, "erro");
  assert.match(mensagens.at(-1).texto, /copie manualmente/);
});
