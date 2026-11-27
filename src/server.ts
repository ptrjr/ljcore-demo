import { coberturaKhronos } from "./services/coleta-khronos.service.js";
import { estadoBackup, criarBackupDoBanco } from "./services/backup.service.js";
import { CamposJornadaError } from "./services/validacao-jornada.service.js";
import { RevisaoFormacaoError } from "./database/formacao.repository.js";
import { diagnosticarFechamentosCorte } from "./services/diagnostico-fechamentos.service.js";
import { periodoCompetencia } from "./services/periodo-competencia.service.js";
import { recontratarFuncionario } from "./database/funcionario.repository.js";
import { listarContratos } from "./services/contrato-funcionario.service.js";
import { listarObrasNaoConcluidas } from "./database/obra-nao-concluida.repository.js";
import { previaExclusaoOperacional, excluirOperacional } from "./database/exclusao-operacional.repository.js";
import { registrarResultadosEtapas, concluirOuRetificarFormacao } from "./database/formacao.repository.js";
import { gerarRelatorioOperacional } from "./services/relatorio-operacional.service.js";
import { registrarDecisaoEvidencia, estadoEvidenciaContrato } from "./services/evidencia-contrato.service.js";
import { modoDemo } from "./ambiente.js";
import express from "express";
import multer from "multer";
import { readSheet } from "read-excel-file/node";
import { inicializarBanco, database } from "./database/database.js";
import { cadastrarObraPlanejada, atualizarObraPlanejada, buscarObraPlanejada,
  listarObrasPlanejadas, listarHistoricoObraPlanejada, VinculosObraPlanejadaError } from "./database/obra-planejada.repository.js";
import { cadastrarTerceirizado, listarTerceirizados } from "./database/terceirizado.repository.js";
import {
    salvarImportacao,
    type MarcacaoImportada,
} from "./database/importacao.repository.js";
import {
  listarCartoesDoFuncionario,
  listarFuncionarios,
} from "./database/consulta.repository.js";
import { calcularCompetenciaMensal } from "./services/competencia.service.js";
import { formacaoNoPeriodo } from "./services/periodo-formacao.service.js";
import { planejarAnalisePeriodo } from "./services/periodo-analise-rastreador.service.js";
import {
  atualizarJornadaDiaria,
  calcularCalendarioMensal,
  excluirExcecaoCalendario,
  listarExcecoesCalendario,
  obterJornadaDiaria,
  salvarExcecaoCalendario,
} from "./services/calendario.service.js";
import {
  alterarStatusVeiculo,
  cadastrarVeiculo,
  listarVeiculos,
} from "./database/veiculo.repository.js";
import {
  alterarStatusEquipe,
  cadastrarEquipe,
  listarEquipes,
} from "./database/equipe.repository.js";
import {
  listarJornadasRastreador,
  salvarJornadaRastreador,
  confirmarJornadaRastreador,
} from "./database/rastreador.repository.js";
import {
  excluirAjusteRastreador,
  listarAjustesDaJornada,
  salvarAjusteRastreador,
} from "./database/ajuste-rastreador.repository.js";
import {
  ConflitoFormacaoError,
  alterarPrevisaoTermino,
  alterarSituacaoFormacao,
  alterarConclusaoObra,
  alterarVeiculoFormacao,
  aprovarFormacao,
  atualizarFormacao,
  buscarFormacaoPorId,
  cadastrarFormacao,
  encerrarFormacao,
  PendenciasEncerramentoError,
  prorrogarFormacao,
  enviarFormacaoParaAprovacao,
  excluirFormacao,
  listarFormacoes,
  listarHistoricoFormacao,
  rejeitarFormacao,
  type SituacaoExecucaoFormacao,
} from "./database/formacao.repository.js";
import {
  atualizarUsoRastreador,
  excluirFuncionarioPermanentemente,
  obterUsoRastreador,
  reativarFuncionario,
  registrarDesligamento,
} from "./database/funcionario.repository.js";
import {
  fecharCompetenciaMensal,
  listarFechamentosFuncionario,
  obterDadosFechamento,
} from "./services/fechamento.service.js";
import { iniciarBackupAutomatico } from "./services/backup.service.js";
import {
  sincronizarCadastrosAtivosSecullum,
  sincronizarCompetenciaSecullum,
  sincronizarFuncionariosAtivosSecullum,
  mensagemSeguraSecullum,
  testarConexaoSecullum,
  testarConsultaFuncionariosSecullum,
} from "./services/secullum.service.js";
import {
  listarItensSincronizacaoSecullum,
  listarSincronizacoesSecullum,
} from "./database/sincronizacao-secullum.repository.js";
import {
  atualizarConfiguracaoSincronizacaoAutomatica,
  iniciarSincronizacaoAutomaticaSecullum,
  obterConfiguracaoSincronizacaoAutomatica,
} from "./services/sincronizacao-automatica.service.js";
import {
  gerarRelatorioMensal,
} from "./services/relatorio-mensal.service.js";
import {
  gerarRelatorioFaltasMensal,
} from "./services/relatorio-faltas.service.js";
import {
  gerarExcelRelatorioMensal,
} from "./services/relatorio-excel.service.js";
import {
  gerarBancoHorasConsolidado,
} from "./services/banco-horas.service.js";
import {
  importarEventosKhronos,
  listarEventosKhronos,
  listarUnidadesKhronos,
  type EventoKhronosRecebido,
} from "./database/khronos.repository.js";
import {
  consultarPaginaHistoricoKhronos,
  diagnosticarSessaoKhronos,
  sincronizarHistoricoKhronos,
  sincronizarHistoricosD1Khronos,
  sincronizarUnidadesKhronos,
  testarConexaoKhronos,
} from "./services/khronos.service.js";
import {
  listarSincronizacoesKhronos,
  obterConfiguracaoKhronos,
  salvarConfiguracaoKhronos,
} from "./database/sincronizacao-khronos.repository.js";
import {
  iniciarAgendadorSincronizacaoKhronos,
  processarJornadasAutomaticasKhronos,
} from "./services/sincronizacao-khronos-automatica.service.js";
import {
  analisarJornadaRastreador,
  analisarESalvarJornadaRastreador,
} from "./services/analise-jornada-rastreador.service.js";
import {
  ignorarPendenciaPonto,
  listarEnviosNotificacaoPonto,
  listarPendenciasPontoControle,
  reabrirPendenciaPonto,
  sincronizarPendenciasPonto,
} from "./database/pendencia-ponto.repository.js";
import {
  prepararRemessaNotificacoesPonto,
} from "./services/notificacao-ponto.service.js";
import {
  iniciarAgendadorNotificacoesPonto,
} from "./services/notificacao-ponto-agendador.service.js";
import {
  confirmarEnvioManualRemessa,
  simularRemessaNotificacoesPonto,
} from "./services/notificacao-ponto-envio.service.js";

const app = express();
const port = 3000;

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 10 * 1024 * 1024,
    },
});

function formatarValor(valor: unknown): string | null {
    if (valor === null || valor === undefined || valor === "") {
        return null;
    }

    if (valor instanceof Date) {
        const horas = String(valor.getUTCHours()).padStart(2, "0");
        const minutos = String(valor.getUTCMinutes()).padStart(2, "0");

        if (valor.getUTCFullYear() <= 1901) {
            return `${horas}:${minutos}`;
        }

        const dia = String(valor.getUTCDate()).padStart(2, "0");
        const mes = String(valor.getUTCMonth() + 1).padStart(2, "0");
        const ano = valor.getUTCFullYear();

        return `${dia}/${mes}/${ano}`;
    }

    if (typeof valor === "number" && valor >= 0 && valor < 1) {
        const totalMinutos = Math.round(valor * 24 * 60);
        const horas = String(Math.floor(totalMinutos / 60)).padStart(2, "0");
        const minutos = String(totalMinutos % 60).padStart(2, "0");

        return `${horas}:${minutos}`;
    }

    return String(valor).trim();
}

function dataIsoValida(
  data: string
): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(
    data
  );
}

function obterDataBrasil(): string {
  const partes =
    new Intl.DateTimeFormat(
      "en-CA",
      {
        timeZone:
          "America/Sao_Paulo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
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

  return (
    `${obterParte("year")}-` +
    `${obterParte("month")}-` +
    `${obterParte("day")}`
  );
}

function subtrairUmDiaIso(
  data: string
): string {
  const [ano, mes, dia] =
    data.split("-").map(Number);

  const dataAnterior =
    new Date(
      Date.UTC(
        ano,
        mes - 1,
        dia - 1
      )
    );

  return dataAnterior
    .toISOString()
    .slice(0, 10);
}

app.use(
  express.json({
    limit: "10mb",
  })
);
if (modoDemo) {
  app.use((request, response, next) => {
    response.setHeader("Content-Security-Policy", "connect-src 'self'; form-action 'self'; frame-src 'none'");
    if (request.path.startsWith("/api/") && /integrac|khronos|secullum|sincron|notific|backup/i.test(request.path)) {
      response.status(403).json({ erro: "Integrações, notificações e backups desativados no ambiente demonstrativo." });
      return;
    }
    next();
  });
}
app.get("/api/ambiente", (_request, response) => response.json({ demo: modoDemo,
  ...(modoDemo ? { periodo: database.prepare("SELECT valor FROM demo_ambiente WHERE chave='periodo'").get()?.valor } : {}) }));
app.use(express.static("public"));


app.get("/api/health", (_request, response) => {
    response.json({
        status: "ok",
        sistema: "Controle de Ponto",
    });
});

app.get(
  "/api/integracoes/khronos/teste",
  async (_request, response) => {
    try {
      const resultado =
        await testarConexaoKhronos();

      response.json({
        mensagem:
          "Conexão com o Khronos realizada com sucesso.",

        ...resultado,
      });
    } catch (error) {
      console.error(
        "Erro ao testar conexão com o Khronos:",
        error instanceof Error
          ? error.message
          : error
      );

      response.status(500).json({
        conectado: false,

        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível conectar ao Khronos.",
      });
    }
  }
);

app.post(
  "/api/integracoes/khronos/eventos/importar",
  (request, response) => {
    try {
      /*
       * Aceita tanto a resposta completa:
       *
       * {
       *   "IsValid": true,
       *   "Data": [...]
       * }
       *
       * quanto somente o array de eventos.
       */
      const corpo =
        request.body as {
          Data?: unknown;
        } | EventoKhronosRecebido[];

      const eventos =
        Array.isArray(corpo)
          ? corpo
          : corpo.Data;

      if (!Array.isArray(eventos)) {
        response.status(400).json({
          erro:
            "O arquivo não contém uma lista de eventos válida.",
        });
        return;
      }

      const resultado =
        importarEventosKhronos(
          eventos as EventoKhronosRecebido[]
        );

      response.json({
        mensagem:
          "Eventos do Khronos importados com sucesso.",

        resultado,
      });
    } catch (error) {
      console.error(
        "Erro ao importar eventos do Khronos:",
        error instanceof Error
          ? error.message
          : error
      );

      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível importar os eventos do Khronos.",
      });
    }
  }
);

