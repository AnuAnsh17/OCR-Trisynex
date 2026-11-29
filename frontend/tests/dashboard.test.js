const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const utils = require('../bill-utils.js');
global.BillUtils = utils;
const dashboard = require('../app.js');
const i18n = require('../i18n');
const languages = require('../i18n/languages');
const apiFixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/electricity-bill-api.json'), 'utf8'));

test('evidence matching uses exact canonical paths when leaf names repeat', () => {
  const evidence = [{field:'provider.name',value:'Utility'}, {field:'customer.name',value:'Customer'}];
  assert.deepEqual(dashboard.getEvidence(evidence,'customer.name'), [evidence[1]]);
  assert.deepEqual(dashboard.getEvidence(evidence,'account.name'), []);
});

test('nested fields preserve full paths and bind only their exact evidence', () => {
  const evidence = [{field:'provider_specific_fields.office.name',value:'Area Office'}];
  const fields = dashboard.flattenSemanticFields({office:{name:'Area Office'},ids:['A','B']},'provider_specific_fields',evidence);
  assert.deepEqual(fields.map(f=>f.path), ['provider_specific_fields.office.name','provider_specific_fields.ids.0','provider_specific_fields.ids.1']);
  assert.deepEqual(fields[0].evidence,[evidence[0]]);
  assert.deepEqual(fields[1].evidence,[]);
});

test('missing semantic fields produce no invented values', () => {
  assert.deepEqual(dashboard.flattenSemanticFields({provider:{name:null},meter:{}},'semantic'), []);
});

test('payable selection never substitutes current bill amount and retains zero', () => {
  assert.deepEqual(dashboard.payable({payable_amount:null,payable_by_due_date:900,current_bill_amount:800}), {field:'money.payable_by_due_date',value:900});
  assert.equal(dashboard.payable({payable_amount:null,payable_by_due_date:null,current_bill_amount:800}), null);
  assert.deepEqual(dashboard.payable({payable_amount:0,payable_by_due_date:900,current_bill_amount:800}), {field:'money.payable_amount',value:0});
  assert.deepEqual(dashboard.payable({payable_amount:-0.49,payable_by_due_date:900}), {field:'money.payable_amount',value:-0.49});
  assert.deepEqual(dashboard.payable({payable_amount:700,payable_by_due_date:900}), {field:'money.payable_amount',value:700});
});

test('financial display keeps current bill, payable, arrears and security deposit independent', async () => {
  const dom = createDashboard();
  try {
    await dom.upload(apiFixture);
    const document = dom.window.document;
    assert.match(document.getElementById('payable-amount').textContent, /0\.00/);
    assert.match(document.getElementById('semantic-sections').textContent, /2,414\.98/);
    assert.match(document.getElementById('semantic-sections').textContent, /-0\.49/);
    assert.match(document.getElementById('semantic-sections').textContent, /500\.00/);
    assert.match(document.getElementById('semantic-sections').textContent, /2,415\.00/);
    assert.ok(document.getElementById('payable-amount').textContent.includes('0.00'));
    const field = document.querySelector('[data-field-path="money.current_bill_amount"]');
    assert.match(field.textContent, /2,414\.98/);
    assert.match(field.textContent, /93%/);
  } finally { dom.window.close(); }
});

test('actual dashboard upload and render lifecycle accepts an API response without exceptions', async () => {
  const dom = createDashboard();
  try {
    await dom.upload(apiFixture);
    const document = dom.window.document;
    assert.equal(document.getElementById('result-filename').textContent, 'electricity-bill.pdf');
    assert.match(document.getElementById('semantic-sections').textContent, /Maharashtra State Electricity Distribution/);
    assert.match(document.getElementById('semantic-sections').textContent, /अजय/);
    assert.match(document.getElementById('additional-data-container').textContent, /ग्राहकाचे नाव/);
    assert.match(document.getElementById('additional-data-container').textContent, /91%/);
    assert.match(document.getElementById('semantic-sections').textContent, /पुणे/);
    assert.match(document.getElementById('semantic-sections').textContent, /DIV-2/);
    assert.match(document.getElementById('semantic-sections').textContent, /true/);
    assert.equal(document.querySelectorAll('#semantic-sections .semantic-panel').length, 8);
  } finally { dom.window.close(); }
});

