"use strict";
// Rewiring assistant: rack check, automatic tidy plan, work order, shopping list and cable drawings.
let planFace="Front",showCables=false;
function roleOf(d){
  const k=d.kind.toLowerCase();
  if(/patch panel/.test(k))return "panel";
  if(/kvm/.test(k))return "server";
  if(/switch/.test(k))return "switch";
  if(/router|gateway|firewall|modem|\bont\b|media converter/.test(k))return "edge";
  if(/server|storage|\bnas\b|nvr/.test(k))return "server";
  if(/\bups\b/.test(k))return "ups";
  if(/power distribution|\bpdu\b/.test(k))return "pdu";
  if(/cable manager/.test(k))return "manager";
  if(/shelf/.test(k))return "shelf";
  if(/blank/.test(k))return "blank";
  return "other";
}
const isNetwork=d=>["switch","edge"].includes(roleOf(d));
const uSpan=(a,b)=>Math.abs((a.u+(a.size-1)/2)-(b.u+(b.size-1)/2));
// Free rack units between two placed devices on the same face.
function gapU(a,b){const [lo,hi]=a.u<b.u?[a,b]:[b,a];return Math.max(0,hi.u-(lo.u+lo.size))}
function hashKey(text){let h=5381;for(const ch of text)h=((h*33)^ch.charCodeAt(0))>>>0;return h.toString(36)}

/* ---------- Cable colours by function ---------- */
const cableColourNames=["Blue","Yellow","Red","Green","Grey","White","Black","Orange","Purple","Pink"];
const cableHexes={blue:"#2f6fd6",yellow:"#e2b91f",red:"#d64541",green:"#2f9a52",grey:"#8c959c",gray:"#8c959c",white:"#eef1ef",black:"#262b2a",orange:"#ee8a2a",purple:"#8d5ad0",violet:"#8d5ad0",pink:"#e46aa9"};
// The function of a cable is the group of its non-network end; network-to-network cables are uplinks.
function cableFunction(c,ix){
  const ends=[c.a,c.b].map(id=>id&&ix.ports.get(id)?.d).filter(Boolean);
  if(!ends.length)return "";
  if(ends.length===2&&ends.every(isNetwork))return "__uplink";
  return (ends.find(d=>!isNetwork(d))||ends[0]).group||"";
}
const functionName=g=>g==="__uplink"?"Uplinks between network devices":g||"Other";
function specificColour(g){
  if(g==="__uplink")return "Red";
  const s=g.toLowerCase();
  if(/camera|cctv|video|nvr|security/.test(s))return "Yellow";
  if(/server|storage|nas|backup/.test(s))return "Grey";
  if(/phone|voice|voip/.test(s))return "Green";
  if(/wifi|wlan|wireless|access point/.test(s))return "Purple";
  return "";
}
function colourScheme(board){
  const ix=indexBoard(board),saved=project.cableColours||{},scheme={};
  const groups=[...new Set(board.cables.filter(c=>c.b).map(c=>cableFunction(c,ix)))].filter(g=>g!=="");
  const used=new Set();
  for(const g of groups)if(saved[g]||specificColour(g)){scheme[g]=saved[g]||specificColour(g);used.add(scheme[g])}
  for(const g of groups)if(!scheme[g]){scheme[g]=["Blue","Green","Orange","Purple","White","Pink"].find(c=>!used.has(c))||"Blue";used.add(scheme[g])}
  return {scheme,groups:groups.sort((a,b)=>(a==="__uplink")-(b==="__uplink")||a.localeCompare(b))};
}
function cableHex(c,ix){
  const name=(c.colour||"").trim().toLowerCase().split(/\s+/)[0];
  if(cableHexes[name])return cableHexes[name];
  const f=cableFunction(c,ix);
  return f==="__uplink"?cableHexes.red:hex(project.legend[f]);
}

