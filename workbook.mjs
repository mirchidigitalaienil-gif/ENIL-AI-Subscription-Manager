import ExcelJS from 'exceljs';
import { currencies, statuses } from './public/shared.mjs';

export const sheets = {
  Teams: ['Team'],
  Users: ['Name','Email','Team','Role'],
  Subscriptions: ['Tool','Vendor','Plan','Team','Owner email','Start date','End date','Renewal date','Billing cycle','Cost','Currency','Seats','Status'],
  Allocations: ['Tool','Plan','Owner email','Team','Seats'],
  Licenses: ['Tool','Plan','Owner email','User email','License role','License status','Last active'],
  Applications: ['Application','Features','Team','Owner email','Application status']
};
export const options = {
  Role:['Member','Viewer','Team Lead'], Status:statuses, Currency:currencies, 'Billing cycle':['Monthly','Annual'],
  'License role':['Admin','Member','Viewer'], 'License status':['Active','Revoked'],
  'Application status':['In development','Active','Retired']
};

export async function template() {
  const book = new ExcelJS.Workbook();
  const guide = book.addWorksheet('Instructions');
  guide.getColumn(1).width = 112;
  for (const line of [
    'ENIL AI    /    Bulk import',
    'Fill only the sheets you need. Keep sheet names and headers. Use one row per record.',
    'Use existing teams and users or create them in this workbook. New users have no password.',
    'Use Member, Viewer or Team Lead. Set passwords and elevated roles individually in Users after import.',
    'Owners must belong to the owning team. Enter dates as YYYY-MM-DD and numeric costs without symbols.',
    'Identify subscriptions by Tool + Plan + Owner email. Use the same values on Allocations and Licenses.',
    'Last active and renewal date are optional. Use one allocation per tool and team, and one license per tool and person.',
    'Import creates records only. Duplicates and invalid rows cancel the entire import. Use values, not formulas.',
    'Maximum 2,000 records and 3 MB per workbook.'
  ]) guide.addRow([line]).height = 24;
  for (const [name, headers] of Object.entries(sheets)) {
    const sheet = book.addWorksheet(name, {views:[{state:'frozen',ySplit:1}]});
    sheet.addRow(headers);
    sheet.autoFilter = {from:'A1',to:{row:1,column:headers.length}};
    headers.forEach((header,index) => {
      const col = sheet.getColumn(index+1);
      col.width = header.includes('email') || header === 'Features' ? 36 : 23;
      if (header.endsWith('date') || header === 'Last active') col.numFmt = 'yyyy-mm-dd';
      if (options[header]) sheet.dataValidations.add(col.letter+'2:'+col.letter+'2001',{
        type:'list', formulae:['"'+options[header].join(',')+'"'],showErrorMessage:true,error:'Choose a listed value.'
      });
    });
  }
  book.eachSheet(sheet => {
    const row = sheet.getRow(1);
    row.height = 30;
    row.font = {bold:true,color:{argb:'FFFFFFFF'}};
    row.fill = {type:'pattern',pattern:'solid',fgColor:{argb:'FF6243CA'}};
    row.alignment = {vertical:'middle'};
  });
  return book.xlsx.writeBuffer();
}

export async function records(bytes) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes, {ignoreNodes:['dataValidations','drawings','picture','extLst']});
  const rows = [];
  for (const sheet of book.worksheets) {
    if (sheet.name !== 'Instructions' && !Object.hasOwn(sheets,sheet.name)) throw Error('Unknown sheet: '+sheet.name);
  }
  for (const [name, headers] of Object.entries(sheets)) {
    const sheet = book.getWorksheet(name);
    if (!sheet) continue;
    if (headers.some((key,i) => sheet.getRow(1).getCell(i+1).text.trim() !== key)) throw Error(name+': use the template headers in order.');
    sheet.eachRow((row,index) => {
      if (index === 1) return;
      const label = name+' row '+index;
      if (row.cellCount > headers.length) throw Error(label+': unexpected columns.');
      const values = headers.map((key,i) => {
        const value = row.getCell(i+1).value;
        if (value instanceof Date) return value.toISOString().slice(0,10);
        if (value && typeof value === 'object') throw Error(label+': use plain values in '+key+'.');
        return String(value ?? '').trim();
      });
      if (!values.some(Boolean)) return;
      const missing = headers.find((key,i) => !values[i] && !['Last active','Renewal date'].includes(key));
      if (missing) throw Error(label+': missing '+missing+'.');
      rows.push({name,label,values});
      if (rows.length > 2000) throw Error('Maximum 2,000 records per workbook.');
    });
  }
  if (!rows.length) throw Error('Add records to the template before importing.');
  return rows;
}


export async function inspectWorkbook(bytes) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes, {ignoreNodes:['dataValidations','drawings','picture','extLst']});
  const tabs = [];
  let cells = 0;
  let size = 0;
  for (const sheet of book.worksheets) {
    if (sheet.state === 'hidden' || sheet.state === 'veryHidden') continue;
    const rows = [];
    sheet.eachRow((row,index) => {
      const values = [];
      row.eachCell((cell,column) => {
        if (++cells > 150000 || column > 256) throw Error('Use at most 256 columns and 150,000 populated cells.');
        let value = cell.value;
        if (cell.type === ExcelJS.ValueType.Formula) value = cell.result ?? '#Missing formula result';
        if (value instanceof Date) value = value.toISOString().slice(0,10);
        else if (typeof value === 'object') value = value?.error || cell.text;
        const text = String(value ?? '').trim();
        size += text.length;
        if (size > 6000000) throw Error('Workbook contains too much text. Split it into smaller files.');
        values[column-1] = text;
      });
      if (values.some(Boolean)) rows.push({index,values});
    });
    if (rows.length && !(sheet.name === 'Instructions' && rows[0].values[0]?.startsWith('ENIL AI'))) {
      tabs.push({name:sheet.name,rows});
    }
  }
  if (!tabs.length) throw Error('No visible rows found.');
  return {tabs,sheets,options};
}
