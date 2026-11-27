import {
  obterConfiguracaoKhronos,
  salvarConfiguracaoKhronos,
} from "../database/sincronizacao-khronos.repository.js";

import { listarFormacoesAtivasNaData } from "../database/formacao.repository.js";
import { analisarESalvarJornadaRastreador } from "./analise-jornada-rastreador.service.js";
import { planejarAnalisePeriodo } from "./periodo-analise-rastreador.service.js";
import { sincronizarHistoricosD1Khronos } from "./khronos.service.js";

interface ResultadoJornadasAutomaticas {
  data: string;
  quantidadeFormacoes: number;
  criadas: number;
  atualizadas: number;
  preservadasConferidas: number;
  pendentesRevisao: number;
  erros: number;
  detalhesErros: {
    formacaoId: number;
    equipeNome: string;
    mensagem: string;
  }[];
}

let sincronizacaoEmAndamento =
  false;

let agendadorIniciado =
  false;
let coletaPendente: ReturnType<typeof sincronizarHistoricosD1Khronos>|null=null;

function obterDataHoraBrasil(): {
  data: string;
  horario: string;
} {
  const partes =
    new Intl.DateTimeFormat(
      "pt-BR",
      {
        timeZone:
          "America/Sao_Paulo",

        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }
    ).formatToParts(
      new Date()
    );

  const obterParte = (
    tipo: Intl.DateTimeFormatPartTypes
  ): string =>
    partes.find(
      (parte) =>
        parte.type === tipo
    )?.value ?? "";

  const ano =
    obterParte("year");

  const mes =
    obterParte("month");

  const dia =
    obterParte("day");

  const hora =
    obterParte("hour");

  const minuto =
    obterParte("minute");

  return {
    data:
      `${ano}-${mes}-${dia}`,

    horario:
      `${hora}:${minuto}`,
  };
}

function horarioValido(
  horario: string
): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(
    horario
  );
}

function mensagemDoErro(
  error: unknown
): string {
  return error instanceof Error
    ? error.message
    : String(error);
}

function erroIndicaRevisao(
  error: unknown
): boolean {
  const mensagem =
    mensagemDoErro(error);

  return (
    mensagem.includes(
      "análise está incompleta"
    ) ||
    mensagem.includes(
      "nenhum evento do Khronos"
    )
  );
}

/*
 * Compatibilidade com o processamento solicitado manualmente pela API.
 * Não é executado pelo agendador de coleta.
 */
export function processarJornadasAutomaticasKhronos(
  data: string
): ResultadoJornadasAutomaticas {
  const diaSemana = new Date(`${data}T12:00:00Z`).getUTCDay();
  // Movimentação em fins de semana não comprova trabalho da equipe.
  // A análise e o registro solicitados manualmente continuam disponíveis.
  const formacoesAtivas = listarFormacoesAtivasNaData(data);
  const formacoes = diaSemana === 0 || diaSemana === 6 ? [] :
    formacoesAtivas.filter((formacao) =>
      ["LIBERADA", "APROVADA"].includes(formacao.statusAprovacao) &&
      planejarAnalisePeriodo(formacao, data, data, obterDataHoraBrasil().data)[0].motivo === null);

  const resultado:
    ResultadoJornadasAutomaticas = {
      data,

      quantidadeFormacoes:
        formacoes.length,

      criadas: 0,
      atualizadas: 0,

      preservadasConferidas:
        0,

      pendentesRevisao: 0,
      erros: 0,
      detalhesErros: [],
    };

  for (
    const formacao of
    formacoes
  ) {
    try {
      const processamento =
        analisarESalvarJornadaRastreador(
          formacao.id,
          data
        );

      const acao =
        processamento
          .salvamento
          .acao;

      if (acao === "CRIADA") {
        resultado.criadas += 1;
      } else if (
        acao === "ATUALIZADA"
      ) {
        resultado.atualizadas +=
          1;
      } else if (
        acao ===
        "PRESERVADA_CONFERIDA"
      ) {
        resultado
          .preservadasConferidas +=
          1;
      }
    } catch (error) {
      if (
        erroIndicaRevisao(
          error
        )
      ) {
        resultado
          .pendentesRevisao +=
          1;

        continue;
      }

      resultado.erros += 1;

      resultado
        .detalhesErros
        .push({
          formacaoId:
            formacao.id,

          equipeNome:
            formacao.equipeNome,

          mensagem:
            mensagemDoErro(
              error
            ),
        });
    }
  }

  return resultado;
}