/* ---------- Rack check ---------- */
function rackProblems(board){
  const ix=indexBoard(board),out=[];
  const add=(level,title,detail,target=null)=>out.push({level,title,detail,target});
  const pairs=new Map();
  for(const c of board.cables){
    const a=ix.ports.get(c.a)?.d,b=c.b&&ix.ports.get(c.b)?.d;
    if(!a||!b||a===b)continue;
    const [x,y]=[a,b].sort((p,q)=>(q.u??-1)-(p.u??-1)),key=x.id+"|"+y.id;
    if(!pairs.has(key))pairs.set(key,{x,y,n:0});pairs.get(key).n++;
  }
  for(const {x,y,n} of pairs.values()){
    if(x.u===null||y.u===null)continue;
    const many=n===1?"1 cable":n+" cables";
    if(x.side!==y.side){add(n>=4?"high":"medium",`${many} cross${n===1?"es":""} the cabinet between ${x.code} (${x.side.toLowerCase()}) and ${y.code} (${y.side.toLowerCase()})`,"Cables through the cabinet are hard to trace. Mount both devices on the same face if you can.",{type:"device",id:x.id});continue}
    const gap=gapU(x,y);
    if(gap>=2)add(n>=6||gap>=6?"high":"medium",`${many} jump ${gap}U between ${x.code} and ${y.code}`,`Mount ${x.code} and ${y.code} next to each other so short patch leads reach.`,{type:"device",id:x.id});
  }
  let long=0,surplus=0,unknown=0,noColour=0;const colours=new Map();
  for(const c of board.cables){
    if(!c.b)continue;
    const e=estimateLength(project,board,c);
    if(c.length&&e.length&&c.length>=e.length+1&&c.length>=e.length*1.8){long++;surplus+=c.length-e.length}
    if(!c.length)unknown++;
    if(!c.colour.trim())noColour++;
    else{const f=cableFunction(c,ix);if(!colours.has(f))colours.set(f,new Set());colours.get(f).add(c.colour.trim().toLowerCase())}
  }
  if(long)add(long>=5?"high":"medium",`${long} ${long===1?"cable is":"cables are"} much longer than needed`,`About ${surplus.toFixed(1)} m of surplus cable is coiled or hanging in the cabinet.`);
  for(const [f,set] of colours)if(set.size>1)add("medium",`${functionName(f)} cables use ${set.size} different colours`,"One colour per function makes it obvious what a cable is for: "+[...set].join(", ")+".");
  if(noColour)add("low",`${noColour} ${noColour===1?"cable has":"cables have"} no colour recorded`,"Record colours, or let the tidy plan give every cable a colour by function.");
  if(unknown)add("low",`${unknown} ${unknown===1?"cable has":"cables have"} no length recorded`,"The tidy plan chooses a stock length for each new lead.");
  for(const {d,p} of ix.ports.values())if(unavailable(p)&&ix.links.has(p.id))add("high",`${d.code} / ${p.label} is ${conditionOf(p).toLowerCase()} but still patched`,"Move this cable to a working port.",{type:"port",id:p.id});
  const clashes=new Set();
  for(const d of board.devices){const issue=depthIssue(board,d);if(!issue)continue;const key=[d.id,issue.other?.id||""].sort().join();if(clashes.has(key))continue;clashes.add(key);add("high",issue.title,issue.text+(issue.other?" Move one of them to other rack units.":" Use a deeper cabinet or a shallower device."),{type:"device",id:d.id})}
  const unplaced=board.devices.filter(d=>d.u===null);
  if(unplaced.length)add("medium",`${unplaced.length} ${unplaced.length===1?"device has":"devices have"} no rack position`,unplaced.map(d=>d.code).join(", ")+". Cable lengths cannot be estimated for them.",{type:"device",id:unplaced[0].id});
  const loose=board.cables.filter(c=>!c.b).length;
  if(loose)add("low",`${loose} ${loose===1?"cable has":"cables have"} an unknown far end`,"Find where they go and record it, or remove them.");
  for(const face of ["Front","Rear"]){
    const on=board.cables.filter(c=>ix.ports.get(c.a)?.d.side===face).length;
    if(on>=24&&!board.devices.some(d=>d.side===face&&roleOf(d)==="manager"))add("low",`No cable managers on the ${face.toLowerCase()} face`,`${on} cables start on this face with nothing to guide them.`);
  }
  const rank={high:0,medium:1,low:2};
  return out.sort((a,b)=>rank[a.level]-rank[b.level]);
}
function rackMetrics(board){
  const ix=indexBoard(board);let total=0,jumps=0,cross=0;
  for(const c of board.cables){
    if(!c.b)continue;
    const a=ix.ports.get(c.a)?.d,b=ix.ports.get(c.b)?.d;
    const len=c.length??estimateLength(project,board,c).length;if(len)total+=len;
    if(a&&b&&a.u!==null&&b.u!==null){if(a.side!==b.side)cross++;else if(a!==b&&gapU(a,b)>=2)jumps++}
  }
  return {total:Math.round(total*10)/10,jumps,cross};
}