app.get(
  "/api/integracoes/khronos/eventos/:placa/:data",
  (request, response) => {
    try {
      const eventos =
        listarEventosKhronos(
          request.params.placa,
          request.params.data
        );

      response.json({
        placa:
          request.params.placa
            .toUpperCase(),

        data:
          request.params.data,

        quantidade:
          eventos.length,

        eventos,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível consultar os eventos do Khronos.",
      });
    }
  }
);

app.get(
  "/api/integracoes/khronos/diagnostico-sessao",
  async (_request, response) => {
    try {
      const diagnostico =
        await diagnosticarSessaoKhronos();

      response.json(
        diagnostico
      );
    } catch (error) {
      response.status(500).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível diagnosticar a sessão do Khronos.",
      });
    }
  }
);

app.get(
  "/api/integracoes/khronos/historico/teste/:idUnidade/:data",
  async (request, response) => {
    try {
      const idUnidade =
        Number(
          request.params.idUnidade
        );

      const inicio =
        request.query.inicio
          ? Number(
              request.query.inicio
            )
          : 0;

      const resultado =
        await consultarPaginaHistoricoKhronos(
          idUnidade,
          request.params.data,
          inicio
        );

      /*
       * Não devolvemos todos os eventos
       * nesta rota de diagnóstico para
       * manter a resposta pequena.
       */
      response.json({
        mensagem:
          "Histórico do Khronos consultado com sucesso.",

        idUnidadeRastreada:
          resultado.idUnidadeRastreada,

        data:
          resultado.data,

        inicioPagina:
          resultado.inicioPagina,

        tamanhoPagina:
          resultado.tamanhoPagina,

        quantidade:
          resultado.quantidade,

        primeiraData:
          resultado.primeiraData,

        ultimaData:
          resultado.ultimaData,

        possuiProximaPagina:
          resultado.quantidade ===
          resultado.tamanhoPagina,
      });
    } catch (error) {
      console.error(
        "Erro ao consultar histórico do Khronos:",
        error instanceof Error
          ? error.message
          : error
      );

      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível consultar o histórico do Khronos.",
      });
    }
  }
);

app.post(
  "/api/integracoes/khronos/historico/sincronizar/:idUnidade/:data",
  async (request, response) => {
    try {
      const idUnidade =
        Number(
          request.params.idUnidade
        );

      const resultado =
        await sincronizarHistoricoKhronos(
          idUnidade,
          request.params.data
        );

      response.json({
        mensagem:
          "Histórico completo do Khronos sincronizado com sucesso.",

        resultado,
      });
    } catch (error) {
      console.error(
        "Erro ao sincronizar histórico do Khronos:",
        error instanceof Error
          ? error.message
          : error
      );

      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível sincronizar o histórico do Khronos.",
      });
    }
  }
);

app.post(
  "/api/integracoes/khronos/historicos/sincronizar-d1",
  async (_request, response) => {
    try {
      const resultado =
        await sincronizarHistoricosD1Khronos();

      response.json({
        mensagem:
          resultado.quantidadeErros || resultado.quantidadePendentes ? "Coleta incompleta. Confira as unidades e datas faltantes." : "Históricos do Khronos sincronizados com sucesso.",

        resultado,
      });
    } catch (error) {
      console.error(
        "Erro ao sincronizar históricos D-1 do Khronos:",
        error instanceof Error
          ? error.message
          : error
      );

      response.status(500).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível sincronizar os históricos D-1 do Khronos.",
      });
    }
  }
);

app.post(
  "/api/integracoes/khronos/jornadas/processar/:data",
  (request, response) => {
    try {
      const data =
        request.params.data;

      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(
          data
        )
      ) {
        return response
          .status(400)
          .json({
            erro:
              "A data deve estar no formato AAAA-MM-DD.",
          });
      }

      const resultado =
        processarJornadasAutomaticasKhronos(
          data
        );

      return response.json({
        mensagem:
          "Jornadas do Khronos processadas com sucesso.",

        resultado,
      });
    } catch (error) {
      const mensagem =
        error instanceof Error
          ? error.message
          : "Não foi possível processar as jornadas.";

      return response
        .status(400)
        .json({
          erro: mensagem,
        });
    }
  }
);

app.post(
  "/api/integracoes/khronos/unidades/sincronizar",
  async (_request, response) => {
    try {
      const resultado =
        await sincronizarUnidadesKhronos();

      response.json({
        mensagem:
          "Unidades do Khronos sincronizadas com sucesso.",

        resultado,
      });
    } catch (error) {
      console.error(
        "Erro ao sincronizar unidades do Khronos:",
        error instanceof Error
          ? error.message
          : error
      );

      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível sincronizar as unidades do Khronos.",
      });
    }
  }
);

app.get(
  "/api/integracoes/khronos/sincronizacoes",
  (request, response) => {
    try {
      const limiteInformado =
        request.query.limite
          ? Number(
              request.query.limite
            )
          : 30;

      const sincronizacoes =
        listarSincronizacoesKhronos(
          limiteInformado
        );

      response.json({
        quantidade:
          sincronizacoes.length,

        sincronizacoes,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível listar as sincronizações do Khronos.",
      });
    }
  }
);

app.get(
  "/api/rastreador/analise/:formacaoId/:data",
  (request, response) => {
    try {
      const formacaoId =
        Number(
          request.params.formacaoId
        );

      const resultado =
        analisarJornadaRastreador(
          formacaoId,
          request.params.data
        );

      response.json({
        mensagem:
          "Jornada do rastreador analisada com sucesso.",

        resultado,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível analisar a jornada do rastreador.",
      });
    }
  }
);

app.post(
  "/api/rastreador/analise/:formacaoId/:data/salvar",
  (request, response) => {
    try {
      const formacaoId = Number(
        request.params.formacaoId
      );

      const data =
        request.params.data;

      if (
        !Number.isInteger(formacaoId) ||
        formacaoId <= 0
      ) {
        return response
          .status(400)
          .json({
            erro:
              "Formação inválida.",
          });
      }

      const resultado =
        analisarESalvarJornadaRastreador(
          formacaoId,
          data
        );

      return response.json({
        mensagem:
          resultado.salvamento.acao ===
          "PRESERVADA_CONFERIDA"
            ? "A jornada já estava conferida e foi preservada."
            : "Sugestão automática da jornada salva com sucesso.",

        resultado,
      });
    } catch (error) {
      const mensagem =
        error instanceof Error
          ? error.message
          : "Não foi possível salvar a sugestão da jornada.";

      return response
        .status(400)
        .json({
          erro: mensagem,
        });
    }
  }
);

app.post(
  "/api/rastreador/periodo/:formacaoId/:inicio/:fim/sincronizar-analisar",
  async (request, response) => {
    try {
      const formacaoId = Number(
        request.params.formacaoId
      );

      const inicio = request.params.inicio;
      const fim = request.params.fim;

      if (!Number.isInteger(formacaoId) || formacaoId <= 0) {
        return response.status(400).json({ erro: "Formação inválida." });
      }
      const formacao = buscarFormacaoPorId(formacaoId);
      if (!formacao) {
        return response.status(404).json({ erro: "Formação não encontrada." });
      }
      const datas = planejarAnalisePeriodo(formacao, inicio, fim, obterDataBrasil());
      if (!datas.some((dia) => dia.motivo === null)) {
        return response.status(400).json({
          erro: "Nenhum dia útil encerrado dentro das datas das obras neste período.",
        });
      }

      let unidade = listarUnidadesKhronos().find(
        (item) =>
          Boolean(item.ativo) &&
          item.veiculoId === formacao.veiculoId
      );

      if (!unidade) {
        await sincronizarUnidadesKhronos();

        unidade = listarUnidadesKhronos().find(
          (item) =>
            Boolean(item.ativo) &&
            item.veiculoId === formacao.veiculoId
        );
      }

      if (!unidade) {
        return response.status(400).json({
          erro:
            `O veículo ${formacao.veiculoPlaca} não está vinculado a uma unidade do Khronos.`,
        });
      }

      const resultados: Array<{
        data: string;
        status: "SALVA" | "PRESERVADA" | "ERRO" | "IGNORADA";
        motivo: string | null;
        quantidadeEventos: number;
        erro: string | null;
      }> = [];

      let quantidadeIgnoradas = 0;
      let quantidadeSalvas = 0;
      let quantidadePreservadas = 0;
      let quantidadeErros = 0;
      let quantidadeEventos = 0;

      for (const dia of datas) {
        const { data, motivo } = dia;
        if (motivo) {
          quantidadeIgnoradas += 1;
          resultados.push({ data, status: "IGNORADA", quantidadeEventos: 0, erro: null, motivo });
          continue;
        }
        try {
          const sincronizacao =
            await sincronizarHistoricoKhronos(
              unidade.idUnidadeRastreada,
              data
            );

          quantidadeEventos +=
            sincronizacao.quantidadeEventos;

          const analise =
            analisarESalvarJornadaRastreador(
              formacaoId,
              data
            );

          const preservada =
            analise.salvamento.acao ===
            "PRESERVADA_CONFERIDA";

          if (preservada) {
            quantidadePreservadas += 1;
          } else {
            quantidadeSalvas += 1;
          }

          resultados.push({
            data,
            status:
              preservada
                ? "PRESERVADA"
                : "SALVA",
            quantidadeEventos:
              sincronizacao.quantidadeEventos,
            erro: null,
            motivo: null,
          });
        } catch (error) {
          quantidadeErros += 1;

          resultados.push({
            data,
            status: "ERRO",
            motivo: null,
            quantidadeEventos: 0,
            erro:
              error instanceof Error
                ? error.message
                : "Erro desconhecido.",
          });
        }
      }

      return response.json({
        mensagem:
          "Sincronização e análise do período concluídas.",
        resultado: {
          formacaoId,
          veiculoPlaca:
            formacao.veiculoPlaca,
          inicio,
          fim,
          quantidadeDias: datas.length,
          quantidadeIgnoradas,
          quantidadeSalvas,
          quantidadePreservadas,
          quantidadeErros,
          quantidadeEventos,
          resultados,
        },
      });
    } catch (error) {
      return response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível sincronizar e analisar o período.",
      });
    }
  }
);

app.put(
  "/api/rastreador/jornadas/:id/confirmar",
  (request, response) => {
    try {
      const jornadaId = Number(
        request.params.id
      );

      const jornada =
        confirmarJornadaRastreador(
          jornadaId
        );

      return response.json({
        mensagem:
          "Jornada conferida com sucesso.",

        jornada,
      });
    } catch (error) {
      const mensagem =
        error instanceof Error
          ? error.message
          : "Não foi possível confirmar a jornada.";

      return response
        .status(400)
        .json({
          erro: mensagem,
        });
    }
  }
);

