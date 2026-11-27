import type { FormacaoEquipe } from "../database/formacao.repository.js";

type FormacaoComPeriodo = Pick<
  FormacaoEquipe,
  "dataInicio" | "dataFimPrevista" | "dataFim"
> & {
  obras?: Array<{ dataInicio: string; dataFimPrevista: string }>;
};

export function formacaoNoPeriodo(
  formacao: FormacaoComPeriodo,
  inicio: string,
  fim: string
): boolean {
  if (!formacao.obras?.length) {
    const termino = formacao.dataFim ?? formacao.dataFimPrevista ?? "9999-12-31";
    return formacao.dataInicio <= fim && termino >= inicio;
  }

  const ultimaPrevisao = formacao.obras.reduce(
    (maior, obra) => obra.dataFimPrevista > maior ? obra.dataFimPrevista : maior,
    formacao.obras[0].dataFimPrevista
  );

  return formacao.obras.some((obra) => {
    let termino = obra.dataFimPrevista;

    // O encerramento real limita todas as obras e pode estender a última.
    if (formacao.dataFim && (
      formacao.dataFim < termino || termino === ultimaPrevisao
    )) {
      termino = formacao.dataFim;
    }

    return obra.dataInicio <= termino && obra.dataInicio <= fim && termino >= inicio;
  });
}