test('rendered evidence click preserves exact source id, source page and confidence', async () => {
  const dom = createDashboard();
  try {
    await dom.upload(apiFixture);
    dom.window.document.querySelector('[data-field-path="customer.name"]').click();
    const content = dom.window.document.getElementById('evidence-content').textContent;
    assert.match(content, /source_001/);
    assert.match(content, /Page 2/);
    assert.match(content, /99%/);
    const preview = new URL(dom.window.document.getElementById('document-preview').src);
    assert.equal(preview.searchParams.get('source_id'), 'source_001');
    assert.equal(preview.searchParams.get('page'), '2');
  } finally { dom.window.close(); }
});

test('grouped image pages with duplicate page numbers retain source identity', async () => {
  const payload = structuredClone(apiFixture);
  payload.document.document.filename = 'grouped-images';
  payload.document.document.page_count = 2;
  payload.document.pages = [
    {page_number:1,page_order:1,source_id:'source_001',source_filename:'first.jpg',width:1000,height:1500},
    {page_number:1,page_order:2,source_id:'source_002',source_filename:'second.png',width:1200,height:1600}
  ];
  payload.raw_ocr.sources = [
    {source_id:'source_001',filename:'first.jpg',type:'image'},
    {source_id:'source_002',filename:'second.png',type:'image'}
  ];
  payload.raw_ocr.pages = payload.document.pages.map(page=>({...page,source_page_number:1,result:{width:page.width,height:page.height,blocks:[]}}));
  payload.semantic.customer.name = 'Second image customer';
  payload.semantic.evidence = [{field:'customer.name',value:'Second image customer',page:1,source_page_number:1,source_id:'source_002',source_label:'Name',source_text:'Name: Second image customer',confidence:0.9,bbox:[50,60,150,100]}];
  const dom = createDashboard();
  try {
    await dom.upload(payload);
    dom.window.document.querySelector('[data-field-path="customer.name"]').click();
    const preview = new URL(dom.window.document.getElementById('document-preview').src);
    assert.equal(preview.searchParams.get('source_id'), 'source_002');
    assert.equal(preview.searchParams.get('page'), '1');
    assert.match(dom.window.document.getElementById('evidence-content').textContent, /source_002/);
  } finally { dom.window.close(); }
});

