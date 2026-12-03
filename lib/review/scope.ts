export function workspacePath(path:string,workspace?:string|null){
  if(!workspace||workspace==='night-signal')return path
  const [base,fragment]=path.split('#',2)
  return base+(base.includes('?')?'&':'?')+'workspace='+encodeURIComponent(workspace)+(fragment?'#'+fragment:'')
}

export function scoped(path:string){
  if(typeof window==='undefined')return path
  return workspacePath(path,new URLSearchParams(window.location.search).get('workspace'))
}