app.get('/api/integracoes/khronos/cobertura',(_request,response)=>response.json(coberturaKhronos()));
app.get('/api/backups/status',(_request,response)=>response.json(estadoBackup()));
app.post('/api/backups',(_request,response)=>{try{criarBackupDoBanco();response.json(estadoBackup());}catch(error){response.status(500).json({erro:error instanceof Error?error.message:'Falha no backup.',...estadoBackup()});}});
app.get(
  "/api/integracoes/khronos/automacao",
  (_request, response) => {
    try {
      const ativa =
        obterConfiguracaoKhronos(
          "sincronizacao_khronos_automatica_ativa"
        ) === "1";

      const horario =
        obterConfiguracaoKhronos(
          "sincronizacao_khronos_horario"
        ) ?? "06:15";

      const ultimaTentativa =
        obterConfiguracaoKhronos(
          "sincronizacao_khronos_ultima_tentativa"
        ) || null;

      response.json({
        ativa,
        horario,
        ultimaTentativa,
        ultimoSucesso:obterConfiguracaoKhronos("sincronizacao_khronos_ultimo_sucesso"),
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível consultar a automação do Khronos.",
      });
    }
  }
);

app.put(
  "/api/integracoes/khronos/automacao",
  (request, response) => {
    try {
      const {
        ativa,
        horario,
      } = request.body as {
        ativa?: unknown;
        horario?: unknown;
      };

      if (
        typeof ativa !==
        "boolean"
      ) {
        response.status(400).json({
          erro:
            "O campo ativa deve ser verdadeiro ou falso.",
        });
        return;
      }

      if (
        typeof horario !==
          "string" ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(
          horario
        )
      ) {
        response.status(400).json({
          erro:
            "O horário deve estar no formato HH:MM.",
        });
        return;
      }

      salvarConfiguracaoKhronos(
        "sincronizacao_khronos_automatica_ativa",
        ativa ? "1" : "0"
      );

      salvarConfiguracaoKhronos(
        "sincronizacao_khronos_horario",
        horario
      );

      response.json({
        mensagem:
          "Configuração da automação do Khronos atualizada com sucesso.",

        ativa,
        horario,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível atualizar a automação do Khronos.",
      });
    }
  }
);

app.put(
  "/api/formacoes/:id/veiculo",
  (request, response) => {
    try {
      const formacao =
        alterarVeiculoFormacao(
          Number(
            request.params.id
          ),
          Number(
            request.body.veiculoId
          )
        );

      response.json({
        mensagem:
          "Veículo da formação atualizado com sucesso.",

        formacao,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível atualizar o veículo da formação.",
      });
    }
  }
);

app.get(
  "/api/integracoes/khronos/unidades",
  (_request, response) => {
    try {
      const unidades =
        listarUnidadesKhronos();

      response.json({
        quantidade:
          unidades.length,

        vinculadas:
          unidades.filter(
            (unidade) =>
              unidade.veiculoId !==
              null
          ).length,

        semVinculo:
          unidades.filter(
            (unidade) =>
              unidade.veiculoId ===
              null
          ).length,

        unidades,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível listar as unidades do Khronos.",
      });
    }
  }
);

app.get(
  "/api/notificacoes-ponto/configuracao",
  (_request, response) => {
    try {
      const ativa =
        obterConfiguracaoKhronos(
          "notificacao_ponto_automatica_ativa"
        ) === "1";

      const diaSemana = Number(
        obterConfiguracaoKhronos(
          "notificacao_ponto_dia_semana"
        ) ?? "5"
      );

      const horario =
        obterConfiguracaoKhronos(
          "notificacao_ponto_horario"
        ) ?? "16:00";

      const remetente =
        obterConfiguracaoKhronos(
          "notificacao_ponto_remetente"
        ) ?? "";

      const destino =
        obterConfiguracaoKhronos(
          "notificacao_ponto_destino"
        ) ?? "";

      const ultimaExecucao =
        obterConfiguracaoKhronos(
          "notificacao_ponto_ultima_execucao"
        ) || null;

      response.json({
        ativa,
        diaSemana,
        horario,
        remetente,
        destino,
        ultimaExecucao,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível consultar a configuração das notificações.",
      });
    }
  }
);

app.put(
  "/api/notificacoes-ponto/configuracao",
  (request, response) => {
    try {
      const {
        ativa,
        diaSemana,
        horario,
        remetente,
        destino,
      } = request.body as {
        ativa?: unknown;
        diaSemana?: unknown;
        horario?: unknown;
        remetente?: unknown;
        destino?: unknown;
      };

      if (typeof ativa !== "boolean") {
        response.status(400).json({
          erro:
            "O campo ativa deve ser verdadeiro ou falso.",
        });

        return;
      }

      if (
        !Number.isInteger(
          diaSemana
        ) ||
        Number(diaSemana) < 0 ||
        Number(diaSemana) > 6
      ) {
        response.status(400).json({
          erro:
            "O dia da semana informado é inválido.",
        });

        return;
      }

      if (
        typeof horario !==
          "string" ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(
          horario
        )
      ) {
        response.status(400).json({
          erro:
            "O horário deve estar no formato HH:MM.",
        });

        return;
      }

      if (
        typeof remetente !==
          "string" ||
        remetente.trim().length > 100
      ) {
        response.status(400).json({
          erro:
            "O remetente informado é inválido.",
        });

        return;
      }

      if (
        typeof destino !==
          "string" ||
        destino.trim().length > 200
      ) {
        response.status(400).json({
          erro:
            "O destino informado é inválido.",
        });

        return;
      }

      salvarConfiguracaoKhronos(
        "notificacao_ponto_automatica_ativa",
        ativa ? "1" : "0"
      );

      salvarConfiguracaoKhronos(
        "notificacao_ponto_dia_semana",
        String(diaSemana)
      );

      salvarConfiguracaoKhronos(
        "notificacao_ponto_horario",
        horario
      );

      salvarConfiguracaoKhronos(
        "notificacao_ponto_remetente",
        remetente.trim()
      );

      salvarConfiguracaoKhronos(
        "notificacao_ponto_destino",
        destino.trim()
      );

      response.json({
        mensagem:
          "Configuração das notificações atualizada com sucesso.",
        ativa,
        diaSemana,
        horario,
        remetente:
          remetente.trim(),
        destino:
          destino.trim(),
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível salvar a configuração das notificações.",
      });
    }
  }
);

app.post(
  "/api/notificacoes-ponto/remessas/preparar",
  (request, response) => {
    try {
      const tipoEnvio =
        request.body?.tipoEnvio ??
        "MANUAL";

      const chaveExecucao =
        request.body?.chaveExecucao;

      if (
        tipoEnvio !== "MANUAL" &&
        tipoEnvio !== "AUTOMATICO"
      ) {
        response.status(400).json({
          erro:
            "O tipo de envio deve ser MANUAL ou AUTOMATICO.",
        });

        return;
      }

      if (
        chaveExecucao !== undefined &&
        chaveExecucao !== null &&
        typeof chaveExecucao !== "string"
      ) {
        response.status(400).json({
          erro:
            "A chave da execução deve ser um texto.",
        });

        return;
      }

      const resultado =
        prepararRemessaNotificacoesPonto(
          tipoEnvio,
          chaveExecucao
        );

      response.status(201).json({
        mensagem:
          "Remessa de notificações preparada sem envio externo.",
        resultado,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível preparar a remessa.",
      });
    }
  }
);

app.get(
  "/api/notificacoes-ponto/envios",
  (request, response) => {
    try {
      const limite =
        request.query.limite === undefined
          ? 100
          : Number(request.query.limite);

      const envios =
        listarEnviosNotificacaoPonto(
          limite
        );

      response.json({
        quantidade: envios.length,
        envios,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível listar os envios.",
      });
    }
  }
);

app.post(
  "/api/notificacoes-ponto/remessas/simular",
  async (request, response) => {
    try {
      const chaveExecucao =
        request.body?.chaveExecucao;

      if (
        typeof chaveExecucao !==
        "string" ||
        !chaveExecucao.trim()
      ) {
        response.status(400).json({
          erro:
            "A chave da remessa é obrigatória.",
        });

        return;
      }

      const resultado =
        await simularRemessaNotificacoesPonto(
          chaveExecucao
        );

      response.json({
        mensagem:
          "Remessa simulada com sucesso. Nenhuma mensagem foi enviada externamente e os registros continuam pendentes.",
        resultado,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível simular a remessa.",
      });
    }
  }
);

app.post(
  "/api/notificacoes-ponto/remessas/confirmar-envio-manual",
  (request, response) => {
    try {
      const chaveExecucao =
        request.body?.chaveExecucao;

      if (
        typeof chaveExecucao !==
          "string" ||
        !chaveExecucao.trim()
      ) {
        response.status(400).json({
          erro:
            "A chave da remessa é obrigatória.",
        });

        return;
      }

      const resultado =
        confirmarEnvioManualRemessa(
          chaveExecucao
        );

      response.json({
        mensagem:
          "Envio manual confirmado com sucesso.",
        resultado,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível confirmar o envio manual.",
      });
    }
  }
);

app.get(
  "/api/integracoes/secullum/teste",
  async (_request, response) => {
    try {
      const resultado =
        await testarConexaoSecullum();

      response.json({
        mensagem:
          "Conexão com o Secullum realizada com sucesso.",

        conectado:
          resultado.conectado,

        quantidadeBancos:
          resultado.quantidadeBancos,

        bancos:
          resultado.bancos,
      });
    } catch (error) {
      console.error(
        "Erro ao testar conexão com o Secullum:",
        error instanceof Error
          ? error.message
          : error
      );

      response.status(500).json({
        conectado: false,

        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível conectar ao Secullum.",
      });
    }
  }
);

app.get("/api/configuracoes", (_request, response) => {
  response.json({
    jornadaDiaria: obterJornadaDiaria(),
  });
});

app.put("/api/configuracoes/jornada", (request, response) => {
  const minutos = Number(
    request.body.jornadaDiariaMinutos
  );

  if (
    !Number.isInteger(minutos) ||
    minutos <= 0 ||
    minutos > 1440
  ) {
    response.status(400).json({
      erro: "A jornada diária informada é inválida.",
    });
    return;
  }

  atualizarJornadaDiaria(minutos);

  response.json({
    mensagem: "Jornada diária atualizada.",
    jornadaDiaria: obterJornadaDiaria(),
  });
});

app.get("/api/calendario/excecoes/:ano", (request, response) => {
  const ano = Number(request.params.ano);

  if (!Number.isInteger(ano) || ano < 2000) {
    response.status(400).json({
      erro: "Ano inválido.",
    });
    return;
  }

  response.json({
    ano,
    excecoes: listarExcecoesCalendario(ano),
  });
});

app.delete(
  "/api/calendario/excecoes/:data",
  (request, response) => {
    const excluiu = excluirExcecaoCalendario(
      request.params.data
    );

    if (!excluiu) {
      response.status(404).json({
        erro: "Exceção não encontrada.",
      });
      return;
    }

    response.json({
      mensagem: "Exceção excluída.",
    });
  }
);

app.get("/api/calendario/:ano/:mes", (request, response) => {
  const ano = Number(request.params.ano);
  const mes = Number(request.params.mes);

  if (
    !Number.isInteger(ano) ||
    !Number.isInteger(mes) ||
    ano < 2000 ||
    mes < 1 ||
    mes > 12
  ) {
    response.status(400).json({
      erro: "Ano ou mês inválido.",
    });
    return;
  }

  response.json(calcularCalendarioMensal(ano, mes));
});

