'use strict';
const $ = id => document.getElementById(id);
function node(tag, content, className) {
  const el = document.createElement(tag);
  if (content !== undefined) el.textContent = content;
  if (className) el.className = className;
  return el;
}
function button(label, fn) {
  const el = node('button', label);
  el.onclick = fn;
  return el;
}
function check(label, checked, change) {
  const el = node('label', undefined, 'check');
  const input = node('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.onchange = () => change(input.checked);
  el.append(input, node('span',label));
  return el;
}
function announce(message, error=false) {
  $('status').textContent = message;
  $('status').className = error ? 'error' : '';
}
let trace, tab, selectedIndex, page, version = 0, inspection = 0;
let stepDrafts, networkDrafts, exported, format, lastInspector;
const pageSize = 40;
const demoData = '/*DEMO_BASE64*/';

async function openTrace(file, name) {
  const id = ++version;
  announce('Reading trace…');
  try {
    if (file.size > 128 * 1024 * 1024) throw Error('Choose a ZIP smaller than 128 MiB.');
    const parsed = await TraceReader.read(await file.arrayBuffer());
    if (id !== version) return;
    trace = parsed;
    stepDrafts = new Map();
    networkDrafts = new Map();
    tab = trace.actions.length ? 'actions' : 'requests';
    selectedIndex = tab === 'actions' ? Math.max(0,trace.actions.findIndex(a => a.state === 'Failed')) : 0;
    page = Math.floor(selectedIndex / pageSize);
    $('fileName').textContent = name;
    $('fileStats').textContent = trace.actions.length+' actions · '+trace.requests.length+' requests';
    $('filter').value = '';
    $('title').value = 'Browser failure report';
    $('note').value = '';
    $('landing').hidden = true;
    $('workspace').hidden = false;
    $('preview').close();
    renderList();
    $('rows').querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'});
    inspect();
    updateSummary();
    const unknown = !trace.versions.length || trace.versions.some(v => v !== 8);
    announce(unknown ? 'Partial import: this capture uses an unverified trace format. Review the available evidence.' : '');
  } catch (err) {
    if (id === version) announce('Could not open ZIP. '+err.message, true);
  }
}
function setTab(value) {
  tab = value;
  selectedIndex = 0;
  page = 0;
  $('filter').value = '';
  renderList(); inspect();
}
function getList() {
  const query = $('filter').value.toLowerCase().trim();
  const indices = [];
  trace[tab].forEach((v,i) => {
    const str = tab === 'actions' ? [v.name,v.recordedTitle,v.state,v.target] : [v.method,v.path,v.status];
    if (!query || str.join(' ').toLowerCase().includes(query)) indices.push(i);
  });
  return indices;
}
function renderList() {
  const actions = tab === 'actions';
  $('actionsTab').setAttribute('aria-pressed',actions);
  $('networkTab').setAttribute('aria-pressed',!actions);
  $('failureJump').hidden = !actions;
  $('failureJump').disabled = !trace.actions.some(a => a.state === 'Failed');
  $('filter').placeholder = actions ? 'Filter actions' : 'Filter requests';
  const list = getList();
  const pages = Math.max(1,Math.ceil(list.length/pageSize));
  page = Math.min(page,pages-1);
  const rows = $('rows');
  rows.replaceChildren();
  for (const i of list.slice(page*pageSize,(page+1)*pageSize)) {
    const v = trace[tab][i];
    const row = button('',() => { selectedIndex = i; renderList(); inspect(); });
    row.className = 'item';
    row.setAttribute('aria-current', i === selectedIndex);
    const name = actions ? v.name : (v.method+' '+(v.path || '(path unavailable)'));
    const chosen = actions ? stepDrafts.get(i)?.include : networkDrafts.get(i)?.size;
    row.append(node('b', actions ? (v.recordedTitle || name) : name),node('div', (chosen ? '✓ In report · ' : '')+(actions ? v.source+' · '+v.state : (v.status ?? 'Unknown status')), 'subtitle'));
    rows.append(row);
  }
  if (!list.length) rows.append(node('p','No matching items.','hint'));
  $('pageInfo').textContent = (page+1)+' / '+pages;
  $('prev').disabled = !page;
  $('next').disabled = page+1 >= pages;
}
function currentStep() {
  if (!stepDrafts.has(selectedIndex)) stepDrafts.set(selectedIndex,{include:false,fields:new Map(),crop:null});
  return stepDrafts.get(selectedIndex);
}
function field(container, key, label, initial, fields, onEdit) {
  if (initial === '' || initial == null) return;
  const wrap = node('div',undefined,'field');
  const val = String(initial);
  const selected = fields.has(key);
  wrap.append(check(label, selected, enabled => {
    if (enabled) fields.set(key, {label,value:val}); else fields.delete(key);
    onEdit(enabled); updateSummary(); renderList(); inspect();
  }));
  if (selected) {
    const editor = node('textarea');
    editor.rows = 2; editor.maxLength = 1600; editor.value = fields.get(key).value;
    editor.setAttribute('aria-label','Public '+label);
    editor.oninput = () => { fields.set(key,{label,value:editor.value}); updateSummary(); };
    wrap.append(editor);
  } else wrap.append(node('div',val,'evidence-value'));
  container.append(wrap);
}
function inspect() {
  const token = ++inspection;
  const el = $('detail');
  const key = [version, tab, selectedIndex].join('/');
  const keepTextOpen = lastInspector === key && Boolean(el.querySelector('details[open]'));
  lastInspector = key;
  el.replaceChildren();
  const value = trace[tab][selectedIndex];
  if (!value) { el.append(node('p','No item selected.','hint')); return; }
  if (tab === 'requests') {
    el.append(node('h3','Request '+(selectedIndex+1)),node('p','Choose each public field. You can edit its value before export.','hint'));
    if (!networkDrafts.has(selectedIndex)) networkDrafts.set(selectedIndex,new Map());
    const draft = networkDrafts.get(selectedIndex);
    for (const [key,label] of [['method','HTTP method'],['status','Status'],['path','URL path']]) field(el,key,label,value[key],draft,()=>{});
    return;
  }
  const d = currentStep();
  el.append(node('h3',value.name),node('div',value.state,'subtitle'),
    check('Include step name and outcome',d.include,enabled => { d.include = enabled;
      if (!enabled) { d.fields.clear(); d.crop = null; }
      updateSummary(); renderList(); inspect(); }));
  if (value.recordedTitle || value.target || value.error || value.texts.length || value.end !== null) el.append(node('h4','Optional fields'),node('p','Checking a field also includes this step. Edit the checked value to remove private details.','hint'));
  const addStep = enabled => { if (enabled) d.include = true; };
  field(el,'recordedTitle','Recorded title',value.recordedTitle,d.fields,addStep);
  field(el,'error','Error message',value.error,d.fields,addStep);
  field(el,'target','Target selector',value.target,d.fields,addStep);
  if (value.start !== null && value.end !== null) field(el,'duration','Duration',Math.max(0,Math.round(value.end-value.start))+' ms',d.fields,addStep);
  if (value.texts.length) {
    const details = node('details');
    details.open = keepTextOpen;
    details.append(node('summary','Page text · '+value.texts.length+' fragments'));
    for (const [i,t] of value.texts.entries()) field(details,'text'+i,'Page text',t,d.fields,addStep);
    el.append(details);
  }
  const image = node('section');
  image.append(node('h4','Screenshot crop'));
  if (d.crop) {
    const thumb = node('img',undefined,'crop-thumb');
    thumb.src = d.crop; thumb.alt = 'Chosen screenshot region';
    image.append(thumb,button('Remove crop',() => { d.crop = null; updateSummary(); inspect(); }));
  }
  const load = button('Inspect recorded frame',async () => {
    load.disabled = true;
    try {
      const frame = await trace.frame(value);
      if (token !== inspection) return;
      if (!frame) { load.replaceWith(node('p','No recorded frame precedes the end of this step.','hint')); return; }
      const bitmap = await createImageBitmap(frame.blob);
      if (token !== inspection) { bitmap.close(); return; }
      if (bitmap.width * bitmap.height > 20000000) { bitmap.close(); throw Error('Frame is too large to crop.'); }
      load.remove();
      image.append(node('p','Latest frame before step end ('+frame.age+' ms earlier). Drag a rectangle or enter pixel coordinates.','hint'));
      cropEditor(image, bitmap, data => {
        d.crop = data; d.include = true; updateSummary(); renderList(); inspect();
      });
    } catch (e) {
      if (token === inspection) load.replaceWith(node('p','Cannot read this frame. '+e.message,'hint'));
    }
  });
  image.append(load); el.append(image);
}
function cropEditor(host, bitmap, commit) {
  const source = node('canvas');
  source.width = bitmap.width; source.height = bitmap.height;
  source.getContext('2d').drawImage(bitmap,0,0); bitmap.close();
  const view = node('canvas'), context = view.getContext('2d');
  view.width = source.width; view.height = source.height;
  view.setAttribute('aria-label','Private frame. Drag to select the region to share, or use the four coordinate inputs below.');
  const wrap = node('div',undefined,'image-wrap'); wrap.append(view); host.append(wrap);
  const controls = node('div',undefined,'coord'), inputs = [];
  const save = button('Include this crop',() => {
    const [x,y,w,h] = values();
    if (!valid(x,y,w,h)) return;
    const result = node('canvas');
    const scale = Math.min(1,1200/w,1000/h);
    result.width = Math.max(1,Math.round(w*scale)); result.height = Math.max(1,Math.round(h*scale));
    // Crop at native resolution before resizing, so adjacent pixels never enter the resampling kernel.
    const cut = node('canvas'); cut.width=w; cut.height=h;
    cut.getContext('2d').putImageData(source.getContext('2d').getImageData(x,y,w,h),0,0);
    result.getContext('2d').drawImage(cut,0,0,result.width,result.height);
    commit(result.toDataURL('image/png'));
  });
  function values() { return inputs.map(input => input.value === '' ? NaN : Number(input.value)); }
  function valid(x,y,w,h) {
    return [x,y,w,h].every(Number.isInteger) && x>=0 && y>=0 && w>0 && h>0 && x+w<=view.width && y+h<=view.height;
  }
  function paint() {
    const [x,y,w,h] = values();
    context.drawImage(source,0,0);
    save.disabled = !valid(x,y,w,h);
    if (save.disabled) return;
    context.fillStyle = '#14291d99'; context.fillRect(0,0,view.width,view.height);
    context.drawImage(source,x,y,w,h,x,y,w,h);
    context.strokeStyle = 'white'; context.lineWidth=2; context.strokeRect(x,y,w,h);
  }
  for (const label of ['X','Y','Width','Height']) {
    const l=node('label',label), input=node('input'); input.type='number'; input.min=label.length===1?'0':'1';
    input.setAttribute('aria-label','Crop '+label); input.oninput=paint; l.append(input); controls.append(l); inputs.push(input);
  }
  function point(e) {
    const box=view.getBoundingClientRect();
    return [Math.max(0,Math.min(view.width,Math.round((e.clientX-box.left)*view.width/box.width))),
      Math.max(0,Math.min(view.height,Math.round((e.clientY-box.top)*view.height/box.height)))];
  }
  let start=null;
  view.onpointerdown=e=>{start=point(e);view.setPointerCapture(e.pointerId); select(e);};
  function select(e) {
    if (!start) return;
    const [x,y]=point(e), [sx,sy]=start;
    [Math.min(sx,x),Math.min(sy,y),Math.abs(sx-x),Math.abs(sy-y)].forEach((v,i)=>inputs[i].value=v);
    paint();
  }
  view.onpointermove=select; view.onpointerup=e=>{ select(e); start=null; }; view.onpointercancel=()=>{start=null;};
  host.append(controls,save); paint();
}
function buildReport() {
  const steps=[], requests=[];
  const exportedFields = map => [...map.values()].map(v=>[v.label,v.value]);
  for (const [i,d] of [...stepDrafts].sort((a,b)=>a[0]-b[0])) {
    if (d.include) steps.push({name:trace.actions[i].name,state:trace.actions[i].state,fields:exportedFields(d.fields),crop:d.crop});
  }
  for (const [,d] of [...networkDrafts].sort((a,b)=>a[0]-b[0])) if (d.size) requests.push(exportedFields(d));
  return {title:$('title').value.trim() || 'Browser failure report',note:$('note').value.trim(),steps,requests};
}
function updateSummary() {
  const r = buildReport();
  const cropCount = r.steps.filter(s=>s.crop).length;
  const count = (n, word) => n+' '+word+(n === 1 ? '' : 's');
  $('selection').replaceChildren(node('b','Selected evidence'),node('p',[count(r.steps.length,'step'),count(r.requests.length,'request'),count(cropCount,'crop')].join(' · '),'selection-line'));
  $('review').disabled = !r.steps.length && !r.requests.length;
}
function previewFormat(kind) {
  format=kind;
  const html = kind==='html';
  $('htmlTab').setAttribute('aria-pressed',html); $('mdTab').setAttribute('aria-pressed',!html);
  $('rendered').hidden=!html; $('mdView').hidden=html;
  $('formatHelp').textContent=html?'One self-contained, script-free file.':'Paste the downloaded text into an issue. Images are available in HTML.';
  $('save').textContent=html?'Download HTML':'Download Markdown';
}
document.querySelectorAll('.open').forEach(el=>el.onclick=()=>$('file').click());
$('file').onchange=e=>{ const f=e.target.files[0]; if(f) openTrace(f,f.name); e.target.value=''; };
$('demo').onclick=()=>openTrace(new Blob([Uint8Array.from(atob(demoData),c=>c.charCodeAt(0))]),'Checkout demo');
const drop=$('drop');
drop.ondragover=e=>{e.preventDefault();drop.classList.add('over');};
drop.ondragleave=()=>drop.classList.remove('over');
drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');const f=e.dataTransfer.files[0];if(f)openTrace(f,f.name);};
$('actionsTab').onclick=()=>setTab('actions'); $('networkTab').onclick=()=>setTab('requests');
$('filter').oninput=()=>{page=0; selectedIndex=getList()[0] ?? -1;renderList();inspect();};
function goPage(change) {page+=change;selectedIndex=getList()[page*pageSize];renderList();inspect();$('rows').scrollTop=0;}
$('prev').onclick=()=>goPage(-1);$('next').onclick=()=>goPage(1);
$('failureJump').onclick=()=>{
  $('filter').value='';
  const failures=trace.actions.map((v,i)=>v.state==='Failed'?i:-1).filter(i=>i>=0);
  selectedIndex=failures.find(i=>i>selectedIndex) ?? failures[0];page=Math.floor(selectedIndex/pageSize);renderList();inspect();
  $('rows').querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'});
};
$('review').onclick=()=>{
  const r=buildReport();exported={html:Report.html(r),md:Report.markdown(r)};
  $('rendered').srcdoc=exported.html;$('mdView').textContent=exported.md;
  previewFormat('html');$('preview').showModal();
};
$('htmlTab').onclick=()=>previewFormat('html');$('mdTab').onclick=()=>previewFormat('md');
$('close').onclick=()=>$('preview').close();
$('preview').onclose=()=>{exported=null;$('rendered').removeAttribute('srcdoc');$('mdView').textContent='';};
$('save').onclick=()=>{
  const data=exported[format], url=URL.createObjectURL(new Blob([data],{type:format==='html'?'text/html;charset=utf-8':'text/markdown;charset=utf-8'}));
  const link=node('a');link.href=url;link.download='tracebrief-report.'+format;document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
};
