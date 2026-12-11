export function distance(player: readonly number[], reference: readonly number[]): number {
 if (player.length !== reference.length || !player.length || [...player,...reference].some(v=>!Number.isInteger(v)||v<1||v>5)) throw new Error("Respostes no vàlides");
 return player.reduce((sum,v,i)=>sum+Math.abs(v-reference[i]),0);
}
export function rank<T extends {id:string;distance:number}>(scores: T[]) {
 const sorted=[...scores].sort((a,b)=>a.distance-b.distance);
 return sorted.map((s,i)=>({...s,position:i>0&&s.distance===sorted[i-1].distance?sorted.findIndex(x=>x.distance===s.distance)+1:i+1}));
}