app.post(
  "/api/integracoes/secullum/sincronizar-cadastros",
  async (_requisicao, resposta) => {
    try {
      const resultado =
        await sincronizarCadastrosAtivosSecullum();

      resposta.json({
        mensagem:
          "Cadastros ativos do Secullum sincronizados com sucesso.",

        resultado,
      });
    } catch (error) {
      resposta
        .status(500)
        .json({
          erro:
            error instanceof Error
              ? error.message
              : "Não foi possível sincronizar os cadastros do Secullum.",
        });
    }
  }
);

app.post("/api/calendario/excecoes", (request, response) => {
  const {
    data,
    tipo,
    descricao,
    cargaObrigatoriaMinutos,
  } = request.body;

  salvarExcecaoCalendario({
    data,
    tipo,
    descricao,
    cargaObrigatoriaMinutos,
  });

  response.status(201).json({
    mensagem: "Exceção de calendário salva com sucesso.",
  });
});

app.get(
  "/api/pendencias-ponto-controle",
  (request, response) => {
    try {
      const statusRecebido =
        typeof request.query.status ===
        "string"
          ? request.query.status
              .trim()
              .toUpperCase()
          : undefined;

      if (
        statusRecebido &&
        ![
          "ABERTA",
          "RESOLVIDA",
          "IGNORADA",
        ].includes(statusRecebido)
      ) {
        response.status(400).json({
          erro:
            "O status informado é inválido.",
        });

        return;
      }

      const pendencias =
        listarPendenciasPontoControle({
          status:
            statusRecebido as
              | "ABERTA"
              | "RESOLVIDA"
              | "IGNORADA"
              | undefined,

          dataInicio:
            typeof request.query
              .dataInicio === "string"
              ? request.query.dataInicio
              : undefined,

          dataFim:
            typeof request.query
              .dataFim === "string"
              ? request.query.dataFim
              : undefined,

          funcionarioId:
            typeof request.query
              .funcionarioId === "string"
              ? Number(
                  request.query
                    .funcionarioId
                )
              : undefined,
        });

      response.json({
        quantidade:
          pendencias.length,
        pendencias,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível consultar as pendências armazenadas.",
      });
    }
  }
);

app.patch(
  "/api/pendencias-ponto-controle/:id/ignorar",
  (request, response) => {
    try {
      const id = Number(
        request.params.id
      );

      const observacao =
        typeof request.body
          ?.observacao === "string"
          ? request.body
              .observacao
              .trim()
          : null;

      const pendencia =
        ignorarPendenciaPonto(
          id,
          observacao
        );

      response.json({
        mensagem:
          "Pendência ignorada com sucesso.",
        pendencia,
      });
    } catch (error) {
      const mensagem =
        error instanceof Error
          ? error.message
          : "Não foi possível ignorar a pendência.";

      response.status(
        mensagem ===
          "Pendência não encontrada."
          ? 404
          : 400
      ).json({
        erro: mensagem,
      });
    }
  }
);

app.patch(
  "/api/pendencias-ponto-controle/:id/reabrir",
  (request, response) => {
    try {
      const id = Number(
        request.params.id
      );

      const pendencia =
        reabrirPendenciaPonto(id);

      response.json({
        mensagem:
          "Pendência reaberta com sucesso.",
        pendencia,
      });
    } catch (error) {
      const mensagem =
        error instanceof Error
          ? error.message
          : "Não foi possível reabrir a pendência.";

      response.status(
        mensagem ===
          "Pendência não encontrada."
          ? 404
          : 400
      ).json({
        erro: mensagem,
      });
    }
  }
);

app.get(
  "/api/pendencias-ponto",
  (request, response) => {
    try {
      const hojeBrasil =
        obterDataBrasil();

      const ontemBrasil =
        subtrairUmDiaIso(
          hojeBrasil
        );

      const ano = Number(
        request.query.ano ??
          ontemBrasil.slice(0, 4)
      );

      const mes = Number(
        request.query.mes ??
          ontemBrasil.slice(5, 7)
      );

      const dataLimiteRecebida =
        typeof request.query.ate ===
        "string"
          ? request.query.ate
          : undefined;

      if (
        !Number.isInteger(ano) ||
        ano < 2000 ||
        !Number.isInteger(mes) ||
        mes < 1 ||
        mes > 12
      ) {
        response.status(400).json({
          erro:
            "O ano ou o mês informado é inválido.",
        });

        return;
      }

      if (
        dataLimiteRecebida &&
        !dataIsoValida(
          dataLimiteRecebida
        )
      ) {
        response.status(400).json({
          erro:
            "A data-limite deve estar no formato AAAA-MM-DD.",
        });

        return;
      }

      const ultimoDiaMes =
        new Date(
          Date.UTC(ano, mes, 0)
        )
          .toISOString()
          .slice(0, 10);

      const inicioMes =
        `${ano}-${String(mes).padStart(
          2,
          "0"
        )}-01`;

      const competenciaSelecionada =
        ano * 100 + mes;

      const competenciaAtual =
        Number(
          hojeBrasil
            .slice(0, 7)
            .replace("-", "")
        );

      let dataLimite =
        dataLimiteRecebida ??
        (
          competenciaSelecionada <
          competenciaAtual
            ? ultimoDiaMes
            : ontemBrasil
        );

      if (dataLimite > ultimoDiaMes) {
        dataLimite = ultimoDiaMes;
      }

      if (
        competenciaSelecionada >
          competenciaAtual ||
        dataLimite < inicioMes
      ) {
        response.json({
          ano,
          mes,
          dataLimite,
          quantidadeFuncionarios: 0,
          quantidadePendencias: 0,
          pendencias: [],
        });

        return;
      }

      const {periodoInicio: dataInicioPendencias} = periodoCompetencia(ano, mes);
      const funcionarios =
        listarFuncionarios();

      const pendencias =
  funcionarios.flatMap(
    (funcionario) => {
      try {
const competenciaAtual =
  calcularCompetenciaMensal(
    funcionario.id,
    ano,
    mes,
    dataLimite
  );

return [
  ...competenciaAtual
    .conferencia
    .pendenciasPonto,
]
  .filter(
    (pendencia) =>
      pendencia.data >=
        dataInicioPendencias &&
      pendencia.data <=
        dataLimite
  )
  .map(
    (pendencia) => ({
      funcionarioId:
        funcionario.id,

      numeroFolha:
        funcionario.numeroFolha,

      funcionarioNome:
        funcionario.nome,

      usaRastreador:
        competenciaAtual
          .funcionario
          .usaRastreador,

      ...pendencia,
    })
  );
            } catch (error) {
              console.error(
                "Erro ao calcular pendências do funcionário:",
                funcionario.id,
                error instanceof Error
                  ? error.message
                  : error
              );

              return [];
            }
          }
        )
        .sort(
          (a, b) =>
            a.data.localeCompare(
              b.data
            ) ||
            a.funcionarioNome.localeCompare(
              b.funcionarioNome,
              "pt-BR"
            )
        );

        const resultadoPersistencia =
        sincronizarPendenciasPonto(
          pendencias.map(
            (pendencia) => ({
              funcionarioId:
                pendencia.funcionarioId,

              data:
                pendencia.data,

              tipo:
                pendencia.tipo,

              batidaProvavelAusente:
                pendencia
                  .batidaProvavelAusente,

              horariosEncontrados:
                pendencia
                  .horariosEncontrados,

              sugestaoRastreador:
                pendencia
                  .sugestaoRastreador,

              mensagem:
                pendencia.mensagem,
            })
          ),
          dataInicioPendencias,
          dataLimite
        );

      /*
       * Retornamos apenas as pendências
       * que continuam abertas no banco.
       * Assim, as ignoradas deixam de
       * aparecer na tela principal.
       */
      const pendenciasAbertas =
        listarPendenciasPontoControle({
          status: "ABERTA",
          dataInicio: dataInicioPendencias,
          dataFim: dataLimite,
        });

      const quantidadeFuncionarios =
        new Set(
          pendenciasAbertas.map(
            (pendencia) =>
              pendencia.funcionarioId
          )
        ).size;

      response.json({
        ano,
        mes,
        dataLimite,
        quantidadeFuncionarios,

        quantidadePendencias:
          pendenciasAbertas.length,

        persistencia:
          resultadoPersistencia,

        pendencias:
          pendenciasAbertas,
      });
    } catch (error) {
      response.status(500).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível consultar as pendências de ponto.",
      });
    }
  }
);

app.get(
  "/api/funcionarios/:id/competencias/:ano/:mes",
  (request, response) => {
    try {
      const funcionarioId = Number(request.params.id);
      const ano = Number(request.params.ano);
      const mes = Number(request.params.mes);

      if (
        !Number.isInteger(funcionarioId) ||
        !Number.isInteger(ano) ||
        !Number.isInteger(mes) ||
        funcionarioId <= 0 ||
        ano < 2000 ||
        mes < 1 ||
        mes > 12
      ) {
        response.status(400).json({
          erro: "Funcionário, ano ou mês inválido.",
        });
        return;
      }

      const competencia = calcularCompetenciaMensal(
        funcionarioId,
        ano,
        mes
      );

      response.json(competencia);
    } catch (error) {
      const mensagem =
        error instanceof Error
          ? error.message
          : "Não foi possível calcular a competência.";

      response.status(404).json({
        erro: mensagem,
      });
    }
  }
);

app.get("/api/funcionarios", (_request, response) => {
  const funcionarios = listarFuncionarios();

  response.json({
    quantidade: funcionarios.length,
    funcionarios,
  });
});

app.get("/api/funcionarios/:id/cartoes", (request, response) => {
  const funcionarioId = Number(request.params.id);

  if (!Number.isInteger(funcionarioId) || funcionarioId <= 0) {
    response.status(400).json({
      erro: "Identificador do funcionário inválido.",
    });
    return;
  }

  const cartoes = listarCartoesDoFuncionario(funcionarioId);

  response.json({
    funcionarioId,
    quantidade: cartoes.length,
    cartoes,
  });
});

