

// USDJPYアプリ 1分足・5分足切替対応版
const $=x=>document.getElementById(x);
let prev="WAIT";
let timeframe=localStorage.getItem("tdinterval")||"1min";
const api="https://api.twelvedata.com/time_series";

function ema(a,p){
 let k=2/(p+1),v=a[0];
 for(let i=1;i<a.length;i++)v=a[i]*k+v*(1-k);
 return v;
}
function rsi(a){
 let g=0,l=0;
 for(let i=a.length-14;i<a.length;i++){
  let d=a[i]-a[i-1];
  if(d>0)g+=d;else l-=d;
 }
 return l===0?100:100-100/(1+g/l);
}
function say(s){
 if("speechSynthesis"in window){
  speechSynthesis.cancel();
  speechSynthesis.speak(new SpeechSynthesisUtterance(s));
 }
}
function notify(s,reason){
 if("Notification"in window&&Notification.permission==="granted"&&navigator.serviceWorker){
  navigator.serviceWorker.ready.then(r=>r.showNotification("USD/JPY "+s,{body:reason,tag:"signal"})).catch(()=>{});
 }
}
function setSig(s,t){
 $("signal").textContent=s==="BUY"?"BUY / 買い候補":s==="SELL"?"SELL / 売り候補":"WAIT / 見送り";
 $("signal").className="signal "+s.toLowerCase();
 $("reason").textContent=t;
 if(s!==prev&&s!=="WAIT"){
  let msg=s==="BUY"?"買い候補です。条件を確認してください。":"売り候補です。条件を確認してください。";
  say(msg);notify(s,t);
 }
 prev=s;
}

function chart(b){
  let c=$("#chart"),x=c.getContext("2d");
  let d=b.slice(-60);
  if(!d.length)return;
  let lo=Math.min(...d.map(v=>v.low));
  let hi=Math.max(...d.map(v=>v.high));
  let pad=(hi-lo)*0.08||0.001;
  lo-=pad;hi+=pad;
  x.clearRect(0,0,c.width,c.height);
  let step=(c.width-16)/d.length;
  let w=Math.max(2,Math.min(10,step*0.62));
  d.forEach((v,i)=>{
    let px=8+step*i+step/2;
    let y=n=>c.height-8-(n-lo)/(hi-lo)*(c.height-16);
    x.strokeStyle=v.close>=v.open?"#35df83":"#ff5252";
    x.fillStyle=x.strokeStyle;
    x.lineWidth=1.5;
    x.beginPath();
    x.moveTo(px,y(v.high));
    x.lineTo(px,y(v.low));
    x.stroke();
    let top=y(Math.max(v.open,v.close));
    let bottom=y(Math.min(v.open,v.close));
    x.fillRect(px-w/2,top,w,Math.max(1,bottom-top));
  });
}

// 時間足切り替えボタン
function setupTimeframe(){
 let c=$("chart");
 let box=document.createElement("div");
 box.style.cssText="display:flex;gap:10px;margin:10px 0;";
 ["1min","5min"].forEach(t=>{
  let b=document.createElement("button");
  b.textContent=t==="1min"?"1分足":"5分足";
  b.style.flex="1";
  b.onclick=()=>{
   timeframe=t;
   localStorage.setItem("tdinterval",t);
   updateTimeframe();
   load();
  };
  b.id="tf_"+t;
  box.appendChild(b);
 });
 c.parentElement.insertBefore(box,c);
 updateTimeframe();
}
function updateTimeframe(){
 ["1min","5min"].forEach(t=>{
  let b=$("tf_"+t);
  if(!b)return;
  b.style.background=t===timeframe?"#168653":"#263b32";
 });
 let h=document.querySelector("h1");
 if(h)h.textContent="USD/JPY "+(timeframe==="1min"?"1分足":"5分足")+"アシスタント";
}