/* ---------- Automatic tidy plan ---------- */
function codeIn(board,prefix){let n=1;while(board.devices.some(x=>x.code.toLowerCase()===(prefix+n).toLowerCase()))n++;return prefix+n}
// Rearranges a copy of the board: network equipment at the top, each patch panel directly above (or below)
// the switch it feeds, cable managers between groups, servers and UPS at the bottom. Endpoints never change.
function organiseBoard(source,opts){
  const b=clone(source),ix=indexBoard(b),links=new Map();
  const bump=(x,y)=>{const k=x.id+"|"+y.id;links.set(k,(links.get(k)||0)+1)};
  for(const c of b.cables){const x=ix.ports.get(c.a)?.d,y=c.b&&ix.ports.get(c.b)?.d;if(x&&y&&x!==y){bump(x,y);bump(y,x)}}
  const count=(x,y)=>links.get(x.id+"|"+y.id)||0;
  let managersAdded=0;
  for(const face of opts.faces){
    const devs=b.devices.filter(d=>d.side===face).sort((x,y)=>(y.u??-1)-(x.u??-1));
    if(!devs.length)continue;
    const by=r=>devs.filter(d=>roleOf(d)===r);
    const switches=by("switch"),owned=new Map(switches.map(s=>[s,[]])),orphans=[];
    for(const p of by("panel")){
      let best=null,bestN=0;for(const s of switches){const n=count(p,s);if(n>bestN){best=s;bestN=n}}
      if(best)owned.get(best).push(p);else orphans.push(p);
    }
    const blocks=switches.map(s=>{
      const ps=owned.get(s).sort((x,y)=>count(y,s)-count(x,s)),above=[],below=[];
      ps.forEach((p,i)=>(i%2?below:above).push(p));
      return [...above.reverse(),s,...below];
    });
    const top=[...by("edge").map(d=>[d]),...blocks,...orphans.map(p=>[p]),...by("other").map(d=>[d]),...by("blank").map(d=>[d])];
    const bottom=[...by("ups"),...by("pdu"),...by("server").sort((x,y)=>y.size-x.size),...by("shelf")];
    const spare=by("manager");
    let used=[...top.flat(),...bottom].reduce((s,d)=>s+d.size,0);
    if(used>b.height)throw Error(`The ${face.toLowerCase()} face needs ${used}U but the cabinet has ${b.height}U. Increase the rack height in Rack settings or remove devices.`);
    // Cable managers go between groups, next to panel/switch blocks first.
    const nearBlock=i=>top[i].length>1||roleOf(top[i][0])==="switch"||(top[i+1]&&(top[i+1].length>1||roleOf(top[i+1][0])==="switch"));
    const slots=top.map((_,i)=>i).filter(i=>i<top.length-1||bottom.length);
    const ranked=[...slots.filter(nearBlock),...slots.filter(i=>!nearBlock(i))];
    const after=new Map();
    for(const i of ranked){
      let m=spare[0];
      if(m&&used+m.size<=b.height){spare.shift()}
      else if(!m&&opts.addManagers&&used+1<=b.height){m=makeDevice(codeIn(b,"CM"),"Cable manager","Cable manager",face,"",[],"Single row",null,1);b.devices.push(m);managersAdded++}
      else break;
      after.set(i,m);used+=m.size;
    }
    const ordered=[];top.forEach((g,i)=>{ordered.push(...g);if(after.has(i))ordered.push(after.get(i))});
    for(const m of spare){if(used+m.size<=b.height){ordered.push(m);used+=m.size}else m.u=null}
    // Stack from the top and from the bottom, skipping units where a device on the other face is too deep to share them.
    const clash=(d,u)=>!!depthIssue(b,{...d,u})?.other;
    const stack=avoid=>{
      let next=b.height;for(const d of ordered){let u=next-d.size+1;while(avoid&&u>1&&clash(d,u))u--;d.u=u;next=u-1}
      let low=1;for(const d of bottom){let u=low;while(avoid&&u+d.size-1<b.height&&clash(d,u))u++;d.u=u;low=u+d.size}
      return [...ordered,...bottom].every(d=>d.u>=1&&d.u+d.size-1<=b.height&&!collision(b,d));
    };
    if(!stack(true))stack(false);
  }
  const proj={...project,routing:{...(project.routing||defaultRouting),allowance:opts.allowance}},after=indexBoard(b);
  let replaced=0;
  for(const c of b.cables){
    if(!c.b)continue;
    const est=estimateLength(proj,b,c),colour=opts.scheme[cableFunction(c,after)]||c.colour;
    const type=c.type==="Unspecified"?opts.type:c.type,length=est.length??c.length;
    if(c.length!==length||c.colour.trim().toLowerCase()!==String(colour).toLowerCase()||c.type!==type){Object.assign(c,{length,colour,type,supply:"Buy",status:"Recorded"});replaced++}
  }
  return {board:b,managersAdded,replaced};
}
function tidyForm(){
  const live=project.live,{scheme,groups}=colourScheme(live),routing=project.routing||defaultRouting;
  const rear=live.devices.some(d=>d.side==="Rear");
  const rows=groups.map((g,i)=>`<label class="palette-row"><span>${esc(functionName(g))}</span><select name="col${i}">${options(cableColourNames,scheme[g])}</select></label>`).join("");
  dialog("Create a tidy plan",`<p class="helptext">Patchbay rearranges a copy of your as-built rack: network equipment at the top, each patch panel directly above the switch it feeds, servers and UPS at the bottom. Every cable keeps its switch port, so no switch reconfiguration is needed. Leads get the right length and a colour by function. Your as-built record is not changed.${project.draft?" <b>This replaces the plan that is open now.</b>":""}</p>
  <div class="fields">${field("Rearrange",sel("faces",rear?["Front and rear","Front only","Rear only"]:["Front only"],rear?"Front and rear":"Front only"))}${field("New patch leads",`<select name="type">${cableTypeOptions(cableDefaults.type==="Unspecified"?"Cat 6":cableDefaults.type)}</select>`)}
  ${field("Slack per lead (m)",inp("allowance",routing.allowance,'type="number" min="0" step="0.05" required'))}
  <label class="check-field"><input type="checkbox" name="managers" checked> Add 1U cable managers where there is space</label></div>
  ${rows?`<div class="setting-section"><strong>Lead colour per function</strong>${rows}</div>`:""}`,"Create plan",f=>{
    const faces={"Front and rear":["Front","Rear"],"Front only":["Front"],"Rear only":["Rear"]}[f.get("faces")];
    const chosen={};groups.forEach((g,i)=>chosen[g]=f.get("col"+i));
    const allowance=Number(f.get("allowance"));if(!Number.isFinite(allowance)||allowance<0)throw Error("Enter the slack per lead in metres.");
    const result=organiseBoard(live,{faces,type:f.get("type"),allowance,addManagers:f.get("managers")==="on",scheme:chosen});
    change(()=>{project.cableColours={...(project.cableColours||{}),...chosen};project.routing={...routing,allowance};project.draft=result.board;project.checked={};mode="draft";view="Plan";wire=null;patching=false},"Tidy plan created · your as-built record is unchanged");
    modal.close();window.scrollTo(0,0);
  });
}