app.post(
    "/api/importacoes/secullum",
    upload.single("arquivo"),
    async (request, response) => {
        try {
            if (!request.file) {
                response.status(400).json({
                    erro: "Nenhum arquivo foi enviado.",
                });
                return;
            }

            const linhas = await readSheet(request.file.buffer);

            if (linhas.length === 0) {
                response.status(400).json({
                    erro: "O arquivo não possui uma planilha válida.",
                });
                return;
            }

            const marcacoes: MarcacaoImportada[] = [];

            // Índice 17 corresponde à linha 18 do Excel.
            for (let indice = 17; indice < linhas.length; indice++) {
                const linha = linhas[indice];

                if (!linha) {
                    continue;
                }

                const data = formatarValor(linha[0]);

                if (!data || data === "Totais") {
                    continue;
                }

                if (data.startsWith("(*)") || data.startsWith("_")) {
                    break;
                }

                marcacoes.push({
                    data,
                    entrada1: formatarValor(linha[1]),
                    saida1: formatarValor(linha[2]),
                    entrada2: formatarValor(linha[3]),
                    saida2: formatarValor(linha[4]),
                    entrada3: null,
                    saida3: null,
                    horasNormais: formatarValor(linha[5]),
                    horasExtras: formatarValor(linha[6]),
                    faltas: formatarValor(linha[7]),
                    dsr: formatarValor(linha[8]),
                    carga: formatarValor(linha[9]),
                });
            }

            const dadosProcessados = {
                arquivo: request.file.originalname,
                periodo: formatarValor(linhas[1]?.[0]) ?? "",
                funcionario: {
                    nome: formatarValor(linhas[7]?.[1]),
                    numeroFolha: formatarValor(linhas[8]?.[4]),
                    admissao: formatarValor(linhas[9]?.[4]),
                    funcao: formatarValor(linhas[10]?.[1]),
                    departamento: formatarValor(linhas[11]?.[1]),
                },
                marcacoes,
            };

            const resultadoSalvamento = salvarImportacao(dadosProcessados);

            response.json({
                mensagem: "Cartão importado e salvo com sucesso.",
                ...dadosProcessados,
                quantidadeDeDias: marcacoes.length,
                bancoDeDados: resultadoSalvamento,
            });
        } catch (error) {
            console.error(error);

            response.status(500).json({
                erro: "Não foi possível processar o arquivo do Secullum.",
            });
        }
    }
);

app.get("/api/veiculos", (_request, response) => {
  const veiculos = listarVeiculos();

  response.json({
    quantidade: veiculos.length,
    veiculos,
  });
});

app.post("/api/veiculos", (request, response) => {
  try {
    const { placa, descricao } = request.body;

    if (typeof placa !== "string" || placa.trim() === "") {
      response.status(400).json({
        erro: "A placa é obrigatória.",
      });
      return;
    }

    const veiculo = cadastrarVeiculo({
      placa,
      descricao:
        typeof descricao === "string"
          ? descricao
          : undefined,
    });

    response.status(201).json({
      mensagem: "Veículo cadastrado com sucesso.",
      veiculo,
    });
  } catch (error) {
    const mensagem =
      error instanceof Error
        ? error.message
        : "Não foi possível cadastrar o veículo.";

    const placaDuplicada = mensagem.includes(
      "UNIQUE constraint failed"
    );

    response.status(placaDuplicada ? 409 : 400).json({
      erro: placaDuplicada
        ? "Já existe um veículo cadastrado com essa placa."
        : mensagem,
    });
  }
});

app.patch(
  "/api/veiculos/:id/status",
  (request, response) => {
    const id = Number(request.params.id);
    const { ativo } = request.body;

    if (!Number.isInteger(id) || id <= 0) {
      response.status(400).json({
        erro: "Identificador do veículo inválido.",
      });
      return;
    }

    if (typeof ativo !== "boolean") {
      response.status(400).json({
        erro: "O campo ativo deve ser true ou false.",
      });
      return;
    }

    const alterado = alterarStatusVeiculo(id, ativo);

    if (!alterado) {
      response.status(404).json({
        erro: "Veículo não encontrado.",
      });
      return;
    }

    response.json({
      mensagem: ativo
        ? "Veículo ativado com sucesso."
        : "Veículo desativado com sucesso.",
    });
  }
);

app.get("/api/equipes", (_request, response) => {
  const equipes = listarEquipes();

  response.json({
    quantidade: equipes.length,
    equipes,
  });
});

app.post("/api/equipes", (request, response) => {
  try {
    const { nome } = request.body;

    if (typeof nome !== "string") {
      response.status(400).json({
        erro: "O nome da equipe é obrigatório.",
      });
      return;
    }

    const equipe = cadastrarEquipe(nome);

    response.status(201).json({
      mensagem: "Equipe cadastrada com sucesso.",
      equipe,
    });
  } catch (error) {
    const mensagem =
      error instanceof Error
        ? error.message
        : "Não foi possível cadastrar a equipe.";

    const nomeDuplicado = mensagem.includes(
      "UNIQUE constraint failed"
    );

    response.status(nomeDuplicado ? 409 : 400).json({
      erro: nomeDuplicado
        ? "Já existe uma equipe com esse nome."
        : mensagem,
    });
  }
});

app.patch(
  "/api/equipes/:id/status",
  (request, response) => {
    const id = Number(request.params.id);
    const { ativo } = request.body;

    if (!Number.isInteger(id) || id <= 0) {
      response.status(400).json({
        erro: "Identificador da equipe inválido.",
      });
      return;
    }

    if (typeof ativo !== "boolean") {
      response.status(400).json({
        erro: "O campo ativo deve ser true ou false.",
      });
      return;
    }

    const alterado = alterarStatusEquipe(id, ativo);

    if (!alterado) {
      response.status(404).json({
        erro: "Equipe não encontrada.",
      });
      return;
    }

    response.json({
      mensagem: ativo
        ? "Equipe ativada com sucesso."
        : "Equipe desativada com sucesso.",
    });
  }
);

app.get("/api/funcionarios/:id/evidencias-fora-contrato/:data", (request, response) => {
  try { response.json(estadoEvidenciaContrato(Number(request.params.id), String(request.params.data))); }
  catch { response.status(400).json({ erro: "Não foi possível consultar a evidência." }); }
});
app.post("/api/funcionarios/:id/evidencias-fora-contrato/:data", (request, response) => {
  try { response.json(registrarDecisaoEvidencia(Number(request.params.id), String(request.params.data), request.body ?? {})); }
  catch (error) {
    // Somente erros de validação conhecidos; falhas SQL nunca são expostas.
    const mensagem = error instanceof Error && /^(Funcionário ou data inválidos|Escolha uma decisão válida|Informe uma observação|A observação não deve|Confirme explicitamente|Só é possível conferir|As evidências ou o contrato mudaram|Esta competência já está fechada)/.test(error.message)
      ? error.message : "Não foi possível registrar a decisão. Nenhuma alteração foi gravada.";
    response.status(400).json({ erro: mensagem });
  }
});

app.get("/api/obras-nao-concluidas", (request, response) => {
  try { response.json({ obras: listarObrasNaoConcluidas(typeof request.query.busca === "string" ? request.query.busca : "") }); }
  catch { response.status(400).json({ erro: "Não foi possível consultar as obras não concluídas." }); }
});
app.get("/api/relatorios/operacional", (request, response) => {
  try {
    const filtros = Object.fromEntries(["inicio","fim","etapa","servico","cliente","situacao","equipe","veiculo"]
      .flatMap(chave => typeof request.query[chave] === "string" ? [[chave, request.query[chave]]] : []));
    response.json(gerarRelatorioOperacional(filtros));
  } catch (error) { response.status(400).json({ erro: error instanceof Error ? error.message : "Falha no relatório." }); }
});
app.get("/api/formacoes/:id/exclusao-previa", (request, response) => {
  try { response.json(previaExclusaoOperacional(Number(request.params.id), {
    escopo: request.query.escopo === "CADEIA" ? "CADEIA" : "ISOLADA",
    ...(request.query.obraPlanejadaId ? { obraPlanejadaId: Number(request.query.obraPlanejadaId) } : {}),
    ...(request.query.obraIdOrigem ? { obraIdOrigem: Number(request.query.obraIdOrigem) } : {}),
  })); } catch (error) { response.status(400).json({ erro: error instanceof Error ? error.message : "Falha na prévia." }); }
});
app.post("/api/formacoes/:id/exclusao", (request, response) => {
  try { response.json({ mensagem: "Exclusão concluída; demais obras e cadastros preservados.", exclusao: excluirOperacional(Number(request.params.id), request.body ?? {}) }); }
  catch (error) { response.status(400).json({ erro: error instanceof Error ? error.message : "Exclusão não realizada; nenhuma alteração gravada." }); }
});
for (const acao of ["conclusao", "retificacao-resultado"]) {
  app.patch(`/api/formacoes/:id/${acao}`, (request, response) => {
    try { response.json({ mensagem: "Resultados confirmados com histórico preservado.", formacao: concluirOuRetificarFormacao(Number(request.params.id), request.body ?? {}, acao === "retificacao-resultado") }); }
    catch (error) {
      if (error instanceof PendenciasEncerramentoError) { response.status(409).json({ erro: error.message, codigo: error.codigo, formacao: error.formacao }); return; }
      response.status(400).json({ erro: error instanceof Error ? error.message : "Operação não realizada." });
    }
  });
}
app.patch("/api/formacoes/:id/resultados-etapas", (request, response) => {
  try { response.json({ mensagem: "Resultados individuais registrados.", formacao: registrarResultadosEtapas(Number(request.params.id), request.body ?? {}) }); }
  catch (error) {
    if (error instanceof PendenciasEncerramentoError) { response.status(409).json({ erro: error.message, codigo: error.codigo, formacao: error.formacao }); return; }
    response.status(400).json({ erro: error instanceof Error ? error.message : "Resultados não registrados." });
  }
});

app.get("/api/obras-planejadas", (request, response) => {
  try {
    const obter = (nome: string): string | undefined => {
      const valor = request.query[nome];
      if (valor !== undefined && typeof valor !== "string") throw new Error("Filtro inválido.");
      return valor as string | undefined;
    };
    response.json({ obras: listarObrasPlanejadas({ inicio: obter("inicio"), fim: obter("fim"),
      busca: obter("busca"), status: obter("status"), disponiveis: obter("disponiveis") === "true" }) });
  } catch (error) {
    response.status(400).json({ erro: error instanceof Error ? error.message : "Não foi possível consultar as obras." });
  }
});
app.post("/api/obras-planejadas", (request, response) => {
  try { response.status(201).json({ obra: cadastrarObraPlanejada(request.body), mensagem: "Obra planejada cadastrada." }); }
  catch (error) { response.status(400).json({ erro: error instanceof Error ? error.message : "Não foi possível cadastrar a obra." }); }
});
app.get("/api/obras-planejadas/:id", (request, response) => {
  try {
    const obra = buscarObraPlanejada(Number(request.params.id));
    if (!obra) { response.status(404).json({ erro: "Obra planejada não encontrada." }); return; }
    response.json({ obra });
  } catch (error) { response.status(400).json({ erro: error instanceof Error ? error.message : "Não foi possível consultar a obra." }); }
});
app.get("/api/obras-planejadas/:id/historico", (request, response) => {
  try { response.json({ historico: listarHistoricoObraPlanejada(Number(request.params.id)) }); }
  catch (error) { response.status(400).json({ erro: error instanceof Error ? error.message : "Não foi possível consultar o histórico." }); }
});
app.patch("/api/obras-planejadas/:id", (request, response) => {
  try { response.json({ obra: atualizarObraPlanejada(Number(request.params.id), request.body), mensagem: "Planejamento atualizado. Escalações existentes preservadas." }); }
  catch (error) {
    if (error instanceof VinculosObraPlanejadaError) {
      response.status(409).json({ erro: error.message, requerConfirmacaoVinculos: true, obra: error.obra }); return;
    }
    response.status(400).json({ erro: error instanceof Error ? error.message : "Não foi possível atualizar a obra." });
  }
});

