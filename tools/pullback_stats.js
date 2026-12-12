// 원웨이 안의 되돌림 통계: 장세 라벨 중 이동평균선에 되돌아와 닿은 뒤 손절(선 너머 0.3×변동폭) 대비 목표 2R 도달률·평균 R. node tools/pullback_stats.js
const B=require('../mix.js'),bt=require('./backtest.js');
const SPLIT=Date.parse('2026-06-13T00:00:00Z')/1000,FEE=0.0007;
function events(d,r,labels,sg,lvName){ // sg=-1: 하락 원웨이 중 위에서 닿는 되돌림(숏), +1: 상승 원웨이 중 아래서 닿는 되돌림(롱)
 const N=d.c.length,v=r.base.vol,out=[],bph=3600/(d.t[1]-d.t[0]),KB=Math.round(6*bph),HZ=Math.round(48*bph);const arr=lvName==='VWMA100'?B.vwma(d.c,d.v,100):r.mas.find(m=>m.name===lvName).arr;let last=-1e9;
 for(let i=Math.round(225*bph);i<N-HZ-2;i++){if(!labels.includes(r.labels[i]))continue;const L=arr[i];if(L==null)continue;const vv=v[i]/100,k=KB;
  let lo=1e18,hi=-1e18;for(let j=i-k;j<i;j++){lo=Math.min(lo,d.l[j]);hi=Math.max(hi,d.h[j]);}
  const touch=sg<0?(d.h[i]>=L*(1-0.15*vv)&&hi<L*(1+0.15*vv)&&Math.abs(d.c[i]-L)/L<=0.15*vv):(d.l[i]<=L*(1+0.15*vv)&&lo>L*(1-0.15*vv)&&Math.abs(d.c[i]-L)/L<=0.15*vv);
  if(!touch||i-last<KB)continue;last=i;
  const e=d.o[i+1],stop=sg<0?Math.max(L,d.h[i])*(1+0.3*vv):Math.min(L,d.l[i])*(1-0.3*vv),risk=Math.abs(stop-e)/e;if(risk<0.0028||risk>0.1)continue;
  let res={};for(const T of [1,2,3]){const tg=e*(1+sg*T*risk);let out2=null;for(let j=i+1;j<=i+HZ;j++){const hitS=sg<0?d.h[j]>=stop:d.l[j]<=stop,hitT=sg<0?d.l[j]<=tg:d.h[j]>=tg;if(hitS){out2=-1;break;}if(hitT){out2=T;break;}}
   if(out2===null)out2=sg*(d.c[i+HZ]/e-1)/risk*1;res[T]=out2-2*FEE/risk;}
  out.push({t:d.t[i],res});}
 return out;}
const fmt=(a,T)=>{if(!a.length)return '-';const m=a.reduce((x,e)=>x+e.res[T],0)/a.length,w=a.filter(e=>e.res[T]>0).length/a.length;return a.length+'회 승률'+Math.round(w*100)+'% 평균'+(m>=0?'+':'')+m.toFixed(2)+'R';};
const LV=(process.env.LV||'20선,50선,200선,VWMA100').split(',');
function resample(d,m){const g=m*60,o={t:[],o:[],h:[],l:[],c:[],v:[]};let cur=null,cnt=0,per=Math.round(g/(d.t[1]-d.t[0]));for(let i=0;i<d.t.length;i++){const k=Math.floor(d.t[i]/g);if(!cur||cur.k!==k){if(cur&&cnt===per){o.t.push(cur.t);o.o.push(cur.o);o.h.push(cur.h);o.l.push(cur.l);o.c.push(cur.c);o.v.push(cur.v);}cur={k,t:k*g,o:d.o[i],h:d.h[i],l:d.l[i],c:d.c[i],v:d.v[i]};cnt=1;}else{cur.h=Math.max(cur.h,d.h[i]);cur.l=Math.min(cur.l,d.l[i]);cur.c=d.c[i];cur.v+=d.v[i];cnt++;}}
 if(cur&&cnt===per){o.t.push(cur.t);o.o.push(cur.o);o.h.push(cur.h);o.l.push(cur.l);o.c.push(cur.c);o.v.push(cur.v);}return o;}
module.exports={resample};
if(require.main===module){
for(const [name,labels,sg] of [['하락 원웨이 중 위에서 닿는 되돌림 → 숏',['downOne'],-1],['하락장(일반) 중 → 숏',['down'],-1],['상승 원웨이 중 아래서 닿는 되돌림 → 롱',['upOne'],1],['상승장(일반) 중 → 롱',['up'],1],['(비교) 장세 무관 → 숏',['panicSell','downOne','down','range','up','upOne','panicBuy'],-1]]){
 console.log('\n##',name,'— 목표 2R 기준(손절 = 선 너머 0.3×변동폭, 수수료 포함)');
 for(const s of ['BTC-USDT-SWAP','ETH-USDT-SWAP']){const d=resample(bt.load(s,'15m'),+(process.env.MIN||15)),r=B.analyse(d,B.defaults());
  for(const lv of LV){const ev=events(d,r,labels,sg,lv),A=ev.filter(e=>e.t<SPLIT),Z=ev.filter(e=>e.t>=SPLIT);
   console.log(s.slice(0,3),lv.padEnd(8),'앞 1.5년',fmt(A,2).padEnd(26),'최근 6개월',fmt(Z,2));}}}
}