export async function executarSincronizacaoAutomaticaKhronosSeNecessaria():
  Promise<boolean> {
  if (
    sincronizacaoEmAndamento
  ) {
    return false;
  }

  const ativa =
    obterConfiguracaoKhronos(
      "sincronizacao_khronos_automatica_ativa"
    ) === "1";

  if (!ativa) {
    return false;
  }

  const horarioConfigurado =
    obterConfiguracaoKhronos(
      "sincronizacao_khronos_horario"
    ) ?? "06:15";

  if (
    !horarioValido(
      horarioConfigurado
    )
  ) {
    console.error(
      "O horário da sincronização automática do Khronos é inválido."
    );

    return false;
  }

  const ultimaTentativa =
    obterConfiguracaoKhronos(
      "sincronizacao_khronos_ultima_tentativa"
    ) ?? "";

  const agora =
    obterDataHoraBrasil();

  /*
   * Ainda não chegou ao horário configurado.
   */
  if (
    agora.horario <
    horarioConfigurado
  ) {
    return false;
  }

  /*
   * Sucesso completo dispensa repetição; falhas obedecem ao atraso persistido.
   */
  if (
    obterConfiguracaoKhronos("sincronizacao_khronos_ultimo_sucesso") === agora.data ||
    Number(obterConfiguracaoKhronos("sincronizacao_khronos_proxima_tentativa") || 0)>Date.now()
  ) {
    return false;
  }

  const tentativasDia=ultimaTentativa===agora.data?Number(obterConfiguracaoKhronos('sincronizacao_khronos_tentativas_dia')||0):0;
  if(tentativasDia>=3)return false;
  salvarConfiguracaoKhronos('sincronizacao_khronos_tentativas_dia',String(tentativasDia+1));
  sincronizacaoEmAndamento =
    true;

  /*
   * Registramos a tentativa antes da
   * consulta para registrar tentativas, separadamente do sucesso.
   */
  salvarConfiguracaoKhronos(
    "sincronizacao_khronos_ultima_tentativa",
    agora.data
  );

  try {
    console.log(
      `Sincronização automática D-1 do Khronos iniciada em ${agora.data} às ${agora.horario}.`
    );

    const sincronizacao =
      await (coletaPendente=sincronizarHistoricosD1Khronos(
        "AUTOMATICA"
      ));

    console.log(
      `Sincronização automática do Khronos concluída. Veículos: ${sincronizacao.quantidadeUnidades}. Eventos: ${sincronizacao.quantidadeEventos}. Erros: ${sincronizacao.quantidadeErros}.`
    );

    if(sincronizacao.quantidadeErros>0 || (sincronizacao.quantidadePendentes??0)>0){
      salvarConfiguracaoKhronos('sincronizacao_khronos_erro','Coleta incompleta. Confira as unidades e datas faltantes.');
      salvarConfiguracaoKhronos('sincronizacao_khronos_proxima_tentativa',String(Date.now()+5*60000));
      return false;
    }
    salvarConfiguracaoKhronos('sincronizacao_khronos_ultimo_sucesso',agora.data);
    salvarConfiguracaoKhronos('sincronizacao_khronos_erro','');
    // A coleta mantém os eventos disponíveis sem criar jornadas ou bloquear
    // pessoas/veículos. A análise é solicitada no fechamento do período.
    return true;
  } catch (error) {
    salvarConfiguracaoKhronos('sincronizacao_khronos_erro','A coleta falhou. Confira a conexão; haverá nova tentativa.');
    salvarConfiguracaoKhronos('sincronizacao_khronos_proxima_tentativa',String(Date.now()+15*60000));
    console.error(
      "Erro na sincronização automática do Khronos:",
      mensagemDoErro(
        error
      )
    );

    return false;
  } finally {
    coletaPendente=null;
    sincronizacaoEmAndamento =
      false;
  }
}

export function iniciarAgendadorSincronizacaoKhronos():
  void {
  if (agendadorIniciado) {
    return;
  }

  agendadorIniciado =
    true;

  console.log(
    "Agendador de coleta de eventos do Khronos iniciado (sem análise automática)."
  );

  /*
   * Verifica assim que o servidor inicia.
   * Se o computador iniciou depois das
   * 06:15, a sincronização será executada.
   */
  void executarSincronizacaoAutomaticaKhronosSeNecessaria();

  /*
   * Depois verifica a cada 30 segundos.
   */
  temporizadorKhronos=setInterval(
    () => {
      void executarSincronizacaoAutomaticaKhronosSeNecessaria();
    },
    30 * 1000
  );
  temporizadorKhronos.unref();
}

let temporizadorKhronos:ReturnType<typeof setInterval>|undefined;
export async function pararAgendadorSincronizacaoKhronos(){if(temporizadorKhronos)clearInterval(temporizadorKhronos);temporizadorKhronos=undefined;agendadorIniciado=false;await coletaPendente?.catch(()=>{});}