app.get("/api/formacoes", (_request, response) => {
  const formacoes = listarFormacoes();

  response.json({
    quantidade: formacoes.length,
    formacoes,
  });
});

app.get("/api/terceirizados", (_request, response) => {
  response.json({ terceirizados: listarTerceirizados() });
});

app.post("/api/terceirizados", (request, response) => {
  try {
    const terceirizado = cadastrarTerceirizado(request.body?.nome);
    response.status(201).json({ terceirizado });
  } catch (error) {
    response.status(400).json({ erro: error instanceof Error ? error.message : "Não foi possível cadastrar o terceirizado." });
  }
});

app.post("/api/formacoes", (request, response) => {
  try {
    // Regras comuns e dispensas de recursos das entregas são validadas no repositório.
    const formacao = cadastrarFormacao(request.body);
    response.status(201).json({
      mensagem: formacao.statusAprovacao === "RASCUNHO" ? "Rascunho salvo com sucesso." : "Escalação salva com sucesso.",
      formacao,
    });
  } catch (error) {
    if (error instanceof ConflitoFormacaoError) {
      response.status(409).json({ erro: error.message, requerConfirmacao: true, conflitos: error.conflitos });
      return;
    }
    const mensagem = error instanceof Error ? error.message : "Não foi possível salvar a escalação.";
    response.status(400).json({
      erro: mensagem.includes("FOREIGN KEY constraint failed")
        ? "Equipe, veículo, líder ou integrante não encontrado." : mensagem,
    });
  }
});
app.get(
  "/api/formacoes/periodo/:inicio/:fim",
  (
    request,
    response
  ) => {
    try {
      const inicio =
        request.params.inicio;

      const fim =
        request.params.fim;

      const formatoData =
        /^\d{4}-\d{2}-\d{2}$/;

      if (
        !formatoData.test(inicio) ||
        !formatoData.test(fim)
      ) {
        response.status(400).json({
          erro:
            "As datas devem utilizar o formato AAAA-MM-DD.",
        });

        return;
      }

      if (fim < inicio) {
        response.status(400).json({
          erro:
            "A data final não pode ser anterior à data inicial.",
        });

        return;
      }

      const formacoes =
        listarFormacoes().filter(
          (formacao) => formacaoNoPeriodo(formacao, inicio, fim)
        );

      const formacoesAtivas =
        formacoes.filter(
          (formacao) =>
            formacao.situacaoExecucao !==
            "CANCELADA"
        );

      response.json({
        periodo: {
          inicio,
          fim,
        },

        quantidade:
          formacoesAtivas.length,

        quantidadeRascunhos:
          formacoesAtivas.filter(
            (formacao) =>
              formacao.statusAprovacao ===
              "RASCUNHO"
          ).length,

        quantidadeAguardandoAprovacao:
          formacoesAtivas.filter(
            (formacao) =>
              formacao.statusAprovacao ===
              "AGUARDANDO_APROVACAO"
          ).length,

        quantidadeAprovadas:
          formacoesAtivas.filter(
            (formacao) =>
              formacao.statusAprovacao ===
              "APROVADA"
          ).length,

        quantidadeRejeitadas:
          formacoesAtivas.filter(
            (formacao) =>
              formacao.statusAprovacao ===
              "REJEITADA"
          ).length,

        formacoes,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível consultar as escalações do período.",
      });
    }
  }
);

app.get(
  "/api/formacoes/:id",
  (request, response) => {
    try {
      const id = Number(request.params.id);

      if (
        !Number.isInteger(id) ||
        id <= 0
      ) {
        response.status(400).json({
          erro:
            "Identificador da escalação inválido.",
        });

        return;
      }

      const formacao =
        buscarFormacaoPorId(id);

      if (!formacao) {
        response.status(404).json({
          erro:
            "Escalação não encontrada.",
        });

        return;
      }

      response.json({
        formacao,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível consultar a escalação.",
      });
    }
  }
);

app.post(
  "/api/formacoes/aprovar-lote",
  (
    request,
    response
  ) => {
    try {
      const formacoesIdsRecebidas =
        request.body.formacoesIds;

      if (
        !Array.isArray(
          formacoesIdsRecebidas
        ) ||
        formacoesIdsRecebidas.length ===
          0
      ) {
        response.status(400).json({
          erro:
            "Informe ao menos uma escalação para aprovação.",
        });

        return;
      }

      const formacoesIds = [
        ...new Set(
          formacoesIdsRecebidas.map(
            Number
          )
        ),
      ];

      const idsValidos =
        formacoesIds.every(
          (id) =>
            Number.isInteger(id) &&
            id > 0
        );

      if (!idsValidos) {
        response.status(400).json({
          erro:
            "A lista possui uma escalação inválida.",
        });

        return;
      }

      /*
       * Primeiro valida todas para evitar
       * uma aprovação parcial por erro de
       * estado em uma das escalações.
       */
      for (
        const formacaoId of
        formacoesIds
      ) {
        const formacao =
          buscarFormacaoPorId(
            formacaoId
          );

        if (!formacao) {
          throw new Error(
            `Escalação ${formacaoId} não encontrada.`
          );
        }

        if (
          formacao.situacaoExecucao ===
          "CANCELADA"
        ) {
          throw new Error(
            `A escalação ${formacaoId} está cancelada e não pode ser aprovada.`
          );
        }

        if (
          formacao.statusAprovacao !==
          "AGUARDANDO_APROVACAO"
        ) {
          throw new Error(
            `A escalação ${formacaoId} não está aguardando aprovação.`
          );
        }
      }

      const formacoesAprovadas =
        formacoesIds.map(
          (formacaoId) =>
            aprovarFormacao(
              formacaoId
            )
        );

      response.json({
        mensagem:
          formacoesAprovadas.length === 1
            ? "Escalação aprovada com sucesso."
            : `${formacoesAprovadas.length} escalações foram aprovadas com sucesso.`,

        quantidadeAprovada:
          formacoesAprovadas.length,

        formacoes:
          formacoesAprovadas,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível aprovar as escalações.",
      });
    }
  }
);

app.patch(
  "/api/formacoes/:id",
  (request, response) => {
    try {
      const id = Number(request.params.id);

      if (
        !Number.isInteger(id) ||
        id <= 0
      ) {
        response.status(400).json({
          erro:
            "Identificador da escalação inválido.",
        });

        return;
      }

      if (typeof request.body.revisaoObras !== "string") throw new RevisaoFormacaoError(buscarFormacaoPorId(id)!);
      const formacao =
        atualizarFormacao(
          id,
          request.body
        );

      response.json({
        mensagem:
          "Escalação atualizada com sucesso.",
        formacao,
      });
    } catch (error) {
      if(error instanceof RevisaoFormacaoError){response.status(409).json({erro:error.message,codigo:error.codigo,formacao:error.formacao});return;}
      if (
        error instanceof
        ConflitoFormacaoError
      ) {
        response.status(409).json({
          erro: error.message,
          requerConfirmacao: true,
          conflitos: error.conflitos,
        });

        return;
      }

      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível atualizar a escalação.",
      });
    }
  }
);

app.patch("/api/formacoes/:id/obras/:obraId/conclusao", (request, response) => {
  try {
    const formacao = alterarConclusaoObra(Number(request.params.id), Number(request.params.obraId),
      request.body.concluida);
    response.json({ mensagem: "Conclusão da obra salva.", formacao });
  } catch (error) {
    response.status(400).json({ erro: error instanceof Error ? error.message : "Não foi possível salvar a conclusão da obra." });
  }
});

app.patch("/api/formacoes/:id/prorrogacao", (request, response) => {
  try {
    const id = Number(request.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new Error("Identificador da escalação inválido.");
    if (typeof request.body.dataFimPrevista !== "string") throw new Error("Informe a nova previsão de término.");
    const formacao = prorrogarFormacao(id, request.body.dataFimPrevista, request.body.confirmarConflitos === true);
    response.json({ mensagem: "Escalação prorrogada com sucesso.", formacao });
  } catch (error) {
    if (error instanceof ConflitoFormacaoError) {
      response.status(409).json({ erro: error.message, requerConfirmacao: true, conflitos: error.conflitos });
      return;
    }
    response.status(400).json({ erro: error instanceof Error ? error.message : "Não foi possível prorrogar a escalação." });
  }
});

app.post(
  "/api/formacoes/:id/enviar-aprovacao",
  (request, response) => {
    try {
      const id = Number(request.params.id);

      if (
        !Number.isInteger(id) ||
        id <= 0
      ) {
        response.status(400).json({
          erro:
            "Identificador da escalação inválido.",
        });

        return;
      }

      const formacao =
        enviarFormacaoParaAprovacao(id);

      response.json({
        mensagem:
          "Escalação enviada para aprovação.",
        formacao,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível enviar a escalação para aprovação.",
      });
    }
  }
);

app.post(
  "/api/formacoes/:id/aprovar",
  (
    request,
    response
  ) => {
    try {
      const formacao =
        aprovarFormacao(
          Number(
            request.params.id
          )
        );

      response.json({
        mensagem:
          "Escalação aprovada com sucesso.",
        formacao,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível aprovar a escalação.",
      });
    }
  }
);

app.post(
  "/api/formacoes/:id/rejeitar",
  (
    request,
    response
  ) => {
    try {
      const motivo =
        typeof request.body.motivo ===
        "string"
          ? request.body.motivo
          : "";

      const formacao =
        rejeitarFormacao(
          Number(
            request.params.id
          ),
          motivo
        );

      response.json({
        mensagem:
          "Escalação rejeitada.",
        formacao,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível rejeitar a escalação.",
      });
    }
  }
);

app.patch(
  "/api/formacoes/:id/situacao",
  (
    request,
    response
  ) => {
    try {
      const situacao =
        request.body.situacao;

      const situacoesValidas:
        SituacaoExecucaoFormacao[] = [
          "PLANEJADA",
          "EM_ANDAMENTO",
          "PAUSADA",
          "CONCLUIDA",
          "CANCELADA",
        ];

      if (
        !situacoesValidas.includes(
          situacao
        )
      ) {
        throw new Error(
          "Situação inválida."
        );
      }

      const estadoAtual = buscarFormacaoPorId(Number(request.params.id));
      if (estadoAtual && (estadoAtual.tipoExecucao === "ENTREGA" || estadoAtual.obras.some(o => o.fluxoGerenciado)) && typeof request.body.revisaoObras !== "string") throw new Error("Recarregue a escalação e informe a revisão atual para mudar a situação.");
      const formacao =
        alterarSituacaoFormacao(
          Number(
            request.params.id
          ),
          situacao, undefined, undefined, request.body.revisaoObras
        );

      response.json({
        mensagem:
          "Situação da escalação atualizada.",
        formacao,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível atualizar a situação.",
      });
    }
  }
);

app.patch(
  "/api/formacoes/:id/previsao-termino",
  (
    request,
    response
  ) => {
    try {
      const dataFimPrevista =
        typeof request.body
          .dataFimPrevista === "string"
          ? request.body
              .dataFimPrevista
          : null;

      const formacao =
        alterarPrevisaoTermino(
          Number(
            request.params.id
          ),
          dataFimPrevista,
          undefined, undefined, request.body.confirmarConflitos === true
        );

      response.json({
        mensagem:
          "Previsão de término atualizada.",
        formacao,
      });
    } catch (error) {
      if (error instanceof ConflitoFormacaoError) {
        response.status(409).json({ erro: error.message, requerConfirmacao: true, conflitos: error.conflitos });
        return;
      }
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível atualizar a previsão.",
      });
    }
  }
);

