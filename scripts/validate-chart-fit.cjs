// Browser regression using synthetic candles only; no API reads or writes.
// Run against Vite: CANDLELAB_WEB_URL=http://localhost:5173 node scripts/validate-chart-fit.cjs
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE_PATH || "playwright",
);
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome",
    headless: true,
    args: process.env.CHROME_NO_SANDBOX === "1" ? ["--no-sandbox"] : [],
  });
  const origin = process.env.CANDLELAB_WEB_URL || "http://localhost:5173";
  const output =
    process.env.CANDLELAB_VISUAL_OUTPUT || "/tmp/candlelab-fit-regression";
  await fs.mkdir(output, { recursive: true });
  const results = [];
  try {
    for (const width of [1310, 390]) {
      for (const count of [45, 285]) {
        const page = await browser.newPage({
          viewport: { width, height: 900 },
        });
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.route("**/__chart-fit-regression", (route) =>
          route.fulfill({
            contentType: "text/html",
            body: `<style>body{margin:16px;background:#0c1a24;color:white} .plot{height:280px}</style>
            <button id="fit">Ver tudo</button><div id="main" class="plot"></div><div id="lower" class="plot"></div>
            <script type="module">
              import {createChart,CandlestickSeries} from '/node_modules/lightweight-charts/dist/lightweight-charts.development.mjs';
              import {ChartNavigation,connectTimeNavigation,synchronizedTimeScaleOptions} from '/src/chartNavigation.ts';
              const count=${count},start=Date.UTC(2026,10,21,13),hour=3600000,step=300000;
              const rows=(n,duration)=>Array.from({length:n},(_,i)=>({open_time_ms:start+i*duration,close_time_ms:start+(i+1)*duration-1,open:'100',high:'102',low:'99',close:'101',base_volume:'1'}));
              const mainRows=rows(count,hour),lowerRows=rows(count*12,step);
              const make=(id,data,primary)=>{
                const chart=createChart(document.getElementById(id),{autoSize:true,height:280,
                  layout:{background:{color:'#0c1a24'},textColor:'#bbcad5'},
                  rightPriceScale:{minimumWidth:primary?80:100},timeScale:{...synchronizedTimeScaleOptions,rightOffset:primary?0.5:0,timeVisible:true}});
                chart.addSeries(CandlestickSeries).setData(data.map(c=>({time:c.open_time_ms/1000,open:+c.open,high:+c.high,low:+c.low,close:+c.close})));
                chart.timeScale().fitContent();return chart;
              };
              const main=make('main',mainRows,true),lower=make('lower',lowerRows,false),bus=new ChartNavigation();
              connectTimeNavigation(main,mainRows,bus,true);connectTimeNavigation(lower,lowerRows,bus);
              const snapshot=(chart,data)=>({range:chart.timeScale().getVisibleLogicalRange(),width:chart.timeScale().width(),
                firstX:chart.timeScale().timeToCoordinate(data[0].open_time_ms/1000),lastX:chart.timeScale().timeToCoordinate(data.at(-1).open_time_ms/1000)});
              window.snapshot=()=>({main:snapshot(main,mainRows),lower:snapshot(lower,lowerRows),
                guideDelta:Math.abs(main.timeScale().timeToCoordinate(mainRows.at(-1).open_time_ms/1000)-lower.timeScale().timeToCoordinate(mainRows.at(-1).open_time_ms/1000))});
              document.getElementById('fit').onclick=()=>main.timeScale().fitContent();
              requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>window.ready=true)));
            </script>`,
          }),
        );
        try {
          await page.goto(origin + "/__chart-fit-regression");
          await page.waitForFunction(() => window.ready);
          const before = await page.evaluate(() => window.snapshot());
          for (const panel of [before.main, before.lower]) {
            assert(
              panel.firstX >= -1,
              `First bar clipped: ${JSON.stringify(panel)}`,
            );
            assert(
              panel.lastX <= panel.width,
              `Last bar clipped: ${JSON.stringify(panel)}`,
            );
          }
          assert(
            before.guideDelta < 1,
            "UTC guides must align between resolutions",
          );
          await page.setViewportSize({ width: width - 32, height: 900 });
          await page.evaluate(
            () =>
              new Promise((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(resolve)),
              ),
          );
          const resized = await page.evaluate(() => window.snapshot());
          for (const key of ["main", "lower"]) {
            assert(
              Math.abs(before[key].range.from - resized[key].range.from) < 0.01,
            );
            assert(
              Math.abs(before[key].range.to - resized[key].range.to) < 0.01,
            );
          }
          await page.setViewportSize({ width, height: 900 });
          await page.evaluate(
            () =>
              new Promise((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(resolve)),
              ),
          );
          await page
            .getByRole("button", { name: "Ver tudo", exact: true })
            .click();
          await page.evaluate(
            () =>
              new Promise((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(resolve)),
              ),
          );
          const after = await page.evaluate(() => window.snapshot());
          for (const key of ["main", "lower"]) {
            assert(
              Math.abs(before[key].range.from - after[key].range.from) < 0.01,
            );
            assert(Math.abs(before[key].range.to - after[key].range.to) < 0.01);
          }
          assert.deepEqual(errors, []);
          await page.screenshot({
            path: `${output}/fit-${width}-${count}.png`,
          });
          results.push({
            width,
            primaryCandles: count,
            secondaryCandles: count * 12,
            before,
            resized,
            after,
            errors,
          });
        } finally {
          await page.close();
        }
      }
    }
    await fs.writeFile(
      output + "/results.json",
      JSON.stringify({ passed: true, results }, null, 2),
    );
    console.log("Chart fit browser checks passed: " + output);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
