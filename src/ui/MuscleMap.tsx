import Model, { type IExerciseData } from 'react-body-highlighter'
import type { Exercise } from '../core/types'
import { useT } from '../i18n'

const COLORS = ['#f2a68c', '#d6452a'] // also works, main: the orange-red of the working muscles in the animations

export function MuscleMap({ ex }: { ex: Exercise }) {
  const { t } = useT()
  const data: IExerciseData[] = [
    { name: 'main', muscles: [...ex.primary], frequency: 2 },
    { name: 'also', muscles: [...ex.secondary], frequency: 1 },
  ]
  return <div className="box">
    <h2>{t.exercise.muscles}</h2>
    <div className="two map">{([['anterior', t.exercise.front], ['posterior', t.exercise.backSide]] as const).map(([type, label]) =>
      <figure key={type}><Model type={type} data={data} highlightedColors={COLORS} bodyColor="#d3dad6" /><figcaption className="muted">{label}</figcaption></figure>)}</div>
    <p className="muted legend"><i style={{ background: COLORS[1] }} />{t.exercise.main} <i style={{ background: COLORS[0] }} />{t.exercise.also}</p>
  </div>
}
