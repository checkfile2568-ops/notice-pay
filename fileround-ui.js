/* 0.7.53: แบ่ง 60/40 จากไฟล์ศาล — วางแบบ 30 (หมายเงิน) + แบบ 25 (หมายศาล) แล้วบันทึกรอบลงระบบ
 * อ่านไฟล์ในเครื่อง ส่งเฉพาะ รหัสผู้ส่ง · วันที่ · ยอด (ไม่ส่งชื่อคู่ความ/เลขคดี) · เซิร์ฟเวอร์คำนวณและตรวจซ้ำทุกครั้ง
 * 0.7.54: ขั้นตอน ① นำเข้า ② ประมวลผล ③ ตรวจเบิกซ้ำ ④ บันทึกรอบ + แท็บ "เบิกไปแล้ว" (หมายศาล/หมายเงิน)
 *   ตรวจซ้ำด้วยรหัส ck = SHA-256 ของเลขคดี และ R1 ของผู้รับ (คำนวณในเครื่อง) — เลขคดี/ชื่อจริงไม่ออกจากเครื่อง
 *   ตรวจยอดกับแบบ 25: รหัสเลขที่ใบเสร็จ (rk) ของแบบ 30 + รายการใบเสร็จ/ยอด (rc) ของแบบ 25 — เลขใบเสร็จจริงแสดงในเครื่องเท่านั้น
 * 0.7.55: แท็บหมายฟรี | หมายเงิน · กดชื่อผู้ส่งเพื่อดูเลขคดีพร้อมป้ายสถานะ · ตัวกรอง/ค้นเลขคดี · ปุ่ม "เบิก / หักออก" รายแถว
 *   (เซิร์ฟเวอร์คำนวณใหม่ทุกครั้ง) · ส่งออก Excel ในเครื่อง · รอบที่บันทึกแล้วดูสถานะ/ค้น/ส่งออกได้ · รับไฟล์ส่งต่อจากหน้า "นำเข้าไฟล์" */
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
  const F={f30:null,f25:null},errs=[];let init=null,initP=null,adj=[],cadd=null,cbase=null,last=null,ticket=0,timer=null,saved=null,tab='new',redo={};
  const H={type:'FREE',fy:'',round:null,q:'',rq:''};
  const dec={FREE:{},PAID:{}},V={type:'',filter:'ALL',q:'',open:{}};   // 0.7.55 การตัดสิน "เบิก/หักออก" รายแถว · มุมมองตาราง
  const decList=()=>['FREE','PAID'].flatMap(t=>Object.keys(dec[t]).map(i=>({round_type:t,i:Number(i),act:dec[t][i]})));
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
    '<div class="fr-grid"><label>วันที่จ่าย<select id="frPay" class="sel"></select><input id="frPayD" class="inp" type="date" hidden><span class="fr-thd" id="frPayDTh" hidden></span><span class="tiny muted" id="frPayHint"></span></label>'+
    '<fieldset class="fr-mode"><legend>รอบที่จะทำ</legend><label><input type="radio" name="frMode" value="BOTH" checked> หมายศาล + หมายเงิน</label><label><input type="radio" name="frMode" value="PAID"> หมายเงินอย่างเดียว</label><label><input type="radio" name="frMode" value="FREE"> หมายศาลอย่างเดียว</label></fieldset>'+
    '<label class="fr-free">หมายศาล: ลงข้อมูลตั้งแต่<input id="frFrom" class="inp" type="date"><span class="fr-thd" id="frFromTh"></span><span class="tiny muted">ต่อจากรอบหมายศาลก่อน</span></label><label class="fr-free">ถึง (วันปิดรับเอกสาร)<input id="frTo" class="inp" type="date"><span class="fr-thd" id="frToTh"></span><span class="row" style="gap:6px;margin-top:4px"><button type="button" class="btn btn-sm" data-cut="2">อังคาร</button><button type="button" class="btn btn-sm" data-cut="3">พุธ</button></span></label>'+
    '<label>จำนวนคนนั่งงาน (N)<input id="frN" class="inp" inputmode="numeric" maxlength="4"></label></div>'+
    '<details class="fr-adj"><summary>ปรับยอด (กรณีใบเบิกมีรายการที่ไม่อยู่ในไฟล์) <span id="frAdjN" class="pchip" hidden></span></summary><div id="frAdjList"></div>'+
     '<div class="fr-grid"><label>ประเภท<select id="frAT" class="sel"><option value="FREE">หมายศาล</option><option value="PAID">หมายเงิน</option></select></label><label>ผู้ส่งหมาย<select id="frAO" class="sel"></select></label><label>ยอด (บาท ใส่ - เพื่อหัก)<input id="frAA" class="inp" inputmode="decimal"></label><label>เหตุผล<input id="frAR" class="inp" maxlength="200" placeholder="เช่น หมายตามใบเบิกที่ไม่อยู่ในแบบ 25"></label></div>'+
     '<button type="button" class="btn btn-sm" id="frAAdd">+ เพิ่มยอดปรับ</button></details>'+
    '<details class="fr-adj fr-cadj" id="frCD"><summary>บวกเศษยกมา (กรณีใบเบิกรวมเศษจากรอบก่อนไม่ตรงกับระบบ) <span id="frCChip" class="pchip" hidden></span></summary>'+
     '<p class="small" id="frCBase" style="margin:6px 2px"></p>'+
     '<div class="fr-grid"><label>บวกเพิ่ม (บาท ใส่ - เพื่อลด)<input id="frCA" class="inp" inputmode="decimal" maxlength="8" placeholder="เช่น 36"></label><label>เหตุผล<input id="frCR" class="inp" maxlength="200" placeholder="เช่น รวมเศษ 36 บาทจากรอบ 11 ธ.ค. ที่ยังไม่ได้รวม"></label></div>'+
     '<p class="tiny muted" style="margin:4px 2px">ใช้กับรอบแรกของชุด (ทำทั้งสองประเภท = หมายศาลก่อน) · ระบบบันทึกเหตุผลไว้ในรอบและประวัติการใช้งาน</p>'+
     '<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-sm" id="frCAdd">ใช้ยอดนี้</button><button type="button" class="btn btn-sm" id="frCDel" hidden>ยกเลิกการบวกเศษ</button></div></details></div>'+
   '<div id="frOut" aria-live="polite"></div></div>'+
   '<div id="frHist" hidden></div></div>';
  $('#frBack').onclick=()=>o.back();
  m.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>showTab(b.dataset.tab));
  function showTab(t){tab=t;m.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('on',b.dataset.tab===t);b.setAttribute('aria-selected',b.dataset.tab===t?'true':'false');});$('#frNew').hidden=t!=='new';$('#frHist').hidden=t!=='hist';if(t==='hist')history();}
  function steps(n){m.querySelectorAll('#frSteps li').forEach(li=>{const s=Number(li.dataset.s);li.className=s<n?'done':s===n?'on':'';});}
  steps(1);

  async function addFiles(list){
   if(!window.XLSX){o.toast('กำลังโหลดตัวอ่าน Excel กรุณาลองอีกครั้ง');return;}
   // 0.7.56 วางไฟล์ก่อนโหลดข้อมูลตั้งต้นเสร็จ: รอให้เสร็จก่อน (เดิมไฟล์ไม่ถูกอ่าน)
   if(!init&&initP){$('#frFiles').innerHTML='<p class="small"><span class="spin"></span> กำลังโหลดข้อมูลตั้งต้น แล้วจะอ่านไฟล์ให้ทันที…</p>';try{await initP;}catch(e){}}
   if(!init){o.toast('โหลดข้อมูลตั้งต้นไม่สำเร็จ กรุณาโหลดหน้าใหม่');$('#frFiles').innerHTML=filesHtml();return;}
   saved=null;redo={};cadd=null;cbase=null;$('#frCA').value='';$('#frCR').value='';drawCarry();dec.FREE={};dec.PAID={};V.open={};V.filter='ALL';V.q='';
   for(const f of list){
    const at=errs.findIndex(e=>e.name===f.name);if(at>=0)errs.splice(at,1);
    try{
     const buf=await f.arrayBuffer(),wb=XLSX.read(buf,{type:'array',cellDates:true});
     const aoa=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:false,defval:''});
     const k=kindOf(aoa);if(!k)throw new Error(f.name+': ไม่ใช่แบบ 30 หรือแบบ 25 — แบบ 50 / 42 / 36 / 18 ให้ใช้เมนู "นำเข้าไฟล์" (ส่งเข้าทะเบียนให้อัตโนมัติ)');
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
   thd();steps(2);schedule();
  }
  const payDate=()=>$('#frPay').hidden?$('#frPayD').value:$('#frPay').value;
  /* 0.7.56 วันที่แบบไทยข้างช่องวันที่ (ช่อง date ของเบราว์เซอร์อาจแสดงเป็น เดือน/วัน/ปี ค.ศ.) */
  function thd(){[['#frFrom','#frFromTh'],['#frTo','#frToTh'],['#frPayD','#frPayDTh']].forEach(([i,t])=>{const v=$(i).value,el=$(t);if(!el)return;el.textContent=v?o.date(v):'';if(i==='#frPayD')el.hidden=$(i).hidden||!v;});}
  function cut(day){const pd=payDate();if(!pd)return;$('#frTo').value=addDays(pd,-((dow(pd)-day+7)%7));}
  m.querySelectorAll('[data-cut]').forEach(b=>b.onclick=()=>{cut(Number(b.dataset.cut));schedule();});
  ['#frPay','#frPayD','#frFrom','#frTo','#frN'].forEach(s=>$(s).addEventListener('change',()=>{if(s==='#frPay'||s==='#frPayD')cut(2);thd();schedule();}));
  $('#frN').addEventListener('input',schedule);
  m.querySelectorAll('input[name=frMode]').forEach(r=>r.onchange=()=>{m.querySelectorAll('.fr-free').forEach(x=>x.hidden=mode()==='PAID');schedule();});
  $('#frAAdd').onclick=()=>{const a={round_type:$('#frAT').value,officer_id:$('#frAO').value,amount:$('#frAA').value.trim(),reason:$('#frAR').value.trim()};
   if(!/^-?\d+(\.\d{1,2})?$/.test(a.amount)||Number(a.amount)===0){o.toast('ใส่ยอดเป็นตัวเลข เช่น 750 หรือ -150');return;}
   if(a.reason.length<3){o.toast('กรุณาระบุเหตุผลการปรับยอด');return;}
   adj.push(a);$('#frAA').value='';$('#frAR').value='';drawAdj();schedule();};
  // 0.7.57 บวกเศษยกมา: ส่งเฉพาะยอดที่บวก + เหตุผล — เซิร์ฟเวอร์บวกกับเศษยกมาจริงของระบบเอง
  $('#frCAdd').onclick=()=>{const a=$('#frCA').value.trim().replace(/,/g,''),r=$('#frCR').value.trim();
   if(!/^-?\d{1,4}(\.\d{1,2})?$/.test(a)||Number(a)===0){o.toast('ใส่ยอดเป็นตัวเลข เช่น 36 หรือ -36');return;}
   if(r.length<5){o.toast('กรุณาระบุเหตุผลที่บวกเศษยกมา (อย่างน้อย 5 ตัวอักษร)');return;}
   cadd={amount:a,note:r};drawCarry();schedule();};
  $('#frCDel').onclick=()=>{cadd=null;$('#frCA').value='';$('#frCR').value='';drawCarry();schedule();};
  function drawCarry(){
   const c=$('#frCChip');c.hidden=!cadd;c.textContent=cadd?(Number(cadd.amount)>0?'+':'')+cadd.amount+' บาท':'';$('#frCDel').hidden=!cadd;
   const b=cbase;$('#frCBase').innerHTML=b?'เศษยกมาจากระบบ <b>'+money(b.from_c)+'</b> บาท'+(b.from_round?' <span class="tiny muted">(รอบ '+h(b.from_round)+')</span>':'')+(cadd&&b.to_c!==undefined?' · บวก <b>'+(b.add_c>0?'+':'')+money(b.add_c)+'</b> · ใช้ <b class="fr-cin">'+money(b.to_c)+'</b> บาท':''):'<span class="muted">ระบบจะแสดงเศษยกมาหลังประมวลผล</span>';
  }
  function drawAdj(){
   $('#frAdjN').hidden=!adj.length;$('#frAdjN').textContent=adj.length+' รายการ';
   $('#frAdjList').innerHTML=adj.map((a,i)=>'<p class="small">'+(a.round_type==='FREE'?'หมายศาล':'หมายเงิน')+' · '+h(offName(a.officer_id))+' · '+(Number(a.amount)>0?'+':'')+h(a.amount)+' บาท · '+h(a.reason)+' <button type="button" class="btn btn-sm" data-adel="'+i+'">ลบ</button></p>').join('');
   m.querySelectorAll('[data-adel]').forEach(b=>b.onclick=()=>{adj.splice(Number(b.dataset.adel),1);drawAdj();schedule();});
  }
  const keyOut=r=>r.ck&&r.pk?{ck:r.ck,pk:r.pk}:{};
  const rkOut=r=>r.rk?{rk:r.rk}:{};
  function payload(){
   const t=types(),body={pay_date:payDate(),types:t,seats:Number($('#frN').value),adjustments:adj,decisions:decList().filter(x=>t.includes(x.round_type))};
   if(cadd){body.carry_add=cadd.amount;body.carry_note=cadd.note;}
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
   if(gate(out,t))return;
   out.innerHTML='<div class="clay panel"><span class="spin"></span> <span class="muted">กำลังประมวลผล…</span></div>';
   let d;try{d=await o.api('file_round_preview',payload());}catch(e){if(my===ticket)out.innerHTML='<div class="clay panel"><p class="note r">'+h(e.message)+'</p></div>';return;}
   if(my!==ticket)return;last={d,body:payload()};render(d);
  }
  /* 0.7.56 ตรวจก่อนประมวลผล: (ก) วันที่จ่ายนี้บันทึกรอบแล้ว → บอกชัดพร้อมปุ่มไปดู (ทำใหม่แทนได้เมื่อกดเอง)
     (ข) ช่วงหมายศาลว่าง (เริ่มหลังวันปิดรับ) → บอกว่าไม่มีหมายศาลค้างเบิก แทนข้อความช่วงวันที่ไม่ถูกต้อง */
  const TTH={FREE:'หมายศาล (หมายฟรี)',PAID:'หมายเงิน (หมายมีเงิน)'};
  function gate(out,t){
   const pd=payDate(),ex=(init&&init.recent||[]).filter(r=>r.pay_date===pd&&t.includes(r.round_type)),rk=pd+'|'+t.join(',');   // ยืนยันทำใหม่ต่อวันที่+ประเภทที่เลือก
   const other=t.filter(x=>!ex.some(r=>r.round_type===x)),only=x=>x==='PAID'?(F.f30?'PAID':''):(F.f25?'FREE':'');
   const onlyBtn=other.length===1&&t.length===2&&only(other[0])?'<button type="button" class="btn btn-g btn-sm" data-only="'+other[0]+'">ทำเฉพาะ'+h(TTH[other[0]])+'</button>':'';
   if(ex.length&&!redo[rk]){
    out.innerHTML='<div class="clay panel fr-exists"><h3 class="fr-h">✓ รอบวันที่จ่าย '+h(o.date(pd))+' บันทึกแล้ว</h3>'+
     ex.map(r=>'<p class="fr-exr"><b>'+h(TTH[r.round_type]||r.round_type)+'</b> <span>'+h(r.round_id)+' · ยอด '+money(Math.round(r.total*100))+' บาท · คนละ '+money(Math.round(r.per_seat*100))+' · เศษยกไป '+money(Math.round(r.carry_out*100))+'</span>'+
      (r.free_from?' <span class="tiny muted">(ลงข้อมูล '+h(o.date(r.free_from))+' – '+h(o.date(r.free_to))+')</span>':'')+' <button type="button" class="btn btn-sm" data-exview="'+h(r.round_type)+'|'+h(r.round_id)+'">ดูรอบนี้</button></p>').join('')+
     '<p class="tiny muted">ไม่ต้องทำซ้ำ · ดูรายเลขคดีและส่งออก Excel ได้ที่ "ดูรอบนี้" · รอบถัดไปให้ใช้ไฟล์ของวันที่จ่ายถัดไป</p>'+
     '<div class="row" style="gap:8px;flex-wrap:wrap">'+onlyBtn+'<button type="button" class="btn btn-sm" id="frRedo">ทำใหม่แทนรอบเดิม (กรณียอดผิด)</button></div></div>';
    out.querySelectorAll('[data-exview]').forEach(b=>b.onclick=()=>{const[tt,rid]=b.dataset.exview.split('|');H.type=tt;H.round=rid;H.rq='';showTab('hist');});
    bindOnly(out);
    $('#frRedo').onclick=()=>{redo[rk]=true;const fr=ex.find(r=>r.round_type==='FREE'&&r.free_from);if(fr){$('#frFrom').value=fr.free_from;$('#frTo').value=fr.free_to;thd();}schedule();};
    steps(2);return true;
   }
   const fr=$('#frFrom').value,to=$('#frTo').value;
   if(t.includes('FREE')&&/^\d{4}-\d{2}-\d{2}$/.test(fr)&&/^\d{4}-\d{2}-\d{2}$/.test(to)&&fr>to){
    out.innerHTML='<div class="clay panel"><p class="note a"><b>ไม่มีหมายศาลค้างเบิกในช่วงนี้</b> — วันเริ่ม '+h(o.date(fr))+' อยู่หลังวันปิดรับ '+h(o.date(to))+
     (init&&init.free_from===fr?' (รอบหมายศาลล่าสุดนับถึง '+h(o.date(addDays(fr,-1)))+' แล้ว)':'')+' · เปลี่ยนวันที่จ่าย หรือทำเฉพาะหมายเงิน</p>'+
     (t.length===2&&F.f30?'<button type="button" class="btn btn-g btn-sm" data-only="PAID">ทำเฉพาะหมายเงิน</button>':'')+'</div>';
    bindOnly(out);steps(2);return true;
   }
   return false;
  }
  function bindOnly(out){out.querySelectorAll('[data-only]').forEach(b=>b.onclick=()=>{$('input[name=frMode][value='+b.dataset.only+']').checked=true;m.querySelectorAll('.fr-free').forEach(x=>x.hidden=b.dataset.only==='PAID');schedule();});}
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
  /* 0.7.55 สถานะรายเลขคดี (คำนวณในเครื่องจากผลเซิร์ฟเวอร์: picked_i · dups · splits · matched_i) */
  const ST={DUP:['fr-ng','⚠ ต้องตรวจ'],KEEP:['fr-keep','ตรวจแล้ว · เบิก'],DROP:['fr-drop','หักออก'],SPLIT:['fr-sp','หลายใบเสร็จ ✓'],OK25:['fr-ok','✓ ตรงแบบ 25'],OK:['fr-ok','✓ ไม่ซ้ำ'],NO25:['fr-old','ไม่พบในแบบ 25'],NONE:['fr-ok','✓ ไม่ซ้ำ · ไม่ได้เทียบแบบ 25'],NOKEY:['fr-old','ตรวจซ้ำไม่ได้']};
  const CAT={DUP:'CHK',KEEP:'CHK',DROP:'CHK',SPLIT:'SPLIT',NO25:'NO25',NONE:'OK',NOKEY:'NO25',OK25:'OK',OK:'OK'};
  const chip=st=>'<span class="'+ST[st][0]+'">'+ST[st][1]+'</span>';
  const srcRows=t=>t==='PAID'?(F.f30||{}).rows||[]:(F.f25||{}).rows||[];
  function caseRows(r){
   const src=srcRows(r.round_type),dups={},sp=new Set(),mt=new Set(r.matched_i||[]);
   (r.dups||[]).forEach(x=>{dups[x.i]=x;});(r.splits||[]).forEach(x=>x.rows.forEach(i=>sp.add(i)));
   return (r.picked_i||[]).map(i=>{const row=src[i]||{},x=dups[i];let st;
    if(x)st=x.act==='DROP'?'DROP':x.act==='KEEP'?'KEEP':'DUP';
    else if(sp.has(i))st='SPLIT';else if(mt.has(i))st='OK25';else if(!row.ck)st='NOKEY';
    else st=r.round_type==='PAID'?(r.f25_checked?'NO25':'NONE'):'OK';
    return {i,row,off:officerOf(row.raw),st,dup:x||null};});
  }
  const WHY={SAME_RECEIPT:'ใบเสร็จเดียวกันจ่ายซ้ำในไฟล์นี้',PRIOR_SAME_RECEIPT:'ใบเสร็จนี้เคยเบิกแล้ว',PRIOR:'หมายนี้เคยเบิกแล้ว',TWIN:'ซ้ำในไฟล์นี้ (ไม่มีเลขใบเสร็จให้ตรวจ)',SPLIT_UNVERIFIED:'หลายใบเสร็จ แต่ไม่ตรง/ไม่พบในแบบ 25'};
  function rcpt(row,payDate){
   if(!row||!row.rn)return '';
   const old=row.rd&&fyOf(row.rd)<fyOf(payDate);
   return h(row.rn)+' ('+money(row.c)+')'+(row.rd?' <span class="tiny muted">รับเงิน '+h(o.date(row.rd))+'</span>':'')+(old?' <span class="fr-old">เงินวางปีงบ '+fyOf(row.rd)+'</span>':'');
  }
  const decBtns=(t,x)=>'<span class="fr-dec" role="group" aria-label="ตัดสินรายการ"><button type="button" class="btn btn-sm'+(x.act==='KEEP'?' btn-g':'')+'" data-dec="'+t+'|'+x.i+'|KEEP" aria-pressed="'+(x.act==='KEEP')+'">เบิก</button><button type="button" class="btn btn-sm'+(x.act==='DROP'?' btn-danger':'')+'" data-dec="'+t+'|'+x.i+'|DROP" aria-pressed="'+(x.act==='DROP')+'">หักออก</button></span>';
  const offNm=(d,id)=>h(((d.names||{})[id]||{}).name||offName(id));
  /* ตารางเลขคดีของผู้ส่งหนึ่งคน */
  function casesTable(cs,r,d){
   const paid=r.round_type==='PAID';
   return '<div class="tbl-wrap fr-cases"><table><thead><tr><th>เลขคดี</th><th>วันที่</th>'+(paid?'<th>ใบเสร็จ</th>':'')+'<th class="n">ยอด</th><th>สถานะ</th></tr></thead><tbody>'+
    cs.map(c=>'<tr'+(c.st==='DROP'?' class="fr-dropped"':'')+'><td data-l="เลขคดี"><b>'+h(c.row.cs||('แถวที่ '+(c.i+1)))+'</b></td><td data-l="วันที่">'+h(o.date(c.row.date))+'</td>'+(paid?'<td data-l="ใบเสร็จ">'+h(c.row.rn||'—')+'</td>':'')+'<td class="n" data-l="ยอด">'+money(c.row.c)+'</td><td data-l="สถานะ">'+chip(c.st)+(c.dup?' '+decBtns(r.round_type,c.dup):'')+'</td></tr>').join('')+
    '</tbody></table></div>';
  }
  /* ตารางรวมรายคน — กดชื่อเพื่อดูเลขคดี · ตัวกรอง/ค้นหาเปิดเฉพาะคนที่มีรายการตรง */
  function roundBody(r,d){
   const sp=r.split,ty=r.round_type==='FREE',cr=caseRows(r),q=norm(V.q).toUpperCase(),narrow=V.filter!=='ALL'||!!q;
   const fit=c=>(V.filter==='ALL'||CAT[c.st]===V.filter)&&(!q||norm(c.row.cs).toUpperCase().includes(q));
   const by={};cr.forEach(c=>{(by[c.off]=by[c.off]||[]).push(c);});
   const ids=sp.lines.map(l=>l.officer_id).concat(Object.keys(by).filter(id=>!sp.lines.some(l=>l.officer_id===id)));
   let shown=0;
   const body=ids.map(id=>{
    const l=sp.lines.find(x=>x.officer_id===id)||{total_c:0,c60:0,c40:0,n_paid:0,n_budget:0},cs=(by[id]||[]).filter(fit);
    if(narrow&&!cs.length)return '';shown++;
    const open=narrow||!!V.open[r.round_type+'|'+id];
    return '<tr class="fr-orow'+(open?' on':'')+'"><td data-l="ผู้ส่งหมาย"><button type="button" class="fr-tog" data-tog="'+h(id)+'" aria-expanded="'+open+'"><i aria-hidden="true">'+(open?'▾':'▸')+'</i> '+offNm(d,id)+'</button></td><td class="n" data-l="หมาย">'+(ty?l.n_budget:l.n_paid)+'</td><td class="n" data-l="ยอดรวม">'+money(l.total_c)+'</td><td class="n" data-l="60%"><b>'+money(l.c60)+'</b></td><td class="n" data-l="40%">'+money(l.c40)+'</td><td data-l="ตรวจ">'+verCell(r,(r.verify||[]).find(v=>v.officer_id===id))+'</td></tr>'+
     (open?'<tr class="fr-crow"><td colspan="6">'+casesTable(cs.length||narrow?cs:by[id]||[],r,d)+'</td></tr>':'');
   }).join('');
   return '<div class="tbl-wrap"><table class="fr-otbl"><thead><tr><th>ผู้ส่งหมาย <span class="tiny muted">(กดชื่อเพื่อดูเลขคดี)</span></th><th class="n">หมาย</th><th class="n">ยอดรวม</th><th class="n">60%</th><th class="n">40%</th><th>ตรวจยอด / เบิกซ้ำ</th></tr></thead><tbody>'+
    (body||'<tr><td colspan="6"><p class="note" style="margin:0">ไม่พบเลขคดีตามตัวกรอง/คำค้น</p></td></tr>')+
    '</tbody><tfoot><tr class="fr-tot"><td><b>รวม</b></td><td class="n"></td><td class="n" data-l="ยอดรวม"><b>'+money(sp.total_c)+'</b></td><td class="n" data-l="60%"><b>'+money(sp.c60)+'</b></td><td class="n" data-l="40%"><b>'+money(sp.pool40_c)+'</b></td><td>'+verCell(r,sumVer(r.verify||[]))+'</td></tr></tfoot></table></div>'+
    (narrow?'<p class="tiny muted" style="margin:6px 2px 0">แสดง '+shown+' คนที่มีรายการตรงตัวกรอง</p>':'');
  }
  function roundHtml(r,d){
   const sp=r.split,ty=r.round_type==='FREE',ce=d.carry_edit&&d.carry_edit.round_type===r.round_type?d.carry_edit:null,cr=caseRows(r),n={ALL:cr.length,CHK:0,SPLIT:0,NO25:0};
   cr.forEach(c=>{const k=CAT[c.st];if(n[k]!==undefined)n[k]++;});
   const chips=[['ALL','ทั้งหมด'],['CHK','ต้องตรวจ'],['SPLIT','หลายใบเสร็จ'],['NO25',r.round_type==='PAID'?'ไม่พบในแบบ 25':'ตรวจซ้ำไม่ได้']].filter(([k])=>k==='ALL'||n[k]);
   return '<section class="clay panel fr-round" data-rt="'+r.round_type+'"><h3>'+h(ty?'หมายศาล (หมายฟรี · เงินนอกงบประมาณ ตามแบบ 25)':'หมายเงิน (หมายมีเงิน · ตามแบบ 30)')+' · จ่ายวันที่ '+h(o.date(d.pay_date))+'</h3>'+
    '<p class="tiny muted" style="margin:0 0 6px">'+(ty?'ลงข้อมูล '+h(o.date(r.free_from))+' – '+h(o.date(r.free_to))+' · ':'')+(r.n_file||r.n_rows)+' รายการจากไฟล์'+(r.n_drop?' · หักออก '+r.n_drop+' รายการ':'')+(r.carry_from?' · เศษยกมาจากรอบ '+h(r.carry_from.round_id):'')+'</p>'+
    '<div class="fr-tools"><div class="fr-chips" role="group" aria-label="ตัวกรองเลขคดี">'+chips.map(([k,t])=>'<button type="button" class="btn btn-sm'+(V.filter===k?' btn-g':'')+'" data-flt="'+k+'" aria-pressed="'+(V.filter===k)+'">'+t+' '+n[k]+'</button>').join('')+'</div>'+
    '<input class="inp fr-find" id="frFind" maxlength="40" placeholder="ค้นเลขคดี เช่น ผบ123/2569" value="'+h(V.q)+'" aria-label="ค้นเลขคดีในรอบนี้"><button type="button" class="btn btn-sm" data-xls="1">ส่งออก Excel</button></div>'+
    '<div id="frRoundBox">'+roundBody(r,d)+'</div>'+
    '<div class="fr-sum"><div><span>40% รวม</span><b>'+money(sp.pool40_c)+'</b></div><div class="fr-carry"><span>เศษยกมา</span><b>'+money(sp.carry_in_c)+'</b>'+(ce?'<small>'+money(ce.from_c)+' '+(ce.add_c>0?'+ ':'− ')+money(Math.abs(ce.add_c))+' (บวกเศษ)</small>':'')+'</div><div class="fr-total"><span>รวมยอดเงิน</span><b>'+money(sp.pool_c)+'</b></div><div><span>คนนั่ง</span><b>'+sp.seats+'</b></div><div class="fr-big"><span>ได้คนละ</span><b>'+money(sp.per_seat_c)+'</b></div><div><span>จ่ายแบ่ง</span><b>'+money(sp.paid_out_c)+'</b></div><div class="fr-carry"><span>เศษยกไป</span><b>'+money(sp.carry_out_c)+'</b></div></div>'+
    (ce?'<p class="note a" style="margin:8px 0 0">บวกเศษยกมา '+(ce.add_c>0?'+':'')+money(ce.add_c)+' บาท · เหตุผล: '+h(ce.note)+'</p>':'')+'</section>';
  }
  /* ③ ต้องตรวจ — ตัดสินทีละรายการ: เบิก (หมายใหม่/ตรวจแล้วถูกต้อง) หรือ หักออก (เบิกซ้ำจริง) */
  function dupHtml(r,d){
   const rows=srcRows(r.round_type),lab=r.round_type==='PAID'?'หมายเงิน':'หมายศาล',checked=(r.n_file||r.n_rows)-(r.unkeyed||0),sv=sumVer(r.verify||[]);
   const auto=r.round_type==='PAID'?(r.f25_checked?' · ตรงแบบ 25 อัตโนมัติ '+sv.n_match+'/'+sv.n_rows:' · ไม่ได้เทียบแบบ 25'):'';
   let html='';
   if(!r.dups||!r.dups.length)html+='<p class="note g">✓ '+lab+': ไม่พบรายการเบิกซ้ำ (ตรวจ '+checked+' รายการ'+(r.unkeyed?' · ตรวจไม่ได้ '+r.unkeyed:'')+auto+')</p>';
   else{
    const left=r.dups.filter(x=>!x.act).length;
    html+='<div class="fr-dup"><p class="note '+(left?'r':'g')+'"><b>'+lab+': ต้องตรวจ '+r.dups.length+' รายการ</b> · ตัดสินแล้ว '+(r.dups.length-left)+'/'+r.dups.length+(r.n_drop?' · หักออก '+r.n_drop:'')+h(auto)+'</p>'+
     '<p class="tiny muted" style="margin:0 2px 8px">กด <b>เบิก</b> เมื่อเป็นหมายใหม่ (เช่น หมายนัดใหม่ของคดีเดิม) · กด <b>หักออก</b> เมื่อเป็นการเบิกซ้ำจริง — ยอดและ 60/40 คำนวณใหม่ทันที</p>'+
     (left>1?'<p style="margin:0 0 8px"><button type="button" class="btn btn-sm" data-decall="'+r.round_type+'">เบิกทุกรายการที่ยังไม่ตัดสิน ('+left+')</button></p>':'')+
     '<div class="tbl-wrap"><table><thead><tr><th>เลขคดี</th><th>ผู้ส่งหมาย</th><th>วันที่</th><th class="n">ยอด</th><th>เหตุที่ต้องตรวจ · รอบเดิม</th><th>ตัดสิน</th></tr></thead><tbody>'+
     r.dups.map(x=>{const row=rows[x.i]||{};return '<tr class="'+(x.act==='DROP'?'fr-dropped':x.act?'fr-decided':'')+'"><td data-l="เลขคดี"><b>'+h(row.cs||x.case_no||('แถวที่ '+(x.i+1)))+'</b>'+(row.rn?'<br><span class="tiny muted">ใบเสร็จ '+h(row.rn)+'</span>':'')+'</td><td data-l="ผู้ส่งหมาย">'+offNm(d,x.officer_id)+'</td><td data-l="วันที่">'+h(o.date(x.date))+'</td><td class="n" data-l="ยอด">'+money(x.amount_c)+'</td><td data-l="เหตุ"><b>'+h(WHY[x.reason]||'อาจเบิกซ้ำ')+'</b>'+
      (x.prior.length?'<br>'+x.prior.map(p=>'เบิกแล้วรอบ '+h(o.date(p.pay_date))+(p.date?' · วันที่ '+h(o.date(p.date)):'')+(p.amount_c!==undefined?' · '+money(p.amount_c)+' บาท':'')+' <span class="tiny muted">'+h(p.round_id)+'</span>').join('<br>'):'')+(x.twin_i!==null?'<br>คู่กับแถวที่ '+(x.twin_i+1)+(rows[x.twin_i]&&rows[x.twin_i].cs?' ('+h(rows[x.twin_i].cs)+')':''):'')+'</td><td data-l="ตัดสิน">'+decBtns(r.round_type,x)+'</td></tr>';}).join('')+'</tbody></table></div></div>';
   }
   if(r.splits&&r.splits.length)html+='<details class="fr-dup fr-split"><summary class="note g"><b>'+lab+': หมายเดียวจ่ายหลายใบเสร็จ '+r.splits.length+' หมาย — ตรงแบบ 25 อัตโนมัติ ไม่นับเป็นเบิกซ้ำ</b> <span class="tiny">(กดเพื่อดู)</span></summary><div class="tbl-wrap"><table><thead><tr><th>เลขคดี</th><th>ผู้ส่งหมาย</th><th>ใบเสร็จที่จ่ายรอบนี้</th><th class="n">จ่ายรอบนี้</th><th class="n">ราคาหมาย (แบบ 25)</th><th>ผล</th></tr></thead><tbody>'+
    r.splits.map(x=>{const rs=x.rows.map(i=>rows[i]||{});return '<tr><td data-l="เลขคดี"><b>'+h((rs[0]||{}).cs||x.case_no||'')+'</b></td><td data-l="ผู้ส่งหมาย">'+offNm(d,x.officer_id)+'</td><td data-l="ใบเสร็จ">'+rs.map(row=>rcpt(row,d.pay_date)).join('<br>')+'</td><td class="n" data-l="จ่ายรอบนี้">'+money(x.amount_c)+'</td><td class="n" data-l="ราคาหมาย">'+money(x.price_c)+'</td><td data-l="ผล">'+
     (x.status==='OK'?'<span class="fr-ok">✓ ตรงราคาหมาย</span>':'<span class="fr-sp">จ่ายแล้ว '+money(x.amount_c+x.prior_c)+' จาก '+money(x.price_c)+'</span>')+(x.prior.length?'<br><span class="tiny muted">ใบเสร็จอื่นเบิกรอบ '+x.prior.map(p=>h(o.date(p.pay_date))).join(', ')+'</span>':'')+'</td></tr>';}).join('')+'</tbody></table></div></details>';
   return '<div class="clay panel"><h3 class="fr-h">③ ต้องตรวจ · ตรวจยอดกับแบบ 25</h3>'+html+'</div>';
  }
  const curRound=d=>d.rounds.find(r=>r.round_type===V.type)||d.rounds[0];
  function render(d){
   const rep=d.replace.length,blocked=d.blockers.length,left=d.undecided||0;
   if(!d.rounds.some(r=>r.round_type===V.type))V.type=(d.rounds.find(r=>r.undecided)||d.rounds[0]||{}).round_type||'';
   const r=curRound(d);
   const r0=d.rounds[0];cbase=d.carry_edit?{from_c:d.carry_edit.from_c,add_c:d.carry_edit.add_c,to_c:d.carry_edit.to_c,from_round:d.carry_edit.from_round}:r0?{from_c:r0.carry_in_c,from_round:r0.carry_from?r0.carry_from.round_id:''}:null;drawCarry();
   steps(blocked?2:left?3:4);
   const info=new Set(d.info||[]),main=d.warnings.filter(w=>!info.has(w)&&!/อาจเบิกซ้ำ/.test(w)),side=d.warnings.filter(w=>info.has(w));
   const tabs=d.rounds.length>1?'<nav class="fr-tabs fr-ttabs clay" role="tablist" aria-label="ประเภทหมาย">'+d.rounds.map(x=>'<button type="button" role="tab" data-vt="'+x.round_type+'" class="'+(x.round_type===V.type?'on':'')+'" aria-selected="'+(x.round_type===V.type)+'">'+(x.round_type==='FREE'?'หมายฟรี (หมายศาล)':'หมายเงิน (หมายมีเงิน)')+' <span class="'+(x.undecided?'fr-ng':'fr-ok')+'">'+(x.undecided?'⚠ '+x.undecided:'✓')+'</span><br><small>'+money(x.split.total_c)+' บาท · คนละ '+money(x.split.per_seat_c)+'</small></button>').join('')+'</nav>':'';
   $('#frOut').innerHTML=(blocked?'<div class="clay panel">'+d.blockers.map(b=>'<p class="note r">'+h(b)+'</p>').join('')+'</div>':'')+tabs+
    (r?roundHtml(r,d)+dupHtml(r,d):'')+
    (main.length||side.length?'<div class="clay panel"><h3 style="margin:0 0 6px">แจ้งเตือน</h3>'+main.map(w=>'<p class="note a">'+h(w)+'</p>').join('')+
     (side.length?'<details class="fr-info"><summary class="small muted">ข้อมูลประกอบ '+side.length+' รายการ — ไม่ต้องทำอะไร</summary>'+side.map(w=>'<p class="tiny muted">• '+h(w)+'</p>').join('')+'</details>':'')+'</div>':'')+
    '<div class="clay panel row" style="gap:10px;align-items:center;flex-wrap:wrap"><h3 class="fr-h" style="flex-basis:100%">④ บันทึกรอบ</h3>'+
    (d.rounds.length>1?'<p class="small" style="margin:0;flex-basis:100%">บันทึกพร้อมกัน '+d.rounds.map(x=>(x.round_type==='FREE'?'หมายฟรี ':'หมายเงิน ')+money(x.split.total_c)+' บาท').join(' · ')+'</p>':'')+
    (rep?'<p class="small" style="margin:0;flex-basis:100%">มีรอบวันที่นี้แล้ว: '+d.replace.map(x=>h(x.round_id)+' ('+money(x.total*100)+' บาท)').join(', ')+' — บันทึกครั้งนี้จะยกเลิกรอบเดิมและใช้ยอดใหม่แทน</p>':'')+
    (left?'<p class="note a" style="margin:0;flex-basis:100%">ยังต้องตัดสินรายการต้องตรวจอีก '+left+' รายการ (กด เบิก หรือ หักออก)</p>':'')+
    '<button type="button" class="btn btn-g" id="frSave"'+(blocked||left?' disabled':'')+'>'+(rep?'บันทึกแทนที่รอบเดิม':'บันทึกรอบลงระบบ')+'</button><button type="button" class="btn" data-xls="1">ส่งออก Excel รายเลขคดี</button><span class="tiny muted">วิธีปัดเศษ: '+h(d.policy_th)+'</span></div>';
   bindOut(d);
  }
  function bindOut(d){
   const out=$('#frOut');
   const b=$('#frSave');if(b)b.onclick=()=>save(b);
   out.querySelectorAll('[data-xls]').forEach(x=>x.onclick=()=>exportXlsx(d,saved));
   out.querySelectorAll('[data-vt]').forEach(x=>x.onclick=()=>{V.type=x.dataset.vt;V.filter='ALL';V.q='';render(d);});
   out.querySelectorAll('[data-flt]').forEach(x=>x.onclick=()=>{V.filter=x.dataset.flt;out.querySelectorAll('[data-flt]').forEach(y=>{const on=y===x;y.classList.toggle('btn-g',on);y.setAttribute('aria-pressed',String(on));});drawBox(d);});
   const f=$('#frFind');if(f)f.oninput=()=>{V.q=f.value;drawBox(d);};
   bindBox(d);
   out.querySelectorAll('[data-decall]').forEach(x=>x.onclick=()=>{const t=x.dataset.decall,r=d.rounds.find(y=>y.round_type===t);(r.dups||[]).forEach(y=>{if(!y.act)dec[t][y.i]='KEEP';});x.disabled=true;schedule();});
  }
  function drawBox(d){const box=$('#frRoundBox'),r=curRound(d);if(box&&r){box.innerHTML=roundBody(r,d);bindBox(d);}}
  function bindBox(d){
   const out=$('#frOut');
   out.querySelectorAll('[data-tog]').forEach(x=>x.onclick=()=>{const k=V.type+'|'+x.dataset.tog;V.open[k]=!V.open[k];drawBox(d);});
   out.querySelectorAll('[data-dec]').forEach(x=>x.onclick=()=>{const[t,i,act]=x.dataset.dec.split('|');
    if(dec[t][i]===act)delete dec[t][i];else dec[t][i]=act;
    out.querySelectorAll('[data-dec^="'+t+'|'+i+'|"]').forEach(y=>{const on=dec[t][i]===y.dataset.dec.split('|')[2];y.setAttribute('aria-pressed',String(on));y.classList.toggle(y.dataset.dec.endsWith('DROP')?'btn-danger':'btn-g',on);});
    schedule();});
  }
  /* ส่งออก Excel: สรุปรายคน + รายเลขคดีแยกหมายฟรี/หมายเงิน (สร้างในเครื่อง ไม่ส่งออกนอกเครื่อง) */
  function exportXlsx(d,sv){
   if(!window.XLSX){o.toast('กำลังโหลดตัวอ่าน Excel กรุณาลองอีกครั้ง');return;}
   const wb=XLSX.utils.book_new(),sum=[['ประเภท','ผู้ส่งหมาย','จำนวนหมาย','ยอดรวม (บาท)','60% (บาท)','40% (บาท)']];
   d.rounds.forEach(r=>{const lab=r.round_type==='FREE'?'หมายฟรี':'หมายเงิน',sp=r.split;
    sp.lines.forEach(l=>sum.push([lab,((d.names||{})[l.officer_id]||{}).name||offName(l.officer_id),r.round_type==='FREE'?l.n_budget:l.n_paid,l.total_c/100,l.c60/100,l.c40/100]));
    sum.push([lab,'รวม','',sp.total_c/100,sp.c60/100,sp.pool40_c/100]);
    sum.push([lab,'40% รวม '+amt(sp.pool40_c)+' · เศษยกมา '+amt(sp.carry_in_c)+(d.carry_edit&&d.carry_edit.round_type===r.round_type?' (บวกเศษ '+amt(d.carry_edit.add_c)+' · '+d.carry_edit.note+')':'')+' · รวมยอดเงิน '+amt(sp.pool_c)+' · คนนั่ง '+sp.seats+' · ได้คนละ '+amt(sp.per_seat_c)+' · เศษยกไป '+amt(sp.carry_out_c)]);sum.push([]);
    const rows=[['ผู้ส่งหมาย','เลขคดี','วันที่','เลขที่ใบเสร็จ','ยอด (บาท)','สถานะ','เหตุที่ต้องตรวจ']];
    caseRows(r).slice().sort((a,b)=>a.off.localeCompare(b.off)||a.row.date.localeCompare(b.row.date)).forEach(c=>rows.push([((d.names||{})[c.off]||{}).name||offName(c.off),c.row.cs||'',o.date(c.row.date),c.row.rn||'',c.row.c/100,ST[c.st][1].replace(/^[✓⚠]\s*/,''),c.dup?(WHY[c.dup.reason]||''):'']));
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),lab);});
   XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(sum),'สรุป 60-40');
   wb.SheetNames.unshift(wb.SheetNames.pop());
   const name='แบ่ง60-40_'+d.pay_date+(sv?'_บันทึกแล้ว':'_ตรวจก่อนบันทึก')+'.xlsx';
   try{XLSX.writeFile(wb,name);o.toast('ส่งออกแล้ว '+name);}catch(e){o.toast('ส่งออกไม่สำเร็จ: '+e.message);}
  }
  async function save(btn){
   if(!last)return;const d=last.d;
   const msg=d.rounds.map(r=>(r.round_type==='FREE'?'หมายฟรี':'หมายเงิน')+' '+money(r.split.total_c)+' บาท ได้คนละ '+money(r.split.per_seat_c)).join(' · ');
   if(!(await o.ask((d.replace.length?'แทนที่รอบเดิมและ':'')+'บันทึกรอบวันที่ '+o.date(d.pay_date)+' — '+msg+(d.dup_count?' (ตรวจแล้ว '+d.dup_count+' รายการ'+(d.dropped?' · หักออก '+d.dropped:'')+')':'')+' ?')))return;
   btn.disabled=true;
   try{const r=await o.api('file_round_confirm',Object.assign({},last.body,{expect:d.expect,replace:d.replace.length>0}));
    saved=r;o.toast('บันทึกรอบแล้ว '+r.round_ids.join(', '));done(r,d);}
   catch(e){o.toast(e.message);btn.disabled=false;if(e.code==='STALE'||e.code==='DUP_REVIEW')preview();}
  }
  function done(r,d){
   m.querySelectorAll('#frSteps li').forEach(li=>li.className='done');
   $('#frOut').innerHTML='<div class="clay panel fr-done"><h3 class="fr-h">✓ บันทึกรอบแล้ว · จ่ายวันที่ '+h(o.date(d.pay_date))+'</h3>'+
    r.rounds.map(x=>'<p>'+h(TY[x.round.round_type]||x.round.round_type)+' · ยอด <b>'+money(Math.round(x.round.total*100))+'</b> บาท · คนนั่ง '+x.round.seats+' คน ได้คนละ <b>'+money(Math.round(x.round.per_seat*100))+'</b> · เศษยกไป '+money(Math.round(x.round.carry_out*100))+' <button type="button" class="btn btn-sm" data-open="'+h(x.round.round_id)+'">ดูใบแบ่ง</button></p>').join('')+
    '<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn" id="frGoHist">ดูรายการที่เบิกแล้ว</button><button type="button" class="btn" id="frXls">ส่งออก Excel รายเลขคดี</button><button type="button" class="btn" id="frAgain">ทำรอบถัดไป</button></div></div>';
   m.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>o.round(b.dataset.open));
   $('#frXls').onclick=()=>exportXlsx(d,r);
   $('#frGoHist').onclick=()=>{H.type=r.rounds[r.rounds.length-1].round.round_type||'FREE';H.round=null;H.q='';showTab('hist');};
   $('#frAgain').onclick=()=>{F.f30=null;F.f25=null;errs.length=0;adj=[];cadd=null;cbase=null;$('#frCA').value='';$('#frCR').value='';drawCarry();dec.FREE={};dec.PAID={};drawAdj();last=null;saved=null;$('#frFrom').value='';$('#frTo').value='';$('#frPay').innerHTML='';init=null;redo={};
    initP=o.api('file_round_preview',{init:true}).then(x=>{init=x;return x;});initP.then(()=>setup()).catch(e=>o.toast(e.message));};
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
    const r=d.round,by={},rq=norm(H.rq).toUpperCase(),HS={M:'OK25',S:'SPLIT',K:'KEEP'};
    const fit=x=>!rq||norm(x.case_no).toUpperCase().includes(rq);
    d.rows.forEach(x=>{(by[x.officer_id]=by[x.officer_id]||[]).push(x);});
    const nm2=x=>x.kind==='ADJ'?'ปรับยอด · '+h(x.note):x.kind==='SUM'?h(x.note)+' <span class="tiny muted">(รอบ 0.7.53 เก็บเป็นยอดรวม)</span>':h(x.case_no||'— ไม่อยู่ในทะเบียน');
    body='<div class="clay panel"><button type="button" class="btn btn-sm" id="frHBack">‹ รายการรอบ</button><h3 class="fr-h" style="margin-top:8px">'+h(d.type_th)+' · จ่ายวันที่ '+h(o.date(r.pay_date))+'</h3>'+
     '<p class="tiny muted">'+(r.free_from?'ลงข้อมูล '+h(o.date(r.free_from))+' – '+h(o.date(r.free_to))+' · ':'')+'ที่มา '+h(r.source)+' · ยอด '+money(Math.round(r.total*100))+' บาท · ได้คนละ '+money(Math.round(r.per_seat*100))+(r.n_drop?' · หักออก '+r.n_drop+' รายการ':'')+' · <a href="#" data-open="'+h(r.round_id)+'">ใบแบ่ง</a></p>'+
     '<div class="fr-tools"><input class="inp fr-find" id="frRQ" maxlength="40" placeholder="ค้นเลขคดีในรอบนี้" value="'+h(H.rq)+'" aria-label="ค้นเลขคดีในรอบนี้"><button type="button" class="btn btn-sm" id="frHX">ส่งออก Excel</button></div><div id="frHRows">'+
     (d.rows.length?Object.keys(by).sort().map(id=>{const all=by[id],rs=all.filter(fit),t=all.reduce((a,x)=>a+x.amount_c,0);if(rq&&!rs.length)return '';
      return '<details class="fr-off"'+(rq?' open':'')+'><summary><b>'+nm(id)+'</b> · '+all.length+' รายการ · '+money(t)+' บาท</summary><div class="tbl-wrap fr-cases"><table><thead><tr><th>เลขคดี</th><th>วันที่</th><th class="n">ยอด</th><th>สถานะ</th></tr></thead><tbody>'+
       rs.map(x=>'<tr><td data-l="เลขคดี">'+nm2(x)+'</td><td data-l="วันที่">'+h(o.date(x.date))+'</td><td class="n" data-l="ยอด">'+money(x.amount_c)+'</td><td data-l="สถานะ">'+(HS[x.st]?chip(HS[x.st]):'')+'</td></tr>').join('')+'</tbody></table></div></details>';}).join('')||'<p class="note">ไม่พบเลขคดีนี้ในรอบ</p>'
     :'<p class="note">ไม่มีรายการ</p>')+'</div></div>';
   }else{
    body='<div class="clay panel"><div class="row" style="gap:10px;align-items:center;flex-wrap:wrap"><h3 class="fr-h" style="margin:0">'+h(d.type_th)+' ที่เบิกแล้ว</h3><label class="small">ปีงบ <select id="frFy" class="sel">'+(d.fys.length?d.fys:[d.fy]).map(y=>'<option'+(y===d.fy?' selected':'')+'>'+h(y)+'</option>').join('')+'</select></label><span class="pchip">'+d.rounds.length+' รอบ · '+money(Math.round(d.total*100))+' บาท</span></div>'+
     (d.rounds.length?'<div class="tbl-wrap"><table><thead><tr><th>วันที่จ่าย</th>'+(d.type==='FREE'?'<th>ลงข้อมูล</th>':'')+'<th class="n">ยอด</th><th class="n">ได้คนละ</th><th>ที่มา</th><th>สถานะ</th></tr></thead><tbody>'+
      d.rounds.map(r=>'<tr><td><a href="#" data-hr="'+h(r.round_id)+'"><b>'+h(o.date(r.pay_date))+'</b></a></td>'+(d.type==='FREE'?'<td class="tiny">'+(r.free_from?h(o.date(r.free_from))+' – '+h(o.date(r.free_to)):'—')+'</td>':'')+'<td class="n">'+money(Math.round(r.total*100))+'</td><td class="n">'+money(Math.round(r.per_seat*100))+'</td><td class="tiny">'+h(r.source)+'</td><td class="tiny">'+(r.payment_status==='PAID'?'จ่ายแล้ว':'ยืนยันรอบแล้ว')+'</td></tr>').join('')+'</tbody></table></div>'
      :'<p class="note">ยังไม่มีรอบที่ยืนยันในปีงบนี้</p>')+'</div>';
   }
   box.innerHTML=head+body;bind();
   box.querySelectorAll('[data-hr]').forEach(a=>a.onclick=e=>{e.preventDefault();H.round=a.dataset.hr;H.q='';H.rq='';history();});
   box.querySelectorAll('[data-open]').forEach(a=>a.onclick=e=>{e.preventDefault();o.round(a.dataset.open);});
   const hb=$('#frHBack');if(hb)hb.onclick=()=>{H.round=null;H.rq='';history();};
   const rqi=$('#frRQ');if(rqi)rqi.onchange=()=>{H.rq=rqi.value.trim();history();};
   const hx=$('#frHX');if(hx)hx.onclick=()=>{
    if(!window.XLSX){o.toast('กำลังโหลดตัวอ่าน Excel กรุณาลองอีกครั้ง');return;}
    const HT={M:'ตรงแบบ 25',S:'หลายใบเสร็จ',K:'ตรวจแล้ว · เบิก'},aoa=[['ผู้ส่งหมาย','เลขคดี','วันที่','ยอด (บาท)','สถานะ']];
    d.rows.forEach(x=>aoa.push([((d.names||{})[x.officer_id]||{}).name||x.officer_id,x.kind==='ADJ'?'ปรับยอด · '+(x.note||''):x.kind==='SUM'?(x.note||''):(x.case_no||'ไม่อยู่ในทะเบียน'),o.date(x.date),x.amount_c/100,HT[x.st]||'']));
    const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(aoa),d.type==='FREE'?'หมายฟรี':'หมายเงิน');
    const name='รอบ'+(d.type==='FREE'?'หมายฟรี':'หมายเงิน')+'_'+d.round.pay_date+'.xlsx';
    try{XLSX.writeFile(wb,name);o.toast('ส่งออกแล้ว '+name);}catch(e){o.toast('ส่งออกไม่สำเร็จ: '+e.message);}};
   const fy=$('#frFy');if(fy)fy.onchange=()=>{H.fy=fy.value;history();};
  }
  initP=o.api('file_round_preview',{init:true}).then(x=>{init=x;return x;});
  return initP.then(()=>{
   if(o.hist){if(o.hist.type)H.type=o.hist.type==='PAID'?'PAID':'FREE';H.round=o.hist.round_id||null;showTab('hist');}
   else if(o.files&&o.files.length)return addFiles(o.files);}).catch(e=>{m.innerHTML='<div class="clay panel"><p class="note r">'+h(e.message)+'</p></div>';});
 }
 window.NoticeFileRound={mount,_parse30:parse30,_parse25:parse25,_thaiDate:thaiDate,_kindOf:kindOf,_dupKeys:dupKeys};
})();
