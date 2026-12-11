/* 0.7.53: แบ่ง 60/40 จากไฟล์ศาล — วางแบบ 30 (หมายเงิน) + แบบ 25 (หมายศาล) แล้วบันทึกรอบลงระบบ
 * อ่านไฟล์ในเครื่อง ส่งเฉพาะ รหัสผู้ส่ง · วันที่ · ยอด (ไม่ส่งชื่อคู่ความ/เลขคดี) · เซิร์ฟเวอร์คำนวณและตรวจซ้ำทุกครั้ง */
(function(){'use strict';
 const h=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const MON={'ม.ค.':1,'ก.พ.':2,'มี.ค.':3,'เม.ย.':4,'พ.ค.':5,'มิ.ย.':6,'ก.ค.':7,'ส.ค.':8,'ก.ย.':9,'ต.ค.':10,'พ.ย.':11,'ธ.ค.':12};
 const MAP_KEY='np.fileround.names.v1';
 const norm=s=>String(s==null?'':s).replace(/\s+/g,'');
 const iso=(y,m,d)=>y+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');
 const addDays=(s,n)=>{const[y,m,d]=s.split('-').map(Number);const t=new Date(Date.UTC(y,m-1,d+n));return t.toISOString().slice(0,10);};
 const dow=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(Date.UTC(y,m-1,d)).getUTCDay();};
 const cents=v=>{const s=String(v==null?'':v).replace(/[,\s฿]/g,'');if(s==='')return 0;const n=Number(s);return isFinite(n)?Math.round(n*100):NaN;};
 const amt=c=>(c/100).toFixed(2);
 const money=c=>(c/100).toLocaleString('th-TH',{minimumFractionDigits:2,maximumFractionDigits:2});
 function thaiDate(v){
  if(v instanceof Date&&!isNaN(v))return iso(v.getFullYear(),v.getMonth()+1,v.getDate());
  const t=norm(v).replace(/[๐-๙]/g,c=>String(c.charCodeAt(0)-0x0E50));
  let m=/^(\d{1,2})-?([ก-๙.]+?)-?(\d{2,4})$/.exec(t);
  if(m&&MON[m[2]]){let y=Number(m[3]);if(y<100)y+=2500;if(y>2400)y-=543;return iso(y,MON[m[2]],Number(m[1]));}
  m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if(m){let y=Number(m[3]);if(y>2400)y-=543;return iso(y,Number(m[2]),Number(m[1]));}
  return '';
 }
 /* แบบ 30: หัวช่วง "จ่ายเงินให้ … รวมเป็นเงิน X" + แถว (วันที่จ่าย · ราคา) · ยอดรายคนต้องเท่าหัวช่วง */
 function parse30(aoa,name){
  let hi=-1,cD=-1,cP=-1,sec=null;const rows=[],secs=[];
  for(let i=0;i<aoa.length;i++){
   const r=aoa[i],H=r.map(norm);
   if(H.includes('วันที่จ่าย')&&H.includes('ส่งหมายถึงใคร')){hi=i;cD=H.indexOf('วันที่จ่าย');cP=H.indexOf('ราคา');continue;}
   const line=r.map(x=>String(x==null?'':x)).join(' ').replace(/\s+/g,' ');
   const m=/จ่ายเงินให้\s*(.+?)\s+รวมเป็นเงิน\s*([\d,]+(?:\.\d+)?)/.exec(line);
   if(m){sec={raw:m[1].trim(),total:cents(m[2]),sum:0,n:0};secs.push(sec);continue;}
   if(hi<0||!sec||!/^\d+$/.test(String(r[0]).trim()))continue;
   const d=thaiDate(r[cD]),c=cents(r[cP]);
   if(!d||isNaN(c)||c<0)throw new Error(name+': อ่านแถว '+(i+1)+' ไม่ได้');
   sec.sum+=c;sec.n++;rows.push({date:d,raw:sec.raw,c});
  }
  if(hi<0||cP<0||!secs.length)throw new Error(name+': ไม่พบหัวตารางแบบ 30');
  const bad=secs.filter(s=>s.sum!==s.total);
  if(bad.length)throw new Error(name+': ยอดรายการไม่เท่ายอดรวมของ '+bad.map(s=>s.raw).join(', ')+' — ไฟล์อาจไม่ครบ');
  return{kind:'30',name,rows,secs};
 }
 /* แบบ 25: แถว "เงินนอกงบประมาณ" = หมายศาล · ตรวจกับแถว "รวมทั้งสิ้น" ท้ายไฟล์ */
 function parse25(aoa,name){
  const hi=aoa.findIndex(r=>{const H=r.map(norm);return H.includes('ผู้ส่งหมาย')&&H.includes('วันที่ลงข้อมูล');});
  if(hi<0)throw new Error(name+': ไม่พบหัวตารางแบบ 25');
  const H=aoa[hi].map(norm),c={d:H.indexOf('วันที่ลงข้อมูล'),p:H.indexOf('ราคาหมาย'),o:H.indexOf('ผู้ส่งหมาย'),r:H.indexOf('ใบเสร็จจ่ายออก')};
  if(c.r<0||c.p<0||c.o<0)throw new Error(name+': คอลัมน์ไม่ครบ (ผู้ส่งหมาย · ราคาหมาย · ใบเสร็จ จ่ายออก)');
  const rows=[];let foot=null,all=0;
  for(let i=hi+1;i<aoa.length;i++){
   const r=aoa[i],line=r.map(x=>String(x==null?'':x)).join(' ').replace(/\s+/g,' ');
   const fm=/รวมทั้งสิ้น\s*=?\s*([\d,]+)\s*หมาย\s*รวม\s*([\d,]+(?:\.\d+)?)/.exec(line);
   if(fm){foot={n:Number(fm[1].replace(/,/g,'')),c:cents(fm[2])};continue;}
   if(!/^\d+$/.test(String(r[0]).trim()))continue;
   const p=cents(r[c.p]),d=thaiDate(r[c.d]);if(isNaN(p)||p<0||!d)throw new Error(name+': อ่านแถว '+(i+1)+' ไม่ได้');
   all+=p;rows.push({date:d,raw:String(r[c.o]||'').replace(/\s+/g,' ').trim(),c:p,free:norm(r[c.r])==='เงินนอกงบประมาณ'});
  }
  if(!foot)throw new Error(name+': ไม่พบแถว "รวมทั้งสิ้น" ท้ายไฟล์ — ไฟล์อาจไม่ครบ');
  if(foot.n!==rows.length||foot.c!==all)throw new Error(name+': อ่านได้ '+rows.length+' หมาย '+money(all)+' บาท ไม่เท่าท้ายไฟล์ '+foot.n+' หมาย '+money(foot.c)+' บาท');
  return{kind:'25',name,rows,foot};
 }
 function kindOf(aoa){
  for(const r of aoa.slice(0,25)){const H=r.map(norm),has=x=>H.includes(x);
   if(has('วันที่จ่าย')&&has('ส่งหมายถึงใคร'))return '30';
   if(has('วันที่ลงข้อมูล')&&has('ใบเสร็จจ่ายออก'))return '25';}
  return '';
 }
 async function digest(buf){try{const d=await crypto.subtle.digest('SHA-256',buf);return Array.from(new Uint8Array(d)).map(b=>b.toString(16).padStart(2,'0')).join('');}catch(e){return '';}}

 function mount(o){
  const m=o.main,$=s=>m.querySelector(s);
  let names={};try{names=JSON.parse(localStorage.getItem(MAP_KEY)||'{}')||{};}catch(e){names={};}
  const F={f30:null,f25:null},errs=[];let init=null,adj=[],last=null,ticket=0,timer=null;
  const offName=id=>{const x=(init.officers||[]).find(a=>a.officer_id===id);return x?x.name:id;};
  function officerOf(raw){
   const r=String(raw||'').replace(/\s+/g,' ').trim();if(names[r])return names[r];
   const first=r.replace(/^(นางสาว|นาง|นาย|น\.ส\.|ว่าที่ร้อยตรี|ว่าที่\s*ร\.ต\.)\s*/,'').split(' ')[0];
   const hit=(init.officers||[]).filter(a=>a.name===first||(a.aliases||[]).includes(r));
   return hit.length===1?hit[0].officer_id:'';
  }
  const unknown=()=>{const s=new Set();if(F.f30)F.f30.secs.forEach(x=>{if(!officerOf(x.raw))s.add(x.raw);});if(F.f25)F.f25.rows.forEach(x=>{if(!officerOf(x.raw))s.add(x.raw);});return[...s];};
  const mode=()=>($('input[name=frMode]:checked')||{}).value||'BOTH';
  const types=()=>mode()==='BOTH'?['FREE','PAID']:mode()==='PAID'?['PAID']:['FREE'];

  m.innerHTML='<div class="fr"><header class="top clay"><h2>แบ่ง 60/40 จากไฟล์ศาล</h2><button type="button" class="btn btn-sm" id="frBack">‹ กลับรายการรอบ</button></header>'+
   '<div class="clay panel"><p class="small" style="margin:0 0 8px"><b>ขั้นตอน:</b> ① วางไฟล์แบบ 30 (หมายเงิน) และแบบ 25 (หมายศาล) → ② ตรวจวันที่ / ช่วง / จำนวนคนนั่ง → ③ บันทึกรอบ</p>'+
   '<label class="drop sunk" id="frDrop"><input type="file" id="frIn" accept=".xlsx,.xls" class="sr" multiple><b>แตะเพื่อเลือกไฟล์ หรือลากไฟล์มาวาง</b><span class="small muted">แบบ 30 บัญชีการจ่ายเงินให้เจ้าพนักงานศาล · แบบ 25 บัญชีค่าใช้จ่าย (ไฟล์ที่ตัดชื่อแล้วหรือไฟล์เดิมก็ได้ ระบบอ่านในเครื่องและไม่ส่งชื่อ)</span></label><div id="frFiles"></div></div>'+
   '<div class="clay panel fr-set" id="frSet" hidden>'+
    '<div class="fr-grid"><label>วันที่จ่าย<select id="frPay" class="sel"></select><input id="frPayD" class="inp" type="date" hidden></label>'+
    '<fieldset class="fr-mode"><legend>รอบที่จะทำ</legend><label><input type="radio" name="frMode" value="BOTH" checked> หมายศาล + หมายเงิน</label><label><input type="radio" name="frMode" value="PAID"> หมายเงินอย่างเดียว</label><label><input type="radio" name="frMode" value="FREE"> หมายศาลอย่างเดียว</label></fieldset>'+
    '<label class="fr-free">หมายศาล: ลงข้อมูลตั้งแต่<input id="frFrom" class="inp" type="date"></label><label class="fr-free">ถึง (วันปิดรับเอกสาร)<input id="frTo" class="inp" type="date"><span class="row" style="gap:6px;margin-top:4px"><button type="button" class="btn btn-sm" data-cut="2">อังคาร</button><button type="button" class="btn btn-sm" data-cut="3">พุธ</button></span></label>'+
    '<label>จำนวนคนนั่งงาน (N)<input id="frN" class="inp" inputmode="numeric" maxlength="4"></label></div>'+
    '<details class="fr-adj"><summary>ปรับยอด (กรณีใบเบิกมีรายการที่ไม่อยู่ในไฟล์) <span id="frAdjN" class="pchip" hidden></span></summary><div id="frAdjList"></div>'+
     '<div class="fr-grid"><label>ประเภท<select id="frAT" class="sel"><option value="FREE">หมายศาล</option><option value="PAID">หมายเงิน</option></select></label><label>ผู้ส่งหมาย<select id="frAO" class="sel"></select></label><label>ยอด (บาท ใส่ - เพื่อหัก)<input id="frAA" class="inp" inputmode="decimal"></label><label>เหตุผล<input id="frAR" class="inp" maxlength="200" placeholder="เช่น หมายตามใบเบิกที่ไม่อยู่ในแบบ 25"></label></div>'+
     '<button type="button" class="btn btn-sm" id="frAAdd">+ เพิ่มยอดปรับ</button></details></div>'+
   '<div id="frOut" aria-live="polite"></div></div>';
  $('#frBack').onclick=()=>o.back();

  async function addFiles(list){
   if(!window.XLSX){o.toast('กำลังโหลดตัวอ่าน Excel กรุณาลองอีกครั้ง');return;}
   for(const f of list){
    const at=errs.findIndex(e=>e.name===f.name);if(at>=0)errs.splice(at,1);
    try{
     const buf=await f.arrayBuffer(),wb=XLSX.read(buf,{type:'array',cellDates:true});
     const aoa=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:false,defval:''});
     const k=kindOf(aoa);if(!k)throw new Error(f.name+': ไม่ใช่แบบ 30 หรือแบบ 25 (แบบอื่นไม่ใช้คิดเงินรอบนี้)');
     const p=k==='30'?parse30(aoa,f.name):parse25(aoa,f.name);p.digest=await digest(buf);F['f'+k]=p;
    }catch(e){errs.push({name:f.name,msg:e.message});}
   }
   setup();
  }
  $('#frIn').onchange=e=>{addFiles([...e.target.files]);e.target.value='';};
  const drop=$('#frDrop');drop.ondragover=e=>{e.preventDefault();drop.classList.add('over');};drop.ondragleave=()=>drop.classList.remove('over');
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');addFiles([...e.dataTransfer.files]);};

  function filesHtml(){
   const u=unknown();
   return [F.f30?'<p class="note g">✓ แบบ 30 · '+h(F.f30.name)+' · '+F.f30.rows.length+' รายการ '+F.f30.secs.length+' คน · ยอดตรงทุกคน</p>':'',
    F.f25?'<p class="note g">✓ แบบ 25 · '+h(F.f25.name)+' · '+F.f25.rows.length+' หมาย ตรงท้ายไฟล์ · เงินนอกงบประมาณ '+F.f25.rows.filter(r=>r.free).length+' หมาย</p>':'',
    errs.map(e=>'<p class="note r">'+h(e.msg)+'</p>').join(''),
    u.length?'<div class="clay sunk fr-map"><b>จับคู่ชื่อในไฟล์กับผู้ส่งหมาย (ครั้งเดียว ระบบจำไว้)</b>'+u.map((x,i)=>'<label>'+h(x)+'<select class="sel" data-map="'+i+'"><option value="">— เลือก —</option>'+(init.officers||[]).map(a=>'<option value="'+h(a.officer_id)+'">'+h(a.full_name||a.name)+'</option>').join('')+'</select></label>').join('')+'</div>':''].join('');
  }
  function setup(){
   $('#frFiles').innerHTML=filesHtml();
   const u=unknown();m.querySelectorAll('[data-map]').forEach(s=>s.onchange=()=>{if(!s.value)return;names[u[Number(s.dataset.map)]]=s.value;try{localStorage.setItem(MAP_KEY,JSON.stringify(names));}catch(e){}setup();});
   const any=F.f30||F.f25;$('#frSet').hidden=!any;if(!any){$('#frOut').innerHTML='';return;}
   if(!F.f25&&mode()!=='PAID')$('input[name=frMode][value=PAID]').checked=true;
   if(!F.f30&&mode()!=='FREE')$('input[name=frMode][value=FREE]').checked=true;
   const dates=F.f30?[...new Set(F.f30.rows.map(r=>r.date))].sort():[];
   const sel=$('#frPay'),cur=sel.value;
   sel.hidden=!dates.length;$('#frPayD').hidden=!!dates.length;
   sel.innerHTML=dates.map(d=>'<option value="'+d+'">'+h(o.date(d))+' · '+F.f30.rows.filter(r=>r.date===d).length+' รายการ</option>').join('');
   sel.value=dates.includes(cur)?cur:dates[dates.length-1]||'';
   if(!dates.length&&!$('#frPayD').value)$('#frPayD').value=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
   if(!$('#frFrom').value)$('#frFrom').value=init.free_from||'';
   if(!$('#frTo').value)cut(2);
   if(!$('#frN').value)$('#frN').value=init.seats||'';
   $('#frAO').innerHTML=(init.officers||[]).map(a=>'<option value="'+h(a.officer_id)+'">'+h(a.name)+'</option>').join('');
   m.querySelectorAll('.fr-free').forEach(x=>x.hidden=mode()==='PAID');
   schedule();
  }
  const payDate=()=>$('#frPay').hidden?$('#frPayD').value:$('#frPay').value;
  function cut(day){const pd=payDate();if(!pd)return;$('#frTo').value=addDays(pd,-((dow(pd)-day+7)%7));}
  m.querySelectorAll('[data-cut]').forEach(b=>b.onclick=()=>{cut(Number(b.dataset.cut));schedule();});
  ['#frPay','#frPayD','#frFrom','#frTo','#frN'].forEach(s=>$(s).addEventListener('change',()=>{if(s==='#frPay'||s==='#frPayD')cut(2);schedule();}));
  $('#frN').addEventListener('input',schedule);
  m.querySelectorAll('input[name=frMode]').forEach(r=>r.onchange=()=>{m.querySelectorAll('.fr-free').forEach(x=>x.hidden=mode()==='PAID');schedule();});
  $('#frAAdd').onclick=()=>{const a={round_type:$('#frAT').value,officer_id:$('#frAO').value,amount:$('#frAA').value.trim(),reason:$('#frAR').value.trim()};
   if(!/^-?\d+(\.\d{1,2})?$/.test(a.amount)||Number(a.amount)===0){o.toast('ใส่ยอดเป็นตัวเลข เช่น 750 หรือ -150');return;}
   if(a.reason.length<3){o.toast('กรุณาระบุเหตุผลการปรับยอด');return;}
   adj.push(a);$('#frAA').value='';$('#frAR').value='';drawAdj();schedule();};
  function drawAdj(){
   $('#frAdjN').hidden=!adj.length;$('#frAdjN').textContent=adj.length+' รายการ';
   $('#frAdjList').innerHTML=adj.map((a,i)=>'<p class="small">'+(a.round_type==='FREE'?'หมายศาล':'หมายเงิน')+' · '+h(offName(a.officer_id))+' · '+(Number(a.amount)>0?'+':'')+h(a.amount)+' บาท · '+h(a.reason)+' <button type="button" class="btn btn-sm" data-adel="'+i+'">ลบ</button></p>').join('');
   m.querySelectorAll('[data-adel]').forEach(b=>b.onclick=()=>{adj.splice(Number(b.dataset.adel),1);drawAdj();schedule();});
  }
  function payload(){
   const t=types(),body={pay_date:payDate(),types:t,seats:Number($('#frN').value),adjustments:adj};
   if(t.includes('FREE')){body.free_from=$('#frFrom').value;body.free_to=$('#frTo').value;}
   if(t.includes('PAID')&&F.f30){const dec={};F.f30.secs.forEach(s=>{const id=officerOf(s.raw);dec[id]=(dec[id]||0)+s.total;});
    body.f30={digest:F.f30.digest,rows:F.f30.rows.map(r=>({officer_id:officerOf(r.raw),date:r.date,amount:amt(r.c)})),declared:Object.keys(dec).map(k=>({officer_id:k,amount:amt(dec[k])}))};}
   if(t.includes('FREE')&&F.f25)body.f25={digest:F.f25.digest,rows:F.f25.rows.map(r=>({officer_id:officerOf(r.raw),date:r.date,amount:amt(r.c),budget:r.free})),declared_total:amt(F.f25.foot.c),declared_n:F.f25.foot.n};
   return body;
  }
  function schedule(){clearTimeout(timer);timer=setTimeout(preview,250);}
  async function preview(){
   const out=$('#frOut');if(!out)return;const t=types(),my=++ticket;last=null;
   const need=[];if(t.includes('PAID')&&!F.f30)need.push('ใส่ไฟล์แบบ 30');if(t.includes('FREE')&&!F.f25)need.push('ใส่ไฟล์แบบ 25');if(unknown().length)need.push('จับคู่ชื่อผู้ส่งหมายให้ครบ');
   if(!/^\d{1,4}$/.test($('#frN').value)||Number($('#frN').value)<1)need.push('กรอกจำนวนคนนั่งงาน (N)');
   if(need.length){out.innerHTML='<div class="clay panel"><p class="note a">ยังขาด: '+h(need.join(' · '))+'</p></div>';return;}
   out.innerHTML='<div class="clay panel"><span class="spin"></span> <span class="muted">กำลังประมวลผล…</span></div>';
   let d;try{d=await o.api('file_round_preview',payload());}catch(e){if(my===ticket)out.innerHTML='<div class="clay panel"><p class="note r">'+h(e.message)+'</p></div>';return;}
   if(my!==ticket)return;last={d,body:payload()};render(d);
  }
  function roundHtml(r,d){
   const sp=r.split,ty=r.round_type==='FREE';
   return '<section class="clay panel fr-round"><h3>'+h(ty?'หมายศาล (เงินนอกงบประมาณ ตามแบบ 25)':'หมายเงิน (ตามแบบ 30)')+' · จ่ายวันที่ '+h(o.date(d.pay_date))+'</h3>'+
    '<p class="tiny muted" style="margin:0 0 6px">'+(ty?'ลงข้อมูล '+h(o.date(r.free_from))+' – '+h(o.date(r.free_to))+' · ':'')+r.n_rows+' รายการจากไฟล์'+(r.carry_from?' · เศษยกมาจากรอบ '+h(r.carry_from.round_id):'')+'</p>'+
    '<div class="tbl-wrap"><table><thead><tr><th>ผู้ส่งหมาย</th><th class="n">หมาย</th><th class="n">ยอดรวม</th><th class="n">60%</th><th class="n">40%</th></tr></thead><tbody>'+
    sp.lines.map(l=>'<tr><td>'+h(((d.names||{})[l.officer_id]||{}).name||l.officer_id)+'</td><td class="n">'+(ty?l.n_budget:l.n_paid)+'</td><td class="n">'+money(l.total_c)+'</td><td class="n"><b>'+money(l.c60)+'</b></td><td class="n">'+money(l.c40)+'</td></tr>').join('')+
    '</tbody><tfoot><tr><td><b>รวม</b></td><td class="n"></td><td class="n"><b>'+money(sp.total_c)+'</b></td><td class="n"><b>'+money(sp.c60)+'</b></td><td class="n"><b>'+money(sp.pool40_c)+'</b></td></tr></tfoot></table></div>'+
    '<div class="fr-sum"><div><span>40% รวม</span><b>'+money(sp.pool40_c)+'</b></div><div><span>เศษยกมา</span><b>'+money(sp.carry_in_c)+'</b></div><div><span>รวมแบ่ง</span><b>'+money(sp.pool_c)+'</b></div><div><span>คนนั่ง</span><b>'+sp.seats+'</b></div><div class="fr-big"><span>ได้คนละ</span><b>'+money(sp.per_seat_c)+'</b></div><div><span>จ่ายแบ่ง</span><b>'+money(sp.paid_out_c)+'</b></div><div><span>เศษยกไป</span><b>'+money(sp.carry_out_c)+'</b></div></div></section>';
  }
  function render(d){
   const rep=d.replace.length,blocked=d.blockers.length;
   $('#frOut').innerHTML=(blocked?'<div class="clay panel">'+d.blockers.map(b=>'<p class="note r">'+h(b)+'</p>').join('')+'</div>':'')+
    d.rounds.map(r=>roundHtml(r,d)).join('')+
    (d.warnings.length?'<div class="clay panel"><h3 style="margin:0 0 6px">แจ้งเตือน (บันทึกได้ ไม่ต้องแก้)</h3>'+d.warnings.map(w=>'<p class="note a">'+h(w)+'</p>').join('')+'</div>':'')+
    '<div class="clay panel row" style="gap:10px;align-items:center;flex-wrap:wrap">'+
    (rep?'<p class="small" style="margin:0;flex-basis:100%">มีรอบวันที่นี้แล้ว: '+d.replace.map(x=>h(x.round_id)+' ('+money(x.total*100)+' บาท)').join(', ')+' — บันทึกครั้งนี้จะยกเลิกรอบเดิมและใช้ยอดใหม่แทน</p>':'')+
    '<button type="button" class="btn btn-g" id="frSave"'+(blocked?' disabled':'')+'>'+(rep?'บันทึกแทนที่รอบเดิม':'บันทึกรอบลงระบบ')+'</button><span class="tiny muted">วิธีปัดเศษ: '+h(d.policy_th)+'</span></div>';
   const b=$('#frSave');if(b)b.onclick=()=>save(b);
  }
  async function save(btn){
   if(!last)return;const d=last.d;
   const msg=d.rounds.map(r=>(r.round_type==='FREE'?'หมายศาล':'หมายเงิน')+' '+money(r.split.total_c)+' บาท ได้คนละ '+money(r.split.per_seat_c)).join(' · ');
   if(!(await o.ask((d.replace.length?'แทนที่รอบเดิมและ':'')+'บันทึกรอบวันที่ '+o.date(d.pay_date)+' — '+msg+' ?')))return;
   btn.disabled=true;
   try{const r=await o.api('file_round_confirm',Object.assign({},last.body,{expect:d.expect,replace:d.replace.length>0}));
    o.toast('บันทึกรอบแล้ว '+r.round_ids.join(', '));o.round(r.round_ids[r.round_ids.length-1]);}
   catch(e){o.toast(e.message);btn.disabled=false;if(e.code==='STALE')preview();}
  }
  return o.api('file_round_preview',{init:true}).then(x=>{init=x;}).catch(e=>{m.innerHTML='<div class="clay panel"><p class="note r">'+h(e.message)+'</p></div>';});
 }
 window.NoticeFileRound={mount,_parse30:parse30,_parse25:parse25,_thaiDate:thaiDate,_kindOf:kindOf};
})();
