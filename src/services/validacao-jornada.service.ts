export class CamposJornadaError extends Error {
  constructor(public campos: Record<string,string>) {super(Object.values(campos).join(" "));}
}

export function validarHorariosJornada(dados: {entrada1?:string|null;saida1?:string|null;entrada2?:string|null;saida2?:string|null;entrada3?:string|null;saida3?:string|null}, completa = false): void {
  const campos:Record<string,string>={};
  const pares = [["entrada1","saida1"],["entrada2","saida2"],["entrada3","saida3"]] as const;
  for(const [entrada,saida] of pares){
    for(const campo of [entrada,saida])if(dados[campo] && !/^([01]\d|2[0-3]):[0-5]\d$/.test(dados[campo]!))campos[campo]=`${campo}: informe um horário válido.`;
    if(completa && Boolean(dados[entrada])!==Boolean(dados[saida]))campos[dados[entrada]?saida:entrada]=`${entrada}/${saida}: complete o par antes de conferir.`;
    if(dados[entrada] && dados[saida] && dados[entrada]!>=dados[saida]!)campos[saida]=`${saida}: deve ser posterior à entrada. Jornada atravessando meia-noite não é suportada neste cadastro.`;
  }
  if(completa && !dados.entrada1 && !dados.entrada2 && !dados.entrada3)campos.entrada1="Informe pelo menos um par de horários completo antes de conferir.";
  if(dados.saida1 && dados.entrada2 && dados.entrada2<dados.saida1)campos.entrada2="O segundo período não pode se sobrepor ao primeiro.";
  if(dados.saida3 && (dados.saida2||dados.saida1) && dados.entrada3 && dados.entrada3<(dados.saida2||dados.saida1)!)campos.entrada3="O terceiro período não pode se sobrepor aos anteriores.";
  if(Object.keys(campos).length)throw new CamposJornadaError(campos);
}
