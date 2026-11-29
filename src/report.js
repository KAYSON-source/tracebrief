// Renderers accept reviewed values only. The preview and downloaded HTML use identical bytes.
const Report = (() => {
  const escape = str => String(str).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const css = `
    *{box-sizing:border-box}body{margin:0;background:#f6f5ef;color:#222b29;font:16px/1.6 system-ui,sans-serif}
    main{max-width:800px;margin:auto;padding:48px 28px 72px}header{border-top:5px solid #235b4a;border-bottom:1px solid #b9c2b8;padding:23px 0}
    .brand,h2,dt,small{font:600 12px/1.5 ui-monospace,monospace;letter-spacing:.05em;color:#425e51}
    h1{font:600 clamp(30px,6vw,48px)/1.12 Georgia,serif;margin:15px 0;overflow-wrap:anywhere}h2{margin-top:36px;text-transform:uppercase}
    article{background:#fff;border:1px solid #d6dcd2;border-radius:8px;margin:10px 0;padding:18px 20px}
    h3{font-size:17px;margin:0}p,dd,h3{overflow-wrap:anywhere;white-space:pre-wrap}dl{display:grid;grid-template-columns:minmax(70px,100px) 1fr;gap:8px;margin:12px 0 0}
    dt,dd{margin:0}img{max-width:100%;height:auto;border:1px solid #ccd3ca;margin-top:15px}footer{margin-top:32px;font:12px ui-monospace,monospace}
    @media print{body{background:#fff}article{break-inside:avoid}}`;
  function html(r) {
    const fields = rows => rows.length ? '<dl>' + rows.map(([k,v]) => '<dt>'+escape(k)+'</dt><dd>'+escape(v)+'</dd>').join('')+'</dl>' : '';
    const steps = r.steps.map((s,i) => '<article><small>STEP '+(i+1)+' · '+escape(s.state)+'</small><h3>'+escape(s.name)+'</h3>'+fields(s.fields)+(s.crop ? '<img alt="Reviewed screenshot crop" src="'+escape(s.crop)+'">' : '')+'</article>').join('');
    const req = r.requests.map((rows,i) => '<article><h3>Request '+(i+1)+'</h3>'+fields(rows)+'</article>').join('');
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>'+escape(r.title)+'</title><style>'+css+'</style></head><body><main><header><span class="brand">TRACEBRIEF / INCIDENT REPORT</span><h1>'+escape(r.title)+'</h1>'+(r.note ? '<p>'+escape(r.note)+'</p>' : '')+'</header>'+(steps ? '<h2>Action timeline</h2>'+steps : '')+(req ? '<h2>Network evidence</h2>'+req : '')+'<footer>Prepared locally with Tracebrief</footer></main></body></html>';
  }
  function markdown(r) {
    // Fences preserve arbitrary evidence literally, including markup and issue mentions.
    function literal(value) {
      const ticks = String(value).match(/`+/g) || [];
      const fence = '`'.repeat(ticks.reduce((n,t) => Math.max(n,t.length+1), 3));
      return fence+'\n'+value+'\n'+fence;
    }
    const lines = ['## Incident report',literal(r.title)];
    if (r.note) lines.push(literal(r.note));
    for (const [i,s] of r.steps.entries()) {
      lines.push('### Step '+(i+1), literal(s.name+' · '+s.state));
      for (const [k,v] of s.fields) lines.push('**'+k+'**',literal(v));
      if (s.crop) lines.push('_Reviewed image crop is available in the HTML report._');
    }
    for (const [i, rows] of r.requests.entries()) {
      lines.push('### Request '+(i+1));
      for (const [k,v] of rows) lines.push('**'+k+'**',literal(v));
    }
    return lines.join('\n\n')+'\n';
  }
  return {html, markdown};
})();