/* ---------- Work order and shopping list ---------- */
function portList(labels){
  const runs=[];
  for(const l of labels){
    const m=/^(.*?)(\d+)$/.exec(l),last=runs.at(-1);
    if(last&&m&&last.prefix===m[1]&&Number(m[2])===last.end+1){last.end++;last.to=l;continue}
    runs.push(m?{prefix:m[1],end:Number(m[2]),from:l,to:l}:{prefix:null,end:NaN,from:l,to:l});
  }
  return runs.map(r=>r.from===r.to?r.from:r.from+"–"+r.to).join(", ");
}
const leadText=c=>[c.length?c.length+" m":"",c.colour,c.type!=="Unspecified"?c.type:""].filter(Boolean).join(" ");
// Groups cables by device pair and lead so the work order reads "8 cables PP1 A1–A8 ↔ SW1 1–8".
function cableGroups(items,ix,byLead=true){
  const groups=new Map();
  for(const it of items){
    const c=it.c;let x=ix.ports.get(c.a),y=c.b&&ix.ports.get(c.b);
    // Read from the patch panel (or other non-network) side; otherwise from the higher device.
    if(y){const xNet=isNetwork(x.d),yNet=isNetwork(y.d);if(xNet&&!yNet||xNet===yNet&&((y.d.u??0)>(x.d.u??0)||(y.d.u===x.d.u&&y.d.code<x.d.code)))[x,y]=[y,x]}
    const key=[x.d.id,y?y.d.id:"",it.how,byLead?leadText(c):""].join("|");
    if(!groups.has(key))groups.set(key,{x:x.d,y:y?.d,how:it.how,lead:leadText(c),pairs:[],top:Math.max(x.d.u??0,y?.d.u??0)});
    groups.get(key).pairs.push({a:x.p,b:y?.p,c});
  }
  for(const g of groups.values())g.pairs.sort((p,q)=>naturalOrder(p.a,q.a));
  return [...groups.values()].sort((g,h)=>h.top-g.top);
}
function groupText(g){
  const n=g.pairs.length,xs=portList(g.pairs.map(p=>p.a.label));
  if(!g.y)return {n,ends:`${g.x.code} ${xs} to ${g.pairs[0].c.note||"an unknown far end"}`,map:""};
  const ys=portList(g.pairs.map(p=>p.b.label)),straight=n===1||!ys.includes(",");
  return {n,ends:straight?`${g.x.code} ${xs} ↔ ${g.y.code} ${ys}`:`${g.x.code} ${xs} ↔ ${g.y.code}`,map:straight?"":`${g.x.code} → ${g.y.code}: `+g.pairs.map(p=>p.a.label+"→"+p.b.label).join(" · ")};
}
function workOrder(){
  const out={phases:[],moved:[],added:[],removed:[],unplug:[],plug:[],buy:[]};
  if(!project.draft)return out;
  const L=project.live,D=project.draft,Li=indexBoard(L),Di=indexBoard(D);
  const Ld=new Map(L.devices.map(d=>[d.id,d])),Dd=new Map(D.devices.map(d=>[d.id,d]));
  out.moved=D.devices.filter(d=>{const o=Ld.get(d.id);return o&&(o.u!==d.u||o.side!==d.side)});
  out.added=D.devices.filter(d=>!Ld.has(d.id));out.removed=L.devices.filter(d=>!Dd.has(d.id));
  const shifting=new Set([...out.moved,...out.removed].map(d=>d.id));
  const Lc=new Map(L.cables.map(c=>[c.id,c])),Dc=new Map(D.cables.map(c=>[c.id,c]));
  const sameLead=(p,q)=>p.type===q.type&&p.colour.trim().toLowerCase()===q.colour.trim().toLowerCase()&&p.length===q.length;
  const same=(p,q)=>p.a===q.a&&p.b===q.b&&sameLead(p,q);
  const onShifting=c=>[c.a,c.b].some(id=>id&&shifting.has(Li.ports.get(id)?.d.id));
  for(const c of L.cables){
    const n=Dc.get(c.id);
    if(!n)out.unplug.push({c,how:"remove"});
    else if(!same(c,n))out.unplug.push({c,how:sameLead(c,n)?"keep":"replace"});
    else if(onShifting(c))out.unplug.push({c,how:"keep"});
  }
  for(const c of D.cables){
    const o=Lc.get(c.id);
    if(!o)out.plug.push({c,how:"new"});
    else if(!same(o,c))out.plug.push({c,how:sameLead(o,c)?"reuse":"new"});
    else if(onShifting(o))out.plug.push({c,how:"reuse"});
  }
  const buy=new Map();
  for(const {c,how} of out.plug)if(how==="new"){const k=JSON.stringify([c.type,c.colour,c.length]);buy.set(k,(buy.get(k)||0)+1)}
  out.buy=[...buy].map(([k,n])=>{const [type,colour,length]=JSON.parse(k);return {type,colour,length,n}}).sort((a,b)=>(a.length??99)-(b.length??99)||a.colour.localeCompare(b.colour));
  const managers=out.added.filter(d=>roleOf(d)==="manager").length,otherNew=out.added.filter(d=>roleOf(d)!=="manager");
  const step=(phase,text,detail="")=>({key:phase+"-"+hashKey(text+"|"+detail),text,detail});
  const leads=out.buy.reduce((s,x)=>s+x.n,0);
  const prepare=[];
  if(leads||managers||otherNew.length)prepare.push(step("prep","Get the materials on the shopping list",[leads?leads+" patch leads":"",managers?managers+" cable manager"+(managers===1?"":"s"):"",...otherNew.map(d=>d.code+" ("+d.kind+")")].filter(Boolean).join(", ")+"."));
  const touched=new Set([...out.unplug,...out.plug].flatMap(({c})=>[c.a,c.b]).filter(Boolean).map(id=>(Li.ports.get(id)||Di.ports.get(id)).d.code));
  if(out.unplug.length)prepare.push(step("prep",`Label both ends of the ${out.unplug.length===1?"cable":out.unplug.length+" cables"} you will unplug`,"Print the cable labels from this page so every lead can be matched again."));
  if(touched.size)prepare.push(step("prep","Agree a time with the users: these devices lose connections during the work",[...touched].sort().join(", ")+"."));
  for(const d of out.moved.filter(d=>roleOf(d)==="panel")){const o=Ld.get(d.id);prepare.push(step("prep",`Check the installation cables behind ${d.code} reach from U${o.u} to U${d.u}`,"A patch panel can only move as far as the permanent cables behind it allow."))}
  if(cabinetText(L)!==cabinetText(D)||L.mountDepthMm!==D.mountDepthMm)prepare.push(step("prep","Change the cabinet",cabinetText(L)+" → "+cabinetText(D)+"."));
  const unplugSteps=cableGroups(out.unplug,Li,false).map(g=>{const t=groupText(g),y=g.y?" ↔ "+g.y.code:"";return step("unplug",`Unplug ${t.n===1?"1 cable: "+t.ends:t.n+" cables: "+g.x.code+" "+portList(g.pairs.map(p=>p.a.label))+y}`,g.how==="remove"?"Remove them; they are not in the plan.":g.how==="replace"?"Take the old leads out; new leads replace them.":"Keep them labelled; they go back in later.")});
  const moveSteps=[],leaving=[...out.removed,...out.moved].sort((x,y)=>(Ld.get(y.id).u??0)-(Ld.get(x.id).u??0));
  if(leaving.length)moveSteps.push(step("move",`Unmount ${leaving.length===1?leaving[0].code:leaving.length+" devices, top to bottom"}`,leaving.map(d=>{const o=Ld.get(d.id);return `${d.code} from ${o.u===null?"its shelf":"U"+o.u} ${o.side.toLowerCase()}${out.removed.includes(d)?" (leaves the rack)":""}`}).join(" · ")+". Put them somewhere safe and keep their cables labelled."));
  for(const d of [...out.moved,...out.added].sort((x,y)=>(x.u??99)-(y.u??99)))moveSteps.push(step("move",`${out.added.includes(d)?"Install new":"Mount"} ${d.code} (${d.name}) at ${d.u===null?"no fixed position":place(d)}, ${d.side.toLowerCase()}`));
  const plugSteps=cableGroups(out.plug,Di).map(g=>{const t=groupText(g);return step("plug",`Patch ${t.n===1?"1 cable":t.n+" cables"}: ${t.ends}`,[g.how==="new"?"New leads: "+(g.lead||"type and length to be decided")+".":"Re-use the labelled leads"+(g.lead?" ("+g.lead+")":"")+".",t.map].filter(Boolean).join(" "))});
  const finish=[];
  if(out.plug.length)finish.push(step("check","Check the link light on every port you patched","Then test a few outlets from each patch panel."));
  if(out.plug.length||moveSteps.length)finish.push(step("check","Dress the cables through the cable managers and tie them loosely"));
  finish.push(step("check","Apply the plan in Patchbay so it becomes the as-built record"));
  out.phases=[["1 · Prepare",prepare],["2 · Unplug",unplugSteps],["3 · Move equipment",moveSteps],["4 · Patch",plugSteps],["5 · Check and finish",finish]].filter(([,s])=>s.length).map(([title,steps])=>({title,steps}));
  return out;
}

