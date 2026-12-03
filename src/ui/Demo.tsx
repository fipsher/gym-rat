import { media } from '../content/media'
import { useT } from '../i18n'

/** The only component that reads public/demo. Better animations replace the files and this component, nothing else. */
export function Demo({ id, still }: { id: string; still?: boolean }) {
  const { t, ex } = useT()
  const frames = still ? media[id].slice(0, 1) : media[id]
  if (!frames.length) return <div className="demo empty">{!still && t.exercise.noDemo}</div>
  return <div className={`demo frames-${frames.length}`} {...(still ? { 'aria-hidden': true } : { role: 'img', 'aria-label': t.exercise.demo(ex(id).name) })}>
    {frames.map(n => <img key={n} src={`demo/${id}/${n}.svg`} alt="" />)}
  </div>
}
