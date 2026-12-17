/* 0.7.53: แบ่ง 60/40 จากไฟล์ศาล — วางแบบ 30 (หมายเงิน) + แบบ 25 (หมายศาล) แล้วบันทึกรอบลงระบบ
 * อ่านไฟล์ในเครื่อง ส่งเฉพาะ รหัสผู้ส่ง · วันที่ · ยอด (ไม่ส่งชื่อคู่ความ/เลขคดี) · เซิร์ฟเวอร์คำนวณและตรวจซ้ำทุกครั้ง
 * 0.7.54: ขั้นตอน ① นำเข้า ② ประมวลผล ③ ตรวจเบิกซ้ำ ④ บันทึกรอบ + แท็บ "เบิกไปแล้ว" (หมายศาล/หมายเงิน)
 *   ตรวจซ้ำด้วยรหัส ck = SHA-256 ของเลขคดี และ R1 ของผู้รับ (คำนวณในเครื่อง) — เลขคดี/ชื่อจริงไม่ออกจากเครื่อง
 *   ตรวจยอดกับแบบ 25: รหัสเลขที่ใบเสร็จ (rk) ของแบบ 30 + รายการใบเสร็จ/ยอด (rc) ของแบบ 25 — เลขใบเสร็จจริงแสดงในเครื่องเท่านั้น */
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
 const TY={FREE:'หมายศาล (หมายฟรี)',PAID:'หมายเงิน (หมายมีเงิน)'};
 function thaiDate(v){
  if(v instanceof Date&&!isNaN(v))return iso(v.getFullYear(),v.getMonth()+1,v.getDate());
  const t=norm(v).replace(/[๐-๙]/g,c=>String(c.charCodeAt(0)-0x0E50));
  let m=/^(\d{1,2})-?([ก-๙.]+?)-?(\d{2,4})$/.exec(t);
  if(m&&MON[m[2]]){let y=Number(m[3]);if(y<100)y+=2500;if(y>2400)y-=543;return iso(y,MON[m[2]],Number(m[1]));}
  m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if(m){let y=Number(m[3]);if(y>2400)y-=543;return iso(y,Number(m[2]),Number(m[1]));}
  return '';
 }
 /* รหัสตรวจซ้ำ: เลขคดีบรรทัดแรก → matchKey · ผู้รับ → R1 (สูตรเดียวกับทะเบียน) · cs เก็บไว้แสดงในเครื่องเท่านั้น */
 function dupKeys(caseCell,recCell){
  const cs=String(caseCell==null?'':caseCell).split(/\r?\n/)[0].replace(/\s+/g,'').trim(),N=(typeof window!=='undefined'&&window.NoticeImportFormat)||null;
  if(!N||!cs||cs==='-'||!String(recCell==null?'':recCell).trim())return{cs,ck:'',pk:''};
  try{return{cs,ck:N.matchKey(cs),pk:N.recipient(cs,String(recCell)).split(',').filter(Boolean).sort().join(',')};}catch(e){return{cs,ck:'',pk:''};}
 }
 const NIF=()=>(typeof window!=='undefined'&&window.NoticeImportFormat)||null;
 const rKey=v=>{const t=String(v==null?'':v).replace(/\s+/g,'');const N=NIF();return t&&t!=='-'&&N?N.matchKey(t):'';};
 const fyOf=s=>{if(!s)return 0;const[y,m]=s.split('-').map(Number);return y+543+(m>=10?1:0);};
 /* แบบ 30: หัวช่วง "จ่ายเงินให้ … รวมเป็นเงิน X" + แถว (วันที่จ่าย · ราคา) · ยอดรายคนต้องเท่าหัวช่วง */
 function parse30(aoa,name){
  let hi=-1,cD=-1,cP=-1,cC=-1,cR=-1,cN=-1,cM=-1,sec=null;const rows=[],secs=[];
  for(let i=0;i<aoa.length;i++){
   const r=aoa[i],H=r.map(norm);
   if(H.includes('วันที่จ่าย')&&H.includes('ส่งหมายถึงใคร')){hi=i;cD=H.indexOf('วันที่จ่าย');cP=H.indexOf('ราคา');cC=H.indexOf('เลขดำที่');cR=H.indexOf('ส่งหมายถึงใคร');cN=H.indexOf('เลขที่ใบเสร็จ');cM=H.indexOf('วันที่รับเงิน');continue;}
   const line=r.map(x=>String(x==null?'':x)).join(' ').replace(/\s+/g,' ');
   const m=/จ่ายเงินให้\s*(.+?)\s+รวมเป็นเงิน\s*([\d,]+(?:\.\d+)?)/.exec(line);
   if(m){sec={raw:m[1].trim(),total:cents(m[2]),sum:0,n:0};secs.push(sec);continue;}
   if(hi<0||!sec||!/^\d+$/.test(String(r[0]).trim()))continue;
   const d=thaiDate(r[cD]),c=cents(r[cP]);
   if(!d||isNaN(c)||c<0)throw new Error(name+': อ่านแถว '+(i+1)+' ไม่ได้');
   sec.sum+=c;sec.n++;const rn=cN<0?'':String(r[cN]==null?'':r[cN]).replace(/\s+/g,'');
   rows.push(Object.assign({date:d,raw:sec.raw,c,rn,rk:rKey(rn),rd:cM<0?'':thaiDate(r[cM])},dupKeys(cC<0?'':r[cC],cR<0?'':r[cR])));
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
  const H=aoa[hi].map(norm),c={d:H.indexOf('วันที่ลงข้อมูล'),p:H.indexOf('ราคาหมาย'),o:H.indexOf('ผู้ส่งหมาย'),r:H.indexOf('ใบเสร็จจ่ายออก'),cs:H.indexOf('เลขดำที่'),rc:H.indexOf('ส่งหมายให้ใคร')};
  if(c.r<0||c.p<0||c.o<0)throw new Error(name+': คอลัมน์ไม่ครบ (ผู้ส่งหมาย · ราคาหมาย · ใบเสร็จ จ่ายออก)');
  const rows=[];let foot=null,all=0;
  for(let i=hi+1;i<aoa.length;i++){
   const r=aoa[i],line=r.map(x=>String(x==null?'':x)).join(' ').replace(/\s+/g,' ');
   const fm=/รวมทั้งสิ้น\s*=?\s*([\d,]+)\s*หมาย\s*รวม\s*([\d,]+(?:\.\d+)?)/.exec(line);
   if(fm){foot={n:Number(fm[1].replace(/,/g,'')),c:cents(fm[2])};continue;}
   if(!/^\d+$/.test(String(r[0]).trim()))continue;
   const p=cents(r[c.p]),d=thaiDate(r[c.d]);if(isNaN(p)||p<0||!d)throw new Error(name+': อ่านแถว '+(i+1)+' ไม่ได้');
   all+=p;const free=norm(r[c.r])==='เงินนอกงบประมาณ',N=NIF();let rc=null;
   if(!free&&p>0&&N){try{const ps=N.receiptParts(String(r[c.r]==null?'':r[c.r]),p);if(ps)rc=ps.map(x=>[x.receipt_key,x.amount_c]);}catch(e){rc=null;}}
   rows.push(Object.assign({date:d,raw:String(r[c.o]||'').replace(/\s+/g,' ').trim(),c:p,free,rc},dupKeys(c.cs<0?'':r[c.cs],c.rc<0?'':r[c.rc])));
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
  const F={f30:null,f25:null},errs=[];let init=null,adj=[],last=null,ticket=0,timer=null,saved=null,tab='new';
  const H={type:'FREE',fy:'',round:null,q:''};
  const offName=id=>{const x=(init&&init.officers||[]).find(a=>a.officer_id===id);return x?x.name:id;};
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
   '<nav class="fr-tabs clay" role="tablist"><button type="button" role="tab" data-tab="new" class="on">ทำรอบใหม่</button><button type="button" role="tab" data-tab="hist">เบิกไปแล้ว</button></nav>'+
   '<div id="frNew">'+
   '<ol class="fr-steps clay" id="frSteps"><li data-s="1"><i>1</i><span>นำเข้าไฟล์</span></li><li data-s="2"><i>2</i><span>ประมวลผล</span></li><li data-s="3"><i>3</i><span>ตรวจเบิกซ้ำ</span></li><li data-s="4"><i>4</i><span>บันทึกรอบ</span></li></ol>'+
   '<div class="clay panel"><h3 class="fr-h">① นำเข้าไฟล์</h3>'+
   '<label class="drop sunk" id="frDrop"><input type="file" id="frIn" accept=".xlsx,.xls" class="sr" multiple><b>แตะเพื่อเลือกไฟล์ หรือลากไฟล์มาวาง (เลือกพร้อมกันได้)</b><span class="small muted">แบบ 30 บัญชีการจ่ายเงิน (หมายเงิน) · แบบ 25 บัญชีค่าใช้จ่าย (หมายศาล) · ระบบอ่านในเครื่อง ไม่ส่งชื่อหรือเลขคดีออกไป</span></label><div id="frFiles"></div></div>'+
   '<div class="clay panel fr-set" id="frSet" hidden><h3 class="fr-h">② ประมวลผล <span class="tiny muted">(ระบบเลือกค่าให้แล้ว แก้ได้)</span></h3>'+
    '<div class="fr-grid"><label>วันที่จ่าย<select id="frPay" class="sel"></select><input id="frPayD" class="inp" type="date" hidden><span class="tiny muted" id="frPayHint"></span></label>'+
    '<fieldset class="fr-mode"><legend>รอบที่จะทำ</legend><label><input type="radio" name="frMode" value="BOTH" checked> หมายศาล + หมายเงิน</label><label><input type="radio" name="frMode" value="PAID"> หมายเงินอย่างเดียว</label><label><input type="radio" name="frMode" value="FREE"> หมายศาลอย่างเดียว</label></fieldset>'+
    '<label class="fr-free">หมายศาล: ลงข้อมูลตั้งแต่<input id="frFrom" class="inp" type="date"><span class="tiny muted">ต่อจากรอบหมายศาลก่อน</span></label><label class="fr-free">ถึง (วันปิดรับเอกสาร)<input id="frTo" class="inp" type="date"><span class="row" style="gap:6px;margin-top:4px"><button type="button" class="btn btn-sm" data-cut="2">อังคาร</button><button type="button" class="btn btn-sm" data-cut="3">พุธ</button></span></label>'+
    '<label>จำนวนคนนั่งงาน (N)<input id="frN" class="inp" inputmode="numeric" maxlength="4"></label></div>'+
    '<details class="fr-adj"><summary>ปรับยอด (กรณีใบเบิกมีรายการที่ไม่อยู่ในไฟล์) <span id="frAdjN" class="pchip" hidden></span></summary><div id="frAdjList"></div>'+
     '<div class="fr-grid"><label>ประเภท<select id="frAT" class="sel"><option value="FREE">หมายศาล</option><option value="PAID">หมายเงิน</option></select></label><label>ผู้ส่งหมาย<select id="frAO" class="sel"></select></label><label>ยอด (บาท ใส่ - เพื่อหัก)<input id="frAA" class="inp" inputmode="decimal"></label><label>เหตุผล<input id="frAR" class="inp" maxlength="200" placeholder="เช่น หมายตามใบเบิกที่ไม่อยู่ในแบบ 25"></label></div>'+
     '<button type="button" class="btn btn-sm" id="frAAdd">+ เพิ่มยอดปรับ</button></details></div>'+
   '<div id="frOut" aria-live="polite"></div></div>'+
   '<div id="frHist" hidden></div></div>';
  $('#frBack').onclick=()=>o.back();
  m.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>showTab(b.dataset.tab));
  function showTab(t){tab=t;m.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('on',b.dataset.tab===t);b.setAttribute('aria-selected',b.dataset.tab===t?'true':'false');});$('#frNew').hidden=t!=='new';$('#frHist').hidden=t!=='hist';if(t==='hist')history();}
  function steps(n){m.querySelectorAll('#frSteps li').forEach(li=>{const s=Number(li.dataset.s);li.className=s<n?'done':s===n?'on':'';});}
  steps(1);

  async function addFiles(list){
   if(!window.XLSX){o.toast('กำลังโหลดตัวอ่าน Excel กรุณาลองอีกครั้ง');return;}
   saved=null;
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

  const keyed=rows=>rows.filter(r=>r.ck).length;
  function filesHtml(){
   const u=unknown();
   return [F.f30?'<p class="note g">✓ แบบ 30 · '+h(F.f30.name)+' · '+F.f30.rows.length+' รายการ '+F.f30.secs.length+' คน · ยอดตรงทุกคน · มีเลขคดีให้ตรวจซ้ำ '+keyed(F.f30.rows)+' รายการ</p>':'<p class="note">○ แบบ 30 (หมายเงิน) ยังไม่ได้ใส่</p>',
    F.f25?'<p class="note g">✓ แบบ 25 · '+h(F.f25.name)+' · '+F.f25.rows.length+' หมาย ตรงท้ายไฟล์ · เงินนอกงบประมาณ '+F.f25.rows.filter(r=>r.free).length+' หมาย · มีเลขคดีให้ตรวจซ้ำ '+keyed(F.f25.rows)+' รายการ</p>':'<p class="note">○ แบบ 25 (หมายศาล) ยังไม่ได้ใส่</p>',
    errs.map(e=>'<p class="note r">'+h(e.msg)+'</p>').join(''),
    u.length?'<div class="clay sunk fr-map"><b>จับคู่ชื่อในไฟล์กับผู้ส่งหมาย (ครั้งเดียว ระบบจำไว้)</b>'+u.map((x,i)=>'<label>'+h(x)+'<select class="sel" data-map="'+i+'"><option value="">— เลือก —</option>'+(init.officers||[]).map(a=>'<option value="'+h(a.officer_id)+'">'+h(a.full_name||a.name)+'</option>').join('')+'</select></label>').join('')+'</div>':''].join('');
  }
  function setup(){
   $('#frFiles').innerHTML=filesHtml();
   const u=unknown();m.querySelectorAll('[data-map]').forEach(s=>s.onchange=()=>{if(!s.value)return;names[u[Number(s.dataset.map)]]=s.value;try{localStorage.setItem(MAP_KEY,JSON.stringify(names));}catch(e){}setup();});
   const any=F.f30||F.f25;$('#frSet').hidden=!any;if(!any){$('#frOut').innerHTML='';steps(1);return;}
   if(!F.f25&&mode()!=='PAID')$('input[name=frMode][value=PAID]').checked=true;
   if(!F.f30&&mode()!=='FREE')$('input[name=frMode][value=FREE]').checked=true;
   const dates=F.f30?[...new Set(F.f30.rows.map(r=>r.date))].sort():[];
   const sel=$('#frPay'),cur=sel.value;
   sel.hidden=!dates.length;$('#frPayD').hidden=!!dates.length;
   sel.innerHTML=dates.map(d=>'<option value="'+d+'">'+h(o.date(d))+' · '+F.f30.rows.filter(r=>r.date===d).length+' รายการ</option>').join('');
   sel.value=dates.includes(cur)?cur:dates[dates.length-1]||'';
   $('#frPayHint').textContent=dates.length>1?'ไฟล์มี '+dates.length+' วันที่จ่าย — ระบบเลือกวันล่าสุดให้ วันอื่นไม่นำมาคิด':dates.length?'อ่านจากแบบ 30 อัตโนมัติ':'ไม่มีแบบ 30 — เลือกวันที่จ่ายเอง';
   if(!dates.length&&!$('#frPayD').value)$('#frPayD').value=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
   if(!$('#frFrom').value)$('#frFrom').value=init.free_from||'';
   if(!$('#frTo').value)cut(2);
   if(!$('#frN').value)$('#frN').value=init.seats||'';
   $('#frAO').innerHTML=(init.officers||[]).map(a=>'<option value="'+h(a.officer_id)+'">'+h(a.name)+'</option>').join('');
   m.querySelectorAll('.fr-free').forEach(x=>x.hidden=mode()==='PAID');
   steps(2);schedule();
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
  const keyOut=r=>r.ck&&r.pk?{ck:r.ck,pk:r.pk}:{};
  const rkOut=r=>r.rk?{rk:r.rk}:{};
  function payload(){
   const t=types(),body={pay_date:payDate(),types:t,seats:Number($('#frN').value),adjustments:adj};
   if(t.includes('FREE')){body.free_from=$('#frFrom').value;body.free_to=$('#frTo').value;}
   if(t.includes('PAID')&&F.f30){const dec={};F.f30.secs.forEach(s=>{const id=officerOf(s.raw);dec[id]=(dec[id]||0)+s.total;});
    body.f30={digest:F.f30.digest,rows:F.f30.rows.map(r=>Object.assign({officer_id:officerOf(r.raw),date:r.date,amount:amt(r.c)},keyOut(r),rkOut(r))),declared:Object.keys(dec).map(k=>({officer_id:k,amount:amt(dec[k])}))};}
   if(t.includes('FREE')&&F.f25)body.f25={digest:F.f25.digest,rows:F.f25.rows.map(r=>Object.assign({officer_id:officerOf(r.raw),date:r.date,amount:amt(r.c),budget:r.free},keyOut(r))),declared_total:amt(F.f25.foot.c),declared_n:F.f25.foot.n};
   if(t.includes('PAID')&&F.f25){const v=F.f25.rows.filter(r=>r.rc&&r.ck&&r.pk).map(r=>({ck:r.ck,pk:r.pk,amount:amt(r.c),rc:r.rc}));if(v.length)body.f25v={rows:v};}
   return body;
  }
  function schedule(){clearTimeout(timer);timer=setTimeout(preview,250);}
  async function preview(){
   const out=$('#frOut');if(!out)return;const t=types(),my=++ticket;last=null;
   const need=[];if(t.includes('PAID')&&!F.f30)need.push('ใส่ไฟล์แบบ 30');if(t.includes('FREE')&&!F.f25)need.push('ใส่ไฟล์แบบ 25');if(unknown().length)need.push('จับคู่ชื่อผู้ส่งหมายให้ครบ');
   if(!/^\d{1,4}$/.test($('#frN').value)||Number($('#frN').value)<1)need.push('กรอกจำนวนคนนั่งงาน (N)');
   if(need.length){out.innerHTML='<div class="clay panel"><p class="note a">ยังขาด: '+h(need.join(' · '))+'</p></div>';steps(2);return;}
   out.innerHTML='<div class="clay panel"><span class="spin"></span> <span class="muted">กำลังประมวลผล…</span></div>';
   let d;try{d=await o.api('file_round_preview',payload());}catch(e){if(my===ticket)out.innerHTML='<div class="clay panel"><p class="note r">'+h(e.message)+'</p></div>';return;}
   if(my!==ticket)return;last={d,body:payload()};render(d);
  }
  /* ช่อง "ตรวจยอด / เบิกซ้ำ" ในตารางรวม: ตรงแบบ 25 กี่แถว · หมายเดียวหลายใบเสร็จ · ต้องตรวจ */
  function sumVer(vs){return vs.reduce((a,v)=>({n_rows:a.n_rows+v.n_rows,n_match:a.n_match+v.n_match,n_split:a.n_split+v.n_split,n_dup:a.n_dup+v.n_dup}),{n_rows:0,n_match:0,n_split:0,n_dup:0});}
  function verCell(r,v){
   if(!v)return '';const b=[];
   if(r.round_type==='PAID'&&r.f25_checked)b.push(v.n_match===v.n_rows?'<span class="fr-ok">✓ ตรงแบบ 25 ครบ '+v.n_rows+'</span>':'<span class="fr-ok">ตรงแบบ 25 '+v.n_match+'/'+v.n_rows+'</span>');
   else if(!v.n_dup)b.push('<span class="fr-ok">✓ ไม่ซ้ำ</span>');
   if(v.n_split)b.push('<span class="fr-sp">หมายเดียวหลายใบเสร็จ '+v.n_split+'</span>');
   if(v.n_dup)b.push('<span class="fr-ng">⚠ ต้องตรวจ '+v.n_dup+'</span>');
   return '<span class="fr-ver">'+b.join(' ')+'</span>';
  }
  function roundHtml(r,d){
   const sp=r.split,ty=r.round_type==='FREE';
   return '<section class="clay panel fr-round"><h3>'+h(ty?'หมายศาล (เงินนอกงบประมาณ ตามแบบ 25)':'หมายเงิน (ตามแบบ 30)')+' · จ่ายวันที่ '+h(o.date(d.pay_date))+'</h3>'+
    '<p class="tiny muted" style="margin:0 0 6px">'+(ty?'ลงข้อมูล '+h(o.date(r.free_from))+' – '+h(o.date(r.free_to))+' · ':'')+r.n_rows+' รายการจากไฟล์'+(r.carry_from?' · เศษยกมาจากรอบ '+h(r.carry_from.round_id):'')+'</p>'+
    '<div class="tbl-wrap"><table><thead><tr><th>ผู้ส่งหมาย</th><th class="n">หมาย</th><th class="n">ยอดรวม</th><th class="n">60%</th><th class="n">40%</th><th>ตรวจยอด / เบิกซ้ำ</th></tr></thead><tbody>'+
    sp.lines.map(l=>'<tr><td>'+h(((d.names||{})[l.officer_id]||{}).name||l.officer_id)+'</td><td class="n">'+(ty?l.n_budget:l.n_paid)+'</td><td class="n">'+money(l.total_c)+'</td><td class="n"><b>'+money(l.c60)+'</b></td><td class="n">'+money(l.c40)+'</td><td>'+verCell(r,(r.verify||[]).find(v=>v.officer_id===l.officer_id))+'</td></tr>').join('')+
    '</tbody><tfoot><tr><td><b>รวม</b></td><td class="n"></td><td class="n"><b>'+money(sp.total_c)+'</b></td><td class="n"><b>'+money(sp.c60)+'</b></td><td class="n"><b>'+money(sp.pool40_c)+'</b></td><td>'+verCell(r,sumVer(r.verify||[]))+'</td></tr></tfoot></table></div>'+
    '<div class="fr-sum"><div><span>40% รวม</span><b>'+money(sp.pool40_c)+'</b></div><div><span>เศษยกมา</span><b>'+money(sp.carry_in_c)+'</b></div><div><span>รวมแบ่ง</span><b>'+money(sp.pool_c)+'</b></div><div><span>คนนั่ง</span><b>'+sp.seats+'</b></div><div class="fr-big"><span>ได้คนละ</span><b>'+money(sp.per_seat_c)+'</b></div><div><span>จ่ายแบ่ง</span><b>'+money(sp.paid_out_c)+'</b></div><div><span>เศษยกไป</span><b>'+money(sp.carry_out_c)+'</b></div></div></section>';
  }
  /* ③ ตรวจเบิกซ้ำ — เลขคดี/เลขใบเสร็จแสดงจากไฟล์ในเครื่อง (ไม่ได้ส่งไปเซิร์ฟเวอร์) */
  const WHY={SAME_RECEIPT:'ใบเสร็จเดียวกันจ่ายซ้ำในไฟล์นี้',PRIOR_SAME_RECEIPT:'ใบเสร็จนี้เคยเบิกแล้ว',PRIOR:'หมายนี้เคยเบิกแล้ว',TWIN:'ซ้ำในไฟล์นี้ (ไม่มีเลขใบเสร็จให้ตรวจ)',SPLIT_UNVERIFIED:'หลายใบเสร็จ แต่ไม่ตรง/ไม่พบในแบบ 25'};
  function rcpt(row,payDate){
   if(!row||!row.rn)return '';
   const old=row.rd&&fyOf(row.rd)<fyOf(payDate);
   return h(row.rn)+' ('+money(row.c)+')'+(row.rd?' <span class="tiny muted">รับเงิน '+h(o.date(row.rd))+'</span>':'')+(old?' <span class="fr-old">เงินวางปีงบ '+fyOf(row.rd)+'</span>':'');
  }
  function dupHtml(d){
   const src=t=>t==='PAID'?(F.f30||{}).rows||[]:(F.f25||{}).rows||[];
   const off=id=>h(((d.names||{})[id]||{}).name||id);
   const parts=d.rounds.map(r=>{
    const rows=src(r.round_type),lab=r.round_type==='PAID'?'หมายเงิน':'หมายศาล',checked=r.n_rows-(r.unkeyed||0),sv=sumVer(r.verify||[]);
    const auto=r.round_type==='PAID'?(r.f25_checked?' · ตรงแบบ 25 อัตโนมัติ '+sv.n_match+'/'+sv.n_rows:' · ไม่ได้เทียบแบบ 25'):'';
    let html='';
    if(!r.dups||!r.dups.length)html+='<p class="note g">✓ '+lab+': ไม่พบรายการเบิกซ้ำ (ตรวจ '+checked+' รายการ'+(r.unkeyed?' · ตรวจไม่ได้ '+r.unkeyed:'')+auto+')</p>';
    else html+='<div class="fr-dup"><p class="note r"><b>'+lab+': ต้องตรวจ '+r.dups.length+' รายการ</b>'+h(auto)+'</p><div class="tbl-wrap"><table><thead><tr><th>เลขคดี</th><th>ผู้ส่งหมาย</th><th>วันที่</th><th class="n">ยอด</th><th>เหตุที่ต้องตรวจ</th></tr></thead><tbody>'+
     r.dups.map(x=>{const row=rows[x.i]||{};return '<tr><td data-l="เลขคดี"><b>'+h(row.cs||x.case_no||('แถวที่ '+(x.i+1)))+'</b>'+(row.rn?'<br><span class="tiny muted">ใบเสร็จ '+h(row.rn)+'</span>':'')+'</td><td data-l="ผู้ส่งหมาย">'+off(x.officer_id)+'</td><td data-l="วันที่">'+h(o.date(x.date))+'</td><td class="n" data-l="ยอด">'+money(x.amount_c)+'</td><td data-l="เหตุ"><b>'+h(WHY[x.reason]||'อาจเบิกซ้ำ')+'</b>'+
      (x.prior.length?'<br>'+x.prior.map(p=>'รอบ '+h(o.date(p.pay_date))+' <span class="tiny muted">'+h(p.round_id)+'</span>').join('<br>'):'')+(x.twin_i!==null?'<br>คู่กับแถวที่ '+(x.twin_i+1):'')+'</td></tr>';}).join('')+'</tbody></table></div></div>';
    if(r.splits&&r.splits.length)html+='<div class="fr-dup fr-split"><p class="note g"><b>'+lab+': หมายเดียวจ่ายหลายใบเสร็จ '+r.splits.length+' หมาย — ตรงแบบ 25 อัตโนมัติ ไม่นับเป็นเบิกซ้ำ</b></p><div class="tbl-wrap"><table><thead><tr><th>เลขคดี</th><th>ผู้ส่งหมาย</th><th>ใบเสร็จที่จ่ายรอบนี้</th><th class="n">จ่ายรอบนี้</th><th class="n">ราคาหมาย (แบบ 25)</th><th>ผล</th></tr></thead><tbody>'+
     r.splits.map(x=>{const rs=x.rows.map(i=>rows[i]||{});return '<tr><td data-l="เลขคดี"><b>'+h((rs[0]||{}).cs||x.case_no||'')+'</b></td><td data-l="ผู้ส่งหมาย">'+off(x.officer_id)+'</td><td data-l="ใบเสร็จ">'+rs.map(row=>rcpt(row,d.pay_date)).join('<br>')+'</td><td class="n" data-l="จ่ายรอบนี้">'+money(x.amount_c)+'</td><td class="n" data-l="ราคาหมาย">'+money(x.price_c)+'</td><td data-l="ผล">'+
      (x.status==='OK'?'<span class="fr-ok">✓ ตรงราคาหมาย</span>':'<span class="fr-sp">จ่ายแล้ว '+money(x.amount_c+x.prior_c)+' จาก '+money(x.price_c)+'</span>')+(x.prior.length?'<br><span class="tiny muted">ใบเสร็จอื่นเบิกรอบ '+x.prior.map(p=>h(o.date(p.pay_date))).join(', ')+'</span>':'')+'</td></tr>';}).join('')+'</tbody></table></div></div>';
    return html;
   });
   return '<div class="clay panel"><h3 class="fr-h">③ ตรวจเบิกซ้ำ · ตรวจยอดกับแบบ 25</h3>'+parts.join('')+
    (d.dup_count?'<label class="fr-ack"><input type="checkbox" id="frAck"> ตรวจรายการข้างบนกับใบเบิกแล้ว — ยืนยันบันทึกทั้งหมดตามไฟล์ (ถ้าเป็นการเบิกซ้ำจริง ให้ใส่ยอดปรับหักในข้อ ② ก่อน)</label>':'')+'</div>';
  }
  function render(d){
   const rep=d.replace.length,blocked=d.blockers.length;
   steps(blocked?2:d.dup_count?3:4);
   $('#frOut').innerHTML=(blocked?'<div class="clay panel">'+d.blockers.map(b=>'<p class="note r">'+h(b)+'</p>').join('')+'</div>':'')+
    d.rounds.map(r=>roundHtml(r,d)).join('')+dupHtml(d)+
    (d.warnings.length?'<div class="clay panel"><h3 style="margin:0 0 6px">แจ้งเตือน</h3>'+d.warnings.map(w=>'<p class="note a">'+h(w)+'</p>').join('')+'</div>':'')+
    '<div class="clay panel row" style="gap:10px;align-items:center;flex-wrap:wrap"><h3 class="fr-h" style="flex-basis:100%">④ บันทึกรอบ</h3>'+
    (rep?'<p class="small" style="margin:0;flex-basis:100%">มีรอบวันที่นี้แล้ว: '+d.replace.map(x=>h(x.round_id)+' ('+money(x.total*100)+' บาท)').join(', ')+' — บันทึกครั้งนี้จะยกเลิกรอบเดิมและใช้ยอดใหม่แทน</p>':'')+
    '<button type="button" class="btn btn-g" id="frSave"'+(blocked||d.dup_count?' disabled':'')+'>'+(rep?'บันทึกแทนที่รอบเดิม':'บันทึกรอบลงระบบ')+'</button><span class="tiny muted">วิธีปัดเศษ: '+h(d.policy_th)+'</span></div>';
   const b=$('#frSave');if(b)b.onclick=()=>save(b);
   const ack=$('#frAck');if(ack)ack.onchange=()=>{b.disabled=!!blocked||!ack.checked;steps(ack.checked?4:3);};
  }
  async function save(btn){
   if(!last)return;const d=last.d;
   const msg=d.rounds.map(r=>(r.round_type==='FREE'?'หมายศาล':'หมายเงิน')+' '+money(r.split.total_c)+' บาท ได้คนละ '+money(r.split.per_seat_c)).join(' · ');
   if(!(await o.ask((d.replace.length?'แทนที่รอบเดิมและ':'')+'บันทึกรอบวันที่ '+o.date(d.pay_date)+' — '+msg+(d.dup_count?' (ตรวจเบิกซ้ำแล้ว '+d.dup_count+' รายการ)':'')+' ?')))return;
   btn.disabled=true;
   try{const r=await o.api('file_round_confirm',Object.assign({},last.body,{expect:d.expect,replace:d.replace.length>0,confirm_dups:d.dup_count>0&&!!($('#frAck')||{}).checked}));
    saved=r;o.toast('บันทึกรอบแล้ว '+r.round_ids.join(', '));done(r,d);}
   catch(e){o.toast(e.message);btn.disabled=false;if(e.code==='STALE'||e.code==='DUP_REVIEW')preview();}
  }
  function done(r,d){
   m.querySelectorAll('#frSteps li').forEach(li=>li.className='done');
   $('#frOut').innerHTML='<div class="clay panel fr-done"><h3 class="fr-h">✓ บันทึกรอบแล้ว · จ่ายวันที่ '+h(o.date(d.pay_date))+'</h3>'+
    r.rounds.map(x=>'<p>'+h(TY[x.round.round_type]||x.round.round_type)+' · ยอด <b>'+money(Math.round(x.round.total*100))+'</b> บาท · คนนั่ง '+x.round.seats+' คน ได้คนละ <b>'+money(Math.round(x.round.per_seat*100))+'</b> · เศษยกไป '+money(Math.round(x.round.carry_out*100))+' <button type="button" class="btn btn-sm" data-open="'+h(x.round.round_id)+'">ดูใบแบ่ง</button></p>').join('')+
    '<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn" id="frGoHist">ดูรายการที่เบิกแล้ว</button><button type="button" class="btn" id="frAgain">ทำรอบถัดไป</button></div></div>';
   m.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>o.round(b.dataset.open));
   $('#frGoHist').onclick=()=>{H.type=r.rounds[r.rounds.length-1].round.round_type||'FREE';H.round=null;H.q='';showTab('hist');};
   $('#frAgain').onclick=()=>{F.f30=null;F.f25=null;errs.length=0;adj=[];drawAdj();last=null;saved=null;$('#frFrom').value='';$('#frTo').value='';$('#frPay').innerHTML='';init=null;
    o.api('file_round_preview',{init:true}).then(x=>{init=x;setup();});};
  }

  /* ④ เบิกไปแล้ว — รายการรอบ / รายการในรอบ / ค้นเลขคดี (แยกหมายศาล หมายเงิน) */
  async function history(){
   const box=$('#frHist');
   const head='<div class="clay panel fr-hhead"><div class="fr-seg" role="group" aria-label="ประเภท">'+['FREE','PAID'].map(t=>'<button type="button" data-ht="'+t+'" class="'+(H.type===t?'on':'')+'">'+h(TY[t])+'</button>').join('')+'</div>'+
    '<form id="frQf" class="fr-q"><input id="frQ" class="inp" maxlength="40" placeholder="ค้นเลขคดีว่าเบิกแล้วหรือยัง เช่น ผบ123/2569" value="'+h(H.q)+'"><button class="btn btn-sm">ค้นหา</button>'+(H.q?'<button type="button" class="btn btn-sm" id="frQx">ล้าง</button>':'')+'</form></div>';
   box.innerHTML=head+'<div class="clay panel"><span class="spin"></span> <span class="muted">กำลังโหลด…</span></div>';
   const bind=()=>{box.querySelectorAll('[data-ht]').forEach(b=>b.onclick=()=>{H.type=b.dataset.ht;H.round=null;H.q='';H.fy='';history();});
    $('#frQf').onsubmit=e=>{e.preventDefault();H.q=$('#frQ').value.trim();H.round=null;history();};const x=$('#frQx');if(x)x.onclick=()=>{H.q='';history();};};
   bind();
   const req=H.q?{type:H.type,q:H.q}:H.round?{type:H.type,round_id:H.round}:{type:H.type,fy:H.fy};
   let d;try{d=await o.api('file_round_preview',{history:req});}catch(e){box.innerHTML=head+'<div class="clay panel"><p class="note r">'+h(e.message)+'</p></div>';bind();return;}
   if(tab!=='hist')return;
   const nm=id=>h(((d.names||{})[id]||{}).name||id);
   let body='';
   if(d.hits){
    body='<div class="clay panel"><h3 class="fr-h">ผลค้น "'+h(d.q)+'" · '+h(d.type_th)+'</h3>'+(d.hits.length?'<p class="note r">เบิกแล้ว '+d.n_hits+' รายการ</p><div class="tbl-wrap"><table><thead><tr><th>วันที่จ่าย (รอบ)</th><th>เลขคดี</th><th>ผู้ส่งหมาย</th><th>วันที่</th><th class="n">ยอด</th></tr></thead><tbody>'+
     d.hits.map(x=>'<tr><td><a href="#" data-hr="'+h(x.round_id)+'">'+h(o.date(x.pay_date))+'</a></td><td>'+h(x.case_no)+'</td><td>'+nm(x.officer_id)+'</td><td>'+h(o.date(x.date))+'</td><td class="n">'+money(x.amount_c)+'</td></tr>').join('')+'</tbody></table></div>'
     :'<p class="note g">ยังไม่พบในรอบที่ยืนยันแล้วของ'+h(d.type_th)+' (ค้นทุกปีงบ)</p>')+'</div>';
   }else if(d.round){
    const r=d.round,by={};d.rows.forEach(x=>{(by[x.officer_id]=by[x.officer_id]||[]).push(x);});
    body='<div class="clay panel"><button type="button" class="btn btn-sm" id="frHBack">‹ รายการรอบ</button><h3 class="fr-h" style="margin-top:8px">'+h(d.type_th)+' · จ่ายวันที่ '+h(o.date(r.pay_date))+'</h3>'+
     '<p class="tiny muted">'+(r.free_from?'ลงข้อมูล '+h(o.date(r.free_from))+' – '+h(o.date(r.free_to))+' · ':'')+'ที่มา '+h(r.source)+' · ยอด '+money(Math.round(r.total*100))+' บาท · ได้คนละ '+money(Math.round(r.per_seat*100))+' · <a href="#" data-open="'+h(r.round_id)+'">ใบแบ่ง</a></p>'+
     (d.rows.length?Object.keys(by).sort().map(id=>{const rs=by[id],t=rs.reduce((a,x)=>a+x.amount_c,0);
      return '<details class="fr-off"><summary><b>'+nm(id)+'</b> · '+rs.length+' รายการ · '+money(t)+' บาท</summary><div class="tbl-wrap"><table><thead><tr><th>เลขคดี</th><th>วันที่</th><th class="n">ยอด</th></tr></thead><tbody>'+
       rs.map(x=>'<tr><td>'+(x.kind==='ADJ'?'ปรับยอด · '+h(x.note):x.kind==='SUM'?h(x.note)+' <span class="tiny muted">(รอบ 0.7.53 เก็บเป็นยอดรวม)</span>':h(x.case_no||'— ไม่อยู่ในทะเบียน'))+'</td><td>'+h(o.date(x.date))+'</td><td class="n">'+money(x.amount_c)+'</td></tr>').join('')+'</tbody></table></div></details>';}).join('')
     :'<p class="note">ไม่มีรายการ</p>')+'</div>';
   }else{
    body='<div class="clay panel"><div class="row" style="gap:10px;align-items:center;flex-wrap:wrap"><h3 class="fr-h" style="margin:0">'+h(d.type_th)+' ที่เบิกแล้ว</h3><label class="small">ปีงบ <select id="frFy" class="sel">'+(d.fys.length?d.fys:[d.fy]).map(y=>'<option'+(y===d.fy?' selected':'')+'>'+h(y)+'</option>').join('')+'</select></label><span class="pchip">'+d.rounds.length+' รอบ · '+money(Math.round(d.total*100))+' บาท</span></div>'+
     (d.rounds.length?'<div class="tbl-wrap"><table><thead><tr><th>วันที่จ่าย</th>'+(d.type==='FREE'?'<th>ลงข้อมูล</th>':'')+'<th class="n">ยอด</th><th class="n">ได้คนละ</th><th>ที่มา</th><th>สถานะ</th></tr></thead><tbody>'+
      d.rounds.map(r=>'<tr><td><a href="#" data-hr="'+h(r.round_id)+'"><b>'+h(o.date(r.pay_date))+'</b></a></td>'+(d.type==='FREE'?'<td class="tiny">'+(r.free_from?h(o.date(r.free_from))+' – '+h(o.date(r.free_to)):'—')+'</td>':'')+'<td class="n">'+money(Math.round(r.total*100))+'</td><td class="n">'+money(Math.round(r.per_seat*100))+'</td><td class="tiny">'+h(r.source)+'</td><td class="tiny">'+(r.payment_status==='PAID'?'จ่ายแล้ว':'ยืนยันรอบแล้ว')+'</td></tr>').join('')+'</tbody></table></div>'
      :'<p class="note">ยังไม่มีรอบที่ยืนยันในปีงบนี้</p>')+'</div>';
   }
   box.innerHTML=head+body;bind();
   box.querySelectorAll('[data-hr]').forEach(a=>a.onclick=e=>{e.preventDefault();H.round=a.dataset.hr;H.q='';history();});
   box.querySelectorAll('[data-open]').forEach(a=>a.onclick=e=>{e.preventDefault();o.round(a.dataset.open);});
   const hb=$('#frHBack');if(hb)hb.onclick=()=>{H.round=null;history();};
   const fy=$('#frFy');if(fy)fy.onchange=()=>{H.fy=fy.value;history();};
  }
  return o.api('file_round_preview',{init:true}).then(x=>{init=x;}).catch(e=>{m.innerHTML='<div class="clay panel"><p class="note r">'+h(e.message)+'</p></div>';});
 }
 window.NoticeFileRound={mount,_parse30:parse30,_parse25:parse25,_thaiDate:thaiDate,_kindOf:kindOf,_dupKeys:dupKeys};
})();