test('PDF, scanned PDF and JPG/PNG evidence use page-specific rendered previews and mapped boxes', async () => {
  for (const [filename, engine] of [['digital.pdf','DigitalVectorFast'],['scanned.pdf','IndicOCR'],['scan.jpg','IndicOCR'],['scan.png','IndicOCR']]) {
    const payload = structuredClone(apiFixture);
    payload.document.document.filename = filename;
    payload.raw_ocr.ocr_engine = engine;
    payload.document.pages[1].page_number = 2;
    payload.raw_ocr.pages[1].page_number = 2;
    payload.raw_ocr.pages[1].source_page_number = 2;
    payload.semantic.evidence = [{field:'customer.name',value:'Ajay',page:2,source_page_number:2,source_id:'source_001',source_label:'Name',confidence:0.9,bbox:[100,200,300,400]}];
    const dom = createDashboard();
    try {
      await dom.upload(payload);
      dom.window.document.querySelector('[data-field-path="customer.name"]').click();
      const preview = new URL(dom.window.document.getElementById('document-preview').src);
      assert.equal(preview.searchParams.get('source_id'), 'source_001', filename);
      assert.equal(preview.searchParams.get('page'), '2', filename);
      const frame = dom.window.document.getElementById('viewer-frame');
      const image = dom.window.document.getElementById('document-preview');
      Object.defineProperties(image, { complete:{value:true, configurable:true}, naturalWidth:{value:600, configurable:true}, naturalHeight:{value:800, configurable:true} });
      frame.getBoundingClientRect = () => ({left:80,top:30,width:500,height:500});
      image.getBoundingClientRect = () => {
        const scale = Number(image.style.transform.match(/[0-9.]+/)[0]);
        const width = 300*scale, height = 400*scale;
        return {left:100+(300-width)/2,top:50+(400-height)/2,width,height};
      };
      dom.window.document.getElementById('viewer-next').click();
      dom.window.document.querySelector('[data-field-path="customer.name"]').click();
      const highlight = dom.window.document.getElementById('bbox-highlight');
      assert.equal(highlight.classList.contains('hidden'), false, filename);
      assert.equal(highlight.style.left, '70px', filename);
      assert.equal(highlight.style.top, '120px', filename);
      assert.equal(highlight.style.width, '100px', filename);
      assert.equal(highlight.style.height, '100px', filename);
      dom.window.document.getElementById('viewer-zoom-in').click();
      assert.equal(image.style.transform, 'scale(1.15)', filename);
      assert.equal(highlight.style.width, '115px', filename);
      assert.deepEqual(utils.mapBBox([100,200,300,400],600,800,{left:0,top:0,width:600,height:800},{left:0,top:0,width:600,height:800}), {left:100,top:200,width:200,height:200}, filename);
    } finally { dom.window.close(); }
  }
});

test('currency, date, phone, units and Unicode formatting preserve source values', () => {
  assert.match(utils.formatCurrency(0), /0\.00/);
  assert.match(utils.formatCurrency(-136000), /1,36,000\.00/);
  assert.match(utils.formatCurrency(-136000), /-/);
  assert.match(utils.formatField('bill.bill_date','01-Oct-2026'), /01 Oct 2026/);
  assert.match(utils.formatField('customer.mobile','1234567'), /12345 67/);
  assert.equal(utils.formatField('meter.units_consumed',0),'0 units');
  assert.equal(utils.formatField('meter.previous_reading',0),0);
  const unicode = 'ग्राहकाचे नाव — અજય';
  assert.equal(utils.formatField('customer.name_local',unicode),unicode);
  assert.equal(utils.flattenFields({label:unicode},'generic')[0].value,unicode);
});

test('language registry includes the scheduled language set with script variants and native Unicode names', () => {
  const base = new Set(languages.languages.map(item => item.language));
  assert.equal(base.size, 23); // English plus the 22 scheduled Indian languages.
  assert.equal(languages.languages.length, 26);
  for (const id of ['ks-Arab','ks-Deva','mni-Mtei','mni-Beng','sd-Arab','sd-Deva','sat','ur']) assert.ok(languages.byId[id]);
  for (const id of ['ks-Arab','sd-Arab','ur']) assert.equal(languages.byId[id].direction,'rtl');
  assert.match(languages.byId.hi.nativeName,/हिन्दी/);
  assert.match(languages.byId.mr.nativeName,/मराठी/);
  assert.equal(i18n.getSupportedLanguages().find(item=>item.id==='en').catalogComplete,true);
  assert.equal(i18n.getSupportedLanguages().find(item=>item.id==='hi').catalogComplete,true);
  assert.equal(i18n.getSupportedLanguages().find(item=>item.id==='as').catalogComplete,false);
  assert.equal(i18n.getMissingCatalogKeys('hi').length,0);
  assert.equal(i18n.getLocalizedFieldLabel('charges.0.amount','en'),'Charge amount');
  const diagnostics=i18n.auditCatalogs();
  assert.equal(diagnostics.length,26);
  assert.equal(diagnostics.find(item=>item.locale==='en').complete,true);
  assert.ok(diagnostics.filter(item=>!['en','hi','mr','gu'].includes(item.locale)).every(item=>!item.complete));
  assert.equal(i18n.getMissingFieldLabelKeys('hi').length,0);
});

