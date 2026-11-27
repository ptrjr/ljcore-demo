import { database } from "./database.js";
import { dataContratoValida } from "../services/contrato-funcionario.service.js";

export interface MarcacaoImportada {
  data: string;
  entrada1: string | null;
  saida1: string | null;
  entrada2: string | null;
  saida2: string | null;
  entrada3: string | null;
  saida3: string | null;
  horasNormais: string | null;
  horasExtras: string | null;
  faltas: string | null;
  dsr: string | null;
  carga: string | null;
}

interface DadosImportacao {
  // Consultas da API podem ser recortadas pelo contrato; não apagam dias já importados.
  preservarMarcacoes?: boolean;
  arquivo: string;
  periodo: string;

  funcionario: {
    nome: string | null;
    numeroFolha: string | null;
    admissao: string | null;
    funcao: string | null;
    departamento: string | null;
  };

  marcacoes: MarcacaoImportada[];
}

type CampoBatidaSecullum =
  | "entrada1"
  | "saida1"
  | "entrada2"
  | "saida2"
  | "entrada3"
  | "saida3";

interface ValoresBatidasSecullum {
  entrada1: string | null;
  saida1: string | null;
  entrada2: string | null;
  saida2: string | null;
  entrada3: string | null;
  saida3: string | null;
}

interface MarcacaoAnteriorSecullum
  extends ValoresBatidasSecullum {
  data: string;
}

function converterDataParaIso(
  valor: string
): string {
  const resultado = valor.match(
    /(\d{2})\/(\d{2})\/(\d{4})/
  );

  if (!resultado) {
    throw new Error(
      `Data inválida: ${valor}`
    );
  }

  const [, dia, mes, ano] =
    resultado;

  const iso=`${ano}-${mes}-${dia}`;
  if(!dataContratoValida(iso))throw new Error(`Data inválida no calendário: ${valor}`);
  return iso;
}

function extrairPeriodo(
  periodo: string
): {
  inicio: string;
  fim: string;
} {
  const datas = periodo.match(
    /\d{2}\/\d{2}\/\d{4}/g
  );

  if (
    !datas ||
    datas.length < 2
  ) {
    throw new Error(
      `Período inválido: ${periodo}`
    );
  }

  return {
    inicio:
      converterDataParaIso(
        datas[0]
      ),

    fim:
      converterDataParaIso(
        datas[1]
      ),
  };
}

function converterHorasParaMinutos(
  valor: string | null
): number | null {
  if (
    !valor ||
    !/^\d+:\d{2}$/.test(
      valor.trim()
    )
  ) {
    return null;
  }

  const [horas, minutos] =
    valor
      .trim()
      .split(":")
      .map(Number);

  return horas * 60 + minutos;
}

function obterTipoOcorrencia(
  valor: string | null
): string | null {
  if (!valor) {
    return null;
  }

  const texto =
    valor.trim().toUpperCase();

  if (texto.includes("FALTA")) {
    return "FALTA";
  }

  if (texto.includes("DECLAR")) {
    return "DECLARACAO";
  }

  if (texto.includes("ATEST")) {
    return "ATESTADO";
  }

  if (texto.includes("COMPENSADO")) {
    return "COMPENSADO";
  }

  if (
    texto.includes(
      "DESCANSO SEMANAL"
    )
  ) {
    return "DSR";
  }

  if (texto.includes("FERIADO")) {
    return "FERIADO";
  }

  if (texto.includes("FOLGA")) {
    return "FOLGA";
  }

  return null;
}

