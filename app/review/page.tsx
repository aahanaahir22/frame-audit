import {ReviewWorkspace} from './workspace'
export const dynamic='force-dynamic'
export default async function ReviewPage({searchParams}:{searchParams:Promise<{revision?:string,demo?:string,editor?:string,from?:string}>}){
  const query=await searchParams
  return <ReviewWorkspace requested={query.revision} demoMode={query.demo==='1'} openEditor={query.editor==='1'} fromInspector={query.from==='inspector'}/>
}