test('English, Hindi, Marathi and Gujarati catalogs cover every UI key and 101 field labels',()=>{
  const diagnostics=i18n.auditCatalogs();
  for (const locale of ['en','hi','mr','gu']) {
    const report=diagnostics.find(item=>item.locale===locale);
    assert.ok(report,`catalog diagnostic exists for ${locale}`);
    assert.deepEqual(report.missingCatalogKeys,[],`${locale} has every required UI key`);
    assert.deepEqual(report.missingFieldLabelKeys,[],`${locale} has every canonical bill field label`);
    assert.equal(report.placeholderMismatches.length,0,`${locale} preserves interpolation placeholders`);
    assert.deepEqual(report.untranslatedKeys,[],`${locale} does not silently copy English values`);
    assert.equal(Object.keys(i18n.getCatalog(locale)).filter(key=>key.startsWith('field.')).length,101);
  }
  assert.equal(diagnostics.find(item=>item.locale==='en').translationReviewStatus,'source_catalog');
  for (const locale of ['hi','mr','gu']) assert.equal(diagnostics.find(item=>item.locale===locale).translationReviewStatus,'needs_native_review');
  assert.ok(diagnostics.filter(item=>!['en','hi','mr','gu'].includes(item.locale)).every(item=>!item.complete));
});

test('language search accepts native or English names and selects the language immediately',()=>{
  const dom=createDashboard();
  try {
    const document=dom.window.document, search=document.getElementById('language-search');
    search.value='Marathi — मराठी';
    search.dispatchEvent(new dom.window.Event('change'));
    assert.equal(document.getElementById('language-selector').value,'mr');
    assert.equal(document.documentElement.lang,'mr-IN');
    search.value='ગુજરાતી — Gujarati';
    search.dispatchEvent(new dom.window.Event('change'));
    assert.equal(document.getElementById('language-selector').value,'gu');
  } finally { i18n.setLanguage('en'); dom.window.close(); }
});

test('locale switching persists, updates direction and formats values without mutating extracted data', () => {
  const dom=createDashboard();
  try {
    const {document,localStorage}=dom.window;
    const original={id:'000123',amount:0,name:'रमेश पाटील'};
    assert.equal(i18n.getLanguage(),'en');
    document.getElementById('language-selector').value='mr';
    document.getElementById('language-selector').dispatchEvent(new dom.window.Event('change'));
    assert.equal(document.documentElement.lang,'mr-IN');
    assert.equal(document.documentElement.dir,'ltr');
    assert.equal(localStorage.getItem('smart-utility.language'),'mr');
    assert.equal(i18n.getLocalizedFieldLabel('money.payable_amount'),'एकूण देय रक्कम');
    assert.equal(document.getElementById('upload-heading').textContent,'दस्तऐवज अपलोड करा');
    i18n.setLanguage('hi');
    assert.equal(document.getElementById('upload-heading').textContent,'दस्तावेज़ अपलोड करें');
    i18n.setLanguage('gu');
    assert.equal(document.getElementById('upload-heading').textContent,'દસ્તાવેજ અપલોડ કરો');
    assert.notEqual(i18n.formatLocalizedCurrency(original.amount),'');
    assert.equal(original.id,'000123');
    assert.equal(original.amount,0);
    assert.equal(original.name,'रमेश पाटील');
    i18n.setLanguage('ur');
    assert.equal(document.documentElement.dir,'rtl');
  } finally { i18n.setLanguage('en'); dom.window.close(); }
});

test('language change preserves the active document and selected page without re-upload', async()=>{
  const dom=createDashboard();
  try {
    await dom.upload(apiFixture);
    const doc=dom.window.document, requests=dom.window.__uploadRequests;
    doc.getElementById('viewer-next').click();
    doc.getElementById('language-selector').value='hi';
    doc.getElementById('language-selector').dispatchEvent(new dom.window.Event('change'));
    assert.equal(doc.getElementById('result-filename').textContent,'electricity-bill.pdf');
    assert.match(doc.getElementById('viewer-page-label').textContent,/2/);
    assert.equal(new URL(doc.getElementById('document-preview').src).searchParams.get('page'),'2');
  } finally { i18n.setLanguage('en'); dom.window.close(); }
});

