"use client";
import {useEffect,useState,useRef} from "react";
import {createClient, SupabaseClient} from "@supabase/supabase-js";
import {questionnaire} from "../lib/questions";
import {distance,rank} from "../lib/scoring";
import {QRCodeSVG} from "qrcode.react";
import "./game.css";
type Q=typeof questionnaire;
type Player={id:string;alias:string};
type Answer={player_id:string|null;confirmed:boolean;values?:Record<string,number>;price?:number};
type Round={id:string;winery:string;wine:string;status:"waiting"|"collecting"|"revealed"|"cancelled";expected:number;questionnaire:Q;participants:string[];responses:Answer[]};
type Game={me:string;organizer:boolean;invite_code:string;recovery_code:string|null;players:Player[];rounds:Round[]};
let client:SupabaseClient|undefined;
function db(){return client??=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);}
async function rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{const {data,error}=await db().rpc(name,args);if(error)throw error;return data as T;}
function message(e:unknown){return e&&typeof e==="object"&&"message" in e?String(e.message):String(e);}
function score(r:Round,p:string){const a=r.responses.find(x=>x.player_id===p),b=r.responses.find(x=>x.player_id===null);if(!a?.values||!b?.values)return null;return distance(r.questionnaire.attributes.map(x=>a.values![x.id]),r.questionnaire.attributes.map(x=>b.values![x.id]));}
function Ballot({round,winery,submit,busy}:{round:Round;winery:boolean;submit:(v:Record<string,number>,p:number)=>void;busy:boolean}){
 const [v,setV]=useState<Record<string,number>>({});const [price,setPrice]=useState(0);
 return <section><h2>{winery?"Resposta del celler":"La teva percepció"}</h2>{round.questionnaire.attributes.map(a=><fieldset key={a.id}><legend>{a.label}</legend><div className="ends"><span>{a.low}</span><span>{a.high}</span></div><div className="scale">{[1,2,3,4,5].map(n=><button type="button" key={n} aria-pressed={v[a.id]===n} onClick={()=>setV(x=>({...x,[a.id]:n}))}>{n}</button>)}</div></fieldset>)}<fieldset><legend>Preu habitual de venda al públic (75 cl)</legend>{round.questionnaire.prices.map((p,i)=><label className="price" key={p}><input type="radio" name={winery?"winery-price":"player-price"} checked={price===i+1} onChange={()=>setPrice(i+1)}/>{p}</label>)}</fieldset><button disabled={busy||!price||round.questionnaire.attributes.some(a=>!v[a.id])} onClick={()=>{if(window.confirm("Confirmes la resposta? No es podrà modificar."))submit(v,price);}}>Confirmar resposta</button></section>;
}
function Results({round,players}:{round:Round;players:Player[]}){
 const ref=round.responses.find(a=>a.player_id===null);
 players=players.filter(p=>round.participants.includes(p.id));
 const chartWidth=Math.max(320,25+players.length*59);
 const x=(i:number)=>20+(chartWidth-25)*(i+.5)/players.length;
 return <section><h2>Resultats · {round.wine}</h2>{[...round.questionnaire.attributes,{id:"price",label:"Preu",low:"Menys de 5 €",high:"35 € o més"}].map(a=>{const val=(r:Answer|undefined)=>a.id==="price"?r?.price:r?.values?.[a.id];const y=(n:number)=>110-(n-1)*23;return <div key={a.id}><h3>{a.label}</h3><div className="ends"><span>{a.low} (1)</span><span>{a.high} (5)</span></div><div className="chart-scroll"><svg style={{minWidth:players.length>5?chartWidth:undefined}} viewBox={`0 0 ${chartWidth} 145`} role="img" aria-label={a.label+": referència del celler "+val(ref)}>{[1,2,3,4,5].map(n=><g key={n}><text x="5" y={y(n)+4} fontSize="10" fill="currentColor">{n}</text><line x1="20" x2={chartWidth-5} y1={y(n)} y2={y(n)} stroke="#ddd"/></g>)}{val(ref)&&<line x1="20" x2={chartWidth-5} y1={y(val(ref)!)} y2={y(val(ref)!)} stroke="#9c2348" strokeWidth="2" strokeDasharray="5 3"/>}{players.map((p,i)=>{const n=val(round.responses.find(x=>x.player_id===p.id));return <g key={p.id}>{n&&<circle cx={x(i)} cy={y(n)} r="5" fill="#263e50"/>}<text x={x(i)} y="130" textAnchor="middle" fontSize="10" fill="currentColor">{p.alias.slice(0,9)}</text></g>})}</svg></div><small>La línia discontínua és el celler.</small></div>})}<h3>Classificació de la ronda</h3><Ranking players={players} scores={players.flatMap(p=>{const d=score(round,p.id);return d===null?[]:[{id:p.id,distance:d}];})}/></section>;
}
function Ranking({players,scores}:{players:Player[];scores:{id:string;distance:number;rounds?:number}[]}){return <ol className="ranking">{rank(scores).map(s=><li key={s.id}><span>{s.position}. {players.find(p=>p.id===s.id)?.alias}</span><span>{s.rounds!==undefined&&<small className="round-count">{s.rounds} {s.rounds===1?"ronda":"rondes"}</small>}<strong>{s.distance.toLocaleString("ca",{maximumFractionDigits:2})}</strong></span></li>)}</ol>;}

