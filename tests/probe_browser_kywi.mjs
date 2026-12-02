// Diagnostic single-product browser check. No checkout, login, account or bulk browsing.
import {chromium} from 'playwright';
const url='https://www.kywi.com.ec/piso-flot-spc-5mm-roble-monaco-cj176mt-341561/p';
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  const responses=[];
  page.on('response',r=>{
    const u=new URL(r.url());
    if(u.hostname.endsWith('kywi.com.ec')&&(/api\/catalog|graphql|_v\//.test(u.pathname))){
      if(responses.length<12)responses.push({path:u.pathname.slice(0,85),status:r.status()});
    }
  });
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:20000});
  try{await page.getByText('341561').first().waitFor({state:'visible',timeout:10000})}catch{}
  const body=await page.locator('body').innerText({timeout:5000});
  const at=body.indexOf('341561');
  const scope=at>=0?body.slice(at,at+400):'';
  const money=[...scope.matchAll(/\$\s*\d{1,6}(?:[,.]\d{2})/g)].map(x=>x[0]).slice(0,8);
  const selling=await page.locator('[class*="sellingPriceValue"], [class*="selling-price"], [itemprop=price]').allInnerTexts().catch(()=>[]);
  const list=await page.locator('[class*="listPriceValue"], [class*="list-price"]').allInnerTexts().catch(()=>[]);
  console.log(JSON.stringify({status:'ok',title:await page.title(),bodyHasSku:at>=0,mainMoney:money,
    selling:selling.slice(0,5),list:list.slice(0,5),apiResponses:responses}));
} catch(e) {
  console.log(JSON.stringify({status:'unavailable',reason:String(e).slice(0,250)}));
} finally {await browser.close()}