test('loaded dashboard rerenders catalog UI and evidence across Marathi, Hindi and English',async()=>{
  const dom=createDashboard();
  try {
    await dom.upload(apiFixture);
    const document=dom.window.document, originalName=document.getElementById('bill-customer').textContent, originalAmount=document.getElementById('payable-amount').textContent, semanticSnapshot=structuredClone(apiFixture.semantic), rawSnapshot=structuredClone(apiFixture.raw_ocr);
    document.querySelector('[data-field-path="customer.name"]').click();
    const originalEvidence=document.getElementById('evidence-content').textContent;
    const pageBefore=new URL(document.getElementById('document-preview').src).searchParams.get('page');
    i18n.setLanguage('mr');
    assert.match(document.getElementById('result-heading').textContent,/प्रक्रिया पूर्ण/);
    assert.match(document.getElementById('semantic-sections').textContent,/आर्थिक तपशील/);
    assert.match(document.getElementById('additional-data-container').textContent,/अतिरिक्त काढलेली फील्ड/);
    assert.match(document.getElementById('viewer-page-label').textContent,/पान/);
    assert.equal(document.getElementById('bill-customer').textContent,originalName);
    assert.equal(document.getElementById('payable-amount').textContent,i18n.formatLocalizedCurrency(0,'mr'));
    assert.equal(document.getElementById('evidence-popover').classList.contains('hidden'),false);
    assert.equal(new URL(document.getElementById('document-preview').src).searchParams.get('page'),pageBefore);
    assert.match(document.getElementById('evidence-title').textContent,/ग्राहकाचे नाव/);
    assert.match(document.getElementById('evidence-content').textContent,/source_001/);
    assert.match(document.getElementById('evidence-content').textContent,/99%/);
    i18n.setLanguage('hi');
    assert.equal(document.getElementById('payable-amount').textContent,i18n.formatLocalizedCurrency(0,'hi'));
    assert.match(document.getElementById('result-heading').textContent,/प्रक्रिया पूरी हुई/);
    assert.equal(document.getElementById('bill-customer').textContent,originalName);
    i18n.setLanguage('en');
    assert.equal(document.getElementById('result-heading').textContent,'Processing complete');
    assert.equal(document.getElementById('bill-customer').textContent,originalName);
    assert.equal(document.getElementById('payable-amount').textContent,originalAmount);
    assert.notEqual(originalEvidence,'');
    assert.deepEqual(apiFixture.semantic,semanticSnapshot);
    assert.deepEqual(apiFixture.raw_ocr,rawSnapshot);
  } finally { i18n.setLanguage('en'); dom.window.close(); }
});

test('local translation provider is optional, local-only and caches successful results',async()=>{
  i18n.clearTranslationCache();
  const absent=await i18n.translateText('मूल पाठ',{target:'en'});
  assert.equal(absent.translated,false);
  assert.equal(absent.text,'मूल पाठ');
  assert.equal(i18n.registerTranslationProvider('remote',{local:false,translate:async()=> 'fake'}),false);
  let calls=0;
  assert.equal(i18n.registerTranslationProvider('test-local',{local:true,modelVersion:'fixture-v1',translate:async(text)=>{calls++;return `EN:${text}`;}}),true);
  const options={target:'en',provider:'test-local'};
  assert.equal((await i18n.translateText('पाठ',options)).text,'EN:पाठ');
  assert.equal((await i18n.translateText('पाठ',options)).text,'EN:पाठ');
  assert.equal(calls,1);
  i18n.unregisterTranslationProvider('test-local');
  i18n.registerTranslationProvider('test-local',{local:true,modelVersion:'fixture-v2',translate:async(text)=>{calls++;return `V2:${text}`;}});
  assert.equal((await i18n.translateText('पाठ',options)).text,'V2:पाठ');
  assert.equal(calls,2);
  assert.equal(i18n.unregisterTranslationProvider('test-local'),true);
  assert.equal(i18n.unregisterTranslationProvider('remote'),false);
  i18n.clearTranslationCache();
});

