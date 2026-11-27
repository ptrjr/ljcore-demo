import {
  listarEnviosPendentesPorChaveBase,
  marcarRemessaComoEnviada,
  type EnvioNotificacaoPontoDetalhado,
} from "../database/pendencia-ponto.repository.js";

export type ModoTransporteNotificacao =
  | "SIMULACAO"
  | "REAL";

export interface ResultadoTransporteNotificacao {
  sucesso: boolean;
  identificadorExterno?: string | null;
  erro?: string | null;
}

export interface TransportadorNotificacaoPonto {
  modo: ModoTransporteNotificacao;

  enviar(
    envio: EnvioNotificacaoPontoDetalhado
  ): Promise<ResultadoTransporteNotificacao>;
}

export interface ItemSimulacaoNotificacao {
  envioId: number;
  funcionarioNome: string;
  dataPendencia: string;
  destino: string | null;
  sucesso: boolean;
  erro: string | null;
}

export interface ResultadoSimulacaoRemessa {
  chaveExecucao: string;
  modo: "SIMULACAO";
  quantidadeEncontrada: number;
  quantidadeSimulada: number;
  quantidadeErros: number;
  registrosMantidosPendentes: number;
  itens: ItemSimulacaoNotificacao[];
}

class TransportadorSimulado
  implements TransportadorNotificacaoPonto {
  readonly modo = "SIMULACAO" as const;

  async enviar(
    envio: EnvioNotificacaoPontoDetalhado
  ): Promise<ResultadoTransporteNotificacao> {
    if (!envio.mensagem.trim()) {
      return {
        sucesso: false,
        erro:
          "A mensagem está vazia.",
      };
    }

    return {
      sucesso: true,
      identificadorExterno:
        `SIMULADO-${envio.id}`,
      erro: null,
    };
  }
}

export async function simularRemessaNotificacoesPonto(
  chaveExecucao: string
): Promise<ResultadoSimulacaoRemessa> {
  const chaveTratada =
    chaveExecucao.trim();

  if (!chaveTratada) {
    throw new Error(
      "A chave da remessa é obrigatória."
    );
  }

  const envios =
    listarEnviosPendentesPorChaveBase(
      chaveTratada
    );

  if (envios.length === 0) {
    throw new Error(
      "Nenhuma mensagem pendente foi encontrada para esta remessa."
    );
  }

  const transportador =
    new TransportadorSimulado();

  const itens:
    ItemSimulacaoNotificacao[] = [];

  let quantidadeSimulada = 0;
  let quantidadeErros = 0;

  for (const envio of envios) {
    try {
      const resultado =
        await transportador.enviar(
          envio
        );

      if (resultado.sucesso) {
        quantidadeSimulada += 1;

        itens.push({
          envioId: envio.id,
          funcionarioNome:
            envio.funcionarioNome,
          dataPendencia:
            envio.dataPendencia,
          destino: envio.destino,
          sucesso: true,
          erro: null,
        });

        continue;
      }

      quantidadeErros += 1;

      itens.push({
        envioId: envio.id,
        funcionarioNome:
          envio.funcionarioNome,
        dataPendencia:
          envio.dataPendencia,
        destino: envio.destino,
        sucesso: false,
        erro:
          resultado.erro ??
          "Erro não informado.",
      });
    } catch (error) {
      quantidadeErros += 1;

      itens.push({
        envioId: envio.id,
        funcionarioNome:
          envio.funcionarioNome,
        dataPendencia:
          envio.dataPendencia,
        destino: envio.destino,
        sucesso: false,
        erro:
          error instanceof Error
            ? error.message
            : "Erro desconhecido na simulação.",
      });
    }
  }

  return {
    chaveExecucao:
      chaveTratada,
    modo:
      transportador.modo,
    quantidadeEncontrada:
      envios.length,
    quantidadeSimulada,
    quantidadeErros,
    registrosMantidosPendentes:
      envios.length,
    itens,
  };
}

export interface ResultadoConfirmacaoEnvioManual {
  chaveExecucao: string;
  quantidadeMarcadaComoEnviada: number;
}

export function confirmarEnvioManualRemessa(
  chaveExecucao: string
): ResultadoConfirmacaoEnvioManual {
  const chaveTratada =
    chaveExecucao.trim();

  if (!chaveTratada) {
    throw new Error(
      "A chave da remessa é obrigatória."
    );
  }

  const quantidadeMarcadaComoEnviada =
    marcarRemessaComoEnviada(
      chaveTratada
    );

  return {
    chaveExecucao:
      chaveTratada,
    quantidadeMarcadaComoEnviada,
  };
}