/* ---------- Drawings ---------- */
function wirePath(A,B,bulge){
  const k=bulge+Math.abs(A[0]-B[0])*0.08+Math.abs(A[1]-B[1])*0.12;
  return `M${A[0].toFixed(1)} ${A[1].toFixed(1)} C${A[0].toFixed(1)} ${(A[1]+k).toFixed(1)} ${B[0].toFixed(1)} ${(B[1]+k).toFixed(1)} ${B[0].toFixed(1)} ${B[1].toFixed(1)}`;
}
// A self-contained elevation drawing with cables, used for the before/after comparison and printing.
function rackSvg(board,face){
  const ix=indexBoard(board),U=24,W=400,left=30,right=W-16,top=8,h=board.height*U+top*2,pos=new Map();
  let body="";
  for(let u=1;u<=board.height;u++)body+=`<text x="${left-6}" y="${top+(board.height-u)*U+U/2+3}" class="u">${u}</text>`;
  body+=`<rect x="${left}" y="${top}" width="${right-left}" height="${board.height*U}" class="bay"/>`;
  for(const d of board.devices.filter(d=>d.side===face&&d.u!==null)){
    const y=top+(board.height-(d.u+d.size-1))*U+1,hh=d.size*U-2,role=roleOf(d);
    body+=`<rect x="${left+1}" y="${y}" width="${right-left-2}" height="${hh}" rx="2" class="dev ${role}"/><text x="${left+6}" y="${y+Math.min(hh/2,12)+4}" class="code">${esc(d.code)}</text>`;
    if(!d.ports.length)continue;
    const rows=portRows(d),cols=rows[0].length,x0=left+52,pw=(right-8-x0)/cols,cell=Math.max(2,Math.min(pw-1.2,8)),ch=Math.min(6,(hh-4)/rows.length-1);
    rows.forEach((row,r)=>row.forEach((p,c)=>{
      if(!p)return;const cx=x0+c*pw+pw/2,cy=y+2+(hh-4)*(r+0.5)/rows.length;pos.set(p.id,[cx,cy]);
      body+=`<rect x="${(cx-cell/2).toFixed(1)}" y="${(cy-ch/2).toFixed(1)}" width="${cell.toFixed(1)}" height="${ch.toFixed(1)}" class="jack${ix.links.has(p.id)?" on":""}"/>`;
    }));
  }
  let wires="";
  for(const c of board.cables){
    const A=pos.get(c.a),B=c.b&&pos.get(c.b),colour=cableHex(c,ix);
    if(A&&B)wires+=`<path d="${wirePath(A,B,5)}" stroke="${colour}"/>`;
    else if(A||B){const P=A||B;wires+=`<path d="M${P[0].toFixed(1)} ${P[1].toFixed(1)} C${P[0].toFixed(1)} ${(P[1]+12).toFixed(1)} ${right} ${(P[1]+8).toFixed(1)} ${right+12} ${(P[1]+4).toFixed(1)}" stroke="${colour}" class="away"/>`}
  }
  return `<svg class="rack-svg" viewBox="0 0 ${W} ${h}" role="img" aria-label="${face} elevation with cables">${body}<g class="wires">${wires}</g></svg>`;
}
// Draws the cables over the live rack elevation, measured from the real jack positions.
function drawRackCables(){
  const el=app.querySelector(".elevation");if(!el)return;
  el.querySelector(".cable-layer")?.remove();
  if(!showCables)return;
  const box=el.getBoundingClientRect(),pos=new Map();
  el.querySelectorAll(".mini[data-pid]").forEach(n=>{const r=n.getBoundingClientRect();pos.set(n.dataset.pid,[r.left-box.left+r.width/2,r.top-box.top+r.height/2])});
  let wires="";
  for(const c of board.cables){
    const A=pos.get(c.a),B=c.b&&pos.get(c.b),colour=cableHex(c,idx);
    if(A&&B)wires+=`<path d="${wirePath(A,B,10)}" stroke="${colour}"/>`;
    else if(A||B){const P=A||B;wires+=`<path d="M${P[0]} ${P[1]} q 0 18 ${box.width-P[0]-6} 12" stroke="${colour}" class="away"/>`}
  }
  el.insertAdjacentHTML("beforeend",`<svg class="cable-layer" width="${box.width}" height="${box.height}" aria-hidden="true">${wires}</svg>`);
}
window.addEventListener("resize",()=>{if(showCables&&view==="Rack")drawRackCables()});

