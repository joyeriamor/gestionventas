const URL= Deno.env.get("SUPABASE_URL")!, KEY=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SICAR="https://qdfaspxnhqnccfxtardn.supabase.co", SK="sb_publishable_lylwkz4qWV5HU7lMwQcR_w_vSckWt3E";
const cors={"Access-Control-Allow-Origin":"https://joyeriamor.github.io","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store"};
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{...cors,"Content-Type":"application/json"}});
class Failure extends Error{status:number;constructor(message:string,status=400){super(message);this.status=status}}
const need=(condition:unknown,message:string,status=400)=>{if(!condition)throw new Failure(message,status)};
async function get(base:string,key:string,token:string,path:string,method="GET",body?:unknown,prefer="return=representation"){
 const response=await fetch(base+path,{method,headers:{apikey:key,Authorization:"Bearer "+token,"Content-Type":"application/json",Prefer:prefer},body:body===undefined?undefined:JSON.stringify(body)});
 const data=await response.json().catch(()=>null);
 if(!response.ok){if(data?.code==="23505")throw new Failure("El registro ya existe.");if(response.status===401||response.status===403)throw new Failure("Acceso no autorizado o sesión vencida.",401);if(data?.code==="23514"||data?.code==="22P02")throw new Failure("Revisa los datos ingresados.");if(data?.code==="P0001")throw new Failure(data.message);console.error("API",response.status,data?.code);throw new Failure("No se pudo completar la operación.",500)}
 return data;
}
const db=(path:string,method="GET",body?:unknown,prefer?:string)=>get(URL,KEY,KEY,"/rest/v1/"+path,method,body,prefer);
const rpc=(name:string,body:unknown)=>db("rpc/"+name,"POST",body);
const eq=(x:unknown)=>encodeURIComponent(String(x));
const profileFields="id,username,full_name,phone,locality,email,status,kind,advisor_id,group_id,created_at";
async function hash(s:string){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("")}
async function throttle(key:string,limit:number){if(!await rpc("promo_throttle",{p_key:key,p_limit:limit}))throw new Failure("Demasiados intentos. Espera 15 minutos.",429)}
async function all(path:string,base=URL,key=KEY,token=KEY){
 const result=[];for(let offset=0;offset<50000;offset+=500){const rows=await get(base,key,token,"/rest/v1/"+path+(path.includes("?")?"&":"?")+"limit=500&offset="+offset);result.push(...rows);if(rows.length<500)return result}
 throw new Failure("Demasiados registros. Reduce el período.");
}
async function admin(token:string){need(/^[a-f0-9]{64}$/.test(token),"Inicia sesión.",401);const digest=await hash(token);const s=(await db("promo_admin_sessions?select=admin_id&token_hash=eq."+digest+"&expires_at=gt."+eq(new Date().toISOString())))[0];need(s,"La sesión de administrador ha vencido.",401);const a=(await db("promo_admin_accounts?select=id,username,display_name,active&id=eq."+eq(s.admin_id)))[0];need(a?.active,"Acceso exclusivo del administrador.",403);return a}
async function person(token:string){need(/^[a-f0-9]{64}$/.test(token),"Inicia sesión.",401);const digest=await hash(token);const s=(await db("promo_sessions?select=person_id&token_hash=eq."+digest+"&expires_at=gt."+eq(new Date().toISOString())))[0];need(s,"La sesión ha vencido.",401);const p=(await db("promo_people?select="+profileFields+"&id=eq."+eq(s.person_id)))[0];need(p&&p.status!=="disabled","Cuenta deshabilitada.",403);return p}
const username=(x:unknown)=>String(x??"").trim().toLowerCase();
const str=(x:unknown,max=250)=>String(x??"").trim().slice(0,max);
const kind=(x:unknown)=>{need(x==="seller"||x==="promoter","Selecciona Vendedora o Promotora.");return String(x)};
// Decode and check JPEG structure before sending bytes to the database.
function jpegValid(value:string,maxBytes=262144,maxEdge=720,landscape=false){try{const j=atob(value),n=j.length;if(n<128||n>maxBytes||j.charCodeAt(0)!==255||j.charCodeAt(1)!==216||j.charCodeAt(n-2)!==255||j.charCodeAt(n-1)!==217)return false;let i=2,frame=false;while(i<n-2){if(j.charCodeAt(i++)!==255)return false;while(i<n&&j.charCodeAt(i)===255)i++;if(i>=n-2)return false;const m=j.charCodeAt(i++);if(m===218)return frame;if(m===217||m===0||m===216)return false;if(m===1||(m>=208&&m<=215))continue;if(i+2>n)return false;const len=j.charCodeAt(i)*256+j.charCodeAt(i+1);if(len<2||i+len>n-2)return false;if([192,193,194].includes(m)){if(len<8)return false;const h=j.charCodeAt(i+3)*256+j.charCodeAt(i+4),w=j.charCodeAt(i+5)*256+j.charCodeAt(i+6);if(!w||!h||w>maxEdge||h>maxEdge||landscape&&(w/h<1.35||w/h>1.9))return false;frame=true}i+=len}return false}catch{return false}}
const INE_BUCKET="gestionventas-ine",INE_LIMIT=225280;
const storageHeaders={apikey:KEY,Authorization:"Bearer "+KEY};
const binary=(value:string)=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
const b64=(bytes:Uint8Array)=>{let result="";for(let i=0;i<bytes.length;i+=8192)result+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(result)};
async function storeINE(path:string,image:string){const r=await fetch(URL+"/storage/v1/object/"+INE_BUCKET+"/"+path,{method:"POST",headers:{...storageHeaders,"Content-Type":"image/jpeg","x-upsert":"false","Cache-Control":"no-store"},body:binary(image)});if(!r.ok)throw new Failure("No se pudo guardar la fotografía de la INE. Intenta nuevamente.",500)}
async function removeINE(folder:string){try{const r=await fetch(URL+"/storage/v1/object/"+INE_BUCKET,{method:"DELETE",headers:{...storageHeaders,"Content-Type":"application/json"},body:JSON.stringify({prefixes:[folder+"/front.jpg",folder+"/back.jpg"]})});if(!r.ok)console.error("INE cleanup",r.status)}catch{console.error("INE cleanup failed")}}
async function loadINE(path:string){const r=await fetch(URL+"/storage/v1/object/authenticated/"+INE_BUCKET+"/"+path,{headers:storageHeaders});if(!r.ok)throw new Failure("No se pudo recuperar la fotografía privada.",500);const bytes=new Uint8Array(await r.arrayBuffer());need(bytes.length<=INE_LIMIT,"Fotografía no disponible.",500);return b64(bytes)}
async function identityFor(id:string){const doc=(await db("promo_identity_documents?select=folder_id,address,birth_date,expiry_year,curp,consent_at&person_id=eq."+eq(id)))[0];if(!doc)return {document:null};const [front,back]=await Promise.all([loadINE(doc.folder_id+"/front.jpg"),loadINE(doc.folder_id+"/back.jpg")]);return {document:{address:doc.address,birth_date:doc.birth_date,expiry_year:doc.expiry_year,curp:doc.curp,consent_at:doc.consent_at,front,back}}}
const uuid=(x:unknown)=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const roleName=(x:string)=>x==="seller"?"Vendedora":"Promotora";
const matchName=(x:unknown)=>String(x??"").trim().replace(/\s+/g," ").toUpperCase().replace(/[ÁÉÍÓÚÜ]/g,c=>("AEIOUU"["ÁÉÍÓÚÜ".indexOf(c)]||c));
async function autoLink(actor:string,keys:string[]|null=null,recheck:string[]|null=null,reset=false){
 const result=await rpc("promo_autolink_sales",{p_keys:keys,p_recheck:recheck,p_reset_manual:reset});
 if(result.linked||result.reset)await audit(actor,"Vinculación automática",result.linked+" folios vinculados; "+result.reset+" revisados");
 return result;
}
const ruleId=(k:string)=>k==="seller"?2:1;
const rule=async(k:string)=> (await db("promo_rules?id=eq."+ruleId(k)))[0];
const audit=(a:string,action:string,detail:string)=>db("promo_audit","POST",{actor:a,action,detail});
const number=(x:unknown)=>{need(x!==""&&x!==null&&x!==undefined&&Number.isFinite(Number(x))&&Number(x)>=0,"Introduce una cantidad válida.");return Number(x)};
// Source sale id + creation instant are stable even when its date or folio is corrected.
// Existing legacy keys are kept when the previous identity matches exactly.
function mapSicarSales(rows:any[],advisors:any[],groups:any[],previous:any[]){
 const a=new Map(advisors.map(x=>[String(x.id),x.nombre])),g=new Map(groups.map(x=>[String(x.id),x.nombre]));
 const instant=(x:unknown)=>{const t=new Date(String(x||""));return Number.isNaN(+t)?"":t.toISOString()};
 const stable=new Map(previous.filter(x=>x.source_created_at).map(x=>[[x.source_id,instant(x.source_created_at)].join("|"),x.source_key]));
 const legacy=new Map(previous.filter(x=>!x.source_created_at).map(x=>[[x.source_id,x.sale_date,x.folio].join("|"),x.source_key]));
 const now=new Date().toISOString();
 return rows.map(v=>{const c=Array.isArray(v.cobranzas)?v.cobranzas[0]:v.cobranzas,created=instant(v.creado_en),stableKey=[v.id,created].join("|"),legacyKey=[v.id,v.fecha,v.folio].join("|"),source_key=(created?stable.get(stableKey):undefined)||legacy.get(legacyKey)||(created?stableKey:legacyKey);
  return {source_key,source_id:v.id,source_created_at:created||null,folio:v.folio,sale_date:v.fecha,customer:v.cliente_nombre,advisor_id:v.id_asesor,source_advisor_name:a.get(String(v.id_asesor))||"",source_group_name:g.get(String(c?.id_grupo??v.id_grupo_importacion))||"",gross:Number(v.monto),net:c?Number(c.monto_neto):null,cancelled:!!v.cancelada_el||!!c?.es_dev_todo,synced_at:now}})
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:cors});
 if(req.method!=="POST")return json({error:"Método no permitido."},405);
 try{
 need(Number(req.headers.get("content-length")||0)<=1100000,"Solicitud demasiado grande.",413);
 const d=await req.json(), action=String(d.action??""), token=String(d.token??"");
 const ip=await hash(req.headers.get("cf-connecting-ip")||req.headers.get("x-real-ip")||"unknown");
 if(action==="health")return json({ok:true});
 if(action==="catalog"){
  await throttle("catalog:"+ip,180);
  const [advisors,groups]=await Promise.all([all("promo_advisors?select=id,name&active=eq.true&order=name,id"),all("promo_groups?select=id,name,advisor_id&active=eq.true&order=name,id")]);
  const ids=new Set(advisors.map(x=>x.id));return json({advisors,groups:groups.filter(x=>ids.has(x.advisor_id))});
 }
 if(action==="register"){
  await throttle("register:"+ip,12); const u=username(d.username),password=String(d.password??"");
  need(/^[a-z0-9][a-z0-9._-]{2,31}$/.test(u),"Usuario: 3 a 32 caracteres, sin espacios.");
  need(new TextEncoder().encode(password).length>=8&&new TextEncoder().encode(password).length<=72,"Contraseña de 8 a 72 bytes.");
  const name=str(d.full_name,150), phone=str(d.phone,30);need(name.length>=3&&phone.length>=7,"Ingresa tu nombre y teléfono.");
  const k=kind(d.kind);
  need(uuid(d.advisor_id)&&uuid(d.group_id),"Selecciona un asesor y un grupo.");
  const photo=String(d.selfie??"");need(photo.length>=172&&photo.length<=349528&&/^[A-Za-z0-9+/]+={0,2}$/.test(photo)&&jpegValid(photo),"Captura una selfie válida con la cámara frontal.");
  const front=String(d.ine_front??""),back=String(d.ine_back??"");
  const validDocument=(x:string)=>x.length>=172&&x.length<=300376&&/^[A-Za-z0-9+/]+={0,2}$/.test(x)&&jpegValid(x,INE_LIMIT,1400,true);
  need(validDocument(front)&&validDocument(back)&&front!==back,"Captura el frente y reverso de tu INE por separado.");
  const address=str(d.address,400),locality=str(d.locality),birth=str(d.birth_date,10),year=Number(d.expiry_year),curp=str(d.curp,18).toUpperCase();
  need(address.length>=4&&locality.length>=2,"Completa tu domicilio y localidad.");
  need(/^\d{4}-\d{2}-\d{2}$/.test(birth)&&birth>="1900-01-01"&&birth<=new Date().toISOString().slice(0,10),"Revisa tu fecha de nacimiento.");
  need(Number.isInteger(year)&&year>=1900&&year<=2200,"Revisa el año final de vigencia.");
  need(/^[A-Z]{4}[0-9]{6}[A-Z]{6}[A-Z0-9][0-9]$/.test(curp),"Revisa el formato de tu CURP.");
  need(d.ine_consent===true,"Confirma los datos y la autorización de conservar las fotos de tu INE.");
  // Verify availability before accepting document bytes.
  const [validA,validG,existing,existingIdentity]=await Promise.all([db("promo_advisors?select=id&active=eq.true&id=eq."+eq(d.advisor_id)),db("promo_groups?select=id&active=eq.true&advisor_id=eq."+eq(d.advisor_id)+"&id=eq."+eq(d.group_id)),db("promo_people?select=id&username=eq."+eq(u)),db("promo_identity_documents?select=person_id&curp=eq."+eq(curp))]);
  need(validA.length&&validG.length,"Selecciona un asesor y grupo activos.");need(!existing.length&&!existingIdentity.length,"Ya existe un registro con estos datos. Comunícate con Administración.");
  const folder=crypto.randomUUID();let committed=false;
  try{
   await storeINE(folder+"/front.jpg",front);await storeINE(folder+"/back.jpg",back);
   await rpc("promo_register_identity",{p_username:u,p_name:name,p_phone:phone,p_locality:locality,p_email:str(d.email),p_password:password,p_kind:k,p_advisor:d.advisor_id,p_group:d.group_id,p_selfie_base64:photo,p_address:address,p_birth_date:birth,p_expiry_year:year,p_curp:curp,p_folder:folder,p_consent:true});committed=true;
  }catch(err){
   // If the database response was interrupted, never delete documents of an already committed registration.
   try{committed=(await db("promo_identity_documents?select=person_id&folder_id=eq."+eq(folder))).length>0;if(!committed)await removeINE(folder)}catch{console.error("INE registration reconciliation pending")}
   if(!committed)throw err;
  }
  try{await audit("Registro público","Alta pendiente",u+" · "+roleName(k))}catch{console.error("Registration audit unavailable")}
  return json({ok:true});
 }
 if(action==="admin_login"){
  await throttle("admin-login:"+ip,30);const u=username(d.username);need(/^[a-z0-9][a-z0-9._-]{2,31}$/.test(u),"Usuario o contraseña incorrectos.",401);
  const t=await rpc("promo_admin_login",{p_username:u,p_password:String(d.password??"")});need(t,"Usuario o contraseña incorrectos.",401);return json({token:t});
 }
 if(action==="login"){
  await throttle("login:"+ip,50);const u=username(d.username);need(/^[a-z0-9][a-z0-9._-]{2,31}$/.test(u),"Usuario o contraseña incorrectos.",401);
  const t=await rpc("promo_login",{p_username:u,p_password:String(d.password??"")});need(t,"Usuario o contraseña incorrectos.",401);return json({token:t});
 }
 if(d.mode==="promo"){
  const p=await person(token);
  if(action==="logout"){await db("promo_sessions?token_hash=eq."+await hash(token),"DELETE");return json({ok:true})}
  if(action==="photo"){const photo=await rpc("promo_selfie_for",{p_id:p.id});return json({photo:photo||null})}
  if(action==="identity")return json(await identityFor(p.id));
  if(action==="data"){
   const [a,g,photos,documents]=await Promise.all([p.advisor_id?db("promo_advisors?select=name&id=eq."+eq(p.advisor_id)):[],p.group_id?db("promo_groups?select=name&id=eq."+eq(p.group_id)):[],db("promo_selfies?select=person_id&person_id=eq."+eq(p.id)),db("promo_identity_documents?select=person_id&person_id=eq."+eq(p.id))]);
   const profile={...p,advisor_name:a[0]?.name||"",group_name:g[0]?.name||"",has_photo:photos.length>0,has_ine:documents.length>0};
   if(p.status!=="active")return json({profile,rules:null,sales:[],gifts:[],rewards:[],total:0});
   const [rules,sales,gifts,rewards,total]=await Promise.all([rule(p.kind),all("promo_sales?select=folio,sale_date,gross,net,cancelled&person_id=eq."+eq(p.id)+"&order=sale_date.desc,folio"),all("promo_gifts?active=eq.true&kind=eq."+eq(p.kind)+"&order=level,title"),all("promo_rewards?person_id=eq."+eq(p.id)+"&select=*,promo_gifts(title)&order=created_at.desc"),rpc("promo_total",{p_id:p.id})]);
   return json({profile,rules,sales,gifts,rewards,total});
  }
  if(action==="claim"){await rpc("promo_claim",{p_id:p.id,p_gift:d.id});await audit(p.username,"Solicitud de regalo",String(d.id));return json({ok:true})}
  throw new Failure("Acción no autorizada.",403)
 }
 need(d.mode==="admin","Acceso no autorizado.",403);
 const a=await admin(token), actor=a.display_name;
 if(action==="logout"){await db("promo_admin_sessions?token_hash=eq."+await hash(token),"DELETE");return json({ok:true})}
 if(action==="data"){
  const [rules,people,sales,gifts,rewards,logs,advisors,groups,photos,documents]=await Promise.all([db("promo_rules?order=id"),all("promo_people?select="+profileFields+"&order=created_at.desc,id"),all("promo_sales?order=sale_date.desc,source_key"),all("promo_gifts?order=level,title"),all("promo_rewards?select=*,promo_gifts(title)&order=created_at.desc,id"),db("promo_audit?order=created_at.desc&limit=200"),all("promo_advisors?order=name,id"),all("promo_groups?order=name,id"),all("promo_selfies?select=person_id&order=person_id"),all("promo_identity_documents?select=person_id&order=person_id")]);
  const photoIds=new Set(photos.map(x=>x.person_id)),docIds=new Set(documents.map(x=>x.person_id));
  return json({profile:a,rules,people:people.map(p=>({...p,has_photo:photoIds.has(p.id),has_ine:docIds.has(p.id)})),sales,gifts,rewards,logs,advisors,groups});
 }
 if(action==="identity"){need(uuid(d.id),"Cuenta inválida.");const result=await identityFor(d.id);if(result.document)await audit(actor,"Consulta de expediente INE",d.id);return json(result)}
 if(action==="photo"){
  need(uuid(d.id),"Cuenta inválida.");const photo=await rpc("promo_selfie_for",{p_id:d.id});return json({photo:photo||null});
 }
 if(action==="advisor"){
  const name=str(d.name,100);need(name.length>=2&&typeof d.active==="boolean","Ingresa el nombre del asesor y su estado.");
  if(d.id){need(uuid(d.id),"Asesor inválido.");need((await db("promo_advisors?id=eq."+eq(d.id),"PATCH",{name,active:d.active})).length,"No se encontró el asesor.");}
  else await db("promo_advisors","POST",{name,active:d.active});
  await audit(actor,"Asesor actualizado",name);const auto=await autoLink(actor);return json({ok:true,auto_linked:auto.linked});
 }
 if(action==="group"){
  const name=str(d.name,100);need(name.length>=1&&typeof d.active==="boolean","Ingresa el nombre del grupo y su estado.");
  if(d.id){need(uuid(d.id),"Grupo inválido.");need((await db("promo_groups?id=eq."+eq(d.id),"PATCH",{name,active:d.active})).length,"No se encontró el grupo.");}
  else {need(uuid(d.advisor_id),"Selecciona el asesor.");const a=(await db("promo_advisors?select=id,active&id=eq."+eq(d.advisor_id)))[0];need(a?.active,"Selecciona un asesor activo.");await db("promo_groups","POST",{name,advisor_id:d.advisor_id,active:d.active});}
  await audit(actor,"Grupo actualizado",name);return json({ok:true});
 }
 if(action==="person_status"){
  need(["active","disabled","pending"].includes(d.status),"Estado inválido.");
  need(uuid(d.id),"Cuenta inválida.");const p=(await db("promo_people?select=id,advisor_id,group_id&id=eq."+eq(d.id)))[0];need(p,"No se encontró la cuenta.");
  const assignment:Record<string,unknown>={status:d.status};
  if(d.advisor_id!==undefined||d.group_id!==undefined){
   need(uuid(d.advisor_id)&&uuid(d.group_id),"Selecciona un asesor y grupo.");
   if(p.advisor_id!==d.advisor_id||p.group_id!==d.group_id){
    const [a,g]=await Promise.all([db("promo_advisors?select=id&active=eq.true&id=eq."+eq(d.advisor_id)),db("promo_groups?select=id&active=eq.true&advisor_id=eq."+eq(d.advisor_id)+"&id=eq."+eq(d.group_id))]);
    need(a.length&&g.length,"Selecciona un asesor y grupo activos que correspondan.");assignment.advisor_id=d.advisor_id;assignment.group_id=d.group_id;
    await audit(actor,"Asignación de equipo",String(d.id)+" → "+d.advisor_id+" / "+d.group_id);
   }
  }
  if(d.status==="active"){
   const advisor=assignment.advisor_id??p.advisor_id,group=assignment.group_id??p.group_id;
   need(uuid(advisor)&&uuid(group),"Selecciona un asesor y grupo activos.");
   const [a,g,selfie,ine]=await Promise.all([db("promo_advisors?select=id&active=eq.true&id=eq."+eq(advisor)),db("promo_groups?select=id&active=eq.true&advisor_id=eq."+eq(advisor)+"&id=eq."+eq(group)),db("promo_selfies?select=person_id&person_id=eq."+eq(d.id)),db("promo_identity_documents?select=person_id&person_id=eq."+eq(d.id))]);
   need(a.length&&g.length,"No se puede autorizar sin un asesor y grupo activos.");need(selfie.length&&ine.length,"El expediente debe incluir la selfie y ambos lados de la INE.");
  }
  await db("promo_people?id=eq."+eq(d.id),"PATCH",assignment);if(d.status==="disabled")await db("promo_sessions?person_id=eq."+eq(d.id),"DELETE");await audit(actor,"Estado de cuenta",String(d.id)+" → "+d.status);const auto=d.status==="active"?await autoLink(actor):{linked:0};return json({ok:true,auto_linked:auto.linked})
 }
 if(action==="rules"){
  const k=kind(d.kind),bronze=number(d.bronze),silver=number(d.silver),gold=number(d.gold);need(bronze<silver&&silver<gold,"Las metas deben aumentar: Bronce, Plata y Oro.");
  need(["gross","net"].includes(d.metric),"Métrica inválida.");const start=d.period_start||null,end=d.period_end||null;need(!start||!end||start<=end,"Fechas inválidas.");
  await db("promo_rules?id=eq."+ruleId(k),"PATCH",{bronze,silver,gold,metric:d.metric,period_start:start,period_end:end,notes:str(d.notes,2000)});await audit(actor,"Reglas actualizadas",roleName(k)+" · Metas: "+bronze+" / "+silver+" / "+gold);return json({ok:true})
 }
 if(action==="gift"){
  const title=str(d.title,150),description=str(d.description,1500),image_url=str(d.image_url,1000),level=number(d.level),stock=number(d.stock);
  need(title&&[1,2,3].includes(level)&&Number.isInteger(stock),"Revisa los datos del regalo.");
  need(!image_url||/^https:\/\/[^ ]+$/i.test(image_url),"Usa una dirección HTTPS de imagen.");
  const item={title,description,image_url,level,stock,active:d.active===true};
  if(d.id)await db("promo_gifts?id=eq."+eq(d.id),"PATCH",item);else await db("promo_gifts","POST",{...item,kind:kind(d.kind)});
  await audit(actor,"Regalo actualizado",title);return json({ok:true})
 }
 if(action==="reward_status"){await rpc("promo_reward_status",{p_reward:d.id,p_status:d.status});await audit(actor,"Entrega de recompensa",String(d.id)+" → "+d.status);return json({ok:true})}
 if(action==="link"){
  const keys=Array.isArray(d.keys)?d.keys:[];need(keys.length>0&&keys.length<=200&&keys.every((k:unknown)=>typeof k==="string"&&k.length<=250)&&new Set(keys).size===keys.length,"Selecciona de 1 a 200 folios distintos.");
  need(!d.person_id||uuid(d.person_id),"Cuenta inválida.");
  const count=await rpc("promo_link_sales",{p_keys:keys,p_person:d.person_id||null});
  await audit(actor,"Vinculación de ventas",count+" folios → "+(d.person_id||"sin asignar"));return json({ok:true,count})
 }
 if(action==="auto_link"||action==="reset_auto_link"){
  const reset=action==="reset_auto_link",keys=reset&&Array.isArray(d.keys)?d.keys:null;
  if(reset)need(keys&&keys.length>0&&keys.length<=200&&keys.every((k:unknown)=>typeof k==="string"&&k.length<=250)&&new Set(keys).size===keys.length,"Selecciona de 1 a 200 folios distintos.");
  const result=await autoLink(actor,keys,null,reset);return json({ok:true,...result});
 }
 if(action==="sync"){
  const st=String(d.sicar_token??"");need(st,"Inicia sesión en Cobranza.");
  const u=await get(SICAR,SK,st,"/auth/v1/user");
  const p=(await get(SICAR,SK,st,"/rest/v1/perfiles?select=rol,activo&id=eq."+eq(u.id)))[0];need(p?.activo&&p.rol==="admin","Se requiere un administrador de Cobranza.",403);
  const from=str(d.from,10),to=str(d.to,10);need(/^\d{4}-\d{2}-\d{2}$/.test(from)&&/^\d{4}-\d{2}-\d{2}$/.test(to)&&from<=to,"Selecciona fechas válidas.");
  const [rows,advisors,groups,previous]=await Promise.all([
   all("ventas?select=id,fecha,folio,cliente_nombre,monto,id_asesor,id_grupo_importacion,creado_en,cancelada_el,cobranzas(monto_neto,es_dev_todo,id_grupo)&fecha=gte."+from+"&fecha=lte."+to+"&order=id",SICAR,SK,st),
   all("asesores?select=id,nombre&order=id",SICAR,SK,st),
   all("grupos?select=id,nombre&order=id",SICAR,SK,st),
   all("promo_sales?select=source_key,source_id,sale_date,folio,source_created_at,customer,source_advisor_name,assignment_method&order=source_key")
  ]);
  const mapped=mapSicarSales(rows,advisors,groups,previous);
  const known=new Map(previous.map(x=>[x.source_key,x]));const inserted=mapped.filter(x=>!known.has(x.source_key)).length;
  const changed=mapped.filter(x=>{const old=known.get(x.source_key);return old?.assignment_method==="automatic"&&(matchName(old.customer)!==matchName(x.customer)||matchName(old.source_advisor_name)!==matchName(x.source_advisor_name))}).map(x=>x.source_key);
  for(let i=0;i<mapped.length;i+=200)await db("promo_sales?on_conflict=source_key","POST",mapped.slice(i,i+200),"resolution=merge-duplicates,return=minimal");
  const auto=await autoLink(actor,null,changed,false);
  await audit(actor,"Sincronización SICAR",mapped.length+" folios ("+inserted+" nuevos, "+(mapped.length-inserted)+" actualizados, "+auto.linked+" vinculados automáticamente; "+from+" a "+to+")");return json({ok:true,count:mapped.length,inserted,updated:mapped.length-inserted,cancelled:mapped.filter(x=>x.cancelled).length,auto_linked:auto.linked})
 }
 throw new Failure("Acción desconocida.",404)
 }catch(e){if(e instanceof Failure)return json({error:e.message},e.status);console.error("Error de portal",e instanceof Error?e.name:"unknown");return json({error:"No se pudo completar la solicitud."},500)}
});