type AdminSession={id:string;alias:string;created_at:string};
function Phase({step}:{step:number}){
 return <nav className="phases" aria-label="Fase del tast">{["Llançament","Jugador","Cellerista","Resultats"].map((p,i)=><span key={p} className={i===step?"current":i<step?"done":""} aria-current={i===step?"step":undefined}>{i+1}. {p}</span>)}</nav>;
}
function Invitation({url,onCopy}:{url:string;onCopy:()=>void}){
 return <details className="invitation" open><summary>Convida els jugadors</summary><div className="qr"><QRCodeSVG value={url} size={220} marginSize={4} level="M" title="Codi QR d'invitació"/></div><button type="button" onClick={onCopy}>Copiar enllaç dels jugadors</button><input readOnly aria-label="Enllaç dels jugadors" value={url} onFocus={e=>e.target.select()}/><small>El mateix enllaç i QR serveixen per a tota la sessió.</small></details>;
}
export default function Home(){
 const [ready,setReady]=useState(false),[id,setId]=useState(""),[invite,setInvite]=useState(""),[game,setGame]=useState<Game|null>(null);
 const [alias,setAlias]=useState(""),[wine,setWine]=useState(""),[winery,setWinery]=useState(""),[expected,setExpected]=useState("4");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[offline,setOffline]=useState(false),[history,setHistory]=useState("");
 const [adminSessions,setAdminSessions]=useState<AdminSession[]>([]),[recover,setRecover]=useState(false),[recovery,setRecovery]=useState("");
 const [formNew,setFormNew]=useState(false),[prepare,setPrepare]=useState(false),[handedRound,setHandedRound]=useState("");
 const [origin,setOrigin]=useState(""),[previewShare,setPreviewShare]=useState(""),[notice,setNotice]=useState("");
 const lock=useRef(false),revision=useRef(0);
 async function load(s:string){
  const g=await rpc<Game>("v3_game_state",{p_session:s});
  setGame(g);setId(s);if(g.organizer)localStorage.setItem("tast-admin-v3",s);
  return g;
 }
 useEffect(()=>{let alive=true;(async()=>{try{
  const {data,error}=await db().auth.getSession();if(error)throw error;
  if(!data.session){const a=await db().auth.signInAnonymously();if(a.error)throw a.error;}
  if(!alive)return;
  const params=new URLSearchParams(location.search),code=params.get("join")||"";
  setOrigin(location.origin);setInvite(code);
  const share=params.get("_vercel_share")||sessionStorage.getItem("tast-preview-share")||"";
  if(share){sessionStorage.setItem("tast-preview-share",share);setPreviewShare(share);}
  if(code){
   const s=await rpc<string|null>("v3_lookup_invite",{p_code:code});if(s&&alive)await load(s);
  }else{
   const sessions=await rpc<AdminSession[]>("v3_admin_sessions",{});if(!alive)return;
   setAdminSessions(sessions);const saved=localStorage.getItem("tast-admin-v3");
   const chosen=sessions.find(x=>x.id===saved)||(sessions.length===1?sessions[0]:undefined);
   if(chosen)await load(chosen.id);
  }
  if(alive)setReady(true);
 }catch(e){if(alive)setError(message(e));}})();return()=>{alive=false;};},[]);
 useEffect(()=>{if(!id)return;let alive=true,running=false;
  const refresh=async()=>{if(running||lock.current)return;running=true;const generation=revision.current;
   try{const g=await rpc<Game>("v3_game_state",{p_session:id});if(alive&&generation===revision.current&&!lock.current){setGame(g);setOffline(false);}}
   catch{if(alive&&generation===revision.current)setOffline(true);}finally{running=false;}
  };
  void refresh();const timer=setInterval(refresh,2000);window.addEventListener("online",refresh);document.addEventListener("visibilitychange",refresh);
  return()=>{alive=false;clearInterval(timer);window.removeEventListener("online",refresh);document.removeEventListener("visibilitychange",refresh);};
 },[id]);
 async function act(fn:()=>Promise<void>,reload=true){if(lock.current)return;lock.current=true;revision.current++;setBusy(true);setError("");setNotice("");
  try{await fn();if(reload&&id)await load(id);setOffline(false);}catch(e){setError(message(e));}finally{revision.current++;lock.current=false;setBusy(false);}
 }
 function copy(text:string){void act(async()=>{await navigator.clipboard.writeText(text);setNotice("Copiat.");},false);}
 function enter(s:string){void act(async()=>{await load(s);setPrepare(false);setHistory("");setHandedRound("");},false);}
 const players=[...(game?.players??[])].sort((a,b)=>a.alias.localeCompare(b.alias,"ca"));
 const active=game?.rounds.find(r=>r.status==="waiting"||r.status==="collecting");
 const completed=game?.rounds.filter(r=>r.status==="revealed")||[];
 const last=completed[completed.length-1],selected=completed.find(r=>r.id===history)||last;
 const participating=!!(active&&game&&active.participants.includes(game.me));
 const answered=(p:string|null)=>!!active?.responses.some(a=>a.player_id===p);
 const ownDone=!!game&&answered(game.me),wineryDone=answered(null);
 const canReveal=!!active&&active.status==="collecting"&&active.participants.every(answered)&&wineryDone;
 const averages=players.flatMap(p=>{const distances=completed.map(r=>score(r,p.id)).filter((d):d is number=>d!==null);return distances.length?[{id:p.id,distance:distances.reduce((sum,d)=>sum+d,0)/distances.length,rounds:distances.length}]:[];});
 const url=game&&origin?origin+"/?join="+encodeURIComponent(game.invite_code)+(previewShare?"&_vercel_share="+encodeURIComponent(previewShare):""):"";
 const adminUrl=origin+"/?organitzador=1"+(previewShare?"&_vercel_share="+encodeURIComponent(previewShare):"");
 const roundNo=active?game!.rounds.filter(r=>r.status!=="cancelled").length:completed.length+1;
 function cancel(){if(active&&confirm("Cancel·lar aquest tast? No comptarà al marcador."))void act(async()=>{await rpc("v3_finish_round",{p_round:active.id,p_cancel:true});setPrepare(true);setHandedRound("");});}
 function submit(round:Round,winery:boolean,v:Record<string,number>,p:number){void act(async()=>{await rpc("v3_confirm_response",{p_round:round.id,p_values:v,p_price:p,p_winery:winery});});}
 function leaveAdmin(){void act(async()=>{const sessions=await rpc<AdminSession[]>("v3_admin_sessions",{});setAdminSessions(sessions);setGame(null);setId("");setPrepare(false);setHistory("");setFormNew(false);setHandedRound("");localStorage.removeItem("tast-admin-v3");},false);}
 const controlsDisabled=busy||offline;
 return <main>
  <header><h1>Joc de tast</h1><p>{game?.organizer?"Panell de l’organitzador":game?"Participant · "+(players.find(p=>p.id===game.me)?.alias??""):"Un vi, moltes mirades."}</p></header>
  {error&&<p role="alert" className="error">{error}</p>}{offline&&<p role="status">Connexió interrompuda. Reintentant…</p>}{notice&&<p role="status">{notice}</p>}
  {!ready?<section><p>Connectant…</p><button onClick={()=>location.reload()}>Reintentar</button></section>
  :!game?(invite?<section><h2>Participar en el tast</h2><form onSubmit={e=>{e.preventDefault();void act(async()=>{const s=await rpc<string>("v3_join_game",{p_code:invite,p_alias:alias});await load(s);},false);}}><label>El teu nom o àlies<input required maxLength={40} value={alias} onChange={e=>setAlias(e.target.value)}/></label><button disabled={busy||!alias.trim()}>Entrar al joc</button></form></section>
  :<section><h2>Organitzar un tast</h2>
  {!formNew&&!recover&&<>{adminSessions.map(s=><button key={s.id} className="secondary" disabled={busy} onClick={()=>enter(s.id)}>Continuar sessió · {s.alias} · {new Date(s.created_at).toLocaleDateString("ca")}</button>)}<button onClick={()=>setFormNew(true)}>Crear una sessió nova</button><button className="secondary" onClick={()=>setRecover(true)}>Recuperar amb codi privat</button><p>Si ets jugador, obre l’enllaç o QR de l’organitzador.</p></>}
  {formNew&&<form onSubmit={e=>{e.preventDefault();void act(async()=>{const s=await rpc<string>("v3_create_game",{p_alias:alias});await load(s);setFormNew(false);setPrepare(true);},false);}}><label>El teu nom o àlies<input required maxLength={40} value={alias} onChange={e=>setAlias(e.target.value)}/></label><button disabled={busy||!alias.trim()}>Crear sessió</button><button type="button" className="secondary" onClick={()=>setFormNew(false)}>Enrere</button></form>}
  {recover&&<form onSubmit={e=>{e.preventDefault();void act(async()=>{const s=await rpc<string>("v3_recover_game",{p_code:recovery.trim()});await load(s);setRecovery("");setRecover(false);},false);}}><label>Codi privat de recuperació<input autoComplete="off" value={recovery} onChange={e=>setRecovery(e.target.value)} required/></label><button disabled={busy||!recovery.trim()}>Recuperar sessió</button><button type="button" className="secondary" onClick={()=>setRecover(false)}>Enrere</button></form>}
  </section>)
  :game.organizer?<><h2 className="tast-number">Tast {String(!active&&!prepare&&last?completed.length:roundNo).padStart(2,"0")}</h2>
  <Phase step={!active?(!prepare&&last?3:0):active.status==="waiting"?0:!ownDone?1:!wineryDone?2:3}/>
  {!active&&(prepare||!last)?<section><h2>Preparar el tast</h2><form onSubmit={e=>{e.preventDefault();if(!Number.isSafeInteger(Number(expected))||Number(expected)<1||Number(expected)>2147483647)return;void act(async()=>{await rpc("v3_start_round",{p_session:id,p_winery:winery,p_wine:wine,p_questionnaire:questionnaire,p_expected:Number(expected)});setWinery("");setWine("");setPrepare(false);setHistory("");setHandedRound("");});}}>
   <label>Participants (tu inclòs)<input type="number" min={1} max={2147483647} step={1} required value={expected} onChange={e=>setExpected(e.target.value)}/></label>
   <label>Celler<input required value={winery} onChange={e=>setWinery(e.target.value)}/></label><label>Vi<input required value={wine} onChange={e=>setWine(e.target.value)}/></label>
   <button disabled={controlsDisabled||!winery.trim()||!wine.trim()||!Number.isSafeInteger(Number(expected))||Number(expected)<1||Number(expected)>2147483647}>Llançar el tast</button></form>
   {completed.length>0&&<button className="secondary" onClick={()=>setPrepare(false)}>Tornar als resultats</button>}
  </section>:active?<><section className="wine-heading"><h2>{active.wine}</h2><p>{active.winery}</p>
   {active.status==="waiting"?<><h3>Esperant els jugadors</h3><div className="count">{active.participants.length} / {active.expected}</div><p>Han confirmat que participen en aquest tast.</p><ul>{players.filter(p=>active.participants.includes(p.id)).map(p=><li key={p.id}>{p.alias}{p.id===game.me?" (tu)":""}</li>)}</ul>{url&&<Invitation url={url} onCopy={()=>copy(url)}/>}<button disabled={controlsDisabled} onClick={()=>{if(confirm("Començar amb "+active.participants.length+" participants?"))void act(async()=>{await rpc("v3_start_present",{p_round:active.id});});}}>Començar amb els presents</button></>:null}
  </section>
  {active.status==="collecting"&&(!ownDone?<Ballot key={active.id+"player"} round={active} winery={false} busy={controlsDisabled} submit={(v,p)=>submit(active,false,v,p)}/>
   :!wineryDone?(handedRound!==active.id?<section><h2>Ara, el cellerista</h2><p>La teva valoració està confirmada. Deixa el mòbil al cellerista: no veurà les respostes dels jugadors.</p><button onClick={()=>setHandedRound(active.id)}>Obrir qüestionari del cellerista</button></section>:<Ballot key={active.id+"winery"} round={active} winery busy={controlsDisabled} submit={(v,p)=>submit(active,true,v,p)}/>)
   :<section><h2>Tancament del tast</h2><p>Valoració del cellerista confirmada. Recupera el mòbil.</p><p>{active.participants.filter(answered).length} / {active.participants.length} jugadors han respost.</p><ul className="response-list">{players.filter(p=>active.participants.includes(p.id)).map(p=><li key={p.id}>{p.alias}: {answered(p.id)?"Confirmada":"Pendent"}{!answered(p.id)&&p.id!==game.me&&<button className="secondary exclude-player" disabled={controlsDisabled} onClick={()=>{if(confirm("Excloure "+p.alias+" només d’aquest tast?"))void act(async()=>{await rpc("v3_exclude_player",{p_round:active.id,p_player:p.id});});}}>Excloure del tast</button>}</li>)}</ul><button disabled={controlsDisabled||!canReveal} onClick={()=>void act(async()=>{await rpc("v3_finish_round",{p_round:active.id,p_cancel:false});setHistory("");setPrepare(false);})}>Revelar resultats</button></section>)}
  <section><button className="secondary" disabled={controlsDisabled} onClick={cancel}>Cancel·lar el tast</button></section></>
  :<><section><h2>Tast completat</h2><button onClick={()=>{setPrepare(true);setHistory("");}}>Iniciar el tast següent</button></section>{selected&&<Results round={selected} players={players}/>}<section><h2>Marcador acumulat</h2><p>Distància mitjana per tast disputat · menys és millor.</p><Ranking players={players} scores={averages}/><label>Historial<select value={selected?.id||""} onChange={e=>setHistory(e.target.value)}>{completed.map(r=><option key={r.id} value={r.id}>{r.winery} — {r.wine}</option>)}</select></label></section></>}
  {!active&&<section><details><summary>Accés de l’organitzador i recuperació</summary><p>Guarda l’accés d’organitzador i el codi privat per recuperar aquesta sessió en un altre navegador. No comparteixis el codi amb els jugadors. Si el fas servir en un altre dispositiu, es renovarà.</p><button className="secondary" onClick={()=>copy(adminUrl)}>Copiar accés d’organitzador</button>{game.recovery_code&&<><input aria-label="Codi privat de recuperació" readOnly value={game.recovery_code} onFocus={e=>e.target.select()}/><button className="secondary" onClick={()=>copy(game.recovery_code!)}>Copiar codi privat</button></>}<button className="secondary" onClick={leaveAdmin}>Canviar de sessió</button></details></section>}
  </>:<>{active?<><section><h2>{active.wine}</h2><p>{active.winery}</p>{active.status==="waiting"?(participating?<p>Ja ets al tast. Esperant que comenci…</p>:<button disabled={controlsDisabled} onClick={()=>void act(async()=>{await rpc("v3_ready",{p_round:active.id});})}>Participar en aquest tast</button>):(!participating?<p>El tast ja ha començat. Espera el següent.</p>:ownDone?<p>Resposta confirmada. Esperant els resultats…</p>:null)}</section>{active.status==="collecting"&&participating&&!ownDone&&<Ballot key={active.id+"player"} round={active} winery={false} busy={controlsDisabled} submit={(v,p)=>submit(active,false,v,p)}/>}</>:<>{selected?<><Results round={selected} players={players}/><section><h2>Marcador acumulat</h2><Ranking players={players} scores={averages}/></section></>:null}<section><h2>Esperant el proper tast</h2><p>No cal tornar a obrir l’enllaç ni introduir el nom.</p></section></>}</>}
 </main>;
}
