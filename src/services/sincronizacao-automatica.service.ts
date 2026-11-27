import { database } from "../database/database.js";

import {
  sincronizarFuncionariosAtivosSecullum,
} from "./secullum.service.js";

interface ConfiguracaoAutomatica {
  ativa: boolean;
  horario: string;
  ultimaTentativa: string | null;
}

let sincronizacaoEmAndamento =
  false;

function obterValorConfiguracao(
  chave: string
): string | null {
  const configuracao = database
    .prepare(`
      SELECT valor
      FROM configuracoes
      WHERE chave = ?
    `)
    .get(chave) as {
      valor: string;
    } | undefined;

  return configuracao?.valor ?? null;
}

function salvarValorConfiguracao(
  chave: string,
  valor: string
): void {
  database
    .prepare(`
      INSERT INTO configuracoes (
        chave,
        valor
      )
      VALUES (?, ?)

      ON CONFLICT(chave)
      DO UPDATE SET
        valor = excluded.valor,
        atualizado_em =
          CURRENT_TIMESTAMP
    `)
    .run(
      chave,
      valor
    );
}

function obterDataLocal(
  data: Date
): string {
  const ano =
    data.getFullYear();

  const mes =
    String(
      data.getMonth() + 1
    ).padStart(2, "0");

  const dia =
    String(
      data.getDate()
    ).padStart(2, "0");

  return `${ano}-${mes}-${dia}`;
}

function obterHorarioLocal(
  data: Date
): string {
  const horas =
    String(
      data.getHours()
    ).padStart(2, "0");

  const minutos =
    String(
      data.getMinutes()
    ).padStart(2, "0");

  return `${horas}:${minutos}`;
}

export function obterConfiguracaoSincronizacaoAutomatica():
  ConfiguracaoAutomatica {
  return {
    ativa:
      obterValorConfiguracao(
        "sincronizacao_secullum_automatica_ativa"
      ) === "1",

    horario:
      obterValorConfiguracao(
        "sincronizacao_secullum_horario"
      ) ?? "06:00",

    ultimaTentativa:
      obterValorConfiguracao(
        "sincronizacao_secullum_ultima_tentativa"
      ) || null,
  };
}

export function atualizarConfiguracaoSincronizacaoAutomatica(
  ativa: boolean,
  horario: string
): ConfiguracaoAutomatica {
  if (
    !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(
      horario
    )
  ) {
    throw new Error(
      "Horário inválido. Utilize o formato HH:mm."
    );
  }

  salvarValorConfiguracao(
    "sincronizacao_secullum_automatica_ativa",
    ativa ? "1" : "0"
  );

  salvarValorConfiguracao(
    "sincronizacao_secullum_horario",
    horario
  );

  return obterConfiguracaoSincronizacaoAutomatica();
}

async function verificarSincronizacaoAutomatica():
  Promise<void> {
  if (sincronizacaoEmAndamento) {
    return;
  }

  const configuracao =
    obterConfiguracaoSincronizacaoAutomatica();

  if (!configuracao.ativa) {
    return;
  }

  const agora =
    new Date();

  const dataAtual =
    obterDataLocal(agora);

  const horarioAtual =
    obterHorarioLocal(agora);

  if (
    horarioAtual <
    configuracao.horario
  ) {
    return;
  }

  if (
    configuracao.ultimaTentativa ===
    dataAtual
  ) {
    return;
  }

  /*
   * Registra a tentativa antes da chamada
   * para evitar repetições a cada minuto
   * caso o Secullum esteja indisponível.
   */
  salvarValorConfiguracao(
    "sincronizacao_secullum_ultima_tentativa",
    dataAtual
  );

  sincronizacaoEmAndamento =
    true;

  try {
  const resultado = await sincronizarFuncionariosAtivosSecullum(
    agora.getFullYear(),
    agora.getMonth() + 1,
    "AUTOMATICA"
  );

    console.log(
      `Sincronização automática Secullum: ${resultado.status}; sincronizados ${resultado.quantidadeSincronizados}; ignorados por desligamento anterior à competência ${resultado.quantidadeIgnoradosDesligamento}; erros técnicos ${resultado.quantidadeErros}; revisões ${resultado.quantidadePendencias}.`
    );
  } catch (error) {
    console.error(
      "Erro na sincronização automática do Secullum:",
      error instanceof Error
        ? error.message
        : error
    );
  } finally {
    sincronizacaoEmAndamento =
      false;
  }
}

export function iniciarSincronizacaoAutomaticaSecullum():
  void {
  console.log(
    "Agendador de sincronização do Secullum iniciado."
  );

  /*
   * Primeira conferência poucos segundos
   * após a inicialização.
   */
  setTimeout(() => {
    void verificarSincronizacaoAutomatica();
  }, 5000);

  /*
   * Depois, confere uma vez por minuto.
   */
  setInterval(() => {
    void verificarSincronizacaoAutomatica();
  }, 60000);
}
