'use client'

import {preload} from 'react-dom'
import {animate} from 'motion/react'
import {useEffect, useId, useRef, useState, useSyncExternalStore} from 'react'
import {projectGuide, type Rect} from '../lib/audit'
import {auditCampaign, sourceBox} from '../lib/batch'
import {demo, flagship} from '../lib/fixture'

const heroArtwork='/night-signal-hero.webp'
const fixture = auditCampaign(demo())
const frames = ['square-feed', 'wide-preroll', 'vertical-story'].map(id =>
  fixture.placements.find(item => item.rule.id === id)!)
const coordinates = ({x, y, w, h}: Rect) => ({x, y, width: w, height: h})
const verdictClass = ['pass', 'flag', 'needs']
const motionQuery = '(prefers-reduced-motion: reduce)'
const prefersReduced = () => window.matchMedia(motionQuery).matches

function subscribeMotion(update:()=>void){
  const media = window.matchMedia(motionQuery)
  media.addEventListener('change',update)
  return () => media.removeEventListener('change',update)
}

export function Hero({onSample, onUpload, onInspect}: {onSample: () => void, onUpload: () => void, onInspect: () => void}){
  preload(heroArtwork,{as:'image',fetchPriority:'high'})
  const reduced = useSyncExternalStore(subscribeMotion,prefersReduced,()=>false)
  const [playing, setPlaying] = useState(false)
  const [visible, setVisible] = useState(false)
  const [tabVisible, setTabVisible] = useState(false)
  const [index, setIndex] = useState(2)
  const [storyboard,setStoryboard] = useState(false)
  const frame = frames[index]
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
    const timer = window.setTimeout(() => setIndex(index + 1), 2000)
    return () => window.clearTimeout(timer)
  }, [index, playing, reduced, visible, tabVisible, storyboard])

  return <section className="hero demo-entrance" id="top" aria-labelledby="hero-title">
    <header className="masthead">
      <a className="brand" href="#top"><i aria-hidden="true"/>FRAME<span>AUDIT</span></a>
      <nav aria-label="Main navigation"><a className="masthead-link" href="/case-study">How it works</a><a className="masthead-link" href="/review">Team sign-in</a></nav>
    </header>
    <div className="hero-body">
      <div className="hero-copy">
        <p className="mono kicker"><span/> AD CREATIVE QA</p>
        <h1 id="hero-title">One ad. Six formats.<br/>See what gets cut off.</h1>
        <p>Follow a sample concert ad from its first crop to an approved revision.</p>
        <div className="hero-actions">
          <button className="primary" onClick={() => {setPlaying(false); onSample()}}>Try the sample campaign <span aria-hidden="true">↘</span></button>
          <button className="outline" onClick={() => {setPlaying(false); onUpload()}}>Check your own image</button>
        </div>
        <p className="guest-note">Sample campaign · No account needed</p>
        <button className="text-button inspector-entry" onClick={onInspect}>Open the full inspector</button>
      </div>
      <div className="projection" ref={projection}>
        <div className="projection-head mono"><span>NIGHT SIGNAL</span><span>STORY CROP PREVIEW</span></div>
        <div className="projection-window">
          <svg viewBox="-30 -30 1060 1060" role="img" aria-label={`Night Signal artwork in ${frame.rule.name}`}>
            <defs><clipPath id={clip}><rect {...coordinates(crop)}/></clipPath></defs>
            <image href={heroArtwork} width="1000" height="1000" opacity=".28"/>
            <image href={heroArtwork} width="1000" height="1000" clipPath={`url(#${clip})`}/>
            <g clipPath={`url(#${clip})`}>
              {frame.rule.masks.map(mask => <rect key={mask.name} {...coordinates(projectGuide(mask, crop))} fill="#161324" opacity=".75"/>)}
              <rect className="hero-safe" {...coordinates(safe)} fill="none" stroke="var(--cyan)" strokeWidth="3" strokeDasharray="9 8"/>
            </g>
            {failed && <rect {...coordinates(sourceBox(failed.region, flagship))} fill="#ffad9440" stroke="#ffad94" strokeWidth="4"/>}
            <rect className="hero-aperture" {...coordinates(crop)} fill="none" stroke="#f4ede4" strokeWidth="4"/>
            <path className="hero-corners" d="M-24 22v-46h46m956 0h46v46m0 956v46h-46m-956 0h-46v-46" fill="none" stroke="#d0afff" strokeWidth="3"/>
          </svg>
        </div>
        <div className="projection-verdict">
          <span>{frame.rule.name}</span>
          <strong className={verdictClass[index]}>{frame.verdict === 'Ready' ? '✓ Key details fit' : frame.verdict === 'Blocked' ? '! Needs a wide design' : '! Key details cut off'}</strong>
        </div>
        <div className="project-controls mono">
          <div className="ratio-switch" aria-label="Aperture preview">{frames.map((item, i) =>
            <button key={item.rule.id} aria-label={`Preview ${item.rule.name}`} aria-pressed={index === i}
              onClick={() => {setIndex(i); setPlaying(false)}}>{item.rule.ratio}</button>)}</div>
          {!reduced && <button className="play-toggle" onClick={() => {
            if(!storyboard||index===frames.length-1){setStoryboard(true);setIndex(0);setPlaying(true)}
            else setPlaying(!playing)
          }}>{!storyboard ? 'Play format preview' : index === frames.length - 1 ? 'Replay' : playing ? 'Pause' : 'Play'}</button>}
        </div>
      </div>
    </div>
  </section>
}