test('original evidence stays available when local translation is not configured',async()=>{
  const dom=createDashboard();
  try {
    await dom.upload(apiFixture);
    dom.window.document.querySelector('[data-field-path="customer.name"]').click();
    const showTranslation=dom.window.document.getElementById('show-evidence-translation');
    showTranslation.click();
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.match(dom.window.document.getElementById('evidence-translation-status').textContent,/No local translation model is configured/);
    assert.match(dom.window.document.getElementById('evidence-content').textContent,/Name: Ajay/);
    dom.window.document.getElementById('show-evidence-original').click();
    assert.match(dom.window.document.getElementById('evidence-content').textContent,/Name: Ajay/);
  } finally { dom.window.close(); }
});

test('validation free text remains original and is marked untranslated without a local model',async()=>{
  const payload=structuredClone(apiFixture);
  payload.validation.checks=[{name:'meter_reading_calculation',status:'warning',message:'Mismatch between calculated and reported units.'}];
  const dom=createDashboard();
  try {
    await dom.upload(payload);
    i18n.setLanguage('hi');
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.equal(dom.window.document.querySelector('[data-validation-message]').textContent,'Mismatch between calculated and reported units.');
    assert.equal(dom.window.document.querySelector('[data-validation-translation]').textContent,i18n.translate('translation.unavailable'));
  } finally { dom.window.close(); }
});

function createDashboard() {
  const html = fs.readFileSync(path.join(__dirname, '../../frontend/index.html'), 'utf8');
  const dom = new JSDOM(html, { url:'http://localhost/', pretendToBeVisual:true });
  const oldRaf = global.requestAnimationFrame;
  const oldFetch = global.fetch;
  const oldFormData = global.FormData;
  const oldDataTransfer = global.DataTransfer;
  global.requestAnimationFrame = callback => callback();
  global.FormData = dom.window.FormData;
  global.DataTransfer = class {
    constructor() { this.files = []; this.items = { add: file => this.files.push(file) }; }
  };
  global.fetch = null;
  dom.window.SmartUtilityI18n = i18n;
  dom.window.SmartUtilityLanguages = languages;
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  const input = dom.window.document.getElementById('pdf-input');
  Object.defineProperty(input, 'files', { configurable:true, writable:true, value:[] });
  dashboard.init(dom.window.document, dom.window);
  async function upload(payload) {
    global.fetch = async () => ({ ok:true, status:200, json:async()=>payload });
    const file = new dom.window.File(['test upload'], 'electricity-bill.pdf', {type:'application/pdf'});
    const drop = new dom.window.Event('drop', {bubbles:true,cancelable:true});
    Object.defineProperty(drop, 'dataTransfer', {value:{files:[file]}});
    dom.window.document.getElementById('drop-zone').dispatchEvent(drop);
    dom.window.document.getElementById('upload-form').dispatchEvent(new dom.window.Event('submit', {bubbles:true,cancelable:true}));
    for (let attempt=0; attempt<20 && dom.window.document.getElementById('results-container').classList.contains('hidden'); attempt++) await new Promise(resolve=>setTimeout(resolve,0));
    assert.equal(dom.window.document.getElementById('results-container').classList.contains('hidden'), false, 'upload lifecycle should render the returned API response');
  }
  const close = dom.window.close.bind(dom.window);
  dom.window.close = () => { i18n.initI18n(dom.window.document,{storage:{getItem:()=>"en",setItem(){}},onChange:null}); global.requestAnimationFrame = oldRaf; global.fetch = oldFetch; global.FormData = oldFormData; global.DataTransfer = oldDataTransfer; close(); };
  return { window:dom.window, upload };
}
