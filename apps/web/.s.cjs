const { chromium } = require("playwright");(async()=>{const b=await chromium.launch({args:["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"]});
const c=await b.newContext({viewport:{width:1440,height:900},colorScheme:"light"});const p=await c.newPage();await p.goto((process.argv[2]||"https://bludhaven-web-staging.ajhk.workers.dev")+"/",{waitUntil:"commit",timeout:45000});await p.waitForTimeout(9000);
for(const [w,h] of [[1440,900],[1280,720],[2560,1300]]){await p.setViewportSize({width:w,height:h});await p.waitForTimeout(2500);await p.screenshot({path:`/tmp/th/${process.argv[3]||"home"}-${w}.png`});}
await b.close();})();
