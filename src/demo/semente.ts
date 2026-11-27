import { modoDemo } from "../ambiente.js";
import { database } from "../database/database.js";
import { cadastrarFormacao, buscarFormacaoPorId, concluirOuRetificarFormacao, alterarSituacaoFormacao, type NovaFormacao, type NovaObraFormacao } from "../database/formacao.repository.js";
import { cadastrarObraPlanejada } from "../database/obra-planejada.repository.js";
import { registrarDesligamento, recontratarFuncionario } from "../database/funcionario.repository.js";
import { salvarJornadaRastreador } from "../database/rastreador.repository.js";
import type { ResultadoEtapa } from "../database/fluxo-obra.repository.js";

export function popularDemo(): void {
  if (!modoDemo) throw new Error("Semente permitida somente em modo DEMO.");
  const estado = database.prepare("SELECT valor FROM demo_ambiente WHERE chave='semente'").get()?.valor;
  if (estado === "CONCLUIDA_V1") return;
  if (estado) throw new Error("Criação demo interrompida. Use npm.cmd run demo:recriar e confirme para começar novamente.");
  database.prepare("INSERT INTO demo_ambiente VALUES ('semente','INICIADA')").run();
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const dia = new Date(hoje + "T12:00:00Z");
  dia.setUTCDate(dia.getUTCDate() - (dia.getUTCDay() + 6) % 7);
  const deslocar = (dias: number) => { const data = new Date(dia); data.setUTCDate(data.getUTCDate() + dias); return data.toISOString().slice(0,10); };
  const inicio = deslocar(0), fim = deslocar(4), admissao = deslocar(-365);
  database.prepare("INSERT INTO demo_ambiente VALUES ('periodo',?)").run(`${inicio} a ${fim}`);
  const funcionarios = ["Alfa Aurora", "Beta Brisa", "Gama Cristal", "Delta Duna", "Épsilon Estrela", "Zeta Farol", "Eta Girassol", "Teta Horizonte"].map((nome,i) =>
    Number(database.prepare("INSERT INTO funcionarios(numero_folha,nome,admissao,funcao,departamento,empresa) VALUES (?,?,?,?,?,?)")
      .run(`DEMO${i+1}`, `DEMO ${nome} — fictício`, admissao, "Operador fictício", "Equipe demonstrativa", "Empresa Imaginária DEMO").lastInsertRowid));
  const recontratado = funcionarios[6];
  registrarDesligamento(recontratado, deslocar(-100));
  recontratarFuncionario(recontratado, deslocar(-30));
  registrarDesligamento(funcionarios[7], deslocar(-10));
  for (const funcionarioId of funcionarios.slice(0,7)) database.prepare("INSERT INTO configuracoes_funcionario(funcionario_id,usa_rastreador) VALUES (?,1)").run(funcionarioId);
  const terceiros = ["DEMO Diarista Luar — fictício", "DEMO Prestador Nuvem — fictício"].map(nome => Number(database.prepare("INSERT INTO terceirizados(nome) VALUES (?)").run(nome).lastInsertRowid));
  const veiculos = ["DEM0A01", "DEM0A02", "DEM0A03"].map((placa,i) => Number(database.prepare("INSERT INTO veiculos(placa,descricao) VALUES (?,?)").run(placa,`Veículo fictício DEMO ${i+1}`).lastInsertRowid));
  const equipeId = Number(database.prepare("INSERT INTO equipes(nome) VALUES ('DEMO — Equipe imaginária')").run().lastInsertRowid);
  const obra = (nome: string): NovaObraFormacao => ({ nome:`DEMO ${nome}`, servico:"CISTERNA", contratante:`DEMO Cliente ${nome} — fictício`, localizacaoNome:`DEMO Vila Imaginária ${nome}`, observacoes:"Demonstração fictícia. Não executar nem contatar pessoas.", dataInicio:inicio, dataFimPrevista:fim });
  const criar = (nome: string, obras: NovaObraFormacao[], extra: Partial<NovaFormacao> = {}) => {
    const formacao = cadastrarFormacao({ equipeId, liderId:funcionarios[0], integrantesIds:funcionarios.slice(0,2), veiculosIds:[veiculos[0]], obras, dataInicio:inicio,
      confirmarConflitos:true, usuarioNome:"DEMO — Operação fictícia", observacoes:`DEMO ${nome}. Cenário inteiramente fictício.`, ...extra });
    database.prepare("INSERT INTO demo_ambiente(chave,valor) VALUES (?,?)").run(`cenario:${nome}`,String(formacao.id));
    return formacao;
  };
  const fechar = (id: number, resultados: ResultadoEtapa[]) => {
    const atual = buscarFormacaoPorId(id)!;
    return concluirOuRetificarFormacao(id,{ confirmar:true, revisaoObras:atual.revisaoObras, dataFim:fim,
      obras:atual.obras.map((o,i)=>({obraId:o.id,resultado:resultados[i],materialEntregue:"Etapa fictícia para demonstração",observacao:"Resultado sintético DEMO",confirmarEntregaParcial:true,confirmarOutrasEntregas:true})) });
  };
  const propria = criar("Própria em andamento — múltiplas obras",[obra("Lagoa Azul"),obra("Jardim Solar")]);
  alterarSituacaoFormacao(propria.id,"EM_ANDAMENTO");
  salvarJornadaRastreador({formacaoId:propria.id,data:inicio,entrada1:"07:30",saida1:"12:00",entrada2:"13:00",saida2:"17:18",conferido:true,excecaoPeriodo:true,motivoExcecao:"Jornada fictícia demonstrativa",observacao:"DEMO — jornada manual fictícia, sem consulta ao Khronos."});
  criar("Terceirizada e veículo terceirizado",[obra("Ilha Violeta")],{equipeTerceirizada:true,veiculoTerceirizado:true,liderId:null,integrantesIds:[],veiculosIds:[],terceirizadosIds:terceiros});
  criar("Mista — próprios e diarista",[obra("Bosque de Papel")],{liderId:funcionarios[4],integrantesIds:[funcionarios[4],recontratado],terceirizadosIds:[terceiros[0]],veiculosIds:[veiculos[2]]});
  fechar(criar("Todas concluídas",[obra("Estação Arco-Íris"),obra("Pátio Lunar")]).id,["COMPLETA","COMPLETA"]);
  fechar(criar("Retificar resultado — concluída e parcial",[obra("Retificação A"),obra("Retificação B")]).id,["COMPLETA","PARCIAL"]);
  fechar(criar("Não executada — reescalar",[obra("Praça de Nuvens")]).id,["NAO_REALIZADA"]);
  const plano = (nome: string, tipoFluxo: "ENTREGA_COM_MONTAGEM" | "MONTAGEM_INSTALACAO" = "ENTREGA_COM_MONTAGEM") => cadastrarObraPlanejada({ ...obra(nome), tipoFluxo, modalidadeEntregas:"PARCIAL" });
  plano("Entrega pendente");
  const vinculo = (nome: string, p: ReturnType<typeof plano>) => ({...obra(nome),obraPlanejadaId:p.id,obraPlanejadaVersao:p.versao});
  const parcial = plano("Entrega parcial");
  fechar(criar("Entrega parcial",[vinculo("Entrega parcial",parcial)],{tipoExecucao:"ENTREGA"}).id,["PARCIAL"]);
  const entregue = plano("Entrega concluída — montagem pendente");
  fechar(criar("Entrega concluída",[vinculo("Entrega concluída",entregue)],{tipoExecucao:"ENTREGA"}).id,["COMPLETA"]);
  const montagem = plano("Montagem com equipe extra","MONTAGEM_INSTALACAO");
  const principal = criar("Montagem principal",[vinculo("Montagem principal",montagem)]);
  alterarSituacaoFormacao(principal.id,"EM_ANDAMENTO");
  criar("Equipe extra — recursos distintos",[{...vinculo("Reforço fictício",montagem),equipeExtra:true}],{liderId:funcionarios[2],integrantesIds:funcionarios.slice(2,4),veiculosIds:[veiculos[1]]});
  if (database.prepare("PRAGMA foreign_key_check").all().length) throw new Error("Semente demo com vínculo inválido.");
  database.prepare("UPDATE demo_ambiente SET valor='CONCLUIDA_V1' WHERE chave='semente'").run();
}
