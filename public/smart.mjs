const aliases = {
  Tool:'ai tool|tool name|subscription name|software|product|ai tools|application name|ai tool name|software name|subscription|platform',
  Vendor:'provider|supplier|company|vendor name',
  Plan:'tier|plan tier|plan name|subscription plan|subscription type|package',
  Team:'department|dept|team name|business unit|division|department name',
  'Owner email':'owner|owner email id|subscription owner|poc email|team lead email|owner mail|email of owner',
  'Start date':'start|from|subscription start date|purchase date|activation date|valid from',
  'End date':'expiry|expiration date|expiry date|subscription end date|valid till|valid until|end',
  'Renewal date':'renewal|next renewal|next renewal date|next billing date|renew date',
  'Billing cycle':'billing|frequency|billing frequency|cycle|monthly yearly|payment frequency',
  Cost:'cost per cycle|amount|price|subscription cost|billing amount|cost inr|amount inr|cost usd|monthly cost|annual cost',
  Currency:'currency code|ccy',Seats:'seats purchased|number of seats|no of users|no of seats|licenses|total seats|purchased seats|allocated seats',
  Status:'subscription status|current status',Name:'employee name|user name|full name|member name',
  Email:'email id|user email|employee email|email address|work email',Role:'user role|access level',
  'User email':'email|email id|employee email|member email','License role':'role','License status':'status',
  'Last active':'last active date|last used',Application:'app|app name|application name',Features:'built in features|description',
  'Application status':'status'
};
const key = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g,'');
const matches = (field,header) => [field,...(aliases[field] || '').split('|')].some(label => label && key(label) === key(header));

function mapping(tab,headers) {
  const source = tab.rows[tab.header].values;
  return headers.map(field => source.findIndex(value => value && matches(field,value)));
}

function detect(tab,sheets) {
  let best = -1;
  for (const [header,row] of tab.rows.slice(0,25).entries()) {
    for (const [type,fields] of Object.entries(sheets)) {
      const matched = fields.filter(field => row.values.some(value => value && matches(field,value))).length;
      const named = key(tab.name) === key(type);
      const singleTeam = type === 'Teams' && row.values.filter(Boolean).length === 1;
      const score = matched && (named || singleTeam || matched >= 2) ? matched + (named ? 3 : 0) : 0;
      if (score > best) {
        best = score;
        tab.header = header;
        tab.type = score ? type : '';
      }
    }
  }
  if (!tab.type || tab.rows.length <= tab.header+1) tab.type = '';
  tab.map = mapping(tab,sheets[tab.type] || []);
  tab.defaults = {};
}

function normalize(field,raw,options,order,users) {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  if (field === 'Owner email' && !value.includes('@')) {
    const people = users.filter(user => user.name.toLowerCase() === value.toLowerCase());
    if (people.length === 1) return people[0].email;
  }
  if (field === 'Cost' || field === 'Seats') {
    const cleaned = value.replace(/^(INR|USD|EUR|GBP|₹|£|€|\$)\s*/i,'');
    return /^\d{1,3}(,\d{2,3})*,\d{3}(\.\d+)?$/.test(cleaned) ? cleaned.replaceAll(',','') : cleaned;
  }
  if (field.endsWith('date') || field === 'Last active') {
    const parts = value.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/);
    if (parts) {
      const [,a,b,year] = parts;
      const [month,day] = order === 'DMY' ? [b,a] : [a,b];
      return [year,month.padStart(2,'0'),day.padStart(2,'0')].join('-');
    }
  }
  if (field === 'Billing cycle') {
    if (['yearly','annually','year','annual'].includes(key(value))) return 'Annual';
    if (['monthly','month'].includes(key(value))) return 'Monthly';
  }
  if (field === 'Role' && key(value) === 'manager') return 'Team Lead';
  return options[field]?.find(item => key(item) === key(value)) || value;
}

