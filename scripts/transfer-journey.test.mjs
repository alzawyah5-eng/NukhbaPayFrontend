import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { mayShowLiveTransferScreen, sampleAmountMinor, sampleTransferAmounts, previewOutcomes } from '../src/kiosk/transferJourney.ts';
const root=new URL('../',import.meta.url);
const design=JSON.parse(readFileSync(new URL('src/kiosk/transferDesign.json',root),'utf8'));
test('all supplied screens and local images are imported without executable archive content',()=>{
  assert.equal(Object.keys(design.screens).length,63);
  assert.equal(design.inventory.length,63);
  const tags=new Set(['svg','g','rect','line','text','tspan','image','path','circle','ellipse','polyline','polygon','defs','clipPath']);
  const walk=([tag,attributes,children])=>{
    assert.ok(tags.has(tag));
    for(const key of Object.keys(attributes))assert.equal(/^on/i.test(key),false);
    if(attributes.href){
      assert.match(attributes.href,/^\/kiosk-assets\/mt-image-[a-f0-9]+\.(png|svg)$/);
      assert.ok(existsSync(fileURLToPath(new URL('public'+attributes.href,root))));
    }
    if(Array.isArray(children))children.forEach(walk);
  };
  Object.values(design.screens).forEach(walk);
  for(const [screen,outcomes] of Object.entries(previewOutcomes)){
    assert.ok(design.screens[screen]);for(const [,target] of outcomes)assert.ok(design.screens[target]);
  }
});
test('real identity login cannot unlock sample document approval, recipients, payments or transfers',()=>{
  for(const verified of [false,true]) for(const target of ['mt_ready','mt_returning_ready','mt_profile','mt_identity_match',
    'mt_destination','mt_recipient_bank','mt_quote','mt_payment','mt_pay_cash','mt_pay_card','mt_pay_qr','mt_processing','mt_success','mt_receipt']) {
    assert.equal(mayShowLiveTransferScreen(target,verified),false,target);
  }
  assert.equal(mayShowLiveTransferScreen('mt_kyc_pending',false),false);
  assert.equal(mayShowLiveTransferScreen('mt_kyc_pending',true),true);
  assert.equal(mayShowLiveTransferScreen('mt_pass_signin',false),true);
  assert.equal(mayShowLiveTransferScreen('https://foreign.example',true),false);
});
test('sample amounts reject invalid precision, exponent notation and out-of-range values',()=>{
  assert.equal(sampleAmountMinor('AED 1,000.50'),100050);
  assert.equal(sampleAmountMinor('0.01'),1);
  assert.equal(sampleAmountMinor('99999.99'),9999999);
  for(const value of ['0','-1','1e3','1.001','100000','Infinity','NaN','1;alert(1)','1,2','12,34','1,,000',''])assert.equal(sampleAmountMinor(value),null);
  assert.deepEqual(sampleTransferAmounts(50000),{send:'AED 500.00',fee:'AED 10.00',total:'AED 510.00',receive:'INR 11,250.00'});
  assert.throws(()=>sampleTransferAmounts(NaN));
});