async function load(){
 let k=$("key").value.trim()||localStorage.getItem("tdkey");
 if(!k){$("status").textContent="APIキー未設定";return;}
 $("status").textContent="取得中";
 try{
  let u=api+"?symbol=USD/JPY&interval="+timeframe+"&outputsize=101&timezone=UTC&apikey="+encodeURIComponent(k);
  let r=await fetch(u),d=await r.json();
  if(!d.values)throw Error(d.message||"データ取得失敗");
  let b=d.values.reverse().map(v=>({
   datetime:v.datetime,open:+v.open,high:+v.high,low:+v.low,close:+v.close
  }));
// 単発の異常価格を補正
for(let i=1;i<b.length-1;i++){
 const p=b[i-1].close;
 const c=b[i].close;
 const n=b[i+1].close;
 if(Math.abs(c-p)>0.15 && Math.abs(n-p)<0.03){
  b[i]={...b[i],open:p,high:p,low:p,close:p};
 }
}

  // 最新の形成中の足を判定から除外
  if(b.length>30)b.pop();
  if(b.length<30)throw Error("確定足が不足");

  let a=b.map(v=>v.close);
  let e9=ema(a.slice(-40),9);
  let e20=ema(a.slice(-60),20);
  let rv=rsi(a),last=b.at(-1),prior=b.at(-2);
  let tr=b.slice(-15).slice(1).map((v,i)=>
   Math.max(v.high-v.low,
   Math.abs(v.high-b[b.length-15+i].close),
   Math.abs(v.low-b[b.length-15+i].close))
  );
  let av=tr.reduce((x,y)=>x+y,0)/Math.max(1,tr.length);

  $("price").textContent=last.close.toFixed(3);
  $("updated").textContent=new Date().toLocaleTimeString("ja-JP");
  $("e9").textContent=e9.toFixed(3);
  $("e20").textContent=e20.toFixed(3);
  $("rsi").textContent=rv.toFixed(1);
  $("atr").textContent=(av*100).toFixed(2)+" pips";

  let s="WAIT",t="条件が揃っていません。次の確定足を待ちます。";
  if(Math.abs(e9-e20)<av*.12){
   t="EMAが接近。方向感が弱いため見送り。";
  }else if(rv>=70||rv<=30){
   t="RSI過熱圏。追いかけず見送り。";
  }else if(e9>e20&&last.close>e9&&last.close>prior.close&&rv>=50&&rv<68){
   s="BUY";t="EMA上向き・陽線・RSI条件を確認。買い候補。";
  }else if(e9<e20&&last.close<e9&&last.close<prior.close&&rv>32&&rv<=50){
   s="SELL";t="EMA下向き・陰線・RSI条件を確認。売り候補。";
  }

  let atrLimit=timeframe==="1min"?3.5:7;
  if(av*100>atrLimit){
   s="WAIT";t="ATRが大きく急変動の可能性。見送り。";
  }

  setSig(s,t);
  $("warning").textContent="外部データのためLION FXの実スプレッドは取得できません。発注前に価格とスプレッドを確認してください。";
  $("status").textContent="接続中";
  chart(b.slice(-60));

 }catch(e){
  $("status").textContent="取得エラー";
  $("warning").textContent=e.message+" APIキー・利用枠・USD/JPYの提供条件を確認してください。";
 }
}

$("save").onclick=()=>{
 let k=$("key").value.trim();
 if(k){localStorage.setItem("tdkey",k);load();}
};
$("refresh").onclick=load;
$("notify").onclick=async()=>{
 let p=await Notification.requestPermission();
 $("nstatus").textContent="通知許可："+p;
};
$("sound").onclick=()=>say("USD JPY アシスタントの音声テストです");

$("key").value=localStorage.getItem("tdkey")||"";
setupTimeframe();

if("serviceWorker"in navigator){
 addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
}
if(localStorage.getItem("tdkey"))load();

setInterval(()=>{
 if(document.visibilityState==="visible")load();
},60000);
