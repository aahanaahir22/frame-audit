import type {Metadata} from 'next'
import '@fontsource/barlow-condensed/700.css'
import '@fontsource/barlow-condensed/800.css'
import '@fontsource/dm-sans/400.css'
import '@fontsource/dm-sans/600.css'
import '@fontsource/dm-sans/700.css'
import '@fontsource/ibm-plex-mono/500.css'
import './style.css'
import './proof.css'
export const metadata:Metadata = {
  title:'Frame Audit — Creative placement QA',
  description:'See what a crop or interface overlay hides before your creative goes live.'
}
export default function Layout({children}:{children:React.ReactNode}){
  return <html lang="en"><body>{children}</body></html>
}
