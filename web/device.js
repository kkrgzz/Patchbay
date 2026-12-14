"use strict";
// Device page: edit a device and its faceplate in place. Changes apply immediately and can be undone.
let portSel=new Set(),selAnchor=null,selDevice="",addingPorts=false;
function openDevice(id,pid=""){
  const d=board.devices.find(x=>x.id===id);if(!d)return;
  selected=id;side=d.side;port=pid;view="Device";wire=null;patching=false;navOpen=false;
  selDevice=id;portSel=new Set(pid?[pid]:[]);selAnchor=pid||null;addingPorts=false;
  modal.close();render();window.scrollTo(0,0);
}
function syncSelection(){
  if(selDevice!==selected){portSel=new Set();selAnchor=null;selDevice=selected;addingPorts=false}
  if(device){const ids=new Set(device.ports.map(p=>p.id));for(const id of portSel)if(!ids.has(id))portSel.delete(id)}
}
const gridOf=d=>portRows(d).map(r=>r.map(p=>p?.id??null));
function cellOf(grid,id){for(let r=0;r<grid.length;r++){const c=grid[r].indexOf(id);if(c>=0)return [r,c]}return null}
function editDevice(fn,message){change(()=>fn(board.devices.find(x=>x.id===selected)),message)}
// Selected ports in reading order: row by row, or column by column (switches number 1 above 2).
function selectedPorts(d,order="rows"){
  const grid=gridOf(d),byId=new Map(d.ports.map(p=>[p.id,p])),out=[];
  if(order==="columns"){for(let c=0;c<grid[0].length;c++)for(const row of grid)if(row[c]&&portSel.has(row[c]))out.push(row[c])}
  else for(const row of grid)for(const id of row)if(id&&portSel.has(id))out.push(id);
  return out.map(id=>byId.get(id));
}
function nextPortLabel(d,current){
  const prefix=/^(.*?)(\d+)$/.exec(current?.label||d.ports[0]?.label||"1")?.[1]||"";
  const labels=new Set(d.ports.map(p=>p.label.toLowerCase()));
  let n=1;while(labels.has((prefix+n).toLowerCase()))n++;
  return prefix+n;
}
const splitLabel=label=>{const m=/^(.*?)(\d+)$/.exec(label||"");return m?{prefix:m[1],n:Number(m[2])}:{prefix:label||"",n:1}};
const defaultMedium=d=>d.defaultMedium||d.ports.at(-1)?.medium||"RJ45";