export function smartImport(root,book,users,helpers) {
  const {esc,select,api,complete} = helpers;
  const {tabs,sheets,options} = book;
  for (const tab of tabs) detect(tab,sheets);
  let active = 0;
  let order = 'DMY';
  let rows = [];
  let page = 0;
  let checked = false;
  let busy = false;
  const size = 20;
  const pairs = values => values.map(value => [value,value]);
  const action = (label,id,style='secondary') => `<button type="button" class="button ${style}" data-step="${id}">${label}</button>`;
  const message = text => {
    const output = root.querySelector('[role=status]');
    output.textContent = text;
    output.hidden = !text;
  };
  function configure() {
    const tab = tabs[active];
    const fields = sheets[tab.type] || [];
    const headers = Array.from(tab.rows[tab.header].values,(value,index) => [index,`${index+1}. ${value || 'Untitled'}`]);
    const sample = tab.rows[tab.header+1]?.values || [];
    root.innerHTML = `<h2>Match columns</h2>
      <p class="form-help">Review every worksheet. All included sheets will be processed together. Use a fallback for missing values or empty cells.</p>
      <div class="report-actions">${tabs.map((item,i) => action(esc(item.name)+' · '+(item.type || 'Skipped'),'tab-'+i,i === active ? 'primary':'secondary')).join('')}</div>
      <div class="report-actions"><label>Import as ${select('type',pairs([...Object.keys(sheets),'Skip sheet']),tab.type || 'Skip sheet')}</label>
      <label>Header row ${select('header',tab.rows.map((row,i) => [i,'Row '+row.index]),tab.header)}</label>
      <label>Text dates ${select('order',[['DMY','DD/MM/YYYY'],['MDY','MM/DD/YYYY']],order)}</label></div>
      ${fields.length ? `<div class="table-scroll"><table><thead><tr><th>Field</th><th>Excel column</th><th>First value</th><th>Fallback</th></tr></thead><tbody>
      ${fields.map((field,i) => `<tr><td>${esc(field)}</td><td>${select('map-'+i,[[-1,'Unmapped'],...headers],tab.map[i],'',`aria-label="${field} column"`)}</td>
      <td>${esc(sample[tab.map[i]] || '—')}</td><td><input aria-label="${field} fallback" name="default-${i}" value="${esc(tab.defaults[i])}" placeholder="${field.endsWith('date') ? 'YYYY-MM-DD':'Optional'}"></td></tr>`).join('')}</tbody></table></div>` : ''}
      <div role="status" hidden></div><div class="report-actions">${action('Preview data','preview','primary')}${action('Choose another file','reset')}</div>`;
  }
  function build() {
    rows = [];
    for (const name of Object.keys(sheets)) {
      for (const tab of tabs.filter(item => item.type === name)) {
        for (const row of tab.rows.slice(tab.header+1)) {
          const values = sheets[name].map((field,i) => normalize(field,row.values[tab.map[i]] || tab.defaults[i],options,order,users));
          rows.push({name,values,label:tab.name+' · '+row.index,include:true});
        }
      }
    }
    if (!rows.length || rows.length > 2000) return message('Include 1 to 2,000 records. Skip unrelated sheets.');
    page = 0;
    checked = false;
    preview();
  }
  function preview() {
    const selected = rows.filter(row => row.include);
    const errors = selected.filter(row => row.error);
    const pages = Math.ceil(rows.length/size);
    root.innerHTML = `<h2>Preview data</h2><p class="form-help">Edit a value or uncheck rows to exclude them. Returning to mapping rebuilds this preview.</p>
      <div class="report-actions">${action('Back to mapping','back')}${action('Check rows','check')}${action('Confirm import','confirm','primary')}</div>
      <div role="status">${selected.length} selected · ${errors.length ? errors.length+' rows need attention' : checked ? 'Ready to import' : 'Check rows before importing'}</div>
      ${rows.slice(page*size,(page+1)*size).map((row,offset) => {
        const index = page*size+offset;
        return `<details class="import-row" ${row.error ? 'open':''}><summary><input type="checkbox" aria-label="Include row ${index+1}" data-include="${index}" ${row.include?'checked':''}>
          ${esc(row.label)} · ${row.name} · <strong>${esc(row.values.slice(0,4).filter(Boolean).join(' · '))}</strong>
          ${row.error ? `<span class="form-message">${esc(row.error)}</span>` : ''}</summary>
          <div class="form-grid">${sheets[row.name].map((field,i) => `<label class="field">${field}<input data-row="${index}" data-field="${i}" value="${esc(row.values[i])}"></label>`).join('')}</div></details>`;
      }).join('')}
      <div class="report-actions">${page ? action('Previous','prev'):''} Page ${page+1} of ${pages} ${page+1<pages ? action('Next','next'):''}</div>`;
    root.querySelector('[data-step=confirm]').disabled = !checked || errors.length > 0 || !selected.length;
  }
  root.oninput = event => {
    const el = event.target;
    if (el.name.startsWith('default-')) tabs[active].defaults[el.name.slice(8)] = el.value;
    else if (el.dataset.row !== undefined || el.dataset.include !== undefined) {
      if (el.dataset.row !== undefined) {
        const row = rows[el.dataset.row];
        row.values[el.dataset.field] = el.value;
        el.closest('details').querySelector('strong').textContent = row.values.slice(0,4).filter(Boolean).join(' · ');
      }
      else rows[el.dataset.include].include = el.checked;
      checked = false;
      root.querySelector('[data-step=confirm]').disabled = true;
      message(rows.filter(row => row.include).length+' selected · Check rows again to validate changes.');
    }
  };
  root.onchange = event => {
    const {name,value} = event.target;
    const tab = tabs[active];
    if (name === 'order') order = value;
    else if (name === 'type' || name === 'header') {
      if (name === 'type') {
        tab.type = value === 'Skip sheet' ? '' : value;
        tab.defaults = {};
      } else tab.header = Number(value);
      tab.map = mapping(tab,sheets[tab.type] || []);
    } else if (name.startsWith('map-')) tab.map[name.slice(4)] = Number(value);
    else return;
    configure();
  };
  root.onclick = async event => {
    const step = event.target.dataset.step;
    if (!step || busy) return;
    if (step === 'reset') return location.reload();
    if (step.startsWith('tab-')) active = Number(step.slice(4));
    if (step.startsWith('tab-') || step === 'back') return configure();
    if (step === 'preview') return build();
    if (step === 'next' || step === 'prev') {
      page += step === 'next' ? 1 : -1;
      preview();
      return root.scrollIntoView();
    }
    if (step !== 'check' && step !== 'confirm') return;
    if (step === 'confirm' && !checked) return;
    busy = true;
    root.inert = true;
    message(step === 'check' ? 'Checking rows…' : 'Importing…');
    try {
      const selected = rows.filter(row => row.include);
      const result = await api('/api/import/'+step,'POST',{rows:selected.map(({name,values}) => ({name,values}))});
      if (!result.problems.length && step === 'confirm') return await complete(result.count);
      rows.forEach(row => { row.error = ''; });
      for (const issue of result.problems) selected[issue.index].error = issue.message;
      checked = !result.problems.length;
      if (!checked) page = Math.floor(rows.indexOf(selected[result.problems[0].index])/size);
      preview();
    } catch (error) { message(error.message); }
    finally { busy = false; root.inert = false; }
  };
  configure();
}