function identificarStatus(
  marcacao: MarcacaoImportada
): string | null {
  const entrada1 =
    obterTipoOcorrencia(
      marcacao.entrada1
    );

  const saida1 =
    obterTipoOcorrencia(
      marcacao.saida1
    );

  const entrada2 =
    obterTipoOcorrencia(
      marcacao.entrada2
    );

  const saida2 =
    obterTipoOcorrencia(
      marcacao.saida2
    );

  const entrada3 =
    obterTipoOcorrencia(
      marcacao.entrada3
    );

  const saida3 =
    obterTipoOcorrencia(
      marcacao.saida3
    );

  const faltaMatutina =
    entrada1 === "FALTA" &&
    saida1 === "FALTA";

  const faltaVespertina =
    entrada2 === "FALTA" &&
    saida2 === "FALTA";

  if (
    faltaMatutina &&
    faltaVespertina
  ) {
    return "FALTA_INTEGRAL";
  }

  if (faltaMatutina) {
    return "FALTA_MATUTINO";
  }

  if (faltaVespertina) {
    return "FALTA_VESPERTINO";
  }

  const tipos = [
    entrada1,
    saida1,
    entrada2,
    saida2,
    entrada3,
    saida3,
  ];

  if (tipos.includes("FALTA")) {
    return "FALTA_A_CONFERIR";
  }

  for (const tipo of tipos) {
    if (tipo) {
      return tipo;
    }
  }

  return null;
}

function normalizarBatida(
  valor: string | null
): string | null {
  if (!valor) {
    return null;
  }

  const valorNormalizado =
    valor.trim();

  if (
    /^\d{2}:\d{2}$/.test(
      valorNormalizado
    )
  ) {
    return valorNormalizado;
  }

  return null;
}

function normalizarValorOriginal(
  valor: string | null
): string | null {
  if (!valor) {
    return null;
  }

  const valorNormalizado =
    valor.trim();

  return valorNormalizado || null;
}

