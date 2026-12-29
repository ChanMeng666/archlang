// Independent numerical reference. Coordinates in sheet mm. No compiler geometry.
export const N = 65536
export const polar = (cx,cy,r,t) => [cx+r*Math.cos(t),cy+r*Math.sin(t)]
export const dist = (a,b) => Math.hypot(b[0]-a[0],b[1]-a[1])
export function path(fn,n=N) {
  return Array.from({length:n+1},(_,i)=>fn(i/n))
}
export function measure(poly) {
  let twice=0, perimeter=0
  const [x,y]=poly[0]
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length]
    twice+=(a[0]-x)*(b[1]-y)-(a[1]-y)*(b[0]-x)
    perimeter+=dist(a,b)
  }
  return [Math.abs(twice)/2e6,perimeter]
}
function side(a,b,p) {
  return (b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])
}
// Count proper crossings. Witnesses avoid tangencies and interior vertex hits.
export function crossings(curve,tail) {
  let hits=0
  const legs=[curve.at(-1),...tail,curve[0]]
  for(let i=1;i<legs.length;i++){
    const a=legs[i-1],b=legs[i]
    for(let j=1;j<curve.length;j++){
      const c=curve[j-1],d=curve[j]
      if(side(a,b,c)*side(a,b,d)<0 && side(c,d,a)*side(c,d,b)<0) hits++
    }
  }
  return hits
}
