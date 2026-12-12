import {explainRegion,type BatchResult,type Campaign,type PlacementResult} from '../lib/batch'
import {pct} from '../lib/audit'

const labels={'Ready':'Ready','Needs edit':'Needs a crop fix','Blocked':'Needs different artwork','Review required':'Needs manual review'}

function Cell({result,placement,open}:{result?:PlacementResult,placement:string,open:()=>void}){
  const finding=result?.regions.find(item=>item.region.required&&!item.pass)
  return <div className="batch-cell">
    <button type="button" className="text-button" title={placement} onClick={open}
      aria-label={(result?'Inspect ':'Assign or choose a creative for ')+placement}>
      {result?labels[result.verdict]:'Unassigned'}
    </button>
    {result&&<>
      <span>{result.reason}</span>
      <small>Rule v{result.rule.version} · {result.rule.verification}</small>
      {finding&&<span>{pct(finding.visible)} visible · {pct(finding.threshold)} required · {explainRegion(finding)}</span>}
    </>}
  </div>
}

export function BatchMatrix({campaign,audit,open}:{campaign:Campaign,audit:BatchResult,open:(placement:string,asset:string|null)=>void}){
  const placements=audit.placements.map(result=>({rule:result.rule,asset:result.asset,result:result.asset?result:undefined}))
  return <>
    <p>Choose a creative and placement to assign it and inspect its crop. Each placement uses one creative in the campaign report.</p>
    <div className="batch-table">
      <table>
        <caption>Creative assignments and placement checks</caption>
        <thead><tr><th scope="col">Creative</th>{placements.map(({rule})=><th key={rule.id} scope="col">{rule.name}</th>)}</tr></thead>
        <tbody>{campaign.assets.map(asset=><tr key={asset.id}><th scope="row">{asset.name}</th>
          {placements.map(({rule,asset:assigned,result})=><td key={rule.id}><Cell placement={rule.name+' · '+asset.name}
            result={assigned?.id===asset.id?result:undefined} open={()=>open(rule.id,asset.id)}/></td>)}
        </tr>)}</tbody>
      </table>
    </div>
    <ul className="batch-mobile" aria-label="Placement assignments">
      {placements.map(({rule,asset,result})=><li key={rule.id}>
        <strong>{rule.name}</strong> · {asset?.name??'Unassigned'}
        <Cell placement={rule.name} result={result} open={()=>open(rule.id,null)}/>
        <label>Assign creative <select value={asset?.id??''} onChange={event=>open(rule.id,event.target.value||null)}>
          <option value="" disabled>Choose creative</option>
          {campaign.assets.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
      </li>)}
    </ul>
  </>
}