/* ---------- Rendering ---------- */
function deviceView(){
  const d=device;
  if(!d)return `<section class="panel"><div class="empty-state">Choose a device on the rack.</div></section>`;
  syncSelection();
  const lock=readOnly()?"disabled":"";
  const knownKinds=[...new Set([...kinds,...devicePresets.map(p=>p.kind),...board.devices.map(x=>x.kind)])];
  const input=(key,value,attrs="")=>`<input data-dev="${key}" value="${esc(value??"")}" ${attrs} ${lock}>`;
  const choose=(key,items,value)=>`<select data-dev="${key}" ${lock}>${options(items,value)}</select>`;
  const issue=depthIssue(board,d);
  const props=`<section class="panel"><div class="panel-heading"><h2>Device</h2><small>Changes save as you go · Ctrl+Z undoes</small></div><div class="device-fields">
    ${field("Label on rack",input("code",d.code,'maxlength="48"'))}${field("Description",input("name",d.name,'maxlength="120"'),false).replace('class="field ','class="field wide ')}
    ${field("Device type",input("kind",d.kind,'list="kind-list" maxlength="100"'))}
    ${field("Colour group",choose("group",Object.keys(project.legend),d.group))}${field("Mounted on",choose("side",["Front","Rear"],d.side))}
    ${field("Position (lowest U)",input("u",d.u??"",`type="number" min="1" max="${board.height}" placeholder="Unplaced"`))}${field("Height (U)",input("size",d.size,`type="number" min="1" max="${board.height}"`))}
    ${field("Depth (mm)",input("depthMm",d.depthMm??"",'type="number" min="1" max="3000" placeholder="Unknown"'))}
    </div><datalist id="kind-list">${knownKinds.map(k=>`<option value="${esc(k)}">`).join("")}</datalist>${issue?`<div class="dp-warning">${icon("info",15)} ${esc(issue.text)}</div>`:""}</section>`;
  const grid=portRows(d),cols=grid[0].length,used=d.ports.filter(p=>idx.links.has(p.id)).length;
  const slot=(p,r,c)=>{
    if(!p)return `<button class="dp-slot empty" data-act="dp-slot" data-row="${r}" data-col="${c}" title="Add a port here" aria-label="Add a port at row ${r+1}, column ${c+1}" ${lock}>${icon("plus",14)}</button>`;
    const link=idx.links.get(p.id),far=link&&peer(link,p.id);
    const tip=[d.code+" / "+p.label,p.medium==="Unknown"?"Connector not set":p.medium,conditionOf(p),link?(far?"to "+endpoint(idx,far):"loose end"):"free"].join(" · ");
    return `<button class="dp-slot ${portSel.has(p.id)?"sel":""} ${link?"wired":""}" data-act="dp-slot" data-row="${r}" data-col="${c}" data-pid="${p.id}" data-condition="${conditionOf(p)}" draggable="${!readOnly()}" title="${esc(tip)}" aria-label="${esc(tip)}" aria-pressed="${portSel.has(p.id)}" style="--jack:${link?hex(portColour(p)):"transparent"}"><b>${esc(p.label)}</b><small>${esc(p.medium==="Unknown"?"":p.medium)}</small></button>`;
  };
  const heads=`<span></span>${Array.from({length:cols},(_,c)=>`<button class="axis-heading col-head" data-act="dp-col" data-col="${c}" title="Select column ${c+1}">${c+1}</button>`).join("")}`;
  const rows=grid.map((row,r)=>`<div class="row-head"><button class="axis-heading slot-row" data-act="dp-row" data-row="${r}" title="Select every port in row ${r+1}">Row ${r+1}</button>${ib("dp-delrow","Remove row "+(r+1),"trash",`data-row="${r}" ${grid.length===1?"disabled":lock}`)}</div>${row.map((p,c)=>slot(p,r,c)).join("")}`).join("");
  const foot=`<span></span>${Array.from({length:cols},(_,c)=>ib("dp-delcol","Remove column "+(c+1),"trash",`data-col="${c}" ${cols===1?"disabled":lock}`)).join("")}`;
  const ports=`<section class="panel"><div class="panel-heading"><h2>Ports</h2><small>${d.ports.length} ports · ${used} patched</small></div>
    <div class="dp-tools">${btn("dp-add","Add ports","plus","primary tiny",`aria-pressed="${addingPorts}" ${lock}`)}${btn("dp-addrow","Add row","","tiny",lock)}${btn("dp-addcol","Add column","","tiny",lock)}<select data-dp="arrange" aria-label="Arrange ports" ${lock}><option value="">Arrange ports…</option>${options(["Single row","Odd above even","Even above odd"],"")}</select>${btn("dp-trim","Remove empty edges","","tiny quiet",lock)}${btn("dp-selectall","Select all","","tiny quiet")}</div>
    <p class="dp-hint">Click a port to select it. Shift-click selects a block, Ctrl-click adds one more. Click a row or column heading to select all of it. Drag a port to move it. Click a dashed slot to add a port.</p>
    <div class="dp-scroll"><div class="dp-grid" style="--columns:${cols}">${heads}${rows}${foot}</div></div></section>`;
  return `<div class="device-page"><div class="device-main">${props}${ports}</div><aside class="panel side-panel">${addingPorts?addPortsPanel(d):selectionPanel(d,lock)}</aside></div>`;
}
function addPortsPanel(d){
  const last=splitLabel(d.ports.length?orderedPorts(d).at(-1).label:"0"),grid=portRows(d);
  const where=d.ports.length?[...grid.map((_,r)=>[String(r),"End of row "+(r+1)]),["new","A new row"]]:[["0","Row 1"]];
  const lastRow=grid.findLastIndex(row=>row.some(Boolean));
  return `<div class="panel-heading"><h2>Add ports</h2></div><div class="side-body"><div class="fields">
    ${field("How many",'<input id="dp-n" type="number" min="1" max="256" value="8">')}${field("Connector",`<select id="dp-medium">${options(media,defaultMedium(d))}</select>`)}
    ${field("Label prefix",`<input id="dp-aprefix" value="${esc(last.prefix)}" placeholder="None">`)}${field("First number",`<input id="dp-astart" type="number" min="0" value="${last.n+(d.ports.length?1:0)}">`)}
    ${field("Where",`<select id="dp-where">${where.map(([v,t])=>`<option value="${v}" ${v===String(Math.max(0,lastRow))?"selected":""}>${t}</option>`).join("")}</select>`,true)}
    <div class="helptext" id="dp-add-preview"></div></div><div class="row-buttons">${btn("dp-addgo","Add ports","plus","primary")}${btn("dp-addcancel","Cancel","","quiet")}</div></div>`;
}
function selectionPanel(d,lock){
  const sel=selectedPorts(d),n=sel.length;
  if(!n){
    const byMedium={},byCondition={};
    for(const p of d.ports){byMedium[p.medium]=(byMedium[p.medium]||0)+1;byCondition[conditionOf(p)]=(byCondition[conditionOf(p)]||0)+1}
    const list=o=>Object.entries(o).map(([k,v])=>`<li><span>${esc(k==="Unknown"?"Not set":k)}</span><b>${v}</b></li>`).join("");
    return `<div class="panel-heading"><h2>Selection</h2></div><div class="side-body"><p class="helptext">Select one port to edit it, or several to change their connector, condition or numbering together.</p>
      ${d.ports.length?`<div><div class="section-title">Connectors</div><ul class="tally">${list(byMedium)}</ul></div><div><div class="section-title">Condition</div><ul class="tally">${list(byCondition)}</ul></div>`:'<p class="helptext">This device has no ports yet. Use Add ports.</p>'}</div>`;
  }
  const same=key=>{const v=sel.map(key);return v.every(x=>x===v[0])?v[0]:""};
  const pick=(key,items,value)=>`<select data-port="${key}" ${lock}>${value?"":'<option value="" selected>Mixed · keep</option>'}${options(items,value)}</select>`;
  if(n===1){
    const p=sel[0],link=idx.links.get(p.id),far=link&&peer(link,p.id);
    const conn=link?`<div class="conn-box"><small>Connected to</small><div class="peer">${icon("link",16)} ${esc(far?endpoint(idx,far):link.note||"a loose end")}</div><small>${esc([leadText(link)||"Lead not described",link.status].join(" · "))}</small><div class="row-buttons">${far?btn("dp-trace","Go to other end","arrow","tiny"):""}${btn("linkedit","Cable details","edit","tiny",`data-id="${link.id}" ${lock}`)}${btn("disconnect","Disconnect","trash","tiny quiet danger",`data-id="${link.id}" ${lock}`)}</div></div>`
      :`<div class="conn-box"><small>Not connected</small><div class="row-buttons">${btn("dp-connect","Connect on the rack","link","primary tiny",unavailable(p)?"disabled":lock)}</div></div>`;
    return `<div class="panel-heading"><h2>Port ${esc(p.label)}</h2></div><div class="side-body"><div class="fields">
      ${field("Label",`<input data-port="label" value="${esc(p.label)}" maxlength="100" ${lock}>`)}${field("Connector",pick("medium",media,p.medium))}
      ${field("Condition",pick("condition",portConditions,conditionOf(p)),true)}${field("Notes",`<textarea data-port="note" placeholder="Fault, test result or reason for disabling" ${lock}>${esc(p.note)}</textarea>`,true)}</div>
      ${conn}<div class="row-buttons">${btn("dp-gap","Insert gap before","","tiny",lock)}${btn("dp-remove","Remove port","trash","tiny danger",link?'disabled title="Disconnect the cable first"':lock)}</div></div>`;
  }
  const first=splitLabel(sel[0].label),wired=sel.filter(p=>idx.links.has(p.id));
  return `<div class="panel-heading"><h2>${n} ports selected</h2>${btn("dp-clear","Clear","x","tiny quiet")}</div><div class="side-body"><p class="helptext">${esc(portList([...sel].sort(naturalOrder).map(p=>p.label)))}</p>
    <div class="fields">${field("Connector",pick("medium",media,same(p=>p.medium)))}${field("Condition",pick("condition",portConditions,same(conditionOf)))}</div>
    <div class="rename"><div class="section-title">Renumber</div><div class="fields">${field("Prefix",`<input id="dp-rprefix" value="${esc(first.prefix)}" placeholder="None">`)}${field("Start at",`<input id="dp-rstart" type="number" min="0" value="${first.n}">`)}
    ${field("Order",`<select id="dp-order"><option value="rows">Row by row (1 2 3 …)</option><option value="columns">Column by column (1 above 2)</option></select>`,true)}</div>
    <div class="helptext" id="dp-preview"></div>${btn("dp-rename","Renumber "+n+" ports","flip","tiny",lock)}</div>
    <div class="row-buttons">${btn("dp-remove","Remove "+n+" ports","trash","tiny danger",wired.length?`disabled title="Disconnect ${esc(portList(wired.map(p=>p.label)))} first"`:lock)}</div>
    ${wired.length?`<small class="helptext">${wired.length} of them ${wired.length===1?"is":"are"} patched; disconnect before removing.</small>`:""}</div>`;
}
function updatePreviews(){
  const d=device;if(!d||view!=="Device")return;
  const rp=$("#dp-preview");
  if(rp){const labels=renameLabels(d);rp.textContent=labels.length>4?labels.slice(0,3).join(", ")+" … "+labels.at(-1):labels.join(", ")}
  const ap=$("#dp-add-preview");
  if(ap){const n=Number($("#dp-n").value)||0,pre=$("#dp-aprefix").value.trim(),s=Number($("#dp-astart").value)||0;ap.textContent=n>0?`Adds ${pre}${s}${n>1?" to "+pre+(s+n-1):""}.`:""}
}
function renameLabels(d){
  const prefix=($("#dp-rprefix")?.value||"").trim(),start=Number($("#dp-rstart")?.value),order=$("#dp-order")?.value||"rows";
  return selectedPorts(d,order).map((p,i)=>prefix+((Number.isFinite(start)?start:1)+i));
}

