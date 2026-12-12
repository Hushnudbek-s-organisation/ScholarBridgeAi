export type Visit={kind:"university"|"scholarship";id:number;title:string};
export function recentVisits(owner:number):Visit[]{
 try{const rows=JSON.parse(sessionStorage.getItem("sb:visits:"+owner)||"[]");if(Array.isArray(rows))return rows.filter(r=>Number.isInteger(r?.id)&&typeof r.title==="string"&&["university","scholarship"].includes(r.kind)).slice(0,6)}catch{}
 return [];
}
export function visit(owner:number|undefined,entry:Visit){
 if(!owner)return;
 try{sessionStorage.setItem("sb:visits:"+owner,JSON.stringify([entry,...recentVisits(owner).filter(v=>v.id!==entry.id||v.kind!==entry.kind)].slice(0,6)))}catch{}
}
export type Resume={tab:string;app?:number|null};
export function rememberPlace(owner:number,tab:string,app?:number|null){
 if(!/^(materials|applications|study-plan|workspace)(\/|$)/.test(tab))return;
 try{localStorage.setItem("sb:continue:"+owner,JSON.stringify({tab,app}))}catch{}
}
export function lastPlace(owner:number):Resume|null{
 try{const p=JSON.parse(localStorage.getItem("sb:continue:"+owner)||"null");if(typeof p?.tab==="string"&&/^(materials|applications|study-plan|workspace)(\/[a-z-]+)?$/.test(p.tab))return p}catch{}
 return null;
}
export type SchoolContext={id:number;name:string;site:string;tuition:number|null;criteria:{field:string;value:number;source:string;cycle?:string|null}[]};
let current:SchoolContext|null=null;
export function setSchool(value:SchoolContext|null){current=value}
export function currentSchool(){return current}
