import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync('public/pendencias.html','utf8');
const codigo=html.slice(html.indexOf('    function descreverPendencia('),html.indexOf('    async function copiarTexto('));
function gerar(pendencias){
 const ctx=vm.createContext({campoMes:{value:'9'},campoAno:{value:'2025'},formatarData:d=>d.split('-').reverse().join('/')});
 vm.runInContext(codigo,ctx);return ctx.montarMensagemAgrupada(pendencias);
}
test('grupo usa nomes completos, datas ordenadas sem repeticao e competencia selecionada',()=>{
 const pessoa={funcionarioId:1,funcionarioNome:'Cristian Victor da Silva Macedo',tipo:'BATIDAS_INCOMPLETAS'};
 const texto=gerar([{...pessoa,data:'2025-09-19'},{...pessoa,data:'2025-08-29'},{...pessoa,data:'2025-09-19'}]);
 assert.match(texto,/competência 09\/2025/);
 assert.match(texto,/CRISTIAN VICTOR DA SILVA MACEDO: ajuste necessário em 29\/08\/2025; 19\/09\/2025\./);
 assert.doesNotMatch(texto,/@|entrada 1|saída 2|INDETERMINADA/);
 assert.equal(texto.match(/19\/09\/2025/g).length,1);
});
test('sem pendencias nao gera mensagem',()=>assert.equal(gerar([]),''));
test('pessoas sao separadas por linha em branco',()=>{
 const texto=gerar([{funcionarioId:1,funcionarioNome:'Ana Completa',data:'2026-10-01'}, {funcionarioId:2,funcionarioNome:'Bia Completa',data:'2026-10-02'}]);
 assert.match(texto,/01\/10\/2026\.\n\nBIA COMPLETA/);
});