/* ---------- Rewiring page ---------- */
function problemRow(p){
  const level={high:"Serious",medium:"Moderate",low:"Minor"}[p.level];
  return `<div class="problem" data-level="${p.level}"><span class="level">${level}</span><div><strong>${esc(p.title)}</strong><small>${esc(p.detail)}</small></div>${p.target?btn("problem","Show","arrow","tiny quiet",`data-type="${p.target.type}" data-id="${p.target.id}"`):""}</div>`;
}
function faceTabs(boards){
  const faces=["Front","Rear"].filter(f=>boards.some(b=>b.devices.some(d=>d.side===f)));
  if(!faces.includes(planFace))planFace=faces[0]||"Front";
  return faces.length>1?`<div class="seg">${faces.map(f=>`<button data-act="planface" data-val="${f}" aria-pressed="${f===planFace}">${f}</button>`).join("")}</div>`:"";
}
function planView(){
  if(!project.draft){
    const live=project.live,problems=rackProblems(live),n=l=>problems.filter(p=>p.level===l).length;
    return `<section class="panel plan-intro tidy-intro"><div class="intro-icon">${icon("plan",32)}</div><h2>Make this rack tidy</h2><p>Patchbay builds a tidy plan from your as-built rack: network equipment at the top, each patch panel directly above the switch it feeds, servers and UPS at the bottom, and short patch leads with one colour per function. Switch ports stay the same. You get a before/after drawing, a shopping list and a step-by-step work order.</p><div class="intro-actions">${btn("tidy","Create a tidy plan","check","primary")}${btn("startdraft","Start an empty plan","plus","quiet")}</div></section>
    <div class="plan-grid"><section class="panel"><div class="panel-heading"><h2>Rack check</h2><small>${problems.length?`${n("high")} serious · ${n("medium")} moderate · ${n("low")} minor`:"Nothing to fix"}</small></div>${problems.map(problemRow).join("")||'<div class="empty-state">The rack looks tidy.</div>'}</section>
    <section class="panel drawing-panel"><div class="panel-heading"><h2>Today</h2>${faceTabs([live])}</div><div class="drawing">${rackSvg(live,planFace)}</div></section></div>`;
  }
  const live=project.live,draft=project.draft,wo=workOrder(),steps=wo.phases.flatMap(p=>p.steps),done=steps.filter(s=>project.checked[s.key]).length;
  const b=rackMetrics(live),a=rackMetrics(draft),pb=rackProblems(live).length,pa=rackProblems(draft).length;
  const metric=(label,x,y,unit="")=>`<div class="metric"><small>${label}</small><b>${x}${unit}<span>→</span>${y}${unit}</b></div>`;
  const leads=wo.buy.reduce((s,x)=>s+x.n,0);
  const shopping=wo.buy.map(x=>`<tr><td><b>${x.n}</b></td><td>${x.length?x.length+" m":"Measure"}</td><td><span class="swatch" style="--sw:${cableHexes[x.colour.toLowerCase()]||"#879b99"}"></span>${esc(x.colour||"Any colour")}</td><td>${esc(x.type)}</td></tr>`).join("")
    +wo.added.map(d=>`<tr><td><b>1</b></td><td colspan="3">${esc(d.kind)} · ${esc(d.code)} · ${d.size}U</td></tr>`).join("");
  return `<div class="metrics">${metric("Patch lead length",b.total,a.total," m")}${metric("Cables jumping 2U or more",b.jumps,a.jumps)}${metric("Cables crossing the cabinet",b.cross,a.cross)}${metric("Rack check problems",pb,pa)}<div class="metric"><small>Work</small><b>${wo.moved.length} moves · ${leads} new leads</b></div></div>
  <section class="panel"><div class="panel-heading"><h2>Before and after</h2>${faceTabs([live,draft])}</div><div class="compare"><figure><figcaption>As built today</figcaption>${rackSvg(live,planFace)}</figure><figure><figcaption>After the rewiring</figcaption>${rackSvg(draft,planFace)}</figure></div></section>
  <div class="plan-grid"><section class="panel work-order"><div class="panel-heading"><h2>Work order</h2><small>${done} of ${steps.length} steps done</small></div>
  ${wo.phases.map(p=>`<div class="phase"><h3>${esc(p.title)}</h3>${p.steps.map(s=>`<label class="task"><input type="checkbox" data-step="${esc(s.key)}" ${project.checked[s.key]?"checked":""}><div><strong>${esc(s.text)}</strong>${s.detail?`<small>${esc(s.detail)}</small>`:""}</div></label>`).join("")}</div>`).join("")||'<div class="empty-state">The plan still matches the as-built rack. Edit the plan to add work.</div>'}
  <div class="panel-actions">${btn("draftedit","Edit the plan on the rack","rack")}${btn("printlabels","Print cable labels","label")}${btn("print","Print work order","print")}${btn("applydraft","Apply plan…","check","primary")}${btn("discarddraft","Discard plan","","quiet")}</div></section>
  <section class="panel"><div class="panel-heading"><h2>Shopping list</h2><small>${leads} patch leads</small></div>${shopping?`<table><thead><tr><th>Qty</th><th>Length</th><th>Colour</th><th>Type</th></tr></thead><tbody>${shopping}</tbody></table>`:'<div class="empty-state">Nothing to buy.</div>'}<div class="table-foot">Lengths come from the rack positions plus the slack per lead. Change stock lengths in Rack settings.</div></section></div>`;
}
