'use client'

import {preload} from 'react-dom'
import {animate} from 'motion/react'
import {useEffect, useId, useRef, useState, useSyncExternalStore} from 'react'
import {projectGuide, type Rect} from '../lib/audit'
import {auditCampaign, sourceBox} from '../lib/batch'
import {demo, demoAt, flagship, redesign} from '../lib/fixture'

const heroArtwork='/night-signal-hero.webp'
const fixture = auditCampaign(demo())
const corrected = auditCampaign(demoAt('ready'))
const frames = ['square-feed', 'wide-preroll', 'vertical-story'].map(id =>
  fixture.placements.find(item => item.rule.id === id)!)
const coordinates = ({x, y, w, h}: Rect) => ({x, y, width: w, height: h})
const names = ['Feed','Wide','Story']
const motionQuery = '(prefers-reduced-motion: reduce)'
const prefersReduced = () => window.matchMedia(motionQuery).matches

function subscribeMotion(update:()=>void){
  const media = window.matchMedia(motionQuery)
  media.addEventListener('change',update)
  return () => media.removeEventListener('change',update)
}

export function Hero({onSample, onUpload}: {onSample: () => void, onUpload: () => void}){
  preload(heroArtwork,{as:'image',fetchPriority:'high'})
  const reduced = useSyncExternalStore(subscribeMotion,prefersReduced,()=>false)
  const [playing, setPlaying] = useState(false)
  const [visible, setVisible] = useState(false)
  const [tabVisible, setTabVisible] = useState(false)
  const [index, setIndex] = useState(2)
  const [storyboard,setStoryboard] = useState(false)
  const [fixed,setFixed] = useState(false)
  const original = frames[index]
  const frame = fixed ? corrected.placements.find(item => item.rule.id === original.rule.id)! : original
  const artwork = frame.asset?.id === redesign.id ? redesign.src : heroArtwork
  const [crop, setCrop] = useState(frames[2].crop!)
  const latest = useRef(crop)
  const projection = useRef<HTMLDivElement>(null)
  const clip = useId()
  const safe = projectGuide(frame.rule.safe, crop)
  const failed = frame.regions.find(item => item.region.required && !item.pass)

  useEffect(() => {
    const target = frame.crop!
    const from = latest.current
    if(reduced || !visible || !tabVisible){
      latest.current = target
      setCrop(target)
      return
    }
    if(from === target) return
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t
    const animation = animate(0, 1, {duration: .64, ease: [.24, .76, .2, 1], onUpdate(t){
      const next = {x: lerp(from.x, target.x, t), y: lerp(from.y, target.y, t),
        w: lerp(from.w, target.w, t), h: lerp(from.h, target.h, t)}
      latest.current = next
      setCrop(next)
    }})
    return () => animation.stop()
  }, [frame, reduced, visible, tabVisible])

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    if(projection.current) observer.observe(projection.current)
    const update = () => setTabVisible(!document.hidden)
    update()
    document.addEventListener('visibilitychange', update)
    return () => {observer.disconnect(); document.removeEventListener('visibilitychange', update)}
  }, [])

  useEffect(() => {
    if(!storyboard || !playing || reduced || !visible || !tabVisible || index === frames.length - 1) return
    const timer = window.setTimeout(() => {setFixed(false);setIndex(index + 1)}, 2300)
    return () => window.clearTimeout(timer)
  }, [index, playing, reduced, visible, tabVisible, storyboard])

  return <section className="hero demo-entrance proof-entrance" id="top" aria-labelledby="hero-title">
    <header className="masthead">
      <a className="brand" href="#top" aria-label="Frame Audit home"><i aria-hidden="true"/>Frame Audit</a>
      <nav aria-label="Main navigation">
        <a className="masthead-link" href="/case-study">How it works</a>
        <a className="masthead-link team-link" href="/review">Team workspace <span aria-hidden="true">↗</span></a>
      </nav>
    </header>
    <div className="hero-body">
      <div className="hero-copy">
        <p className="proof-label mono">Creative preflight</p>
        <h1 id="hero-title">Catch the crop<br/>before it <em>ships.</em></h1>
        <p className="proof-description">See where an ad loses its offer, logo, or fine print across six formats. Fix the crop before you send it for approval.</p>
        <div className="hero-actions">
          <button className="primary" onClick={() => {setPlaying(false); onSample()}}>Try the sample campaign <span aria-hidden="true">↘</span></button>
          <button className="outline" onClick={() => {setPlaying(false); onUpload()}}>Audit your campaign</button>
        </div>
        <p className="guest-note">No account needed to try the demo or check your own artwork.</p>
      </div>
      <div className="proof-station">
        <div className="projection" ref={projection}>
          <div className="projection-head mono"><span>NIGHT SIGNAL</span><span>Interactive proof</span></div>
          <div className="projection-window">
            <svg viewBox="-30 -30 1060 1060" role="img" aria-label={`Night Signal artwork in ${frame.rule.name}`}>
              <defs><clipPath id={clip}><rect {...coordinates(crop)}/></clipPath></defs>
              <image href={artwork} width="1000" height="1000" opacity=".26"/>
              <image href={artwork} width="1000" height="1000" clipPath={`url(#${clip})`}/>
              <g clipPath={`url(#${clip})`}>
                {frame.rule.masks.map(mask => <rect key={mask.name} {...coordinates(projectGuide(mask, crop))} fill="#111a16" opacity=".75"/>)}
                <rect className="hero-safe" {...coordinates(safe)} fill="none" stroke="#e1fa99" strokeWidth="3" strokeDasharray="9 8"/>
              </g>
              {failed && <rect {...coordinates(sourceBox(failed.region, flagship))} fill="#ffad9440" stroke="#ffad94" strokeWidth="4"/>}
              <rect className="hero-aperture" {...coordinates(crop)} fill="none" stroke="#fbf3e8" strokeWidth="4"/>
            </svg>
            {fixed&&!reduced&&<span className="proof-pulse" aria-hidden="true"/>}
          </div>
          <div className="projection-verdict" aria-live="polite">
            <span>{frame.rule.name}</span>
            <strong className={frame.verdict==='Ready'?'pass':frame.verdict==='Blocked'?'flag':'needs'}>
              {frame.verdict === 'Ready' ? '✓ Key details fit' : frame.verdict === 'Blocked' ? '! Needs a wide design' : '! Key details cut off'}
            </strong>
          </div>
          <div className="project-controls">
            <div className="ratio-switch" role="group" aria-label="Ad format">{frames.map((item, i) =>
              <button key={item.rule.id} aria-label={`Preview ${item.rule.name}`} aria-pressed={index === i}
                onClick={() => {setIndex(i); setFixed(false); setPlaying(false)}}>{names[i]} <small>{item.rule.ratio}</small></button>)}</div>
            {!reduced && <button className="play-toggle" onClick={() => {
              setFixed(false)
              if(!storyboard||index===frames.length-1){setStoryboard(true);setIndex(0);setPlaying(true)}
              else setPlaying(!playing)
            }}>{!storyboard ? 'Play format preview' : index === frames.length - 1 ? 'Replay' : playing ? 'Pause' : 'Play'}</button>}
          </div>
          <div className="proof-switch">
            <span>{original.verdict==='Ready'?'The square crop preserves the offer.':fixed?
              'The marked details now fit inside the crop.':'Switch formats or preview a fix.'}</span>
            {original.verdict!=='Ready'&&<button type="button" className="text-button" aria-pressed={fixed}
              onClick={()=>{setFixed(!fixed);setPlaying(false)}}>{fixed?'Show original':original.verdict==='Blocked'?'Preview alternate artwork':'Preview repaired crop'}</button>}
          </div>
        </div>
      </div>
    </div>
  </section>
}
