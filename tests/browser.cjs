const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

(async () => {
  const root = path.join(__dirname,'..');
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH || undefined});
  try {
    const page = await browser.newPage({viewport:{width:1400,height:960}});
    page.setDefaultTimeout(5000);
    const errors=[], requests=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{ if (/^https?:/.test(r.url())) requests.push(r.url()); });
    const log = name => console.log('PASS '+name);
    const by = name => page.getByRole('button',{name,exact:true});
    const snap = async name => {if(process.env.QA_DIR) await page.screenshot({path:path.join(process.env.QA_DIR,name+'.png')});};
    await page.goto(pathToFileURL(path.join(root,'index.html')).href);
    await snap('landing');
    await by('Try checkout demo').click();
    await page.getByRole('heading',{name:'Checkout demo'}).waitFor();
    assert.equal(await by('Review export →').isDisabled(),true);
    assert.match(await page.locator('#detail').innerText(),/Failed/);
    await page.getByLabel('Include step name and outcome').check();
    await by('Review export →').click();
    let raw=await page.locator('#rendered').getAttribute('srcdoc');
    assert.match(raw,/waitForSelector/);
    for (const s of ['private-canary','CANARY_81','shop.example','Order confirmed','/api/orders','Timeout 650ms','data:image','resources/','Checkout demo','<script']) assert.ok(!raw.includes(s),s);
    await by('Back to editing').click(); log('Empty draft, first failure focus, minimal field allowlist');
    await page.getByLabel('Error message',{exact:true}).check();
    await page.getByLabel('Target selector',{exact:true}).check();
    await page.getByLabel('Public Target selector').fill('Confirmation message');
    await page.locator('#detail summary').click();
    await page.locator('.field').filter({has:page.getByText('Checkout temporarily unavailable',{exact:true})}).getByRole('checkbox').click();
    await by('Inspect recorded frame').click();
    await page.locator('.image-wrap canvas').waitFor();
    assert.equal(await by('Include this crop').isDisabled(),true);
    const coords = {X:35,Y:250,Width:490,Height:47};
    for (const [k,v] of Object.entries(coords)) await page.getByLabel('Crop '+k,{exact:true}).fill(String(v));
    const expectedPixel = await page.locator('.image-wrap canvas').evaluate(canvas=>Array.from(canvas.getContext('2d').getImageData(45,260,1,1).data));
    await by('Include this crop').click();
    await by('Network').click();
    await page.locator('.item').filter({hasText:'/api/orders'}).click();
    for (const label of ['HTTP method','Status','URL path']) await page.getByLabel(label,{exact:true}).check();
    await page.getByLabel('Report title').fill('Checkout confirmation times out');
    await page.getByLabel('Context',{exact:true}).fill('Expected an order confirmation after submitting checkout.');
    await snap('workspace');
    await by('Review export →').click();
    raw=await page.locator('#rendered').getAttribute('srcdoc');
    for (const s of ['503','POST','/api/orders','Confirmation message','Checkout temporarily unavailable','data:image/png;base64,']) assert.ok(raw.includes(s),s);
    for (const s of ['HEADER_CANARY_81','BODY_CANARY_81','QUERY_CANARY_81','private-canary','shop.example','internal:text','resources/','page@','/Applications/','<script']) assert.ok(!raw.includes(s),s);
    const frame=page.frameLocator('#rendered');
    await frame.getByRole('heading',{name:'Checkout confirmation times out'}).waitFor();
    const dimensions = await frame.getByRole('img').evaluate(async img=>{await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;c.getContext('2d').drawImage(img,0,0);return [c.width,c.height,...c.getContext('2d').getImageData(10,10,1,1).data]});
    assert.deepEqual(dimensions,[490,47,...expectedPixel]);
    const download=page.waitForEvent('download'); await by('Download HTML').click();
    const file=await download; assert.equal(await fs.readFile(await file.path(),'utf8'),raw);
    if (process.env.WRITE_EXAMPLE) await fs.writeFile(path.join(root,'examples/report.html'),raw);
    await snap('preview');
    await by('GitHub Markdown').click();
    const md=await page.locator('#mdView').textContent();
    assert.match(md,/503/); assert.ok(!md.includes('data:image')); assert.ok(!md.includes('CANARY_81'));
    const mdDownload=page.waitForEvent('download');await by('Download Markdown').click();
    assert.equal(await fs.readFile(await (await mdDownload).path(),'utf8'),md);
    log('Real trace, inherited DOM text, edited selector, network fields, crop pixels, both preview/download byte comparisons');
    await by('Back to editing').click();
    await by('Actions').click();
    await by('Find failure').click();
    await page.getByLabel('Include step name and outcome').uncheck();
    await by('Review export →').click();
    assert.doesNotMatch(await page.locator('#rendered').getAttribute('srcdoc'),/Confirmation message|data:image\/png|Action timeline/);
    await by('Back to editing').click();
    await page.locator('#file').setInputFiles({name:'bad.zip',mimeType:'application/zip',buffer:Buffer.from('not a zip')});
    await page.getByText(/Could not open ZIP/).waitFor();
    assert.equal(await by('Review export →').isEnabled(),true);
    await page.locator('#file').setInputFiles(path.join(root,'examples/checkout.zip'));
    await page.getByRole('heading',{name:'checkout.zip'}).waitFor();
    assert.equal(await by('Review export →').isDisabled(),true);
    log('Deselection, invalid ZIP recovery, importing a new local file clears the old draft');
    const extra = await page.evaluate(async()=>{
      async function archive(streams) {
        const zip=new JSZip();
        for (const [name,events] of Object.entries(streams)) zip.file(name,events.map(e=>JSON.stringify(e)).join('\n'));
        return TraceReader.read(await zip.generateAsync({type:'arraybuffer'}));
      }
      const start=(method,t)=>({type:'before',callId:'same',method,startTime:t,params:{}});
      const m=await archive({'0-trace.trace':[start('first',1),{type:'after',callId:'same',endTime:2}],
        '1-trace.trace':[start('second',3),{type:'after',callId:'same',endTime:4,error:{message:'no'}}],
        'test.trace':[start('unfinished',5),{type:'error',message:'runner failure'}]});
      const injected='<img src="https://example.invalid/private">';
      const report={title:injected,note:'```\n'+injected,steps:[],requests:[]};
      return {states:m.actions.map(a=>a.state),html:Report.html(report),md:Report.markdown(report)};
    });
    assert.deepEqual(extra.states,['Completed','Failed','Unfinished','Failed']);
    assert.ok(!extra.html.includes('<img src="https')); assert.ok(extra.md.includes('````'));
    log('Namespaced call IDs, incomplete steps, runner errors, literal HTML and Markdown');
    {
      const runnerTrace = process.env.RUNNER_TRACE || path.join(__dirname,'fixtures/assertion.zip');
      await page.locator('#file').setInputFiles(runnerTrace);
      await page.getByRole('heading',{name:path.basename(runnerTrace),exact:true}).waitFor();
      assert.match(await page.locator('#detail').innerText(),/toHaveText/);
      await page.getByLabel('Include step name and outcome').check();
      await by('Review export →').click();
      const minimal = await page.locator('#rendered').getAttribute('srcdoc');
      assert.doesNotMatch(minimal,/Confirmed|Order pending|toHaveText|checkout.spec/);
      await by('Back to editing').click();
      log('Actual Playwright Test runner + browser stream import and opt-in assertion details');
    }
    await page.setViewportSize({width:390,height:844});
    await snap('mobile');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);log('Mobile width, zero uncaught browser errors and zero outgoing HTTP requests');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
