import { database } from "../database/database.js";
import { obterConfiguracaoKhronos, salvarConfiguracaoKhronos } from "../database/sincronizacao-khronos.repository.js";
import { dataCalendarioValida } from "./periodo-analise-rastreador.service.js";

type Unidade={idUnidadeRastreada:number;veiculoId:number|null;ativo:number|boolean};
type Dependencias={atualizarUnidades:()=>Promise<unknown>;listarUnidades:()=>Unidade[];
  importar:(unidade:number,data:string)=>Promise<{quantidadePaginas:number;quantidadeEventos:number;quantidadeInserida:number;quantidadeAtualizada:number;quantidadeIgnorada:number}>};
let emAndamento:Promise<Awaited<ReturnType<typeof coletar>>>|null=null;
const somarDia=(data:string,n:number)=>new Date(Date.parse(data+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);

export function coberturaKhronos() {
  const totais=database.prepare(`SELECT COUNT(*) AS esperadas,SUM(status='SUCESSO') AS completas,SUM(status<>'SUCESSO') AS faltantes FROM cobertura_khronos`).get();
  const faltantes=database.prepare(`SELECT unidade_id AS unidadeId,data,status,tentativas,erro,proxima_tentativa AS proximaTentativa
    FROM cobertura_khronos WHERE status<>'SUCESSO' ORDER BY data,unidade_id LIMIT 200`).all();
  const cursor=obterConfiguracaoKhronos('khronos_ultimo_dia_enfileirado'),alvo=obterConfiguracaoKhronos('khronos_data_alvo');
  const diasARecuperar=cursor&&alvo?Math.max(0,(Date.parse(alvo)-Date.parse(cursor))/86400000-1):0;
  return {inicio:obterConfiguracaoKhronos('khronos_cobertura_inicio'),...totais,diasARecuperar,faltantes,
    ultimaTentativa:obterConfiguracaoKhronos('sincronizacao_khronos_ultima_tentativa'),
    ultimoSucesso:obterConfiguracaoKhronos('sincronizacao_khronos_ultimo_sucesso'),
    erroColeta:obterConfiguracaoKhronos('sincronizacao_khronos_erro')};
}

async function coletar(data:string,deps:Dependencias,agora:number) {
  if(!dataCalendarioValida(data))throw new Error('Data de coleta inválida.');
  await deps.atualizarUnidades();
  const unidades=deps.listarUnidades().filter(u=>u.ativo && u.veiculoId!==null);
  if(!unidades.length)throw new Error('Não há unidades vinculadas para coletar. Confira a integração.');
  const cursor=obterConfiguracaoKhronos('khronos_ultimo_dia_enfileirado');
  let inicio=cursor?somarDia(cursor,1):data;
  if(inicio>data)inicio=data;
  const fim=somarDia(inicio,6)<data?somarDia(inicio,6):data;
  database.exec('BEGIN IMMEDIATE');
  try{
    const inserir=database.prepare("INSERT OR IGNORE INTO cobertura_khronos(unidade_id,data) VALUES (?,?)");
    for(const u of unidades){for(let d=inicio;d<=fim;d=somarDia(d,1))inserir.run(u.idUnidadeRastreada,d);inserir.run(u.idUnidadeRastreada,data);}
    const fimContinuo=somarDia(fim,1)===data?data:fim;
    if(!cursor||fimContinuo>cursor)salvarConfiguracaoKhronos('khronos_ultimo_dia_enfileirado',fimContinuo);
    salvarConfiguracaoKhronos('khronos_data_alvo',data);
    if(!obterConfiguracaoKhronos('khronos_cobertura_inicio'))salvarConfiguracaoKhronos('khronos_cobertura_inicio',inicio);
    database.exec('COMMIT');
  }catch(e){database.exec('ROLLBACK');throw e;}
  const ids=new Set(unidades.map(u=>u.idUnidadeRastreada));
  const pendentes=database.prepare(`SELECT unidade_id AS unidadeId,data,tentativas FROM cobertura_khronos
    WHERE status<>'SUCESSO' AND proxima_tentativa<=? ORDER BY data,unidade_id LIMIT 20`).all(agora);
  const resultado={data,quantidadeUnidades:unidades.length,quantidadeSucessos:0,quantidadeErros:0,quantidadePaginas:0,
    quantidadeEventos:0,quantidadeInserida:0,quantidadeAtualizada:0,quantidadeIgnorada:0,quantidadePendentes:0,
    resultados:[] as Array<{unidadeId:number;data:string;status:string;erro?:string}>};
  for(const item of pendentes){
    const unidade=Number(item.unidadeId),dia=String(item.data);
    if(!ids.has(unidade))continue; // Lacuna continua visível; não inventa cobertura de unidade desativada.
    database.prepare("UPDATE cobertura_khronos SET tentativas=tentativas+1,ultima_tentativa=? WHERE unidade_id=? AND data=?").run(agora,unidade,dia);
    try{
      const r=await deps.importar(unidade,dia);
      database.prepare("UPDATE cobertura_khronos SET status='SUCESSO',erro=NULL,ultimo_sucesso=?,proxima_tentativa=0 WHERE unidade_id=? AND data=?").run(agora,unidade,dia);
      resultado.quantidadeSucessos++;for(const campo of ['quantidadePaginas','quantidadeEventos','quantidadeInserida','quantidadeAtualizada','quantidadeIgnorada'] as const)resultado[campo]+=r[campo];
      resultado.resultados.push({unidadeId:unidade,data:dia,status:'SUCESSO'});
    }catch{
      const erro='Falha na coleta da unidade/data. Confira a conexão e tente recuperar a lacuna.';
      const atraso=[5*60000,15*60000,24*3600000][Math.min(Number(item.tentativas),2)];
      database.prepare("UPDATE cobertura_khronos SET status='ERRO',erro=?,proxima_tentativa=? WHERE unidade_id=? AND data=?").run(erro,agora+atraso,unidade,dia);
      resultado.quantidadeErros++;resultado.resultados.push({unidadeId:unidade,data:dia,status:'ERRO',erro});
    }
  }
  const naoEnfileirados=Math.max(0,(Date.parse(data)-Date.parse(fim))/86400000-1)*unidades.length;
  resultado.quantidadePendentes=Number(database.prepare("SELECT COUNT(*) n FROM cobertura_khronos WHERE status<>'SUCESSO'").get()!.n)+naoEnfileirados;
  return resultado;
}

export function coletarKhronosComCobertura(data:string,deps:Dependencias,agora=Date.now()) {
  if(emAndamento)return emAndamento;
  emAndamento=coletar(data,deps,agora).finally(()=>{emAndamento=null;});
  return emAndamento;
}
