"use strict";
let formHandler=null;
const field=(label,html,full=false)=>`<label class="field ${full?"full":""}"><span>${esc(label)}</span>${html}</label>`;
const inp=(n,v="",attrs="")=>`<input name="${n}" value="${esc(v)}" ${attrs}>`;
const sel=(n,items,v)=>`<select name="${n}">${options(items,v)}</select>`;
function dialog(title,body,submit="",handler=null,extra=""){
  modal.classList.remove("wide-layout");
  formHandler=handler;
  $("#dialog-body").innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2>${ib("close","Close","x")}</div><form id="editor"><div class="dialog-body">${body}<div class="form-error" role="alert"></div></div>${submit?`<div class="dialog-foot">${extra}${btn("close","Cancel")}<button class="btn primary" type="submit">${esc(submit)}</button></div>`:""}</form>`;
  modal.setAttribute("aria-labelledby","dialog-title");
  if(!modal.open)modal.showModal();
  const input=modal.querySelector(".dialog-body input:not([type=color]),.dialog-body select,.dialog-body button");
  input?.focus({preventScroll:true});
}
function ask(title,message,action,fn){dialog(title,`<p>${esc(message)}</p>`,action,()=>{modal.close();fn()})}
function protective(action){if(!dirty){action();return}ask("Switch project?","Save a project file to keep your current changes before switching. Opening another project replaces this local session.","Switch project",action)}
function loadProject(p){
  validateProject(p);project=p;mode=p.draft?"draft":"live";side="Front";selected="";port="";wire=null;view="Rack";query="";filter="All";showEmpty=true;patching=false;
  nativeDirect=false;browserHandle=null;undoStack=[];redoStack=[];navOpen=false;modal.close();remember("Project opened");dirty=false;
}
function freshCode(d){let n=2,code=d.code+"-2";while(board.devices.some(x=>x.code.toLowerCase()===code.toLowerCase()))code=d.code+"-"+(++n);return code}
let lastPreset="pp24";
function nextCode(prefix){let n=1;while(board.devices.some(x=>x.code.toLowerCase()===(prefix+n).toLowerCase()))n++;return prefix+n}
function freeUnit(size,face,skip=null){
  for(let u=board.height-size+1;u>=1;u--)if(!collision(board,{id:skip,side:face,u,size}))return u;
  return "";
}
function guessGroup(name){const keys=Object.keys(project.legend);return keys.includes(name)?name:keys[0]}
function deviceForm(action="add",at=null){
  if(readOnly())return;
  const editing=action==="edit",source=action==="add"?null:device;
  const knownKinds=[...new Set([...kinds,...devicePresets.map(p=>p.kind),...board.devices.map(d=>d.kind)])];
  const presetsHere=devicePresets.filter(p=>!p.std||p.std===(board.standard||"19-inch"));
  const preset=!source&&(presetsHere.find(p=>p.id===lastPreset)||presetsHere[0]);
  const startSide=source?.side||side, startSize=source?.size||preset.size;
  const startU=at??(editing?source.u:freeUnit(startSize,startSide));
  const code=source?(editing?source.code:freshCode(source)):nextCode(preset.prefix);
  const name=source?.name||(preset?preset.name.split(" · ")[0]:"");
  const fields=[];
  if(!source)fields.push(field("What are you adding?",`<select name="preset">${presetsHere.map(p=>`<option value="${p.id}" ${p.id===preset.id?"selected":""}>${esc(p.name)}</option>`).join("")}<option value="custom">Something else (choose ports myself)…</option></select>`,true),
    `<div class="helptext preset-summary full" id="preset-summary">${esc(presetSummary(preset))}. Double-click the device later to change its ports.</div>`);
  fields.push(
    field("Label on rack",inp("code",code,`required maxlength="48" placeholder="e.g. SW2" ${source?"":`data-auto="${esc(code)}"`}`)),
    field("Description",inp("name",name,`required maxlength="120" placeholder="e.g. Access switch" ${source?"":`data-auto="${esc(name)}"`}`)),
    field("Mounted on",sel("side",["Front","Rear"],startSide)),
    field("Position (lowest U)",inp("u",startU,`type="number" min="1" max="${board.height}" placeholder="Unplaced" ${source||at!=null?"":`data-auto="${startU}"`}`)),
    field("Height (U)",inp("size",startSize,`type="number" required min="1" max="${board.height}"`)),
    field("Depth (mm)",inp("depthMm",source?source.depthMm??"":preset.depth??"",`type="number" min="1" max="3000" step="1" placeholder="Unknown" ${source?"":`data-auto="${preset.depth??""}"`}`)),
    field("Colour group",sel("group",Object.keys(project.legend),source?.group||guessGroup(preset.group))),
    field("Device type",`<select name="kind">${options(knownKinds,source?.kind||preset.kind)}<option value="__new_kind__">Custom device type…</option></select>`),
    `<label class="field" id="custom-kind-field" hidden><span>Custom device type</span>${inp("customKind","",'disabled maxlength="100" placeholder="e.g. Audio interface"')}</label>`
  );
  if(!source){
    fields.push(`<div class="form-pair" data-custom-fields hidden>${field("Port arrangement",sel("layout",layouts,"Odd above even"),true)}
      <div data-auto-fields class="form-pair">${field("Number of ports",inp("count",24,'type="number" min="0" max="256" required'))}${field("Label prefix (optional)",inp("prefix","",'placeholder="e.g. A for A1, A2…"'))}</div>
      <div data-grid-fields class="form-pair" hidden>${field("Rows",inp("rows",2,'type="number" min="1" max="64" required disabled'))}${field("Columns",inp("columns",8,'type="number" min="1" max="256" required disabled'))}</div>
      ${field("Connector",sel("medium",media,"RJ45"),true)}</div>`);
  }else{
    const rows=portRows(source);
    fields.push(`<div class="device-ports-summary"><span>Copies ${source.ports.length} ports in ${rows.length} ${rows.length===1?"row":"rows"} × ${rows[0].length} columns, without cables.</span></div>`);
  }
  dialog(editing?"Edit device":source?"Duplicate device":at!=null?"Add device at U"+at:"Add device",`<div class="fields" ${source?"":"data-device-form"}>${fields.join("")}</div>`,editing?"Save device":"Add device",f=>{
    const get=n=>String(f.get(n)||"").trim();
    const code=get("code"),kind=get("kind")==="__new_kind__"?get("customKind"):get("kind");
    if(!code||!kind||!get("name"))throw Error("Enter a label, type and description.");
    if(board.devices.some(x=>x.id!==(editing?source.id:null)&&x.code.toLowerCase()===code.toLowerCase()))throw Error("Another device already uses the label "+code+".");
    const common={code,name:get("name"),kind,side:get("side"),group:get("group"),size:Number(get("size")),u:get("u")?Number(get("u")):null};
    const depthMm=get("depthMm")?Number(get("depthMm")):null;
    if(depthMm!==null&&(!Number.isSafeInteger(depthMm)||depthMm<1||depthMm>3000))throw Error("Enter the device depth in whole millimetres, or leave it empty.");
    let next;
    if(source){
      next=Object.assign(clone(source),common);
      if(!editing){
        next.id=ID();
        for(const p of next.ports){p.id=ID();delete p.source;delete p.condition;p.note=""}
      }
    }else{
      const chosen=devicePresets.find(p=>p.id===get("preset"));
      if(chosen){
        lastPreset=chosen.id;
        next=presetDevice(chosen,code,common.name,kind,common.side,common.group,common.u,common.size);
      }else{
        lastPreset="custom";
        const custom=get("layout")==="Custom grid";
        const labels=custom?[]:Array.from({length:Number(get("count"))},(_,i)=>get("prefix")+(i+1));
        next=makeDevice(code,common.name,kind,common.side,common.group,labels,get("layout"),common.u,common.size,get("medium"));
        next.defaultMedium=get("medium");
        if(custom)next.faceplate={rows:Number(get("rows")),columns:Number(get("columns"))};
      }
    }
    if(depthMm===null)delete next.depthMm;else next.depthMm=depthMm;
    const overlap=collision(board,next);if(overlap)throw Error(overlap);
    change(()=>{if(editing)board.devices[board.devices.findIndex(x=>x.id===next.id)]=next;else board.devices.push(next);side=next.side;selected=next.id;port=""},editing?"Device updated":next.code+" added"+(next.u?" at U"+next.u:""));
    modal.close();
    warnDepth(next.id);
    if(!source&&next.layout==="Custom grid"&&!next.ports.length)openDevice(next.id);
  },editing?btn("deletedevice","Remove","trash","danger quiet"):"");
  if(!source){
    if(lastPreset==="custom"){modal.querySelector('[name="preset"]').value="custom"}
    syncDeviceForm();
  }
}
// Keep the add-device form consistent with the chosen template. Fields the user typed into are left alone.
function syncDeviceForm(changed=""){
  const form=modal.querySelector("[data-device-form]");if(!form)return;
  const el=n=>modal.querySelector(`[name="${n}"]`);
  const presetId=el("preset").value,pr=devicePresets.find(p=>p.id===presetId),custom=!pr;
  const auto=(n,value)=>{const x=el(n);if(x.dataset.auto!==undefined&&x.value===x.dataset.auto){x.value=value;x.dataset.auto=value}};
  if(changed==="preset"&&pr){
    auto("code",nextCode(pr.prefix));auto("name",pr.name.split(" · ")[0]);auto("depthMm",pr.depth??"");
    el("size").value=pr.size;el("kind").value=pr.kind;el("group").value=guessGroup(pr.group);
  }
  if(["preset","size","side"].includes(changed))auto("u",freeUnit(Number(el("size").value)||1,el("side").value));
  $("#preset-summary").textContent=pr?presetSummary(pr)+(pr.depth?" · typically about "+pr.depth+" mm deep (check the datasheet)":"")+". Double-click the device later to change its ports.":"Choose the arrangement and number of ports below.";
  const area=modal.querySelector("[data-custom-fields]");area.hidden=!custom;
  area.querySelectorAll("input,select").forEach(n=>n.disabled=!custom);
  if(custom){
    const grid=el("layout").value==="Custom grid";
    for(const [box,hide] of [[modal.querySelector("[data-auto-fields]"),grid],[modal.querySelector("[data-grid-fields]"),!grid]]){box.hidden=hide;box.querySelectorAll("input").forEach(n=>n.disabled=hide)}
  }
}
function removeDevice(){
  const d=device;
  ask("Remove "+d.code+"?","This removes the device and its attached cables from this layout. Undo is available.","Remove device",()=>change(()=>{
    const ids=new Set(d.ports.map(p=>p.id));board.cables=board.cables.filter(c=>!ids.has(c.a)&&!ids.has(c.b));board.devices=board.devices.filter(x=>x.id!==d.id);selected="";port="";wire=null;if(view==="Device")view="Rack";
  },"Device removed"));
}
function conditionList(selectedCondition){
  const ports=Array.from(idx.ports.values());
  const counts=Object.fromEntries(portConditions.map(name=>[name,0]));
  for(const {p} of ports)counts[conditionOf(p)]++;
  const names=["Broken","Disabled","Unknown","Working"];
  const active=selectedCondition||names.find(name=>counts[name])||"Unknown";
  const buttons=names.map(name=>btn("conditionfilter",name+" ("+counts[name]+")","","tiny",`data-val="${name}" aria-pressed="${active===name}"`)).join("");
  const rows=ports.filter(({p})=>conditionOf(p)===active).map(({d,p})=>{
    const c=idx.links.get(p.id), other=c&&peer(c,p.id);
    const dest=c?(other?endpoint(idx,other):c.note||"Loose end"):"Unpatched";
    return `<button type="button" class="condition-entry" data-act="inspectcondition" data-id="${p.id}"><span><strong>${esc(d.code+" / "+p.label)}</strong><small>${esc(d.side+" · "+dest)}</small></span>${icon("chev",15)}</button>`;
  }).join("");
  dialog("Port status",`<div class="condition-filters">${buttons}</div><div class="condition-list">${rows||`<div class="empty-state">No ports marked ${active.toLowerCase()}.</div>`}</div>`);
  modal.querySelector('[aria-pressed="true"]')?.focus();
}
function wiring(){
  if(!point||readOnly())return;
  startWire(port);
}
// Begin a connection from a port. A patched port keeps this end and moves its other end.
function startWire(pid){
  if(readOnly())return;
  requireUsablePort(pid);
  const hit=idx.ports.get(pid);
  wire={a:pid,id:idx.links.get(pid)?.id||null};selected=hit.d.id;port=pid;render();
}
function newCable(a,b){
  const c=makeCable(a,b);
  Object.assign(c,{type:cableDefaults.type||"Unspecified",colour:cableDefaults.colour||"",supply:mode==="draft"?"Buy":"Reuse"});
  return c;
}
function finishWire(dest){
  requireUsablePort(wire.a);requireUsablePort(dest);
  const busy=idx.links.get(dest);
  if(busy&&busy.id!==wire.id){const far=peer(busy,dest);throw Error(endpoint(idx,dest)+" already goes to "+(far?endpoint(idx,far):"a loose end")+". Disconnect it first.")}
  const from=wire.a,existing=wire.id&&board.cables.find(c=>c.id===wire.id);
  const label=endpoint(idx,from)+" ↔ "+endpoint(idx,dest);
  change(()=>{
    if(existing){const c=board.cables.find(x=>x.id===existing.id);c.a=from;c.b=dest;c.note="";c.status="Recorded"}
    else board.cables.push(newCable(from,dest));
    wire=null;selected=idx.ports.get(from).d.id;port=from;
  },(existing?"Moved · ":"Connected · ")+label+" · Ctrl+Z to undo");
}
function destPicker(){
  if(!wire)return;
  requireUsablePort(wire.a);
  const dests=Array.from(idx.ports.values()).filter(({p})=>p.id!==wire.a&&!unavailable(p)&&(!idx.links.has(p.id)||idx.links.get(p.id).id===wire.id));
  const byDevice=new Map();for(const hit of dests){if(!byDevice.has(hit.d))byDevice.set(hit.d,[]);byDevice.get(hit.d).push(hit.p)}
  const list=[...byDevice].map(([d,ports])=>`<optgroup label="${esc(d.code+" · "+d.name+" · "+d.side)}">${ports.map(p=>`<option value="${p.id}">${esc(d.code+" / "+p.label+(p.medium==="Unknown"?"":" · "+p.medium))}</option>`).join("")}</optgroup>`).join("");
  dialog("Connect "+endpoint(idx,wire.a),`<div class="fields">${field("Connects to",`<select name="dst"><option value="">Unknown or outside the rack</option>${list}</select>`,true)}<div class="helptext">Only free ports are listed. You can also close this and click the port on the rack.</div></div>`,"Connect",f=>{const dst=f.get("dst");if(dst){modal.close();finishWire(dst)}else cableForm(wire.id,null,true)});
}
function orderedPorts(d){return [...d.ports].sort(naturalOrder)}
function portOptions(d,picked){return orderedPorts(d).map(p=>`<option value="${p.id}" ${p.id===picked?"selected":""}>${esc(p.label+(idx.links.has(p.id)?" · in use":unavailable(p)?" · "+conditionOf(p).toLowerCase():""))}</option>`).join("")}
function firstFree(d,prefer){const list=orderedPorts(d);return (prefer&&list.find(p=>p.id===prefer&&!idx.links.has(p.id))||list.find(p=>!idx.links.has(p.id)&&!unavailable(p))||list[0])?.id}
function freeRun(d,start){const list=orderedPorts(d);let i=list.findIndex(p=>p.id===start),n=0;while(i>=0&&i<list.length&&!idx.links.has(list[i].id)&&!unavailable(list[i])){n++;i++}return n}
// Connect two runs of ports one to one, e.g. a patch panel's 1–24 to a switch's 1–24.
function rangeForm(){
  if(readOnly())return;
  const devs=board.devices.filter(d=>d.ports.length);
  if(devs.length<2)throw Error("Add at least two devices with ports first.");
  const from=device?.ports.length?device:devs[0];
  const others=devs.filter(d=>d.id!==from.id),to=others.find(d=>/switch/i.test(d.kind)&&firstFree(d)&&!idx.links.has(firstFree(d)))||others.find(d=>/switch|router|gateway|firewall/i.test(d.kind))||others[0];
  const fromPort=firstFree(from,point?.id),toPort=firstFree(to);
  const count=Math.max(1,Math.min(freeRun(from,fromPort),freeRun(to,toPort)));
  const devOptions=picked=>devs.map(d=>`<option value="${d.id}" ${d.id===picked.id?"selected":""}>${esc(d.code+" · "+d.name+" · "+d.side)}</option>`).join("");
  dialog("Connect a range of ports",`<p class="helptext">Connects ports one to one in order, for example patch panel ports 1–24 to switch ports 1–24. Every new cable is ${esc(cableDefaults.type||"Unspecified")}${cableDefaults.colour?", "+esc(cableDefaults.colour):""}.</p><div class="fields" data-range-form>
    ${field("From device",`<select name="fromDev">${devOptions(from)}</select>`)}${field("Starting at port",`<select name="fromPort">${portOptions(from,fromPort)}</select>`)}
    ${field("To device",`<select name="toDev">${devOptions(to)}</select>`)}${field("Starting at port",`<select name="toPort">${portOptions(to,toPort)}</select>`)}
    ${field("Number of cables",inp("count",count,'type="number" min="1" max="256" required'))}${field("Cable type",`<select name="rangeType">${cableTypeOptions(cableDefaults.type)}</select>`)}
    <div class="range-preview full" id="range-preview" role="status"></div></div>`,"Connect",f=>{
      const pairs=rangePairs(f);
      cableDefaults.type=f.get("rangeType");saveCableDefaults();
      change(()=>{for(const [a,b] of pairs)board.cables.push(newCable(a.id,b.id))},pairs.length+(pairs.length===1?" cable":" cables")+" connected · Ctrl+Z to undo");modal.close();
    });
  updateRangePreview();
}
function rangePairs(f){
  const A=board.devices.find(d=>d.id===f.get("fromDev")),B=board.devices.find(d=>d.id===f.get("toDev")),n=Number(f.get("count"));
  if(!A||!B)throw Error("Choose both devices.");
  if(!Number.isInteger(n)||n<1)throw Error("Enter how many cables to connect.");
  const pa=orderedPorts(A),pb=orderedPorts(B),ia=pa.findIndex(p=>p.id===f.get("fromPort")),ib=pb.findIndex(p=>p.id===f.get("toPort"));
  if(ia<0||ib<0)throw Error("Choose a starting port on both devices.");
  if(ia+n>pa.length)throw Error(A.code+" has only "+(pa.length-ia)+" ports from "+pa[ia].label+" onwards.");
  if(ib+n>pb.length)throw Error(B.code+" has only "+(pb.length-ib)+" ports from "+pb[ib].label+" onwards.");
  const pairs=[],used=new Set();
  for(let i=0;i<n;i++){
    const a=pa[ia+i],b=pb[ib+i];
    for(const [d,p] of [[A,a],[B,b]]){
      if(used.has(p.id))throw Error("The two ranges overlap at "+d.code+" / "+p.label+".");
      if(idx.links.has(p.id))throw Error(d.code+" / "+p.label+" already has a cable. Lower the number or pick another start.");
      if(unavailable(p))throw Error(d.code+" / "+p.label+" is marked "+conditionOf(p).toLowerCase()+".");
      used.add(p.id);
    }
    pairs.push([a,b]);
  }
  return pairs;
}
function updateRangePreview(){
  const box=$("#range-preview");if(!box)return;
  const f=new FormData(modal.querySelector("#editor"));
  try{
    const pairs=rangePairs(f),A=board.devices.find(d=>d.id===f.get("fromDev")),B=board.devices.find(d=>d.id===f.get("toDev"));
    const first=pairs[0],last=pairs.at(-1),span=(d,x,y)=>d.code+" / "+x.label+(x===y?"":" – "+y.label);
    box.className="range-preview full";box.textContent=span(A,first[0],last[0])+"  →  "+span(B,first[1],last[1])+" · "+pairs.length+(pairs.length===1?" cable":" cables");
  }catch(e){box.className="range-preview full warn";box.textContent=e.message}
}
function saveCableDefaults(){try{localStorage.setItem(defaultsKey,JSON.stringify(cableDefaults))}catch{}}
function requireUsablePort(id){
  if(!id)return;
  const hit=idx.ports.get(id);
  if(!hit)throw Error("This port has been removed. Select another port.");
  if(unavailable(hit.p))throw Error(endpoint(idx,id)+" is marked "+conditionOf(hit.p).toLowerCase()+". Choose another port.");
}
function cableTypeField(value){
  const custom=value!=="Unspecified" && !Object.values(cableTypes).flat().includes(value);
  const groups=Object.entries(cableTypes).map(([name,values])=>`<optgroup label="${esc(name)}">${options(values,value)}</optgroup>`).join("");
  return field("Cable type",`<select name="type"><option>Unspecified</option>${groups}<option value="__custom__" ${custom?"selected":""}>Custom type…</option></select>`)
    +`<label class="field full" id="custom-type-field" ${custom?"":"hidden"}><span>Custom cable type</span>${inp("customType",custom?value:"",custom?"required":"disabled")}</label>`;
}
function cableForm(id,dest,rewire=false){
  if(readOnly())return;
  const existing=board.cables.find(c=>c.id===id);
  const c=existing?clone(existing):makeCable(wire.a);
  if(rewire){requireUsablePort(wire.a);requireUsablePort(dest);c.a=wire.a;c.b=dest;if(!existing){c.supply=mode==="draft"?"Buy":"Reuse"}if(c.b)c.note="";c.status="Recorded"}
  const p1=idx.ports.get(c.a),p2=idx.ports.get(c.b);
  const endpointName=c.b?endpoint(idx,c.b):"Loose or unknown end";
  const mixed=p2&&p1.p.medium!=="Unknown"&&p2.p.medium!=="Unknown"&&p1.p.medium!==p2.p.medium;
  const estimate=estimateLength(project,board,c);
  dialog(existing&&!rewire?"Cable details":"Patch cable",`<p><strong>${esc(endpoint(idx,c.a))} ↔ ${esc(endpointName)}</strong></p>${mixed?'<p>Port types differ. Check the cable and transceivers before installation.</p>':""}<div class="fields">
  ${cableTypeField(c.type)}
  ${field("Physical cable colour",inp("colour",c.colour,'placeholder="e.g. Grey"'))}
  ${field("Length (metres)",inp("length",c.length??"",'type="number" min="0.01" step="any" placeholder="Measure"'))}
  ${field("Cable source",sel("supply",["Reuse","Buy"],c.supply))}
  <div class="helptext estimate">${esc(estimate.message)} ${estimate.length?btn("estimate","Use "+estimate.length+" m","layers","tiny",`data-length="${estimate.length}"`):""}</div>
  ${field("Verification",sel("status",["Recorded","Verified","Check on site","Pending","Single entry","Matched entries"],c.status),true)}
  ${field(c.b?"Notes":"Far-end label or notes",`<textarea name="note">${esc(c.note)}</textarea>`,true)}</div>`,"Save connection",f=>{
    if([c.a,c.b].some(pid=>pid&&idx.links.has(pid)&&idx.links.get(pid).id!==c.id))throw Error("An endpoint is already occupied.");
    if(rewire){requireUsablePort(c.a);requireUsablePort(c.b)}
    const type=f.get("type")==="__custom__"?String(f.get("customType")||"").trim():f.get("type");
    if(!type)throw Error("Enter a custom cable type.");
    Object.assign(c,{type,colour:String(f.get("colour")).trim(),length:f.get("length")?Number(f.get("length")):null,supply:f.get("supply"),status:f.get("status"),note:f.get("note")});
    change(()=>{if(existing)board.cables[board.cables.findIndex(x=>x.id===c.id)]=c;else board.cables.push(c);wire=null},"Connection saved");modal.close();
  },existing?btn("disconnect","Disconnect","trash","quiet danger",`data-id="${c.id}"`):"");
}
function jump(pid){
  const hit=idx.ports.get(pid);if(!hit)return;side=hit.d.side;selected=hit.d.id;port=pid;view="Rack";render();
  requestAnimationFrame(()=>{const el=app.querySelector('[data-device="'+selected+'"]');el?.scrollIntoView({block:"nearest"});if(window.innerWidth<720)app.querySelector(".inspector")?.scrollIntoView({block:"start"})});
}
function settingForm(){
  const groups=Object.entries(project.legend);
  const routing=project.routing||defaultRouting;
  dialog("Rack settings",`<div class="fields">${field("Project name",inp("name",project.name,"required"),true)}</div><div class="setting-section"><strong>Cabinet</strong>${readOnly()?'<p class="helptext">The as-built cabinet is read-only while a plan is open.</p>':""}${cabinetFields(board,readOnly())}</div>
  <details class="setting-section"><summary>Colour legend</summary>${groups.map(([g,v],i)=>`<label class="palette-row"><span>${esc(g)}</span><input type="color" name="g${i}" value="${hex(v)}"></label>`).join("")}<div class="fields">${field("New group",inp("group","",'placeholder="Optional group name"'))}${field("Group colour",inp("newcolour","#789f80",'type="color"'))}</div></details>
  <details class="setting-section"><summary>Cable length estimates</summary><p class="helptext">Choose how to estimate the distance between faces. When cabinet depth is unknown, the crossing allowance is used.</p><div class="fields">${field("Front-to-rear route",sel("crossingMode",["Cabinet depth","Measured cable path"],routing.useMeasuredCrossing?"Measured cable path":"Cabinet depth"),true)}${field("Routing and slack (m)",inp("allowance",routing.allowance,'type="number" required min="0" step="any"'))}${field("Measured path or fallback (m)",inp("crossing",routing.crossing,'type="number" required min="0" step="any"'))}${field("Stock lengths (m)",inp("stock",routing.stock.join(", "),"required"),true)}</div></details>`,"Save settings",f=>{
    const n=String(f.get("name")).trim(),g=String(f.get("group")).trim(),cab=readOnly()?null:readCabinet(f),h=cab?cab.height:board.height;
    if(!n)throw Error("Give the project a name.");if(board.devices.some(d=>d.size>h||d.u!==null&&d.u+d.size-1>h))throw Error("Move devices inside the new height first.");
    if(g&&(Object.hasOwn(project.legend,g)||["__proto__","constructor","prototype"].includes(g)))throw Error("Choose a unique group name.");
    const stock=[...new Set(String(f.get("stock")).split(",").map(x=>Number(x.trim())))].sort((a,b)=>a-b);
    if(!stock.every(x=>Number.isFinite(x)&&x>0))throw Error("Enter positive stock lengths, separated by commas.");
    change(()=>{project.name=n;project.routing={allowance:Number(f.get("allowance")),crossing:Number(f.get("crossing")),useMeasuredCrossing:f.get("crossingMode")==="Measured cable path",stock};if(cab)applyCabinet(board,cab);groups.forEach(([key],i)=>project.legend[key]=f.get("g"+i));if(g)project.legend[g]=f.get("newcolour")},"Settings saved");modal.close();
  });
}
function cabinetFields(b,locked=false){
  const type=b?.type||"Floor cabinet",std=b?.standard||"19-inch",d=b?{height:b.height,widthMm:b.widthMm??"",depthMm:b.depthMm??""}:{...rackDefaults[type]};
  const lock=locked?"disabled":"",auto=v=>b?"":`data-auto="${v??""}"`;
  const num=(name,label,value,extra="")=>field(label,inp(name,value??"",`type="number" min="1" step="1" placeholder="Unknown" ${lock} ${extra}`));
  return `<div class="fields" data-cabinet>${field("Rack type",sel("rackType",rackTypes,type).replace("<select",`<select ${lock}`))}${field("Mounting standard",sel("standard",rackStandards,std).replace("<select",`<select ${lock}`))}
    ${num("height","Height (U)",d.height,`max="100" required ${auto(d.height)}`)}${num("widthMm","Outside width (mm)",d.widthMm,auto(d.widthMm))}
    ${num("depthMm","Outside depth (mm)",d.depthMm,auto(d.depthMm))}${num("mountDepthMm","Usable depth between rails (mm)",b?.mountDepthMm)}
    <div class="helptext">Common heights: wall cabinets 6, 9, 12, 15, 18U; floor cabinets 22, 27, 32, 37, 42, 47U. Common footprints: 600 × 600, 600 × 800, 800 × 800, 800 × 1000, 800 × 1200 mm. Patchbay uses the usable depth (or the outside depth minus 100 mm) to check that devices fit, and for cables between the front and rear.</div></div>`;
}
function readCabinet(f){
  const height=Number(f.get("height"));
  if(!Number.isInteger(height)||height<1||height>100)throw Error("Enter a rack height between 1 and 100U.");
  const mm=name=>{const v=String(f.get(name)||"").trim();if(!v)return null;const n=Number(v);if(!Number.isSafeInteger(n)||n<1)throw Error("Enter cabinet dimensions in whole millimetres.");return n};
  const cab={type:f.get("rackType"),standard:f.get("standard"),height,widthMm:mm("widthMm"),depthMm:mm("depthMm"),mountDepthMm:mm("mountDepthMm")};
  if(cab.mountDepthMm&&cab.depthMm&&cab.mountDepthMm>cab.depthMm)throw Error("The usable depth cannot be more than the outside depth.");
  return cab;
}
function applyCabinet(b,cab){for(const [key,value] of Object.entries(cab)){if(value===null)delete b[key];else b[key]=value}}
function warnDepth(id){const d=board.devices.find(x=>x.id===id),issue=d&&depthIssue(board,d);if(issue)toast("Check the depth · "+issue.text)}
function fileMenu(){dialog("Project files",`<div class="file-options">${btn("open","Open project or import workbook","folder")}${btn("save","Save project","save")}${btn("saveas","Save project as…","copy")}${btn("template","Export layout as template","layers")}${btn("new","New empty project","plus")}${btn("demo","Open example rack","rack")}</div>`)}
function templateProject(){
  const p=clone(project);p.name+=" template";p.live=clone(board);p.draft=null;p.checked={};p.source="";p.live.cables=[];p.live.devices.forEach(d=>d.ports.forEach(q=>{delete q.source;delete q.condition;q.note=""}));return p;
}
function safeFileName(str){return str.replace(/[<>:"/\\|?*\u0000-\u001f]/g,"-").slice(0,120).trim()||"Rack"}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}
async function save(as=false,template=false){
  if(saving)return;saving=true;
  const p=template?templateProject():project, data=JSON.stringify(p,null,2),name=safeFileName(p.name)+".rackplan";
  try{
    if(window.__TAURI__?.core){
      // A template is an independent export. Force a new path on the next project save.
      const done=await window.__TAURI__.core.invoke("save_project",{content:data,name,choose:template||as||!nativeDirect});if(!done)return;
      nativeDirect=!template;
    }else if(window.showSaveFilePicker){
      const handle=(!as&&!template&&browserHandle)||await window.showSaveFilePicker({suggestedName:name,types:[{description:"Patchbay project",accept:{"application/json":[".rackplan"]}}]});
      const stream=await handle.createWritable();await stream.write(data);await stream.close();if(!template)browserHandle=handle;
    }else download(new Blob([data],{type:"application/json"}),name);
    if(!template&&JSON.stringify(project,null,2)===data){dirty=false;try{localStorage.setItem(cacheKey+"-saved","yes")}catch{}}
    modal.close();toast(template?"Template exported":"Project saved");
  }catch(e){if(e.name!=="AbortError")toast("Save failed · "+String(e.message||e))}finally{saving=false}
}
function help(){
  const lines=[["Open project or Excel","Ctrl O"],["Save project","Ctrl S"],["Save as","Ctrl Shift S"],["Undo / redo","Ctrl Z / Ctrl Shift Z"],["Add device","N"],["Patch cables port to port","P"],["Connect a range of ports","R"],["Switch rack face","F"],["Find connection","/"],["Show shortcuts","?"],["Close, cancel or stop patching","Esc"]];
  dialog("Keyboard shortcuts",lines.map(([a,b])=>`<div class="keyrow"><span>${a}</span><kbd>${b}</kbd></div>`).join(""));
}
function placeAt(u){
  if(readOnly())return;
  const available=board.devices.filter(d=>!collision(board,{...d,side,u}));
  dialog("Place at U"+u,`<div class="fields">${field("Device",`<select name="device">${available.map(d=>`<option value="${d.id}" ${d.id===selected?"selected":""}>${esc(d.code+" · "+d.name+" · "+d.side+" · "+place(d))}</option>`).join("")}</select>`,true)}</div>`,"Place device",f=>{
    const d=board.devices.find(x=>x.id===f.get("device"));if(!d)throw Error("Add a device or choose a unit with enough space.");change(()=>{d.u=u;d.side=side;selected=d.id;port=""},"Device placed");modal.close();warnDepth(d.id)
  },btn("addhere","New device","plus","quiet",`data-u="${u}"`));
}
function printLabels(){
  document.querySelector(".print-labels")?.remove();const root=document.createElement("section");root.className="print-labels";
  root.innerHTML=`<h2>${esc(project.name)} · Cable labels</h2>${board.cables.map(c=>{const a=endpoint(idx,c.a),b=c.b?endpoint(idx,c.b):c.note||"Loose end";return [a+" ↔ "+b,b+" ↔ "+a].map(l=>`<span class="label-card">${esc(l)}</span>`).join("")}).join("")}`;
  document.body.append(root);document.body.classList.add("label-print");window.addEventListener("afterprint",()=>{root.remove();document.body.classList.remove("label-print")},{once:true});window.print();
}
function handle(act,el={},ev=null){
 if(act.startsWith("dp-")){deviceAction(act,el,ev);return}
 const v=el.dataset?.val,id=el.dataset?.id;
 switch(act){
 case "close":modal.close();break;
 case "navtoggle":navOpen=!navOpen;render();break;
 case "nav":view=v;navOpen=false;wire=null;render();window.scrollTo(0,0);break;
 case "files":fileMenu();break;
 case "new":protective(()=>dialog("New project",`<div class="fields">${field("Project name",inp("name","","required autofocus"),true)}</div><div class="setting-section"><strong>Cabinet</strong>${cabinetFields(null)}</div>`,"Create project",f=>{const name=String(f.get("name")).trim();if(!name)throw Error("Give the project a name.");const cab=readCabinet(f),p=makeProject(name,cab.height);applyCabinet(p.live,cab);loadProject(p);dirty=true}));break;
 case "demo":protective(()=>loadProject(demoProject()));break;
 case "open":modal.close();if(window.__TAURI__?.core)openNative(false);else $("#file").click();break;
 case "save":case "saveas":case "template":save(act==="saveas",act==="template");break;
 case "side":side=v;port="";render();break;
 case "select":if(ev?.detail>=2){openDevice(id);break}selected=id;port="";render();break;
 case "port":{const pid=el.dataset.pid;
   if(wire){if(pid===wire.a){wire=null;render()}else finishWire(pid);break}
   if(patching&&!readOnly()&&el.classList.contains("mini")){startWire(pid);break}
   jump(pid);break}
 case "patchmode":patching=!patching&&!readOnly();wire=null;render();break;
 case "range":rangeForm();break;
 case "add":case "duplicate":deviceForm(act);break;
 case "edit":case "opendevice":openDevice(id||selected,el.dataset.pid||"");break;
 case "addhere":deviceForm("add",Number(el.dataset.u));break;
 case "units":showEmpty=!showEmpty;render();break;
 case "place":placeAt(Number(el.dataset.u));break;
 case "settings":settingForm();break;
 case "conditions":conditionList();break;
 case "conditionfilter":conditionList(v);break;
 case "inspectcondition":modal.close();wire=null;jump(id);break;
 case "estimate":modal.querySelector('[name="length"]').value=el.dataset.length;break;
 case "undo":undo();break;case "redo":undo(true);break;
 case "deletedevice":removeDevice();break;
 case "wire":wiring();break;case "pickdest":destPicker();break;case "pickrack":modal.close();break;case "cancelwire":wire=null;render();break;
 case "editcable":cableForm(cable.id);break;case "linkedit":cableForm(id);break;
 case "disconnect":ask("Disconnect cable?","Both endpoints will become available. Undo restores the connection.","Disconnect",()=>change(()=>{board.cables=board.cables.filter(c=>c.id!==id);wire=null},"Cable disconnected"));break;
 case "trace":jump(peer(cable,port));break;case "jump":jump(id);break;
 case "help":help();break;
 case "live":case "draft":mode=act;wire=null;if(act==="live")patching=false;render();break;
 case "startdraft":change(()=>{project.draft=clone(project.live);project.checked={};mode="draft";view="Rack";wire=null},"Plan started · changes you make now do not touch the as-built record");break;
 case "draftedit":mode="draft";view="Rack";render();break;
 case "discarddraft":ask("Discard the plan?","The as-built record is kept. The plan and its checklist are removed. Undo is available.","Discard plan",()=>change(()=>{project.draft=null;project.checked={};mode="live";wire=null},"Plan discarded"));break;
 case "applydraft":{const items=workOrder().phases.flatMap(p=>p.steps),remaining=items.filter(x=>!project.checked[x.key]).length;ask("Apply the plan?",(remaining?remaining+" of "+items.length+" work order steps are not ticked yet. ":"All work order steps are ticked. ")+"Applying makes the plan your new as-built record. Do this once the work is done in the cabinet.","Apply plan",()=>change(()=>{project.live=project.draft;project.draft=null;project.checked={};mode="live";view="Rack";wire=null},"Plan applied · this is now the as-built record"));break}
 case "print":window.print();break;
 case "tidy":tidyForm();break;
 case "cables":showCables=!showCables;render();break;
 case "planface":planFace=v;render();break;
 case "problem":{if(el.dataset.type==="port"){jump(id);break}const d=board.devices.find(x=>x.id===id);if(d){side=d.side;selected=d.id;port="";view="Rack";render();requestAnimationFrame(()=>app.querySelector('[data-device="'+d.id+'"]')?.scrollIntoView({block:"center"}))}break}case "printlabels":printLabels();break;
 }
}
document.addEventListener("click",e=>{const b=e.target.closest("[data-act]");if(!b||b.disabled)return;try{handle(b.dataset.act,b,e)}catch(err){toast(err.message||String(err))}});
document.addEventListener("submit",e=>{if(e.target.id!=="editor")return;e.preventDefault();try{formHandler?.(new FormData(e.target,e.submitter||undefined))}catch(err){modal.querySelector(".form-error").textContent=err.message||String(err)}});
async function readAndOpen(f,native=false){
 try{
   if(f.size>32*1024*1024)throw Error("Choose a project or workbook smaller than 32 MB.");
   const isExcel=/\.xlsx$/i.test(f.name);const p=isExcel?await importWorkbook(await f.arrayBuffer(),f.name):validateProject(JSON.parse(await f.text()));
   protective(async ()=>{
     loadProject(p);dirty=isExcel;try{localStorage.setItem(cacheKey+"-saved",isExcel?"no":"yes")}catch{}
     if(native){try{nativeDirect=await window.__TAURI__.core.invoke("accept_file")}catch{nativeDirect=false}}
     if(isExcel)toast("Workbook imported · review unplaced devices and unresolved ends.");
   });
 }catch(err){dialog("Could not open file",`<p>${esc(err.message||err)}</p>`)}
}
async function openNative(startup){
 try{
   const file=await window.__TAURI__.core.invoke(startup?"startup_project":"choose_project");
   if(file)await readAndOpen(new File([new Uint8Array(file.bytes)],file.name),true);
 }catch(e){dialog("Could not open file",`<p>${esc(e.message||e)}</p>`)}
}
$("#file").addEventListener("change",async e=>{
 const f=e.target.files[0];e.target.value="";if(f)await readAndOpen(f);
});
document.addEventListener("input",e=>{if(e.target.id==="search"){query=e.target.value;$("#connection-rows").innerHTML=connectionRows()}
 if(e.target.id==="def-colour"){cableDefaults.colour=e.target.value.trim();saveCableDefaults()}
 if(e.target.name==="count"&&e.target.closest("[data-range-form]"))updateRangePreview();
});
// Hovering a jack lights up the other end of its cable, so a run can be traced at a glance.
app.addEventListener("mouseover",e=>{
  const jack=e.target.closest(".mini[data-pid]");
  app.querySelectorAll(".peer-hi").forEach(n=>n.classList.remove("peer-hi"));
  const c=jack&&idx.links.get(jack.dataset.pid),other=c&&peer(c,jack.dataset.pid);
  if(other)app.querySelector(`.mini[data-pid="${other}"]`)?.classList.add("peer-hi");
});
document.addEventListener("change",e=>{if(e.target.id==="link-filter"){filter=e.target.value;$("#connection-rows").innerHTML=connectionRows()}
 if(e.target.name==="kind" && e.target.closest("#editor")){
   const custom=e.target.value==="__new_kind__",field=$("#custom-kind-field"),input=field.querySelector("input");
   field.hidden=!custom;input.disabled=!custom;input.required=custom;if(custom)input.focus();
 }
 if(["rackType","standard"].includes(e.target.name)&&e.target.closest("[data-cabinet]")){
   const std=modal.querySelector('[name="standard"]').value,defaults=std==="10-inch"?tenInchDefaults:rackDefaults[modal.querySelector('[name="rackType"]').value];
   for(const key of ["height","widthMm","depthMm"]){const x=modal.querySelector(`[name="${key}"]`);if(x.dataset.auto!==undefined&&x.value===x.dataset.auto){x.value=defaults[key]??"";x.dataset.auto=x.value}}
 }
 if(["preset","layout","size","side"].includes(e.target.name) && e.target.closest("[data-device-form]"))syncDeviceForm(e.target.name);
 if(e.target.closest("[data-range-form]")){
   for(const [devName,portName] of [["fromDev","fromPort"],["toDev","toPort"]])if(e.target.name===devName){
     const d=board.devices.find(x=>x.id===e.target.value);modal.querySelector(`[name="${portName}"]`).innerHTML=portOptions(d,firstFree(d));
   }
   updateRangePreview();
 }
 if(e.target.id==="def-type"){cableDefaults.type=e.target.value;saveCableDefaults();toast("New cables will be "+e.target.value)}
 if(e.target.name==="type" && e.target.closest("#editor")){
   const custom=e.target.value==="__custom__",field=$("#custom-type-field"),input=field.querySelector("input");
   field.hidden=!custom;input.disabled=!custom;input.required=custom;if(custom)input.focus();
 }
 if(e.target.dataset.step!==undefined){const key=e.target.dataset.step,value=e.target.checked;change(()=>{if(value)project.checked[key]=true;else delete project.checked[key]})}
});
document.addEventListener("keydown",e=>{
 if(e.isComposing||e.altKey)return;const key=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey,typing=e.target.closest("input,textarea,select,[contenteditable]");
 if(mod&&["s","o"].includes(key)){e.preventDefault();if(modal.open&&modal.querySelector("#editor button[type=submit]"))return;handle(key==="s"?(e.shiftKey?"saveas":"save"):"open");return}
 if(modal.open||typing)return;
 if(mod&&["z","y"].includes(key)){e.preventDefault();undo(key==="y"||e.shiftKey);return}if(mod)return;
 try{
 if(key==="n")deviceForm();else if(key==="f"){side=side==="Front"?"Rear":"Front";view="Rack";port="";render()}else if(key==="/"){e.preventDefault();view="Connections";wire=null;render();$("#search").focus()}else if(key==="?")help();
 else if(key==="p"&&!readOnly()){patching=!patching;wire=null;view="Rack";render()}else if(key==="r"&&!readOnly()){view="Rack";render();rangeForm()}
 else if(key==="escape"){if(wire)wire=null;else patching=false;navOpen=false;render()}
 }catch(err){toast(err.message||String(err))}
});
document.addEventListener("dragstart",e=>{const d=e.target.closest("[data-device]");if(!d||readOnly())return;e.dataTransfer.setData("text/patchbay-device",d.dataset.device);e.dataTransfer.effectAllowed="move"});
document.addEventListener("dragover",e=>{const u=e.target.closest("[data-unit]");if(u&&!readOnly()){e.preventDefault();u.classList.add("over")}});
document.addEventListener("dragleave",e=>e.target.closest("[data-unit]")?.classList.remove("over"));
document.addEventListener("drop",e=>{const unit=e.target.closest("[data-unit]");if(!unit||readOnly())return;e.preventDefault();unit.classList.remove("over");const d=board.devices.find(x=>x.id===e.dataTransfer.getData("text/patchbay-device"));if(!d)return;const u=Number(unit.dataset.unit),problem=collision(board,{...d,u,side});if(problem){toast(problem);return}change(()=>{d.u=u;d.side=side;selected=d.id;port=""},"Device moved");warnDepth(d.id)});
render();if(cacheProblem)toast(cacheProblem);
if(window.__TAURI__?.core && !sessionStorage.getItem("patchbay-launched")){
 sessionStorage.setItem("patchbay-launched","1");openNative(true);
}