app.get(
  "/api/formacoes/:id/historico",
  (
    request,
    response
  ) => {
    try {
      const historico =
        listarHistoricoFormacao(
          Number(
            request.params.id
          )
        );

      response.json({
        historico,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível consultar o histórico.",
      });
    }
  }
);

app.get(
  "/api/formacoes/:id/rastreador",
  (request, response) => {
    const formacaoId = Number(request.params.id);

    if (
      !Number.isInteger(formacaoId) ||
      formacaoId <= 0
    ) {
      response.status(400).json({
        erro: "Identificador da formação inválido.",
      });
      return;
    }

    const jornadas =
      listarJornadasRastreador(formacaoId);

    response.json({
      formacaoId,
      quantidade: jornadas.length,
      jornadas,
    });
  }
);

app.post(
  "/api/formacoes/:id/rastreador",
  (request, response) => {
    try {
      const formacaoId = Number(request.params.id);

      if (
        !Number.isInteger(formacaoId) ||
        formacaoId <= 0
      ) {
        response.status(400).json({
          erro: "Identificador da formação inválido.",
        });
        return;
      }

      const {
        data,
        entrada1,
        saida1,
        entrada2,
        saida2,
        observacao,
        conferido,
      } = request.body;

      if (typeof data !== "string") {
        response.status(400).json({
          erro: "A data é obrigatória.",
        });
        return;
      }

      const jornada = salvarJornadaRastreador({
        formacaoId,
        data,
        entrada1:
          typeof entrada1 === "string"
            ? entrada1
            : null,
        saida1:
          typeof saida1 === "string"
            ? saida1
            : null,
        entrada2:
          typeof entrada2 === "string"
            ? entrada2
            : null,
        saida2:
          typeof saida2 === "string"
            ? saida2
            : null,
        observacao:
          typeof observacao === "string"
            ? observacao
            : null,
        conferido: conferido === true,
        excecaoPeriodo: request.body.excecaoPeriodo===true,
        motivoExcecao: typeof request.body.motivoExcecao==="string"?request.body.motivoExcecao:null,
      });

      response.status(201).json({
        mensagem:
          "Jornada do rastreador salva com sucesso.",
        jornada,
      });
    } catch (error) {
      console.error(error);

      const mensagem =
        error instanceof Error
          ? error.message
          : "Não foi possível salvar a jornada.";

      const formacaoInexistente = mensagem.includes(
        "FOREIGN KEY constraint failed"
      );

      response
        .status(formacaoInexistente ? 404 : 400)
        .json({
          campos: error instanceof CamposJornadaError?error.campos:undefined,
          erro: formacaoInexistente
            ? "Formação não encontrada."
            : mensagem,
        });
    }
  }
);

app.get(
  "/api/rastreador/:jornadaId/ajustes",
  (request, response) => {
    const jornadaId = Number(
      request.params.jornadaId
    );

    if (
      !Number.isInteger(jornadaId) ||
      jornadaId <= 0
    ) {
      response.status(400).json({
        erro: "Identificador da jornada inválido.",
      });
      return;
    }

    const ajustes =
      listarAjustesDaJornada(jornadaId);

    response.json({
      jornadaRastreadorId: jornadaId,
      quantidade: ajustes.length,
      ajustes,
    });
  }
);

app.post(
  "/api/rastreador/:jornadaId/ajustes",
  (request, response) => {
    try {
      const jornadaId = Number(
        request.params.jornadaId
      );

      const {
        funcionarioId,
        entrada1,
        saida1,
        entrada2,
        saida2,
        observacao,
        conferido,
      } = request.body;

      if (
        !Number.isInteger(jornadaId) ||
        jornadaId <= 0
      ) {
        response.status(400).json({
          erro: "Identificador da jornada inválido.",
        });
        return;
      }

      if (
        !Number.isInteger(funcionarioId) ||
        funcionarioId <= 0
      ) {
        response.status(400).json({
          erro: "Funcionário inválido.",
        });
        return;
      }

      const ajuste =
        salvarAjusteRastreador({
          jornadaRastreadorId: jornadaId,
          funcionarioId,
          entrada1:
            typeof entrada1 === "string"
              ? entrada1
              : null,
          saida1:
            typeof saida1 === "string"
              ? saida1
              : null,
          entrada2:
            typeof entrada2 === "string"
              ? entrada2
              : null,
          saida2:
            typeof saida2 === "string"
              ? saida2
              : null,
          observacao:
            typeof observacao === "string"
              ? observacao
              : null,
          conferido: conferido !== false,
        });

      response.status(201).json({
        mensagem:
          "Ajuste individual salvo com sucesso.",
        ajuste,
      });
    } catch (error) {
      console.error(error);

      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível salvar o ajuste.",
        campos:error instanceof CamposJornadaError?error.campos:undefined,
      });
    }
  }
);

app.delete(
  "/api/rastreador/:jornadaId/ajustes/:funcionarioId",
  (request, response) => {
    const jornadaId = Number(
      request.params.jornadaId
    );

    const funcionarioId = Number(
      request.params.funcionarioId
    );

    if (
      !Number.isInteger(jornadaId) ||
      !Number.isInteger(funcionarioId)
    ) {
      response.status(400).json({
        erro: "Jornada ou funcionário inválido.",
      });
      return;
    }

    const excluido =
      excluirAjusteRastreador(
        jornadaId,
        funcionarioId
      );

    if (!excluido) {
      response.status(404).json({
        erro: "Ajuste não encontrado.",
      });
      return;
    }

    response.json({
      mensagem:
        "Ajuste individual removido com sucesso.",
    });
  }
);

app.delete(
  "/api/formacoes/:id",
  (request, response) => {
    try {
      const id = Number(
        request.params.id
      );

      if (
        !Number.isInteger(id) ||
        id <= 0
      ) {
        response.status(400).json({
          erro:
            "Identificador da formação inválido.",
        });

        return;
      }

      excluirOperacional(id, request.body ?? {});

      response.json({
        mensagem:
          "Formação e seus registros vinculados foram excluídos com sucesso.",
      });
    } catch (error) {
      const mensagem =
        error instanceof Error
          ? error.message
          : "Não foi possível excluir a formação.";

      response.status(
        mensagem ===
          "Formação não encontrada."
          ? 404
          : 400
      ).json({
        erro: mensagem,
      });
    }
  }
);

app.patch(
  "/api/formacoes/:id/encerramento",
  (request, response) => {
    try {
      const id = Number(request.params.id);
      const { dataFim, confirmarPendencias, revisaoObras } = request.body;

      if (!Number.isInteger(id) || id <= 0) {
        response.status(400).json({
          erro: "Identificador da formação inválido.",
        });
        return;
      }

      if (typeof dataFim !== "string") {
        response.status(400).json({
          erro: "A data final é obrigatória.",
        });
        return;
      }

      concluirOuRetificarFormacao(id, { ...request.body, dataFim, revisaoObras });

      response.json({
        mensagem: "Formação encerrada com sucesso.",
        formacao: buscarFormacaoPorId(id),
      });
    } catch (error) {
      if (error instanceof PendenciasEncerramentoError) {
        response.status(409).json({ erro: error.message, codigo: error.codigo,
          revisaoObras: error.formacao.revisaoObras,
          obrasPendentes: error.formacao.obras.filter((obra) => !obra.concluida), formacao: error.formacao });
        return;
      }
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível encerrar a formação.",
      });
    }
  }
);

app.patch(
  "/api/funcionarios/:id/desligamento",
  (request, response) => {
    try {
      const funcionarioId = Number(
        request.params.id
      );

      const { dataDesligamento } =
        request.body;

      if (
        !Number.isInteger(funcionarioId) ||
        funcionarioId <= 0
      ) {
        response.status(400).json({
          erro:
            "Identificador do funcionário inválido.",
        });
        return;
      }

      if (
        typeof dataDesligamento !== "string"
      ) {
        response.status(400).json({
          erro:
            "A data de desligamento é obrigatória.",
        });
        return;
      }

      const funcionario =
        registrarDesligamento(
          funcionarioId,
          dataDesligamento
        );

      response.json({
        mensagem:
          "Desligamento registrado com sucesso.",
        funcionario,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível registrar o desligamento.",
      });
    }
  }
);

app.get("/api/diagnosticos/fechamentos-corte",(_request,response)=>response.json({fechamentos:diagnosticarFechamentosCorte()}));
app.get("/api/funcionarios/:id/contratos",(request,response)=>response.json({contratos:listarContratos(Number(request.params.id))}));
app.post("/api/funcionarios/:id/recontratacao",(request,response)=>{
  try { response.json(recontratarFuncionario(Number(request.params.id),request.body.admissao)); }
  catch(error) {response.status(400).json({erro:error instanceof Error?error.message:"Não foi possível registrar a recontratação."});}
});

app.patch(
  "/api/funcionarios/:id/reativacao",
  (request, response) => {
    try {
      const funcionarioId = Number(
        request.params.id
      );

      if (
        !Number.isInteger(funcionarioId) ||
        funcionarioId <= 0
      ) {
        response.status(400).json({
          erro:
            "Identificador do funcionário inválido.",
        });
        return;
      }

      const funcionario =
        reativarFuncionario(funcionarioId);

      response.json({
        mensagem:
          "Desligamento desfeito. O vínculo volta a ser contínuo.",
        funcionario,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível reativar o funcionário.",
      });
    }
  }
);

app.delete(
  "/api/funcionarios/:id",
  (request, response) => {
    try {
      const funcionarioId = Number(
        request.params.id
      );

      const { confirmacao } = request.body;

      if (
        !Number.isInteger(funcionarioId) ||
        funcionarioId <= 0
      ) {
        response.status(400).json({
          erro:
            "Identificador do funcionário inválido.",
        });
        return;
      }

      if (confirmacao !== "EXCLUIR") {
        response.status(400).json({
          erro:
            'Para confirmar, informe a palavra "EXCLUIR".',
        });
        return;
      }

      excluirFuncionarioPermanentemente(
        funcionarioId
      );

      response.json({
        mensagem:
          "Funcionário excluído permanentemente.",
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível excluir o funcionário.",
      });
    }
  }
);

