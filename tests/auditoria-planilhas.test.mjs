import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { readSheet } from 'read-excel-file/node';

test('A16 ExcelJS exporta e reimporta dados, fórmulas, estilos e ícones que usam uuid v4',async()=>{
  const workbook=new ExcelJS.Workbook(),aba=workbook.addWorksheet('SINTETICO');
  aba.addRows([['Data','Pessoa','Horas'],['24/10/2026','TESTE',8],['25/10/2026','OUTRO TESTE',4]]);
  aba.getCell('C4').value={formula:'SUM(C2:C3)',result:12};aba.getCell('A1').font={bold:true};
  aba.addConditionalFormatting({ref:'C2:C3',rules:[{type:'iconSet',iconSet:'3Stars',cfvo:[{type:'percent',value:0},{type:'percent',value:33},{type:'percent',value:67}]}]});
  const buffer=Buffer.from(await workbook.xlsx.writeBuffer());
  const linhas=await readSheet(buffer);assert.equal(linhas[1][0],'24/10/2026');assert.equal(linhas[2][2],4);
  const copia=new ExcelJS.Workbook();await copia.xlsx.load(buffer);assert.equal(copia.getWorksheet('SINTETICO').getCell('C4').value.result,12);
  assert.equal(copia.getWorksheet('SINTETICO').getCell('A1').font.bold,true);
  assert.equal(copia.getWorksheet('SINTETICO').conditionalFormattings[0].rules[0].iconSet,'3Stars');
});