export function salvarImportacao(
  dados: DadosImportacao
): {
  funcionarioId: number;
  cartaoId: number;
  marcacoesSalvas: number;
} {
  if (
    !dados.funcionario.nome ||
    !dados.funcionario.numeroFolha
  ) {
    throw new Error(
      "Funcionário ou número da folha não identificado."
    );
  }

  const periodo =
    extrairPeriodo(
      dados.periodo
    );

  database.exec("BEGIN");

  try {
    database
      .prepare(`
        INSERT INTO funcionarios (
          numero_folha,
          nome,
          admissao,
          funcao,
          departamento
        )
        VALUES (?, ?, ?, ?, ?)

        ON CONFLICT(numero_folha)
        DO UPDATE SET
          nome = excluded.nome,
          admissao = excluded.admissao,
          funcao = excluded.funcao,
          departamento =
            excluded.departamento,
          atualizado_em =
            CURRENT_TIMESTAMP
      `)
      .run(
        dados.funcionario.numeroFolha,
        dados.funcionario.nome,

        dados.funcionario.admissao
          ? converterDataParaIso(
              dados.funcionario.admissao
            )
          : null,

        dados.funcionario.funcao,
        dados.funcionario.departamento
      );

    const funcionario = database
      .prepare(`
        SELECT id
        FROM funcionarios
        WHERE numero_folha = ?
      `)
      .get(
        dados.funcionario.numeroFolha
      ) as {
        id: number;
      } | undefined;

    if (!funcionario) {
      throw new Error(
        "Não foi possível localizar o funcionário salvo."
      );
    }

        /*
     * Uma competência representa somente
     * um cartão por funcionário e mês.
     *
     * Um cartão parcial e um cartão mensal
     * completo devem atualizar o mesmo
     * registro.
     */
    const competencia =
      periodo.inicio.slice(0, 7);

    const cartaoExistente = database
      .prepare(`
        SELECT id
        FROM cartoes_importados
        WHERE funcionario_id = ?
          AND substr(
            periodo_inicio,
            1,
            7
          ) = ?
        ORDER BY
          CASE
            WHEN periodo_inicio = ?
              AND periodo_fim = ?
            THEN 0
            ELSE 1
          END,
          importado_em DESC,
          id DESC
        LIMIT 1
      `)
      .get(
        funcionario.id,
        competencia,
        periodo.inicio,
        periodo.fim
      ) as {
        id: number;
      } | undefined;

    let cartaoId: number;

    if (cartaoExistente) {
      cartaoId =
        cartaoExistente.id;

      /*
       * Remove cartões duplicados da
       * mesma competência. As marcações
       * vinculadas são removidas por
       * ON DELETE CASCADE.
       */
      if (!dados.preservarMarcacoes) database
        .prepare(`
          DELETE FROM cartoes_importados
          WHERE funcionario_id = ?
            AND substr(
              periodo_inicio,
              1,
              7
            ) = ?
            AND id <> ?
        `)
        .run(
          funcionario.id,
          competencia,
          cartaoId
        );

      database
        .prepare(`
          UPDATE cartoes_importados
          SET
            arquivo_original = ?,
            periodo_inicio = ?,
            periodo_fim = ?,
            importado_em =
              CURRENT_TIMESTAMP
          WHERE id = ?
        `)
        .run(
          dados.arquivo,
          periodo.inicio,
          periodo.fim,
          cartaoId
        );
    } else {
      const resultadoCartao =
        database
          .prepare(`
            INSERT INTO cartoes_importados (
              funcionario_id,
              arquivo_original,
              periodo_inicio,
              periodo_fim
            )
            VALUES (?, ?, ?, ?)
          `)
          .run(
            funcionario.id,
            dados.arquivo,
            periodo.inicio,
            periodo.fim
          );

      cartaoId =
        Number(
          resultadoCartao.lastInsertRowid
        );
    }

    const cartao = {
  id: cartaoId,
};

/*
 * Carrega as batidas anteriores antes
 * de removê-las. Elas serão comparadas
 * com a nova resposta do Secullum.
 */
const marcacoesAnteriores =
  database
    .prepare(`
      SELECT
        data,

        COALESCE(
          entrada_1_original,
          entrada_1
        ) AS entrada1,

        COALESCE(
          saida_1_original,
          saida_1
        ) AS saida1,

        COALESCE(
          entrada_2_original,
          entrada_2
        ) AS entrada2,

        COALESCE(
          saida_2_original,
          saida_2
        ) AS saida2,

        COALESCE(
          entrada_3_original,
          entrada_3
        ) AS entrada3,

        COALESCE(
          saida_3_original,
          saida_3
        ) AS saida3

      FROM marcacoes_secullum
      WHERE cartao_id = ?
    `)
    .all(
      cartao.id
    ) as unknown as
      MarcacaoAnteriorSecullum[];

const marcacoesAnterioresPorData =
  new Map(
    marcacoesAnteriores.map(
      (marcacao) => [
        marcacao.data,
        marcacao,
      ]
    )
  );

if (!dados.preservarMarcacoes) database
  .prepare(`
    DELETE FROM marcacoes_secullum
    WHERE cartao_id = ?
  `)
  .run(cartao.id);

const inserirMarcacao =
  database.prepare(`
    INSERT INTO marcacoes_secullum (
      cartao_id,
      funcionario_id,
      data,
      status_dia,

      entrada_1,
      saida_1,
      entrada_2,
      saida_2,
      entrada_3,
      saida_3,

      entrada_1_original,
      saida_1_original,
      entrada_2_original,
      saida_2_original,
      entrada_3_original,
      saida_3_original,

      horas_normais_minutos,
      horas_extras_minutos,
      faltas_minutos,
      dsr_minutos,
      carga_minutos
    )
    VALUES (
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?
    )
    ON CONFLICT(cartao_id, data) DO UPDATE SET
      status_dia=excluded.status_dia,
      entrada_1=excluded.entrada_1, saida_1=excluded.saida_1,
      entrada_2=excluded.entrada_2, saida_2=excluded.saida_2,
      entrada_3=excluded.entrada_3, saida_3=excluded.saida_3,
      entrada_1_original=excluded.entrada_1_original, saida_1_original=excluded.saida_1_original,
      entrada_2_original=excluded.entrada_2_original, saida_2_original=excluded.saida_2_original,
      entrada_3_original=excluded.entrada_3_original, saida_3_original=excluded.saida_3_original,
      horas_normais_minutos=excluded.horas_normais_minutos, horas_extras_minutos=excluded.horas_extras_minutos,
      faltas_minutos=excluded.faltas_minutos, dsr_minutos=excluded.dsr_minutos, carga_minutos=excluded.carga_minutos
  `);

const inserirAjuste =
  database.prepare(`
    INSERT INTO ajustes_secullum (
      funcionario_id,
      competencia,
      data_marcacao,
      campos_alterados_json,
      valores_anteriores_json,
      valores_novos_json,
      quantidade_campos_alterados
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

const camposBatidas:
  CampoBatidaSecullum[] = [
    "entrada1",
    "saida1",
    "entrada2",
    "saida2",
    "entrada3",
    "saida3",
  ];

for (
  const marcacao of
  dados.marcacoes
) {
  const dataMarcacao =
    converterDataParaIso(
      marcacao.data
    );

  const valoresNovos:
    ValoresBatidasSecullum = {
      entrada1:
        normalizarValorOriginal(
          marcacao.entrada1
        ),

      saida1:
        normalizarValorOriginal(
          marcacao.saida1
        ),

      entrada2:
        normalizarValorOriginal(
          marcacao.entrada2
        ),

      saida2:
        normalizarValorOriginal(
          marcacao.saida2
        ),

      entrada3:
        normalizarValorOriginal(
          marcacao.entrada3
        ),

      saida3:
        normalizarValorOriginal(
          marcacao.saida3
        ),
    };

  const valoresAnteriores =
    marcacoesAnterioresPorData.get(
      dataMarcacao
    );

  /*
   * A ausência de valor anterior indica
   * primeira importação daquele dia.
   * Portanto, não deve ser considerada
   * um ajuste.
   */
  if (valoresAnteriores) {
    const camposAlterados =
      camposBatidas.filter(
        (campo) =>
          valoresAnteriores[campo] !==
          valoresNovos[campo]
      );

    if (camposAlterados.length > 0) {
      const valoresAnterioresJson:
        Partial<ValoresBatidasSecullum> =
          {};

      const valoresNovosJson:
        Partial<ValoresBatidasSecullum> =
          {};

      for (
        const campo of
        camposAlterados
      ) {
        valoresAnterioresJson[campo] =
          valoresAnteriores[campo];

        valoresNovosJson[campo] =
          valoresNovos[campo];
      }

      inserirAjuste.run(
        funcionario.id,
        competencia,
        dataMarcacao,
        JSON.stringify(
          camposAlterados
        ),
        JSON.stringify(
          valoresAnterioresJson
        ),
        JSON.stringify(
          valoresNovosJson
        ),
        camposAlterados.length
      );
    }
  }

    inserirMarcacao.run(
    cartao.id,
    funcionario.id,
    dataMarcacao,

    identificarStatus(
      marcacao
    ),

    normalizarBatida(
      marcacao.entrada1
    ),

    normalizarBatida(
      marcacao.saida1
    ),

    normalizarBatida(
      marcacao.entrada2
    ),

    normalizarBatida(
      marcacao.saida2
    ),

    normalizarBatida(
      marcacao.entrada3
    ),

    normalizarBatida(
      marcacao.saida3
    ),

    valoresNovos.entrada1,
    valoresNovos.saida1,
    valoresNovos.entrada2,
    valoresNovos.saida2,
    valoresNovos.entrada3,
    valoresNovos.saida3,

    converterHorasParaMinutos(
      marcacao.horasNormais
    ),

    converterHorasParaMinutos(
      marcacao.horasExtras
    ),

    converterHorasParaMinutos(
      marcacao.faltas
    ),

    converterHorasParaMinutos(
      marcacao.dsr
    ),

    converterHorasParaMinutos(
      marcacao.carga
    )
  );
}

database.exec("COMMIT");

return {
  funcionarioId:
    funcionario.id,

  cartaoId:
    cartao.id,

  marcacoesSalvas:
    dados.marcacoes.length,
};
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}
