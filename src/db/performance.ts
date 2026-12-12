import type {Pool} from "pg";
import {createHash} from "node:crypto";

type Metric={key:string;operation:string;calls:number;errors:number;max:number;total:number;slow:number};
type Registry={since:number;rows:Map<string,Metric>};
const state=globalThis as typeof globalThis & {sbPerformance?:Registry};
const registry=state.sbPerformance??={since:Date.now(),rows:new Map()};

// Each worker holds bounded counters only. Keep SQL, values, and error details out of telemetry.
export function observeQuery(text:string,duration:number,failed:boolean){
 const operation=/^\s*(select|insert|update|delete|with|begin|commit|rollback)\b/i.exec(text)?.[1].toUpperCase()??"OTHER";
 const key=createHash("sha256").update(text).digest("hex").slice(0,10);
 const id=registry.rows.size>=255&&!registry.rows.has(key)?"other":key;
 const m=registry.rows.get(id)??{key:id,operation:id==="other"?"OTHER":operation,calls:0,errors:0,max:0,total:0,slow:0};
 m.calls++;m.errors+=Number(failed);m.max=Math.max(m.max,duration);m.total+=duration;m.slow+=Number(duration>=500);
 registry.rows.set(id,m)
}
export function monitorPool(pool:Pool){
 const tracked=pool as Pool&{__sbTracked?:boolean};
 if(tracked.__sbTracked)return;
 tracked.__sbTracked=true;
 pool.on("connect",client=>{
  const original=client.query;
  client.query=function(...args:unknown[]){
   const first=args[0] as {text?:string}|string|undefined;
   const text=typeof first==="string"?first:first?.text;
   const start=performance.now();
   const finish=(error?:unknown)=>{if(text)observeQuery(text,performance.now()-start,!!error)};
   const cb=args[args.length-1];
   if(typeof cb==="function")args[args.length-1]=function(this:unknown,...values:unknown[]){finish(values[0]);return Reflect.apply(cb,this,values)};
   try{
    const result=Reflect.apply(original,client,args);
    if(typeof cb!=="function"&&result instanceof Promise)void result.then(()=>finish(),finish);
    return result;
   }catch(error){finish(error);throw error}
  } as typeof client.query;
 });
}
export function performanceReport(){
 const rows=Array.from(registry.rows.values()),sum=(key:"errors"|"slow"|"calls")=>rows.reduce((n,m)=>n+m[key],0);
 return {since:registry.since,calls:sum("calls"),slow:sum("slow"),errors:sum("errors"),rows:rows.sort((a,b)=>b.errors-a.errors||b.slow-a.slow||b.max-a.max).slice(0,12).map(m=>({...m,avg:Math.round(m.total/m.calls),max:Math.round(m.max)}))};
}