app.get(
  "/api/funcionarios/:id/configuracoes",
  (request, response) => {
    try {
      const funcionarioId = Number(
        request.params.id
      );

      if (
        !Number.isInteger(funcionarioId) ||
        funcionarioId <= 0
      ) {
        response.status(400).json({
          erro:
            "Identificador do funcionário inválido.",
        });
        return;
      }

      const usaRastreador =
        obterUsoRastreador(funcionarioId);

      response.json({
        funcionarioId,
        usaRastreador,
      });
    } catch (error) {
      response.status(404).json({
        erro:
          error instanceof Error
            ? error.message
            : "Funcionário não encontrado.",
      });
    }
  }
);

app.patch(
  "/api/funcionarios/:id/configuracoes/rastreador",
  (request, response) => {
    try {
      const funcionarioId = Number(
        request.params.id
      );

      const { usaRastreador } =
        request.body;

      if (
        !Number.isInteger(funcionarioId) ||
        funcionarioId <= 0
      ) {
        response.status(400).json({
          erro:
            "Identificador do funcionário inválido.",
        });
        return;
      }

      if (
        typeof usaRastreador !== "boolean"
      ) {
        response.status(400).json({
          erro:
            "O campo usaRastreador deve ser true ou false.",
        });
        return;
      }

      atualizarUsoRastreador(
        funcionarioId,
        usaRastreador
      );

      response.json({
        mensagem:
          "Configuração atualizada com sucesso.",
        funcionarioId,
        usaRastreador,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível atualizar a configuração.",
      });
    }
  }
);

app.post(
  "/api/funcionarios/:id/fechamentos/:ano/:mes",
  (request, response) => {
    try {
      const funcionarioId = Number(
        request.params.id
      );

      const ano = Number(
        request.params.ano
      );

      const mes = Number(
        request.params.mes
      );

      const justificativaPendencia =
        typeof request.body
          ?.justificativaPendencia ===
        "string"
          ? request.body
              .justificativaPendencia
          : undefined;

      const fechamento =
        fecharCompetenciaMensal(
          funcionarioId,
          ano,
          mes,
          justificativaPendencia
        );

      const mensagem =
        fechamento.status ===
        "FECHADA_COM_PENDENCIA"
          ? "Competência fechada com pendência registrada."
          : "Competência fechada com sucesso.";

      response.status(201).json({
        mensagem,
        fechamento,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível fechar a competência.",
      });
    }
  }
);

app.get(
  "/api/funcionarios/:id/fechamentos",
  (request, response) => {
    const funcionarioId = Number(
      request.params.id
    );

    if (
      !Number.isInteger(funcionarioId) ||
      funcionarioId <= 0
    ) {
      response.status(400).json({
        erro:
          "Identificador do funcionário inválido.",
      });
      return;
    }

    const fechamentos =
      listarFechamentosFuncionario(
        funcionarioId
      );

    response.json({
      funcionarioId,
      quantidade: fechamentos.length,
      fechamentos,
    });
  }
);

app.get(
  "/api/fechamentos/:id/dados",
  (request, response) => {
    try {
      const fechamentoId = Number(
        request.params.id
      );

      if (
        !Number.isInteger(fechamentoId) ||
        fechamentoId <= 0
      ) {
        response.status(400).json({
          erro:
            "Identificador do fechamento inválido.",
        });
        return;
      }

      const dados =
        obterDadosFechamento(
          fechamentoId
        );

      response.json(dados);
    } catch (error) {
      response.status(404).json({
        erro:
          error instanceof Error
            ? error.message
            : "Fechamento não encontrado.",
      });
    }
  }
);

app.get(
  "/api/integracoes/secullum/funcionarios/teste",
  async (_request, response) => {
    try {
      const resultado =
        await testarConsultaFuncionariosSecullum();

      response.json({
        mensagem:
          "Funcionários consultados no Secullum com sucesso.",

        ...resultado,
      });
    } catch (error) {
      console.error(
        "Erro ao consultar funcionários no Secullum:",
        error instanceof Error
          ? error.message
          : error
      );

      response.status(500).json({
        conectado: false,

        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível consultar os funcionários do Secullum.",
      });
    }
  }
);

app.post(
  "/api/integracoes/secullum/sincronizar/:funcionarioId/:ano/:mes",
  async (request, response) => {
    try {
      const funcionarioId =
        Number(
          request.params.funcionarioId
        );

      const ano =
        Number(
          request.params.ano
        );

      const mes =
        Number(
          request.params.mes
        );

      const resultado =
        await sincronizarCompetenciaSecullum(
          funcionarioId,
          ano,
          mes
        );

      response.json({
        mensagem:
          resultado.ignoradoPorDesligamento ? `${resultado.aviso}${resultado.evidenciasForaContrato.length ? ' Confira internamente as evidências pendentes.' : ''}` : resultado.cartaoExternoIndisponivel ? `${resultado.aviso}. ${resultado.evidenciasForaContrato.length ? "Confira internamente as evidências pendentes." : "Evidências locais sem revisão pendente."}` : resultado.evidenciasForaContrato.length ? "Cartão sincronizado com evidências fora do contrato. Conferência do RH necessária; horas não contabilizadas na folha." : "Competência sincronizada com o Secullum com sucesso.",

        sincronizacao:
          resultado,
      });
    } catch (error) {
      console.error(
        "Erro ao sincronizar competência com o Secullum:",
        mensagemSeguraSecullum(error)
      );

      response.status(400).json({
        erro:
          mensagemSeguraSecullum(error),
      });
    }
  }
);

app.post(
  "/api/integracoes/secullum/sincronizar-ativos/:ano/:mes",
  async (request, response) => {
    try {
      const ano =
        Number(request.params.ano);

      const mes =
        Number(request.params.mes);

      const resultado =
        await sincronizarFuncionariosAtivosSecullum(
          ano,
          mes
        );

      response.json({
        mensagem:
          resultado.status === "SUCESSO" ? "Sincronização da competência concluída." : "Sincronização com falhas ou pendências de revisão; consulte os detalhes.",

        resultado,
      });
    } catch (error) {
      console.error(
        "Erro na sincronização em lote do Secullum:",
        mensagemSeguraSecullum(error)
      );

      response.status(400).json({
        erro:
          mensagemSeguraSecullum(error),
      });
    }
  }
);

app.get(
  "/api/integracoes/secullum/sincronizacoes",
  (request, response) => {
    const limiteInformado =
      Number(request.query.limite);

    const limite =
      Number.isInteger(limiteInformado) &&
      limiteInformado > 0
        ? limiteInformado
        : 20;

    const sincronizacoes =
      listarSincronizacoesSecullum(
        limite
      );

    response.json({
      quantidade:
        sincronizacoes.length,

      sincronizacoes,
    });
  }
);

app.get(
  "/api/relatorios/faltas/:ano/:mes",
  (request, response) => {
    try {
      const ano =
        Number(
          request.params.ano
        );

      const mes =
        Number(
          request.params.mes
        );

      const relatorio =
        gerarRelatorioFaltasMensal(
          ano,
          mes
        );

      response.json(
        relatorio
      );
    } catch (error) {
      response
        .status(400)
        .json({
          erro:
            error instanceof Error
              ? error.message
              : "Não foi possível gerar o relatório de faltas.",
        });
    }
  }
);

app.get(
  "/api/relatorios/mensal/:ano/:mes",
  (request, response) => {
    try {
      const ano =
        Number(
          request.params.ano
        );

      const mes =
        Number(
          request.params.mes
        );

      const relatorio =
        gerarRelatorioMensal(
          ano,
          mes
        );

      response.json(
        relatorio
      );
    } catch (error) {
      response
        .status(400)
        .json({
          erro:
            error instanceof Error
              ? error.message
              : "Não foi possível gerar o relatório mensal.",
        });
    }
  }
);

app.get(
  "/api/relatorios/mensal/:ano/:mes/excel",
  async (request, response) => {
    try {
      const ano =
        Number(
          request.params.ano
        );

      const mes =
        Number(
          request.params.mes
        );

      const arquivo =
        await gerarExcelRelatorioMensal(
          ano,
          mes
        );

      const mesFormatado =
        String(mes).padStart(
          2,
          "0"
        );

      const nomeArquivo =
        `relatorio-ponto-${ano}-${mesFormatado}.xlsx`;

      response.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );

      response.setHeader(
        "Content-Disposition",
        `attachment; filename="${nomeArquivo}"`
      );

      response.send(
        arquivo
      );
    } catch (error) {
      response
        .status(400)
        .json({
          erro:
            error instanceof Error
              ? error.message
              : "Não foi possível gerar o relatório em Excel.",
        });
    }
  }
);

app.get(
  "/api/banco-horas/:ano/:mes",
  (request, response) => {
    try {
      const ano =
        Number(
          request.params.ano
        );

      const mes =
        Number(
          request.params.mes
        );

      const bancoHoras =
        gerarBancoHorasConsolidado(
          ano,
          mes
        );

      response.json(
        bancoHoras
      );
    } catch (error) {
      response
        .status(400)
        .json({
          erro:
            error instanceof Error
              ? error.message
              : "Não foi possível gerar o banco de horas.",
        });
    }
  }
);

app.get(
  "/api/integracoes/secullum/sincronizacoes/:id/itens",
  (request, response) => {
    const sincronizacaoId =
      Number(request.params.id);

    if (
      !Number.isInteger(
        sincronizacaoId
      ) ||
      sincronizacaoId <= 0
    ) {
      response.status(400).json({
        erro:
          "Identificador da sincronização inválido.",
      });

      return;
    }

    const itens =
      listarItensSincronizacaoSecullum(
        sincronizacaoId
      );

    response.json({
      sincronizacaoId,

      quantidade:
        itens.length,

      itens,
    });
  }
);

app.get(
  "/api/integracoes/secullum/sincronizacao-automatica",
  (_request, response) => {
    response.json({
      configuracao:
        obterConfiguracaoSincronizacaoAutomatica(),
    });
  }
);

app.put(
  "/api/integracoes/secullum/sincronizacao-automatica",
  (request, response) => {
    try {
      const ativa =
        request.body?.ativa;

      const horario =
        request.body?.horario;

      if (typeof ativa !== "boolean") {
        response.status(400).json({
          erro:
            "A situação da sincronização automática é inválida.",
        });

        return;
      }

      if (typeof horario !== "string") {
        response.status(400).json({
          erro:
            "O horário da sincronização é inválido.",
        });

        return;
      }

      const configuracao =
        atualizarConfiguracaoSincronizacaoAutomatica(
          ativa,
          horario
        );

      response.json({
        mensagem:
          "Configuração da sincronização automática atualizada.",

        configuracao,
      });
    } catch (error) {
      response.status(400).json({
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível atualizar a configuração.",
      });
    }
  }
);

inicializarBanco();
if (!modoDemo) {
iniciarBackupAutomatico();
iniciarSincronizacaoAutomaticaSecullum();
iniciarAgendadorSincronizacaoKhronos();
iniciarAgendadorNotificacoesPonto();
}

const servidorIniciado = () => {
  console.log(
    `Servidor iniciado em http://localhost:${port}`
  );
};
if (modoDemo) app.listen(port, "127.0.0.1", servidorIniciado);
else app.listen(port, servidorIniciado);