/* ---------- Changes ---------- */
function commitDevice(key,raw){
  const value=String(raw).trim(),names={code:"Label",name:"Description",kind:"Device type",group:"Colour group",side:"Face",u:"Position",size:"Height",depthMm:"Depth"};
  editDevice(d=>{
    if(key==="code"){if(!value)throw Error("The label cannot be empty.");if(board.devices.some(x=>x.id!==d.id&&x.code.toLowerCase()===value.toLowerCase()))throw Error("Another device already uses the label "+value+".");d.code=value}
    else if(key==="name"){if(!value)throw Error("Enter a description.");d.name=value}
    else if(key==="kind"){if(!value)throw Error("Enter a device type.");d.kind=value}
    else if(key==="group")d.group=value;
    else if(key==="side"){d.side=value;side=value}
    else if(key==="u"){d.u=value?Number(value):null;if(d.u!==null&&!Number.isInteger(d.u))throw Error("Enter a whole rack unit.")}
    else if(key==="size"){d.size=Number(value);if(!Number.isInteger(d.size)||d.size<1)throw Error("Enter the height in whole rack units.")}
    else if(key==="depthMm"){if(value)d.depthMm=Number(value);else delete d.depthMm}
    const problem=collision(board,d);if(problem)throw Error(problem);
  },names[key]+" saved");
  if(["side","u","size","depthMm"].includes(key))warnDepth(selected);
}
function commitPorts(key,value){
  if(key!=="label"&&key!=="note"&&value==="")return;
  const n=portSel.size;
  editDevice(d=>{
    for(const p of d.ports.filter(p=>portSel.has(p.id))){
      if(key==="label"){const v=value.trim();if(!v)throw Error("A port needs a label.");if(d.ports.some(q=>q.id!==p.id&&q.label.trim().toLowerCase()===v.toLowerCase()))throw Error(d.code+" already has a port "+v+".");p.label=v}
      else if(key==="medium")p.medium=value;
      else if(key==="condition"){if(value==="Unknown")delete p.condition;else p.condition=value}
      else if(key==="note")p.note=value;
    }
  },n===1?"Port saved":n+" ports updated");
}
function addPortAt(r,c){
  editDevice(d=>{
    const g=gridOf(d),prev=d.ports.find(p=>p.id===selAnchor);
    const p={id:ID(),label:nextPortLabel(d,prev),medium:prev?.medium||defaultMedium(d),note:""};
    d.ports.push(p);g[r][c]=p.id;setPortGrid(d,g);portSel=new Set([p.id]);selAnchor=p.id;
  },"Port added · type a new label on the right if needed");
}
function addPorts(){
  const n=Number($("#dp-n").value),medium=$("#dp-medium").value,prefix=$("#dp-aprefix").value.trim(),first=Number($("#dp-astart").value),where=$("#dp-where").value;
  if(!Number.isInteger(n)||n<1||n>256)throw Error("Enter how many ports to add, from 1 to 256.");
  if(!Number.isInteger(first)||first<0)throw Error("Enter the first number.");
  editDevice(d=>{
    const labels=Array.from({length:n},(_,i)=>prefix+(first+i)),used=new Set(d.ports.map(p=>p.label.trim().toLowerCase()));
    const dup=labels.find(l=>used.has(l.toLowerCase()));if(dup)throw Error("Port "+dup+" already exists. Change the prefix or the first number.");
    const g=gridOf(d);let r=Number(where);
    if(where==="new"){if(g.length>=64)throw Error("A faceplate holds up to 64 rows.");g.push(Array(g[0].length).fill(null));r=g.length-1}
    const at=g[r].findLastIndex(Boolean)+1;
    if(at+n>256)throw Error("A row holds up to 256 ports. Add the rest to a new row.");
    while(g[0].length<at+n)g.forEach(row=>row.push(null));
    const ports=labels.map(label=>({id:ID(),label,medium,note:""}));
    d.ports.push(...ports);ports.forEach((p,i)=>g[r][at+i]=p.id);setPortGrid(d,g);d.defaultMedium=medium;
    portSel=new Set(ports.map(p=>p.id));selAnchor=ports[0].id;addingPorts=false;
  },n===1?"1 port added":n+" ports added");
}
function removeAxis(axis,i){
  const g=gridOf(device),ids=(axis==="row"?g[i]:g.map(row=>row[i])).filter(Boolean);
  const ports=orderedPorts(device).filter(p=>ids.includes(p.id)),wired=ports.filter(p=>idx.links.has(p.id));
  if(wired.length)throw Error(`Disconnect ${portList(wired.map(p=>p.label))} first, or drag ${wired.length===1?"it":"them"} to another ${axis}.`);
  const go=()=>editDevice(d=>{const g=gridOf(d);if(axis==="row")g.splice(i,1);else g.forEach(row=>row.splice(i,1));d.ports=d.ports.filter(p=>!ids.includes(p.id));setPortGrid(d,g)},(axis==="row"?"Row ":"Column ")+(i+1)+" removed");
  if(ports.length)ask(`Remove ${axis} ${i+1}?`,`This also removes ${ports.length===1?"port":ports.length+" ports"} ${portList(ports.map(p=>p.label))}. Undo is available.`,"Remove "+axis,go);
  else go();
}
function removePorts(){
  const sel=selectedPorts(device),wired=sel.filter(p=>idx.links.has(p.id));
  if(!sel.length)return;
  if(wired.length)throw Error("Disconnect "+portList(wired.map(p=>p.label))+" first.");
  const ids=new Set(sel.map(p=>p.id));
  const go=()=>editDevice(d=>{const g=gridOf(d).map(row=>row.map(id=>ids.has(id)?null:id));d.ports=d.ports.filter(p=>!ids.has(p.id));setPortGrid(d,g);portSel=new Set()},sel.length===1?"Port "+sel[0].label+" removed":sel.length+" ports removed");
  if(sel.length>1)ask(`Remove ${sel.length} ports?`,`${portList(sel.map(p=>p.label))} will be removed from ${device.code}. Undo is available.`,"Remove ports",go);
  else go();
}
function renamePorts(){
  const d=device,order=$("#dp-order").value,sel=selectedPorts(d,order),labels=renameLabels(d);
  if(!Number.isInteger(Number($("#dp-rstart").value)))throw Error("Enter a whole start number.");
  const others=new Set(d.ports.filter(p=>!portSel.has(p.id)).map(p=>p.label.trim().toLowerCase()));
  const dup=labels.find(l=>others.has(l.toLowerCase()));if(dup)throw Error(d.code+" already has a port "+dup+" outside the selection.");
  editDevice(x=>{const byId=new Map(x.ports.map(p=>[p.id,p]));sel.forEach((p,i)=>byId.get(p.id).label=labels[i])},sel.length+" ports renumbered");
}
function moveSlot(id,r,c){
  editDevice(d=>{const g=gridOf(d),from=cellOf(g,id);if(!from)return;[g[from[0]][from[1]],g[r][c]]=[g[r][c],g[from[0]][from[1]]];setPortGrid(d,g)},"Port moved");
}
function deviceAction(act,el,ev){
  const d=device;if(!d)return;
  const r=Number(el.dataset.row),c=Number(el.dataset.col);
  switch(act){
    case "dp-slot":{
      const id=el.dataset.pid;addingPorts=false;
      if(!id){if(!readOnly())addPortAt(r,c);return}
      const g=gridOf(d),a=selAnchor&&cellOf(g,selAnchor);
      if(ev?.shiftKey&&a){portSel=new Set();for(let i=Math.min(a[0],r);i<=Math.max(a[0],r);i++)for(let j=Math.min(a[1],c);j<=Math.max(a[1],c);j++)if(g[i][j])portSel.add(g[i][j])}
      else if(ev?.ctrlKey||ev?.metaKey){if(portSel.has(id))portSel.delete(id);else portSel.add(id);selAnchor=id}
      else{portSel=new Set([id]);selAnchor=id}
      port=portSel.size===1?[...portSel][0]:"";render();return;
    }
    case "dp-row":case "dp-col":{
      const g=gridOf(d),ids=(act==="dp-row"?g[r]:g.map(row=>row[c])).filter(Boolean);
      if(!ev?.shiftKey&&!ev?.ctrlKey&&!ev?.metaKey)portSel=new Set();
      ids.forEach(id=>portSel.add(id));selAnchor=ids[0]||selAnchor;addingPorts=false;render();return;
    }
    case "dp-selectall":portSel=new Set(d.ports.map(p=>p.id));selAnchor=orderedPorts(d)[0]?.id||null;addingPorts=false;render();return;
    case "dp-clear":portSel=new Set();render();return;
    case "dp-add":addingPorts=!addingPorts;render();$("#dp-n")?.select();updatePreviews();return;
    case "dp-addcancel":addingPorts=false;render();return;
    case "dp-addgo":addPorts();return;
    case "dp-addrow":editDevice(x=>{const g=gridOf(x);if(g.length>=64)throw Error("A faceplate holds up to 64 rows.");g.push(Array(g[0].length).fill(null));setPortGrid(x,g)},"Row added · click its dashed slots to add ports");return;
    case "dp-addcol":editDevice(x=>{const g=gridOf(x);if(g[0].length>=256)throw Error("A faceplate holds up to 256 columns.");g.forEach(row=>row.push(null));setPortGrid(x,g)},"Column added");return;
    case "dp-delrow":removeAxis("row",r);return;
    case "dp-delcol":removeAxis("column",c);return;
    case "dp-trim":editDevice(x=>{const g=gridOf(x);
      while(g.length>1&&g.at(-1).every(id=>!id))g.pop();while(g.length>1&&g[0].every(id=>!id))g.shift();
      while(g[0].length>1&&g.every(row=>!row.at(-1)))g.forEach(row=>row.pop());while(g[0].length>1&&g.every(row=>!row[0]))g.forEach(row=>row.shift());
      setPortGrid(x,g)},"Empty edges removed");return;
    case "dp-gap":{const p=selectedPorts(d)[0];if(!p)return;editDevice(x=>{const g=gridOf(x),[pr,pc]=cellOf(g,p.id),row=g[pr];if(row.at(-1)){if(row.length>=256)throw Error("A faceplate holds up to 256 columns.");g.forEach(rw=>rw.push(null))}row.splice(pc,0,null);row.pop();setPortGrid(x,g)},"Gap inserted before "+p.label);return}
    case "dp-remove":removePorts();return;
    case "dp-rename":renamePorts();return;
    case "dp-trace":{const p=selectedPorts(d)[0],link=p&&idx.links.get(p.id),far=link&&peer(link,p.id);if(far)openDevice(idx.ports.get(far).d.id,far);return}
    case "dp-connect":{const p=selectedPorts(d)[0];if(!p)return;view="Rack";startWire(p.id);window.scrollTo(0,0);return}
  }
}
// Field edits commit when a field is left, after focus has moved, so tabbing through the form keeps working.
document.addEventListener("change",e=>{
  if(view!=="Device")return;
  const t=e.target,run=fn=>setTimeout(()=>{try{fn()}catch(err){toast(err.message||String(err));render()}});
  if(t.dataset.dev)run(()=>commitDevice(t.dataset.dev,t.value));
  else if(t.dataset.port)run(()=>commitPorts(t.dataset.port,t.value));
  else if(t.dataset.dp==="arrange"&&t.value)run(()=>editDevice(d=>{d.ports.sort(naturalOrder);d.layout=t.value;delete d.faceplate;delete d.sourceLayout;for(const p of d.ports){delete p.row;delete p.col}},"Ports arranged: "+t.value.toLowerCase()));
  else updatePreviews();
});
document.addEventListener("input",e=>{if(view==="Device"&&/^dp-/.test(e.target.id||""))updatePreviews()});
document.addEventListener("keydown",e=>{
  if(view!=="Device"||modal.open||e.target.closest("input,textarea,select"))return;
  if((e.key==="Delete"||e.key==="Backspace")&&portSel.size&&!readOnly()){e.preventDefault();try{removePorts()}catch(err){toast(err.message)}}
  else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="a"&&device){e.preventDefault();portSel=new Set(device.ports.map(p=>p.id));render()}
  else if(e.key==="Escape"&&(portSel.size||addingPorts)){e.stopImmediatePropagation();portSel=new Set();addingPorts=false;render()}
},true);
document.addEventListener("dragstart",e=>{const s=e.target.closest?.(".dp-slot[data-pid]");if(!s||readOnly())return;e.dataTransfer.setData("application/x-patchbay-port",s.dataset.pid);e.dataTransfer.effectAllowed="move"});
document.addEventListener("dragover",e=>{if(e.target.closest?.(".dp-slot")&&e.dataTransfer.types.includes("application/x-patchbay-port"))e.preventDefault()});
document.addEventListener("drop",e=>{
  const s=e.target.closest?.(".dp-slot"),id=e.dataTransfer.getData("application/x-patchbay-port");
  if(!s||!id||readOnly())return;e.preventDefault();
  try{moveSlot(id,Number(s.dataset.row),Number(s.dataset.col))}catch(err){toast(err.message)}
});
