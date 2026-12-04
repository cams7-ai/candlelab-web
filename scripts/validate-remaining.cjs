if(process.env.CANDLELAB_VISUAL_TEST!=="1") throw Error("Use banco exclusivo de teste.");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE_PATH||"playwright");
const fs=require('node:fs/promises'),path=require('node:path'),zlib=require('node:zlib'),assert=require('node:assert/strict');
(async()=>{
 const out=process.env.CANDLELAB_VISUAL_OUTPUT;assert(out);await fs.mkdir(out,{recursive:true});
 const ref=JSON.parse(zlib.gunzipSync(await fs.readFile(path.resolve(__dirname,'../../candlelab-api/tests/fixtures/report_external_reference.json.gz'))));
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true});
 const page=await browser.newPage({viewport:{width:1440,height:1100},locale:'pt-BR'}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
 const base='http://127.0.0.1:18005/api/v1',web='http://127.0.0.1:15176';
 const post=async(url,data)=>{const r=await page.request.post(base+url,{data,headers:{'Idempotency-Key':'remaining-'+url}});assert(r.ok(),await r.text());return r.json();};
 const upload=async(rows,name)=>{const r=await page.request.post(base+'/datasets',{multipart:{symbol:'BTCUSDT',interval:'1h',file:{name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(rows))}}});assert(r.ok(),await r.text());return r.json();};
 const wait=async(id)=>{for(let i=0;i<300;i++){const r=await (await page.request.get(base+'/runs/'+id)).json();if(r.status==='completed')return r;if(r.status==='failed')throw Error(JSON.stringify(r.error));await page.waitForTimeout(100);}throw Error('Worker timeout');};
 try{
  const ds=await upload(ref.candles,'remaining-hours.json');
  const sess=await post('/sessions',{name:'Remaining MTF and mock',dataset_id:ds.id,initial_cash:'1000',fee_rate:'0.001'});
  await page.goto(web+'/#/sessions/'+sess.id+'/runs/new');
  await page.getByRole('radio',{name:/Análise de indicadores/}).check();
  await page.getByLabel('Indicador',{exact:true}).selectOption('ANALYST_PRICE_TARGET@1');await page.getByRole('button',{name:'Adicionar indicador'}).click();
  await page.getByRole('button',{name:/Usar mock fictício de Price Target/}).click();
  await page.getByLabel('Indicador',{exact:true}).selectOption('TECHNICAL_RATINGS_MTF@1');await page.getByRole('button',{name:'Adicionar indicador'}).click();
  const response=page.waitForResponse(r=>r.url().endsWith('/analyses')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Iniciar processamento'}).click();const accepted=await(await response).json();assert(accepted.id);
  const run=await wait(accepted.id);assert(run.diagnostics.includes('MOCK_PRICE_TARGET:indicador_1'));
  await page.goto(web+'/#/sessions/'+sess.id+'?run='+run.id);
  await page.getByRole('region',{name:'Ratings por timeframe · indicador_2'}).waitFor();
  await page.getByRole('note').filter({hasText:'MOCK de Price Target'}).waitFor();
  const table=page.getByRole('region',{name:'Ratings por timeframe · indicador_2'}).getByRole('table');assert((await table.innerText()).includes('1d'));assert((await table.innerText()).includes('Indisponível'));
  await page.screenshot({path:path.join(out,'remaining-1440.png'),fullPage:true});
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'Exportar PDF da visualização',exact:true}).click();const file=await download;await file.saveAs(path.join(out,'remaining-view.pdf'));
  await page.setViewportSize({width:390,height:980});await page.screenshot({path:path.join(out,'remaining-390.png'),fullPage:true});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  const samples=ref.candles.slice(-20).map((r,i)=>{r=[...r];r[0]=Date.UTC(2026,2,31,20)+i*3600000;r[6]=r[0]+3599999;return r;});
  const qds=await upload(samples,'quarter-native.json');const qs=await post('/sessions',{name:'Native auxiliary quarters',dataset_id:qds.id,initial_cash:'1000',fee_rate:'0.001'});
  const parameters={auxiliary_json:JSON.stringify(samples.map(r=>({open_time_ms:r[0],probability:'0.9',trained_until_ms:r[0]-1,model_id:'MOCK_TEST_MODEL'})))};
  const batch=await post('/sessions/'+qs.id+'/quarterly-runs',{strategy_id:'MACHINE_LEARNING@1',parameters});assert.equal(batch.items.length,2);
  const summaries=[];for(const child of batch.items){const completed=await wait(child.run.id);assert.equal(completed.summary.final_position_qty,'0');assert.equal(completed.policy.forced_end_policy,'liquidate');summaries.push(completed.summary);}
  assert.deepEqual(errors,[]);
  await fs.writeFile(path.join(out,'results.json'),JSON.stringify({mock_diagnostic:run.diagnostics,mtf_table:await table.innerText(),quarterly_sessions:batch.items.length,summaries,pdf_exported:true,viewports:[1440,390],errors},null,2));
  console.log('PASSED MTF, explicit mock, current-view PDF, native auxiliary quarters and mobile layout');
 }catch(e){await page.screenshot({path:path.join(out,'failure.png'),fullPage:true});throw e;}
 finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
