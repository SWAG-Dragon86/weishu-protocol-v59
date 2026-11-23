import {test} from 'node:test';
import assert from 'node:assert/strict';
import {installNativeDynamicEconomy,weightsFor,weightedProbability,EXPERIMENTAL_POLICY} from '../src/v532-native-economy.mjs';
const make = () => {
 const entries=new Map([['A',{cap:10,left:10,tier:6}],['B',{cap:10,left:10,tier:6}],['C',{cap:5,left:5,tier:4}]]);
 const pool={entries,roll(){return 'B'},take(){return 0},give(){return 0},left(){return 0},tierShares(){return {6:1}}};
 const players=Array.from({length:4},(_,i)=>({
   playerId:`p${i}`,m:null,shop:{level:6,slots:[],freeRefreshes:0},bought:[],
   gd:{baseIdOf:id=>id},funds:100,_owned:[],
   rollShop(){this.shop.slots[0]={kind:'chess',id:this.m.pool.roll(()=>0,{maxTier:6}),basePrice:3,sold:false};},
   startRound(r){this.shop.slots=[];this.rollShop()},
   refresh(){const free=this.shop.freeRefreshes>0;const price=free?0:1;if(this.funds<price)return {error:'NO_FUNDS'};if(free)this.shop.freeRefreshes--;else this.funds-=price;this.rollShop();return {ok:true}},
   find(uid){const a=this._owned.find(x=>x.uid===uid);return a?{piece:a}:null},
   buy(i){const s=this.shop.slots[i];if(!s||s.sold)return {error:'SOLD_OUT'};s.sold=true;this.funds-=s.basePrice;this._owned.push({kind:'chess',id:s.id,uid:this._owned.length+1});return {ok:true}},
   sell(uid){const i=this._owned.findIndex(x=>x.uid===uid);if(i<0)return {error:'BAD_TARGET'};this._owned.splice(i,1);this.funds++;return {ok:true}}
 }));
 const m={pool,order:players,round:15};for(const p of players)p.m=m;
 return m;
};
test('static weights ignore original leftover count',()=>{
 const m=make(),p=m.order[0];const a=weightedProbability(m.pool,'A',{maxTier:6},p);m.pool.entries.get('A').left=0;
 assert.equal(weightedProbability(m.pool,'A',{maxTier:6},p),a);
});
test('sale gains only personal 1.05 weight, holding does not change anything, purchase restores',()=>{
 const m=make();const api=installNativeDynamicEconomy(m);const a=m.order[0],b=m.order[1];const o={maxTier:6,tier:6};
 let base=api.probability(a,'A',o);assert.equal(base,api.probability(b,'A',o));
 a.shop.slots=[{kind:'chess',id:'A',basePrice:3,sold:false}];assert.equal(a.buy(0).ok,true);
 assert.equal(api.probability(a,'A',o),base);
 assert.equal(a.sell(1).ok,true);assert.ok(api.probability(a,'A',o)>base);
 assert.equal(api.probability(b,'A',o),base);const boosted=api.probability(a,'A',o);
 a.shop.slots=[{kind:'chess',id:'A',basePrice:3,sold:false}];assert.equal(a.buy(0).ok,true);assert.equal(api.probability(a,'A',o),base);
 assert.equal(a.sell(1).ok,true);assert.equal(api.probability(a,'A',o),boosted);
 api.uninstall();assert.equal(m.pool.roll(()=>0), 'B');
});
test('round15 free 5, no cumulative allowance, failed spends do not consume free',()=>{
 const m=make(),api=installNativeDynamicEconomy(m);const p=m.order[0];
 p.startRound(14);assert.equal(p.shop.freeRefreshes,0);
 p.startRound(15);assert.equal(p.shop.freeRefreshes,5);for(let i=0;i<5;i++)assert.equal(p.refresh().ok,true);
 assert.equal(p.shop.freeRefreshes,0);const funds=p.funds;assert.equal(p.refresh().ok,true);assert.equal(p.funds,funds-1);
 p.startRound(16);assert.equal(p.shop.freeRefreshes,5);p.refresh();p.startRound(17);assert.equal(p.shop.freeRefreshes,5);
 api.uninstall();
});
test('shared pool copied over 12 has no stock barrier; special DIY stock still finite',()=>{
 const m=make(),api=installNativeDynamicEconomy(m);
 for(const ps of m.order)for(let i=0;i<3;i++){ps.shop.slots=[{kind:'chess',id:'A',basePrice:3,sold:false}];assert.ok(ps.buy(0).ok)}
 assert.ok(m.pool.left('A')>0);assert.equal(m.pool.take('A',3),3);
 assert.equal(weightsFor(m.pool,{maxTier:6,extra:new Map([['D',{left:0,tier:6}],['E',{left:2,tier:6}]])}).find(x=>x.id==='D'),undefined);
 assert.equal(weightsFor(m.pool,{maxTier:6,extra:new Map([['E',{left:2,tier:6}]])}).find(x=>x.id==='E').weight,2);
 api.uninstall();
});
