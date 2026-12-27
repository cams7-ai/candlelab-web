// Run against an isolated frontend in demo mode; all prices and signals are synthetic.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_BIN || "/usr/bin/google-chrome",headless:true});
  const output = process.env.CANDLELAB_VISUAL_OUTPUT || "/tmp/candlelab-secondary-visual";
  await fs.mkdir(output,{recursive:true});
  let page;
  try {
    page = await browser.newPage({viewport:{width:1440,height:1000}});
    page.setDefaultTimeout(20000);
    const errors=[];
    const requests=[];
    page.on("pageerror",error=>errors.push(error.message));
    page.on("request",request=>{if(request.url().includes("/api/v1/"))requests.push(request.url());});
    await page.goto((process.env.CANDLELAB_WEB_URL || "http://127.0.0.1:15189")+"/#/candles/new");
    await page.getByText(/DEMONSTRAÇÃO · Dados e resultados sintéticos/).first().waitFor();
    await page.getByRole("tab",{name:"Enviar JSON",exact:true}).click();
    await page.getByLabel("Intervalo *",{exact:false}).selectOption("1h");
    const toggle=page.getByRole("checkbox",{name:"Carregar candles para o gráfico secundário"});
    assert.equal(await toggle.isChecked(),false);
    await toggle.check();
    const start=1787097600000;
    const rows=(count,step)=>Array.from({length:count},(_,i)=>[start+i*step,"10","12","9","11","1",start+(i+1)*step-1,"11",1,"1","11","0"]);
    await page.getByLabel("Arquivo JSON *",{exact:false}).setInputFiles({name:"principal.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(rows(100,3600000)))});
    await page.getByLabel("Arquivo JSON auxiliar *",{exact:true}).setInputFiles({name:"auxiliar.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(rows(6000,60000)))});
    await page.getByRole("button",{name:"Importar candles",exact:true}).click();
    await page.getByText(/Vínculo visual salvo/).waitFor();
    await page.getByRole("button",{name:"Criar sessão",exact:true}).click();
    await page.getByLabel("Nome da sessão").fill("Sessão visual de teste");
    const source=page.getByLabel("Fonte do gráfico secundário (opcional)");
    assert.notEqual(await source.inputValue(),"");
    await page.getByRole("button",{name:"Criar sessão",exact:true}).click();
    await page.getByRole("button",{name:"Novo processamento",exact:true}).waitFor();
    assert.equal(await page.locator("#secondary-chart").count(),0);
    assert.equal(await page.getByRole("button",{name:"Expandir gráfico secundário",exact:true}).count(),0);
    const id=page.url().split("/sessions/")[1].split("?")[0];
    await page.evaluate(id=>{
      const state=JSON.parse(localStorage.getItem("candlelab-demo-v1"));
      const existing=state.runs.find(run=>run.status==="completed");
      const current=state.sessions.find(session=>session.id===id);
      const auxiliary=state.datasets.find(dataset=>dataset.id===current.visual_dataset_id);
      const primary=state.datasets.find(dataset=>dataset.id===current.dataset_id);
      // Visual fixture only: this does not simulate or validate a secondary processing engine.
      state.runs.push({...existing,id:"visual-demo-run",session_id:id,
        session_snapshot:current,dataset_snapshot:primary,
        policy:{...existing.policy,secondary_contract:"SECONDARY_SIGNALS@1",
          secondary_dataset_id:auxiliary.id,secondary_interval:auxiliary.interval,
          secondary_content_hash:auxiliary.content_hash,
          secondary_signals:JSON.stringify({dataset_id:auxiliary.id,interval:auxiliary.interval,
            context_period:20,confirmations:2,cooldown_bars:3,min_body_ratio:"0.25"})}});
      localStorage.setItem("candlelab-demo-v1",JSON.stringify(state));
    },id);
    await page.reload();
    await page.locator('#secondary-chart canvas').first().waitFor();
    assert.equal(await page.getByRole("button",{name:/(?:Recolher|Expandir) gráfico secundário/}).count(),0);
    assert.equal(await page.getByLabel("Intervalo dos candles auxiliares").count(),0);
    assert.equal(await page.getByLabel("Separar sinais no gráfico secundário").count(),0);
    await page.locator('#secondary-chart canvas').first().waitFor();
    const count=requests.length;
    await page.getByRole("button",{name:"Próximo",exact:true}).click();
    await page.getByRole("button",{name:"Aproximar",exact:true}).click();
    assert.equal(requests.length,count,"Navigation must not fetch datasets or providers");
    await page.screenshot({path:output+"/secondary-1440.png",fullPage:true});
    await page.setViewportSize({width:390,height:980});
    await page.screenshot({path:output+"/secondary-390.png",fullPage:true});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.getByRole("button",{name:"Próximo",exact:true}).focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.locator("#secondary-chart").count(),1);
    await page.reload();
    await page.locator('#secondary-chart canvas').first().waitFor();
    assert.equal(await page.getByRole("button",{name:/(?:Recolher|Expandir) gráfico secundário/}).count(),0);
    assert.deepEqual(errors,[]);
    await fs.writeFile(output+"/results.json",JSON.stringify({passed:true,resolutions:["1m"],fixedInterval:true,alwaysVisible:true,widths:[1440,390],worker:false,reloaded:true,errors},null,2));
    console.log("Secondary chart browser checks passed: "+output);
  } catch (error) { if (page) {await page.screenshot({path:output+"/failure.png",fullPage:true}); console.log((await page.locator("body").innerText()).slice(0,5000));} throw error; } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
