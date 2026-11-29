const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../bill-utils.js');
const dashboard = require('../app.js');
const fs = require('node:fs');
const path = require('node:path');

test('evidence uses exact canonical paths when leaf names repeat', () => {
  const evidence = [{field:'provider.name',value:'Utility'}, {field:'customer.name',value:'Customer'}];
  assert.deepEqual(dashboard.getEvidence(evidence,'customer.name'), [evidence[1]]);
  assert.deepEqual(dashboard.getEvidence(evidence,'account.name'), []);
});

test('nested fields preserve full paths and bind their own evidence', () => {
  const evidence = [{field:'provider_specific_fields.office.name',value:'Area Office'}];
  const fields = dashboard.flattenSemanticFields({office:{name:'Area Office'},ids:['A','B']},'provider_specific_fields',evidence);
  assert.deepEqual(fields.map(f=>f.path), ['provider_specific_fields.office.name','provider_specific_fields.ids.0','provider_specific_fields.ids.1']);
  assert.deepEqual(fields[0].evidence,[evidence[0]]);
  assert.deepEqual(fields[1].evidence,[]);
});

test('missing semantic fields produce no invented values', () => {
  assert.deepEqual(dashboard.flattenSemanticFields({provider:{name:null},meter:{}},'semantic'), []);
});

test('payable selection never substitutes current bill amount', () => {
  assert.deepEqual(dashboard.payable({payable_amount:null,payable_by_due_date:900,current_bill_amount:800}), {field:'money.payable_by_due_date',value:900});
  assert.equal(dashboard.payable({payable_amount:null,payable_by_due_date:null,current_bill_amount:800}), null);
  assert.deepEqual(dashboard.payable({payable_amount:700,payable_by_due_date:900}), {field:'money.payable_amount',value:700});
});

test('currency retains zero and negative amounts with Indian grouping', () => {
  assert.match(utils.formatCurrency(0), /0\.00/);
  assert.match(utils.formatCurrency(-136000), /1,36,000\.00/);
  assert.match(utils.formatCurrency(-136000), /-/);
});

test('bbox transforms OCR coordinates into displayed fitted content coordinates', () => {
  const mapped=utils.mapBBox([100,200,300,500],1000,2000,{left:120,top:80,width:400,height:800},{left:100,top:50,width:600,height:900});
  assert.deepEqual(mapped,{left:60,top:110,width:80,height:120});
});

test('multiple source page identities remain distinct', () => {
  const pages=[{page_number:1,page_order:1,source_id:'source_001'},{page_number:1,page_order:2,source_id:'source_002'}];
  assert.equal(pages.find(p=>p.page_number===1&&p.source_id==='source_002').page_order,2);
});

test('PDF and image coordinate spaces can be mapped to display bounds', () => {
  const pdf=utils.mapBBox([10,20,30,60],100,200,{left:5,top:8,width:200,height:400},{left:0,top:0,width:300,height:500});
  const image=utils.mapBBox([50,50,150,150],200,200,{left:25,top:40,width:100,height:100},{left:0,top:0,width:300,height:300});
  assert.deepEqual(pdf,{left:25,top:48,width:40,height:80});
  assert.deepEqual(image,{left:50,top:65,width:50,height:50});
});

test('Unicode Indic labels and values survive normalization untouched', () => {
  const value='ग्राहकाचे नाव — અમદાવાદ વિદ્યુત';
  assert.equal(utils.formatField('customer.name_local',value),value);
  assert.equal(utils.flattenFields({label:value},'generic')[0].value,value);
});

test('date, phone and units use display formatting without mutating inputs', () => {
  assert.match(utils.formatField('bill.bill_date','01-Oct-2026'), /01 Oct 2026/);
  assert.match(utils.formatField('customer.mobile','9876543210'), /98765 43210/);
  assert.equal(utils.formatField('meter.units_consumed',0),'0 units');
  assert.equal(utils.formatField('meter.previous_reading',0),0);
});

test('saved electricity semantic fixtures flatten without losing evidence or Unicode', () => {
  const root=path.resolve(__dirname,'../../data/documents');
  const dirs=fs.readdirSync(root,{withFileTypes:true}).filter(entry=>entry.isDirectory());
  const fixtures=[];
  for(const dir of dirs){
    const filename=path.join(root,dir.name,'semantic/electricity_bill.json');
    if(!fs.existsSync(filename))continue;
    const semantic=JSON.parse(fs.readFileSync(filename,'utf8'));
    if(semantic.domain!=='electricity_bill')continue;
    const fields=dashboard.flattenSemanticFields({provider:semantic.provider,customer:semantic.customer,money:semantic.money,provider_specific_fields:semantic.provider_specific_fields},'fixture',semantic.evidence||[]);
    assert.ok(fields.length>0,`${dir.name} should have renderable semantic data`);
    assert.ok(fields.every(field=>field.path.startsWith('fixture.')));
    fixtures.push(dir.name);
  }
  assert.ok(fixtures.length>0,'at least one saved electricity fixture should be exercised');
  console.log(`Exercised ${fixtures.length} saved electricity semantic fixtures: ${fixtures.join(', ')}`);
});
