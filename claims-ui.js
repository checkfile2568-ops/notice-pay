/* 0.7.58 กลุ่มเบิกจ่าย › รายการหมาย — อ่านอย่างเดียว
 * โหลดทั้งปีงบครั้งเดียว (workbench view=CLAIMS) แล้วกรองในเครื่องทันที · จัดกลุ่มรายผู้ส่ง · เงินของกลุ่มแสดงครั้งเดียว
 * เลือกรอบเบิกแล้วเทียบ "ยอดรอบ" กับ "ยอดที่พบในทะเบียน" ให้ · ไม่มีปุ่มใดบันทึกหรือเปลี่ยนยอดเงิน */
(function(){'use strict';
 const h=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const n0=v=>Number(v||0).toLocaleString('th-TH'),baht=c=>(Number(c||0)/100).toLocaleString('th-TH',{minimumFractionDigits:2,maximumFractionDigits:2});
 const flat=v=>String(v||'').replace(/\s+/g,'').toUpperCase();
 // ลำดับ = ลำดับงานของการเงิน
 const ST=[['READY','ส่งแล้ว รอเบิก','ยังไม่อยู่ในรอบเบิก'],['ROUND','อยู่ในรอบ รอจ่าย','ยืนยันรอบแล้ว ยังไม่บันทึกจ่าย'],['PAID','เบิกจ่ายแล้ว','บันทึกจ่ายจริงแล้ว'],['CHECK','ต้องตรวจ','หลักฐานไม่ครบ'],['WAIT','ยังไม่มีผลส่ง','ยังเบิกไม่ได้'],['NOCLAIM','ไม่เบิกจ่าย','ปิดไม่เบิก']];
 const label=Object.fromEntries(ST.map(x=>[x[0],x[1]])),TYPE={F:'หมายฟรี',P:'หมายมีเงิน'};
 const cache={},waiting={};   // หน่วยความจำของแท็บนี้เท่านั้น ไม่เก็บลงเครื่อง
 // 0.7.60 โหลดเตรียมไว้หลังหน้าแรกแสดงแล้ว · เปิดหน้านี้ระหว่างเตรียมจะใช้คำขอเดียวกัน ไม่ขอซ้ำ
 function prefetch(o){const k=o.user+'|'+o.fy;if(cache[k]||waiting[k])return waiting[k]||Promise.resolve();
  const p=o.api('workbench',{view:'CLAIMS',fy:o.fy}).then(d=>{if(waiting[k]===p){cache[k]=d;delete waiting[k];}return d;},e=>{if(waiting[k]===p)delete waiting[k];throw e;});waiting[k]=p;return p;}
 function unpack(d){return d.rows.map((a,i)=>{const o={i:i};d.cols.forEach((k,j)=>o[k]=a[j]);o.reason=d.reasons[o.reason]||'';o.flat=flat(o.case_no);return o;});}
 function mount(o){
  const m=o.main,$=s=>m.querySelector(s),date=v=>o.date(v)||'—',key=()=>o.user+'|'+V.fy;
  const V={fy:o.fy,type:'',state:'',q:'',officer:'',round:'',open:{},more:{}};let D=null,R=[],seq=0;
  m.innerHTML='<div class="cl"><header class="top clay cl-top"><h2>รายการหมาย</h2><div class="cl-src"><label>ปีงบประมาณ <input id="clFy" class="inp" inputmode="numeric" maxlength="4" value="'+h(o.fy)+'"></label><span id="clAt" class="tiny muted" role="status" aria-live="polite"></span><button type="button" class="btn btn-sm" id="clReload">โหลดใหม่</button></div></header>'+
   '<p id="clErr" class="note r hidden" role="alert"></p><div id="clBody"><section class="clay panel"><span class="spin"></span> กำลังโหลดรายการหมายทั้งปีงบ… โหลดครั้งเดียว จากนั้นค้นและกรองได้ทันที</section></div></div>';
  const match=(r,skip)=>(!V.type||r.type===V.type)&&(skip==='state'||!V.state||r.state===V.state)&&(!V.officer||r.officer_id===V.officer)&&(!V.round||r.rounds.includes(V.round))&&
   (!V.q||r.flat.includes(flat(V.q))||r.receipts.some(x=>flat(x).includes(flat(V.q))));
  const sum=rows=>rows.reduce((a,r)=>a+(Number(r.amount_c)||0),0),pill=(s,t)=>'<span class="cl-pill cl-'+s+'">'+h(t||label[s])+'</span>';
  const rd=id=>D.rounds.find(r=>r.id===id),name=id=>D.officers[id]||id||'ไม่ระบุผู้ส่ง',filtered=()=>!!(V.type||V.state||V.q||V.officer||V.round);
  function tiles(){const base=R.filter(r=>match(r,'state'));
   $('#clTiles').innerHTML='<button type="button" class="cl-tile cl-t-all'+(!V.state?' on':'')+'" data-cl-state="" aria-pressed="'+!V.state+'"><span>ทั้งหมด</span><b>'+n0(base.length)+'</b><small>ฉบับ</small></button>'+ST.map(([k,l,s])=>{const rows=base.filter(r=>r.state===k);if(k==='NOCLAIM'&&!rows.length)return '';
    return '<button type="button" class="cl-tile cl-t-'+k+(V.state===k?' on':'')+'" data-cl-state="'+k+'" aria-pressed="'+(V.state===k)+'"><span>'+h(l)+'</span><b>'+n0(rows.length)+'</b><small>'+(['READY','ROUND','PAID'].includes(k)?(k==='READY'?'ประมาณ ':'')+baht(sum(rows))+' บาท':h(s))+'</small></button>';}).join('');
   m.querySelectorAll('[data-cl-state]').forEach(b=>b.onclick=()=>{V.state=V.state===b.dataset.clState?'':b.dataset.clState;draw();});
   m.querySelectorAll('[data-cl-type]').forEach(b=>{const on=b.dataset.clType===V.type;b.classList.toggle('btn-g',on);b.setAttribute('aria-pressed',String(on));});}
  function roundCheck(){const r=V.round&&rd(V.round),box=$('#clRoundCheck');if(!r){box.innerHTML='';return;}
   const itemC=r.ok_c+r.miss_c+r.adj_c,same=itemC===r.total_c&&!r.miss_n;
   box.innerHTML='<div class="cl-rc '+(same?'ok':'warn')+'"><div><b>'+(same?'✓ ยอดรอบตรงกับรายการ และพบในทะเบียนครบ':itemC!==r.total_c?'ยอดรายการไม่ตรงกับยอดรอบ':'พบในทะเบียนไม่ครบ '+n0(r.miss_n)+' รายการ')+'</b><span>รอบ '+h(date(r.date))+' · '+TYPE[r.type]+' · '+h(r.id)+' · '+(r.state==='PAID'?'บันทึกจ่ายแล้ว'+(r.paid?' '+h(date(r.paid)):''):'ยังไม่บันทึกจ่าย')+'</span></div>'+
    '<dl><div><dt>ยอดรอบ</dt><dd>'+baht(r.total_c)+'</dd></div><div><dt>พบในทะเบียน '+n0(r.ok_n)+' รายการ</dt><dd>'+baht(r.ok_c)+'</dd></div>'+(r.miss_n?'<div><dt>ไม่พบ '+n0(r.miss_n)+' รายการ</dt><dd>'+baht(r.miss_c)+'</dd></div>':'')+(r.adj_c?'<div><dt>ปรับยอด</dt><dd>'+baht(r.adj_c)+'</dd></div>':'')+(itemC!==r.total_c?'<div><dt>ส่วนต่าง</dt><dd>'+baht(r.total_c-itemC)+'</dd></div>':'')+'</dl><button type="button" class="btn btn-sm" id="clRound">เปิดรอบนี้</button></div>';
   $('#clRound').onclick=()=>o.round(r.id);}
  const amt=r=>r.group?(r.amount_c?baht(r.amount_c)+'<small>กลุ่ม '+n0(r.group_n)+' ฉบับ · นับครั้งเดียว</small>':'<small>รวมในกลุ่มแล้ว</small>'):r.amount_c==null?'—':r.amount_c===0&&r.rounds.length?'<small>รวมในกลุ่มแล้ว</small>':baht(r.amount_c);
  function rowHtml(r){const open=V.more[r.uid],rs=r.rounds.map(rd);
   return '<tr class="cl-r'+(r.group?' cl-g':'')+'"><td data-l="เลขคดี"><b>'+h(r.case_no||'ไม่ระบุ')+'</b><small>'+h(TYPE[r.type])+(r.area?' · '+h(r.area):'')+'</small></td><td data-l="วันที่ส่ง">'+h(date(r.delivered))+'</td><td class="n" data-l="ยอดเบิก">'+amt(r)+'</td><td data-l="สถานะ">'+pill(r.state)+'</td><td data-l="รอบเบิก">'+(r.rounds.length?r.rounds.map((id,i)=>h(rs[i]?date(rs[i].date):id)).join('<br>'):'—')+(r.receipts.length?'<small>ใบเสร็จ '+h(r.receipts.join(', '))+'</small>':'')+'</td><td class="cl-act"><button type="button" class="btn btn-xs" data-cl-more="'+h(r.uid)+'" aria-expanded="'+!!open+'">'+(open?'ปิด':'ดูหลักฐาน')+'</button></td></tr>'+
    (open?'<tr class="cl-ev"><td colspan="6">'+evidence(r)+'</td></tr>':'');}
  function evidence(r){const mates=r.group?R.filter(x=>x.group===r.group&&x.uid!==r.uid):[];
   return '<p><b>'+h(label[r.state])+'</b> · '+h(r.reason||(r.basis==='R'?'ผูกกับรายการในรอบเบิกโดยตรง':'—'))+'</p><p class="small">'+h(r.kind||'')+' · จ่ายหมาย '+h(date(r.issued))+' · ส่งจริง '+h(date(r.delivered))+'</p>'+
    r.rounds.map(id=>{const x=rd(id);return '<p class="small">รอบ '+h(x?date(x.date):'')+' · '+h(id)+(x?' · '+(x.state==='PAID'?'บันทึกจ่ายแล้ว '+h(date(x.paid)):'ยังไม่บันทึกจ่าย'):'')+' <button type="button" class="btn btn-xs" data-cl-round="'+h(id)+'">เปิดรอบ</button></p>';}).join('')+
    (mates.length?'<p class="small">ฉบับอื่นในกลุ่มเดียวกัน: '+mates.map(x=>h(x.case_no)).join(' · ')+'</p>':'')+
    (r.basis==='F'?'':'<button type="button" class="btn btn-xs" data-cl-full="'+h(r.uid)+'">เปิดหลักฐานเต็มจากทะเบียน (ใช้เวลาสักครู่)</button><div class="cl-full"></div>');}
  function list(){const rows=R.filter(r=>match(r)),by={};rows.forEach(r=>(by[r.officer_id]=by[r.officer_id]||[]).push(r));
   const ids=Object.keys(by).sort((a,b)=>name(a).localeCompare(name(b),'th')),auto=ids.length===1||(V.q&&rows.length<=60);
   $('#clSum').innerHTML='<span>แสดง <b>'+n0(rows.length)+'</b> ฉบับ · '+n0(ids.length)+' ผู้ส่ง</span><strong class="cl-total">'+(V.state?'รวม ':'รวมทุกสถานะ ')+baht(sum(rows))+' บาท</strong><span class="cl-btns">'+(filtered()?'<button type="button" class="btn btn-sm" id="clClear">ล้างตัวกรอง</button>':'')+'<button type="button" class="btn btn-sm" id="clXls"'+(rows.length?'':' disabled')+'>ส่งออก Excel</button></span>';
   $('#clList').innerHTML=ids.length?ids.map(id=>{const L=by[id],open=V.open[id]===undefined?auto:V.open[id];
    return '<details class="clay cl-off" data-cl-off="'+h(id)+'"'+(open?' open':'')+'><summary><b>'+h(name(id))+'</b><span class="cl-mini">'+ST.map(([k])=>{const c=L.filter(r=>r.state===k).length;return c&&!V.state?pill(k,label[k]+' '+n0(c)):'';}).join('')+'</span><span class="cl-sub">'+n0(L.length)+' ฉบับ<strong>'+baht(sum(L))+'</strong></span></summary><div class="cl-in">'+(open?table(L):'')+'</div></details>';}).join(''):
    '<section class="clay panel cl-empty"><p>ไม่พบหมายตามตัวกรองนี้</p>'+(filtered()?'<button type="button" class="btn btn-g" id="clClear2">ล้างตัวกรอง แสดงทั้งหมด</button>':'')+'</section>';
   [$('#clClear'),$('#clClear2')].forEach(b=>{if(b)b.onclick=()=>{Object.assign(V,{type:'',state:'',q:'',officer:'',round:'',open:{}});$('#clQ').value='';$('#clOfficer').value='';$('#clRoundSel').value='';draw();};});
   $('#clXls').onclick=()=>xls(rows);
   m.querySelectorAll('[data-cl-off]').forEach(d=>{const id=d.dataset.clOff,box=d.querySelector('.cl-in');if(d.open)bindRows(box,by[id]);
    d.ontoggle=()=>{V.open[id]=d.open;if(d.open&&!box.firstChild){box.innerHTML=table(by[id]);bindRows(box,by[id]);}};});}
  const order=L=>{const best={};L.forEach(r=>{const k=r.group||r.uid;if(!best[k]||r.delivered>best[k])best[k]=r.delivered;});
   return L.slice().sort((a,b)=>{const x=a.group||a.uid,y=b.group||b.uid;return String(best[y]).localeCompare(String(best[x]))||String(x).localeCompare(String(y))||(b.amount_c||0)-(a.amount_c||0)||a.i-b.i;});};
  const table=L=>'<div class="tbl-wrap"><table class="cl-tbl"><thead><tr><th>เลขคดี / ประเภท</th><th>วันที่ส่ง</th><th class="n">ยอดเบิก (บาท)</th><th>สถานะ</th><th>รอบเบิก / ใบเสร็จ</th><th></th></tr></thead><tbody>'+order(L).map(rowHtml).join('')+'</tbody><tfoot><tr class="cl-tot"><td>รวม '+n0(L.length)+' ฉบับ</td><td></td><td class="n">'+baht(sum(L))+'</td><td colspan="3"></td></tr></tfoot></table></div>';
  function bindRows(box,L){
   box.querySelectorAll('[data-cl-more]').forEach(b=>b.onclick=()=>{const u=b.dataset.clMore;V.more[u]=!V.more[u];box.innerHTML=table(L);bindRows(box,L);const again=[...box.querySelectorAll('[data-cl-more]')].find(x=>x.dataset.clMore===u);if(again)again.focus();});
   box.querySelectorAll('[data-cl-round]').forEach(b=>b.onclick=()=>o.round(b.dataset.clRound));
   box.querySelectorAll('[data-cl-full]').forEach(b=>b.onclick=async()=>{const out=b.nextElementSibling;b.disabled=true;out.innerHTML='<span class="spin"></span> กำลังอ่านหลักฐาน…';
    try{const d=await o.api('tracking',{register_view:true,detail_uid:b.dataset.clFull});if(out.isConnected)out.innerHTML=o.detail(d.detail);}catch(e){if(out.isConnected){out.textContent=e.message;b.disabled=false;}}});}
  function xls(rows){if(!window.XLSX){o.toast('ตัวสร้าง Excel ยังโหลดไม่เสร็จ ลองอีกครั้ง');return;}
   const head=['ผู้ส่งหมาย','เลขคดี','ประเภท','พื้นที่','วันที่ส่ง','ยอดเบิก (บาท)','สถานะ','วันที่รอบ','เลขรอบ','ใบเสร็จ','หมายเหตุ'],safe=v=>/^\s*[=+@-]/.test(String(v))?"'"+v:v;
   const body=[];const by={};rows.forEach(r=>(by[r.officer_id]=by[r.officer_id]||[]).push(r));Object.keys(by).sort((a,b)=>name(a).localeCompare(name(b),'th')).forEach(id=>order(by[id]).forEach(r=>body.push([safe(name(id)),safe(r.case_no),TYPE[r.type],safe(r.area),r.delivered?date(r.delivered):'',r.amount_c==null?'':r.amount_c/100,label[r.state],r.rounds.map(x=>rd(x)?date(rd(x).date):'').join(', '),r.rounds.join(', '),safe(r.receipts.join(', ')),(r.group?'กลุ่ม '+r.group_n+' ฉบับ · ':'')+r.reason])));
   const ws=XLSX.utils.aoa_to_sheet([head].concat(body,[['รวม '+rows.length+' ฉบับ','','','','',sum(rows)/100]]));ws['!cols']=[26,16,12,18,14,14,22,16,20,18,40].map(w=>({wch:w}));
   const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'รายการหมาย');XLSX.writeFile(wb,'รายการหมาย_'+V.fy+(V.state?'_'+label[V.state].replace(/\s+/g,''):'')+(V.round?'_'+V.round:'')+'.xlsx');}
  function draw(){tiles();roundCheck();list();}
  function show(d){D=d;R=unpack(d);$('#clErr').classList.add('hidden');
   if(V.round&&!rd(V.round))V.round='';
   $('#clBody').innerHTML='<section class="clay panel cl-ctl"><div class="cl-types" role="group" aria-label="ประเภทหมาย"><button type="button" class="btn btn-sm" data-cl-type="">ทั้งสองประเภท</button><button type="button" class="btn btn-sm" data-cl-type="F">หมายฟรี</button><button type="button" class="btn btn-sm" data-cl-type="P">หมายมีเงิน</button></div><div class="cl-tiles" id="clTiles" role="group" aria-label="สถานะเงิน"></div>'+
    '<div class="cl-find"><label>ค้นเลขคดี / ใบเสร็จ<input id="clQ" class="inp" type="search" autocomplete="off" placeholder="พิมพ์เลขคดี เห็นผลทันที"></label><label>ผู้ส่งหมาย<select id="clOfficer" class="sel"><option value="">ทุกคน</option>'+Array.from(new Set(R.map(r=>r.officer_id))).sort((a,b)=>name(a).localeCompare(name(b),'th')).map(id=>'<option value="'+h(id)+'">'+h(name(id))+'</option>').join('')+'</select></label><label>ตรวจตามรอบเบิก<select id="clRoundSel" class="sel"><option value="">ทุกรอบ</option>'+d.rounds.map(r=>'<option value="'+h(r.id)+'">'+h(date(r.date))+' · '+TYPE[r.type]+' · '+baht(r.total_c)+(r.state==='PAID'?'':' · รอบันทึกจ่าย')+'</option>').join('')+'</select></label></div><div id="clRoundCheck"></div></section><div class="cl-sum clay" id="clSum" aria-live="polite"></div><div id="clList"></div>'+
    '<p class="tiny muted">หน้านี้อ่านอย่างเดียว · ยอด "รอเบิก" เป็นประมาณการตามกฎเดิม ยอดจริงดูที่รอบเบิก · ยอดของกลุ่มนับครั้งเดียว · รอบที่ตัดจากไฟล์นับเมื่อเลขคดี ผู้รับ และผู้ส่งตรงกัน</p>';
   $('#clQ').value=V.q;$('#clOfficer').value=V.officer;$('#clRoundSel').value=V.round;
   let t;$('#clQ').oninput=e=>{clearTimeout(t);t=setTimeout(()=>{if(!m.isConnected)return;V.q=e.target.value.trim();V.open={};draw();},180);};
   $('#clOfficer').onchange=e=>{V.officer=e.target.value;V.open={};draw();};
   $('#clRoundSel').onchange=e=>{V.round=e.target.value;V.state='';const r=V.round&&rd(V.round);if(r&&V.type&&V.type!==r.type)V.type='';draw();};
   m.querySelectorAll('[data-cl-type]').forEach(b=>b.onclick=()=>{V.type=b.dataset.clType;const r=V.round&&rd(V.round);if(r&&V.type&&r.type!==V.type){V.round='';$('#clRoundSel').value='';}draw();});
   draw();}
  const at=d=>'ข้อมูล ณ '+date(String(d.checked_at).slice(0,10))+' '+String(d.checked_at).slice(11,16)+' น.';
  async function load(fresh){const id=++seq,k=key(),old=cache[k];if(old&&(!D||D.fy!==V.fy)){show(old);}
   if(D&&D.fy!==V.fy){D=null;$('#clBody').innerHTML='<section class="clay panel"><span class="spin"></span> กำลังโหลดปีงบ '+h(V.fy)+'…</section>';}
   $('#clAt').textContent=old?at(old)+' · กำลังปรับให้ล่าสุด…':'กำลังโหลด…';$('#clReload').disabled=true;
   try{const w=fresh!==true&&waiting[k],d=w?await w.catch(()=>o.api('workbench',{view:'CLAIMS',fy:V.fy})):await o.api('workbench',Object.assign({view:'CLAIMS',fy:V.fy},fresh===true?{fresh:true}:{}));cache[k]=d;if(id!==seq||!m.isConnected)return;o.setFy(d.fy);const a=document.activeElement&&document.activeElement.id,pos=a==='clQ'?$('#clQ').selectionStart:0;if(a==='clQ')V.q=$('#clQ').value.trim();show(d);if(a==='clQ'){$('#clQ').focus();$('#clQ').setSelectionRange(pos,pos);}$('#clAt').textContent=at(d);}
   catch(e){if(id!==seq||!m.isConnected)return;$('#clErr').textContent='โหลดรายการหมายไม่สำเร็จ: '+e.message+(D?' · ที่แสดงอยู่เป็นข้อมูลก่อนหน้า ยังไม่ใช่ล่าสุด':' · กด "โหลดใหม่" เพื่อลองอีกครั้ง');$('#clErr').classList.remove('hidden');$('#clAt').textContent=D?at(D):'';if(!D)$('#clBody').innerHTML='';}
   finally{if(id===seq&&m.isConnected)$('#clReload').disabled=false;}}
  $('#clReload').onclick=()=>load(true);
  $('#clFy').onchange=()=>{const v=$('#clFy').value.trim();if(!/^25\d{2}$/.test(v)){$('#clErr').textContent='ระบุปีงบประมาณ พ.ศ. 4 หลัก';$('#clErr').classList.remove('hidden');return;}V.fy=v;V.round='';load();};
  const shown=cache[key()],run=load();return shown?undefined:run;   // แสดงผลที่จำไว้แล้ว ไม่ต้องให้หน้ารอ (กันหน้าจอกระพริบ)
 }
 window.NoticeClaims={mount:mount,prefetch:prefetch,clear:()=>[cache,waiting].forEach(c=>Object.keys(c).forEach(k=>delete c[k]))};
})();
