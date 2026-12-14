"use strict";
const $=s=>document.querySelector(s);
const app=$("#app"), modal=$("#modal"), cacheKey="patchbay-session-v1";
let project,cacheProblem="",dirty=false;
try {const data=localStorage.getItem(cacheKey);project=data?validateProject(JSON.parse(data)):demoProject();dirty=Boolean(data)&&localStorage.getItem(cacheKey+"-saved")!=="yes"}
catch(e){project=demoProject();cacheProblem="The previous local session could not be read. Open your saved project to recover it."}
let view="Rack",side="Front",mode=project.draft?"draft":"live",selected="",port="",wire=null,query="",filter="All",showEmpty=true,navOpen=false,patching=false;
let undoStack=[],redoStack=[],nativeDirect=false,browserHandle=null,saving=false;
let board,idx,device,point,cable,planDiff=null;
const defaultsKey="patchbay-cable-defaults";
let cableDefaults={type:"Cat 6",colour:""};
try{Object.assign(cableDefaults,JSON.parse(localStorage.getItem(defaultsKey)||"{}"))}catch{}
function sync(){
  board=project[mode]||project.live;idx=indexBoard(board);planDiff=planChanges();
  device=board.devices.find(d=>d.id===selected);
  if(!device || device.side!==side){device=board.devices.find(d=>d.side===side);selected=device?.id||"";port=""}
  point=device?.ports.find(p=>p.id===port);if(!point)port="";cable=point?idx.links.get(port):null;
}
const readOnly=()=>mode==="live"&&!!project.draft;
// In the plan, mark ports whose far end differs from the as-built record and devices that moved.
function planChanges(){
  if(mode!=="draft"||!project.draft)return null;
  const before=indexBoard(project.live),ports=new Set(),devices=new Set();
  const far=(ix,pid)=>{const c=ix.links.get(pid);return c?(peer(c,pid)||"loose:"+c.note):""};
  for(const pid of idx.ports.keys())if(far(before,pid)!==far(idx,pid))ports.add(pid);
  const liveDevices=new Map(project.live.devices.map(d=>[d.id,d]));
  for(const d of board.devices){const old=liveDevices.get(d.id);if(!old||old.u!==d.u||old.side!==d.side||old.size!==d.size)devices.add(d.id)}
  return {ports,devices};
}
function remember(message){
  try{localStorage.setItem(cacheKey,JSON.stringify(project));localStorage.setItem(cacheKey+"-saved","no");cacheProblem=""}catch(e){cacheProblem="Local recovery is unavailable. Save a project file."}
  dirty=true;render();if(message||cacheProblem)toast(cacheProblem||message);
}
function change(fn,message){
  const prev=JSON.stringify(project);
  try{fn();validateProject(project)}catch(e){project=JSON.parse(prev);sync();throw e}
  undoStack.push(prev);if(undoStack.length>40)undoStack.shift();redoStack=[];remember(message);
}
function undo(redo=false){const a=redo?redoStack:undoStack,b=redo?undoStack:redoStack;if(!a.length)return;b.push(JSON.stringify(project));project=JSON.parse(a.pop());if(!project.draft)mode="live";wire=null;remember(redo?"Change restored":"Change undone")}
let toastTimer;
function toast(msg){const n=$("#toast");n.textContent=msg;n.classList.add("on");clearTimeout(toastTimer);toastTimer=setTimeout(()=>n.classList.remove("on"),3300)}
const btn=(act,text,ic="",cls="",extra="")=>`<button type="button" class="btn ${cls}" data-act="${act}" ${extra}>${ic?icon(ic):""}${esc(text)}</button>`;
const ib=(act,label,ic,extra="")=>btn(act,"",ic,"icon-btn",`aria-label="${esc(label)}" title="${esc(label)}" ${extra}`);
const options=(values,picked)=>values.map(v=>`<option ${v===picked?"selected":""}>${esc(v)}</option>`).join("");
const dot=(colour)=>`<i class="dot" style="--dot:${hex(colour)}"></i>`;
const place=d=>d.u===null?"Unplaced":d.size===1?"U"+d.u:"U"+(d.u+d.size-1)+"–"+d.u;
const titleMap={Rack:"Rack workspace",Connections:"Connections",Plan:"Tidy up & rewire",Materials:"Cable list"};
const navs=[["Rack","Rack workspace","rack"],["Connections","Connections","cable"],["Plan","Tidy up & rewire","plan"],["Materials","Cable list","box"]];
function render(){
  sync();const active=document.activeElement,selectedFocus=active?.dataset?.pid;
  // Keep focus on the same form field across a re-render (device page fields commit as you leave them).
  const focusKey=active&&active!==document.body&&(active.dataset.dev?`[data-dev="${active.dataset.dev}"]`:active.dataset.port?`[data-port="${active.dataset.port}"]`:active.id&&app.contains(active)?"#"+active.id:"");
  const heading=view==="Device"&&device?device.code+" · "+device.name:titleMap[view],crumb=view==="Device"&&device?"Rack workspace › "+device.code:titleMap[view];
  app.innerHTML=`<div class="shell ${navOpen?"nav-open":""}"><aside class="sidebar">
    <div class="brand"><span class="brand-mark"><b></b><b></b><b></b><b></b></span>Patchbay</div>
    <div class="nav-caption">WORKSPACE</div><nav>${navs.map(([id,name,ic])=>`<button data-act="nav" data-val="${id}" class="nav ${view===id||id==="Rack"&&view==="Device"?"active":""}" ${view===id?'aria-current="page"':""}>${icon(ic)}${name}</button>`).join("")}</nav>
    <div class="nav-caption">PROJECT</div>${btn("files","Project files","folder","nav")}${btn("settings","Rack settings","settings","nav")}
    <div class="side-bottom">${btn("help","Shortcuts","key","nav")}<span class="offline"><i></i> Offline workspace</span></div>
  </aside><main><header class="top"><div class="crumb">${ib("navtoggle","Navigation","menu",'id="nav-toggle"')}${icon("folder",17)} <span>${esc(project.name)}</span> ${icon("chev",13)} <strong>${esc(crumb)}</strong></div><div class="actions">${ib("undo","Undo (Ctrl+Z)","undo",undoStack.length?"":"disabled")}${ib("redo","Redo (Ctrl+Shift+Z)","redo",redoStack.length?"":"disabled")}<i class="divider"></i>${btn("open","Open","folder","top-open")}${btn("save","Save project","save","save-btn",dirty?'title="Save changes to your portable file"':"")}</div></header>
  <div class="page"><div class="page-head"><div><div class="eyebrow ${mode==="draft"?"is-plan":""}"><i></i> ${mode==="draft"?"PLAN · NOT YET IN THE CABINET":project.draft?"AS BUILT · READ-ONLY WHILE A PLAN IS OPEN":"AS BUILT"}</div><h1>${esc(heading)}</h1><div class="sub">${esc(project.name)}<span> / </span>${esc(cabinetText(board))}</div></div><div class="actions">${view==="Device"&&device?btn("nav","Back to rack","rack","",'data-val="Rack"')+btn("duplicate","Duplicate","copy","",readOnly()?"disabled":"")+btn("deletedevice","Remove device","trash","danger",readOnly()?"disabled":""):view==="Rack"?(project.draft?"":btn("nav","Tidy up & rewire","plan","",'data-val="Plan"'))+btn("add","Add device","plus","primary",readOnly()?"disabled":""):view==="Materials"||view==="Plan"&&project.draft?btn("print","Print","print"):view==="Connections"?btn("printlabels","Print labels","label"):""}</div></div>
  ${planBar()}
  ${view==="Rack"?rackView():view==="Device"?deviceView():view==="Connections"?connectionsView():view==="Materials"?materialsView():planView()}</div></main></div>`;
  if(view==="Rack")drawRackCables();
  if(focusKey)app.querySelector(focusKey)?.focus({preventScroll:true});
  else if(selectedFocus)Array.from(app.querySelectorAll("[data-pid]")).find(b=>b.dataset.pid===selectedFocus)?.focus({preventScroll:true});
}
function planBar(){
  if(!project.draft)return "";
  if(mode!=="draft")return `<div class="modebar">${icon("info",16)}<span><b>You are viewing the as-built record.</b> It stays read-only while a plan is open.</span><div class="bar-actions">${btn("draft","Back to the plan","arrow","primary tiny")}</div></div>`;
  const wo=workOrder(),steps=wo.phases.flatMap(p=>p.steps).length;
  return `<div class="modebar is-plan">${icon("layers",16)}<span><b>You are editing the plan.</b> The as-built record stays unchanged until you apply the plan. ${wo.moved.length} ${wo.moved.length===1?"device moves":"devices move"}, ${wo.plug.length} ${wo.plug.length===1?"cable":"cables"} to patch. Changes are outlined in amber.</span><div class="bar-actions">${btn("live","View as built","","tiny")}${view==="Plan"?"":btn("nav","Work order ("+steps+" steps)","plan","tiny",'data-val="Plan"')}${btn("applydraft","Apply plan…","check","primary tiny")}${btn("discarddraft","Discard plan","","quiet tiny")}</div></div>`;
}
function cableTypeOptions(value){
  const known=Object.values(cableTypes).flat();
  return `<option ${value==="Unspecified"?"selected":""}>Unspecified</option>${Object.entries(cableTypes).map(([name,values])=>`<optgroup label="${esc(name)}">${options(values,value)}</optgroup>`).join("")}${value&&value!=="Unspecified"&&!known.includes(value)?`<option selected>${esc(value)}</option>`:""}`;
}
function patchBar(){
  if(wire){
    const existing=wire.id&&board.cables.find(c=>c.id===wire.id),far=existing&&peer(existing,wire.a);
    const what=existing?`Moving the other end of <b>${esc(endpoint(idx,wire.a))}</b> (now ${esc(far?endpoint(idx,far):existing.note||"a loose end")}).`:`From <b>${esc(endpoint(idx,wire.a))}</b>.`;
    return `<div class="wirebar">${icon("link")}<span>${what} Click the port it connects to. Switch Front / Rear to cross faces. Esc cancels.</span>${btn("pickdest","Choose from list","search","tiny")}${btn("cancelwire","Cancel","x","tiny")}</div>`;
  }
  if(!patching)return "";
  return `<div class="wirebar is-patching">${icon("link")}<span><b>Patch mode.</b> Click a port, then the port it connects to. Click a patched port to move its cable.</span><label class="inline-field">New cables <select id="def-type">${cableTypeOptions(cableDefaults.type)}</select></label><label class="inline-field">Colour <input id="def-colour" value="${esc(cableDefaults.colour)}" placeholder="Any" size="7"></label>${btn("patchmode","Done","check","tiny")}</div>`;
}
function portColour(p) {
  const c=idx.links.get(p.id);if(!c)return "";
  const other=idx.ports.get(peer(c,p.id));
  if(other)return project.legend[other.d.group]||"#53a18e";
  return hex(p.source?.fill||project.legend[c.status]||"#dba663");
}
function portDescription(d,p){
  const c=idx.links.get(p.id);
  return esc([d.code+" / "+p.label,conditionOf(p),c?(peer(c,p.id)?endpoint(idx,peer(c,p.id)):c.note||"Loose end"):"Unpatched"].join(" · "));
}
function faceplateView(d,compact){
  const rows=portRows(d),columns=rows[0].length;
  // Every rack jack shows its label; the cell widens for longer labels.
  const longest=Math.max(1,...d.ports.map(p=>p.label.length)),cell=Math.round(Math.min(48,Math.max(20,longest*5.6+7)));
  const renderCell=p=>{
    if(!p)return '<span class="port-gap" aria-hidden="true"></span>';
    const props=`data-condition="${conditionOf(p)}" data-act="port" data-pid="${p.id}" aria-label="${portDescription(d,p)}" title="${portDescription(d,p)}"`;
    if(compact)return `<button class="mini ${p.id===port?'chosen':''} ${idx.links.has(p.id)?"wired":""} ${wire?.a===p.id?"from":""} ${planDiff?.ports.has(p.id)?"changed":""}" ${props} style="--jack:${hex(portColour(p))}"><span>${esc(p.label)}</span><i></i></button>`;
    return `<button class="port ${p.id===port?"sel":""}" ${props}><i style="--jack:${portColour(p)||"#d4dedb"}"></i>${esc(p.label)}</button>`;
  };
  return `<div class="face-scroll ${compact?"is-mini":"is-detail"}"><div class="physical-grid" style="--columns:${columns};--cell:${cell}px">${rows.map(row=>row.map(renderCell).join("")).join("")}</div></div>`;
}
function chassis(d){
  return `<div class="rack-row ${d.id===selected?"selected":""} ${planDiff?.devices.has(d.id)?"moved":""}" data-device="${d.id}" draggable="${!readOnly()}"><div class="unit" title="${esc(place(d))}">${d.u===null?"•":String(d.u).padStart(2,"0")}</div><div class="chassis" style="min-height:${61+Math.min(d.size-1,5)*32}px"><div class="rail"><i></i><i></i></div><button class="device-title" data-act="select" data-id="${d.id}" title="${esc(d.name)}"><b>${esc(d.code)}</b><span>${esc(d.name)}</span></button><div class="jacks">${faceplateView(d,true)}</div><div class="rail"><i></i><i></i></div></div></div>`;
}
function rackView(){
  const group=(text,contents)=>`<div class="rack-group"><span>${esc(text)}</span><i></i></div>${contents}`;
  const devices=board.devices.filter(d=>d.side===side);
  const placed=devices.filter(d=>d.u!==null).sort((a,b)=>b.u-a.u), spare=devices.filter(d=>d.u===null);
  let rack="";
  if(showEmpty){
    for(let u=board.height;u>=1;u--){
      const d=placed.find(d=>u===d.u+d.size-1);
      if(d)rack+=chassis(d);else if(!placed.some(d=>d.u<=u&&d.u+d.size>u))rack+=`<div class="empty-unit" data-unit="${u}"><span>${String(u).padStart(2,"0")}</span><button data-act="addhere" data-u="${u}" ${readOnly()?"disabled":""}>${icon("plus",13)} Add device at U${u}</button>${spare.length?`<button class="place-spare" data-act="place" data-u="${u}" ${readOnly()?"disabled":""}>Place unplaced…</button>`:""}</div>`;
    }
  }else{
    let last=board.height+1;
    for(const d of placed){const gap=last-(d.u+d.size);if(gap)rack+=gapRow(gap);rack+=chassis(d);last=d.u}
    if(placed.length&&last>1)rack+=gapRow(last-1);
  }
  if(spare.length)rack+=group("Unplaced · "+spare.length,spare.map(chassis).join(""));
  if(!devices.length&&!showEmpty)rack=`<div class="empty-state">${icon("rack",38)}<h3>This face is empty</h3>${btn("add","Add device","plus","",readOnly()?"disabled":"")}</div>`;
  const count=d=>board.devices.filter(x=>x.side===d).length;
  const importHint=project.source&&spare.length?`<div class="import-hint">${icon("info",16)}<span>${spare.length} unplaced on this face. Set the cabinet height and each device’s U position from the rack.</span></div>`:"";
  const lock=readOnly()?"disabled":"";
  return `<div class="work-grid"><section class="panel rack-panel ${wire?"wiring":""} ${patching?"patching":""}"><div class="panel-heading"><div class="heading-icon">${icon("rack")}</div><div><h2>Rack elevation</h2><small>${board.devices.length} devices <b>·</b> ${board.cables.length} cables</small></div>${ib("settings","Rack settings","settings")}</div>${importHint}
    <div class="rack-tools"><div class="seg">${["Front","Rear"].map(s=>`<button data-act="side" data-val="${s}" aria-pressed="${s===side}" title="Switch face (F)">${s}<em>${count(s)}</em></button>`).join("")}</div><div class="rack-tool-actions">${btn("patchmode",patching?"Stop patching":"Patch cables","link",patching?"primary tiny":"tiny",`aria-pressed="${patching}" title="Click port to port to connect (P)" ${lock}`)}${btn("range","Connect range","flip","tiny",`title="Connect many ports in order, e.g. panel 1–24 to switch 1–24 (R)" ${lock}`)}${btn("cables",showCables?"Hide cables":"Show cables","cable","tiny",`aria-pressed="${showCables}" title="Draw the cables over the rack"`)}${btn("conditions","Port status","search","tiny",'title="Find broken, disabled or unchecked ports"')}${btn("units",showEmpty?"Hide empty slots":"Show empty slots","layers","tiny",`aria-pressed="${showEmpty}"`)}</div></div>
    ${patchBar()}
    <div class="elevation ${board.standard==="10-inch"?"ten-inch":""}"><div class="rack-cap"><span>U</span><strong>${side.toUpperCase()} ELEVATION</strong><small>${board.height} U</small></div>${rack}<div class="rack-base"></div></div>
    <div class="legend"><span>Groups</span>${[...new Set(board.devices.map(d=>d.group))].filter(Boolean).map(g=>`<span>${dot(project.legend[g])}${esc(g)}</span>`).join("")}${planDiff?`<span class="legend-changed"><i class="dot"></i>Changed in plan</span>`:""}<span class="legend-tip">Hover a port to light up the other end of its cable.</span></div></section>${inspector()}</div>`;
}
function gapRow(n){return `<button class="gap-row" data-act="units" title="Show empty rack units"><i></i><span>${n}U free · show slots</span><i></i></button>`}
function inspector(){
  if(!device)return `<aside class="panel inspector"><div class="panel-heading"><h2>Inspector</h2></div><div class="empty-state">${icon("switch",32)}<p>Select a device to inspect its ports.</p></div></aside>`;
  const d=device,used=d.ports.filter(p=>idx.links.has(p.id)).length, colour=project.legend[d.group], lock=readOnly()?"disabled":"";
  return `<aside class="panel inspector"><div class="panel-heading"><h2>Device inspector</h2>${ib("opendevice","Configure device","edit",`data-id="${d.id}"`)}</div>
  <div class="inspect-body"><div class="device-caption"><div class="device-symbol">${icon(kindIcon(d.kind),23)}</div><div><strong>${esc(d.code)}</strong><small>${esc(d.kind)}</small></div></div><h3>${esc(d.name)}</h3><div class="chips"><span>${d.side}</span><span>${place(d)}</span>${d.depthMm?`<span>${d.depthMm} mm deep</span>`:""}<span>${dot(colour)}${esc(d.group)}</span></div>
  <div class="section-title">Ports ${btn("opendevice","Configure ports","grid","tiny",`data-id="${d.id}"`)}</div>
  ${faceplateView(d,false)}<small class="port-count">${used} / ${d.ports.length} in use</small>
  ${point?portDetail(lock):`<div class="port-hint">${icon("info",15)} Click a port to see where its cable goes. To connect cables, use Patch cables above the rack.</div>`}
  <div class="inspect-actions">${btn("opendevice","Configure device","edit","primary",`data-id="${d.id}"`)}${btn("range","Connect range","flip","quiet",lock)}${ib("duplicate","Duplicate device","copy",lock)}</div></div></aside>`;
}
function portDetail(lock){
  const peerId=cable&&peer(cable,port),other=idx.ports.get(peerId), label=cable?(other?endpoint(idx,peerId):cable.note||"Loose end"):"Unpatched";
  const wireLock=unavailable(point)?'disabled title="This port is unavailable for new patches"':lock;
  return `<div class="port-detail"><div class="section-title">${esc(device.code+" / "+point.label)}${ib("opendevice","Edit port","edit",`data-id="${device.id}" data-pid="${point.id}"`)}</div>
  <div class="port-facts"><span class="condition-pill" data-condition="${conditionOf(point)}">${conditionOf(point)}</span><span>${esc(point.medium==="Unknown"?"Unspecified connector":point.medium)}</span></div>
  <div class="peer">${icon(cable?"link":"plus",16)} ${esc(label)} ${other?ib("trace","Go to other end","arrow"):""}</div><small>${esc([cable?.status,point.note].filter(Boolean).join(" · "))}</small>
  ${point.source?.text?`<small class="source-note">Excel entry · ${esc(point.source.text)}</small>`:""}
  <div class="row-buttons">${cable?btn("editcable","Cable details","edit","tiny",lock):btn("wire","Connect to…","link","primary tiny",wireLock)}${cable?btn("wire","Move other end","flip","tiny",wireLock):""}${cable?btn("disconnect","Disconnect","trash","quiet tiny danger",`data-id="${cable.id}" ${lock}`):""}</div></div>`;
}
function connectionsView(){
  return `<section class="panel table-panel"><div class="filterbar"><label class="search">${icon("search",17)}<input id="search" placeholder="Search ports, devices or notes" value="${esc(query)}"></label><select id="link-filter" aria-label="Filter connections">${options(["All","Needs review","Loose ends","Buy"],filter)}</select></div><div id="connection-rows">${connectionRows()}</div></section>`;
}
function connectionRows(){
  const rows=board.cables.filter(c=>{
    const line=[endpoint(idx,c.a),c.b?endpoint(idx,c.b):"",c.note,c.status,c.type,c.colour].join(" ").toLowerCase();
    return line.includes(query.toLowerCase())&&(filter==="All"||filter==="Needs review"&&["Check on site","Single entry","Pending"].includes(c.status)||filter==="Loose ends"&&!c.b||filter==="Buy"&&c.supply==="Buy");
  });
  return `<table><thead><tr><th>From</th><th>To</th><th>Cable</th><th>Status</th><th></th></tr></thead><tbody>${rows.map(c=>`<tr><td><button class="table-link" data-act="jump" data-id="${c.a}">${esc(endpoint(idx,c.a))}</button></td><td>${c.b?`<button class="table-link" data-act="jump" data-id="${c.b}">${esc(endpoint(idx,c.b))}</button>`:esc(c.note||"Loose end")}</td><td>${esc([c.type,c.colour,c.length?c.length+" m":""].filter(Boolean).join(" · "))}</td><td><span class="status ${["Check on site","Pending","Single entry"].includes(c.status)?"warn":""}">${esc(c.status)}</span></td><td>${ib("linkedit","Cable details","edit",`data-id="${c.id}" ${readOnly()?"disabled":""}`)}</td></tr>`).join("")}</tbody></table>${!rows.length?'<div class="empty-state">No connections match this view.</div>':""}<div class="table-foot">${rows.length} connections</div>`;
}
function materialsView(){
  const groups=new Map();
  for(const c of board.cables){const key=JSON.stringify([c.supply,c.type,c.colour,c.length]);groups.set(key,(groups.get(key)||0)+1)}
  const list=[...groups].sort((a,b)=>a[0].localeCompare(b[0]));
  return `<section class="panel"><div class="panel-heading"><h2>Cable requirements</h2><small>${board.cables.filter(c=>c.supply==="Buy").length} to buy · ${board.cables.filter(c=>c.supply==="Reuse").length} to reuse</small></div><table><thead><tr><th>Source</th><th>Type</th><th>Colour</th><th>Length</th><th>Quantity</th></tr></thead><tbody>${list.map(([key,count])=>{const [s,t,c,l]=JSON.parse(key);return `<tr><td><span class="status">${s}</span></td><td>${esc(t)}</td><td>${esc(c||"Unspecified")}</td><td>${l?l+" m":"Measure"}</td><td><b>${count}</b></td></tr>`}).join("")}</tbody></table>${!list.length?'<div class="empty-state">Connect ports to build your cable list.</div>':""}<div class="table-foot">Set the length and purchase choice in Cable details.</div></section>`;
}
