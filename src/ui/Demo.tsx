import { useT } from '../i18n'

/**
 * The only component that reads public/demo: <id>.webp is the animation, <id>-still.webp one telling position.
 * Lists show the still picture, and so do phones that ask for less motion.
 */
export function Demo({ id, still }: { id: string; still?: boolean }) {
  const { t, ex } = useT()
  const picture = `demo/${id}-still.webp`
  if (still) return <div className="demo"><img src={picture} alt="" /></div>
  return <picture className="demo">
    <source media="(prefers-reduced-motion: reduce)" srcSet={picture} />
    <img src={`demo/${id}.webp`} alt={t.exercise.demo(ex(id).name)} />
  </picture>
}
