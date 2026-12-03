import { foodNumbers } from '../core/food'
import { useT } from '../i18n'
import { useData } from '../store'
import { Heading, useToday } from './common'

export function Food() {
  const { t, num } = useT()
  const { data } = useData()
  const f = foodNumbers(data.profile!, useToday())
  return <>
    <Heading>{t.food.title}</Heading>
    <p className="muted">{t.food.intro}</p>
    {f ? <>
      <div className="box"><h2>{t.food.protein}</h2><p className="big">{t.food.proteinRange(num(f.proteinLow), num(f.proteinHigh))}</p><p className="muted">{t.food.proteinWhy}</p></div>
      <div className="box"><h2>{t.food.calories}</h2><p className="big">{t.food.caloriesValue(num(f.calories))}</p><p className="muted">{t.food.caloriesWhy}</p></div>
    </> : <p className="tip">{t.food.under18}</p>}
    <div className="box"><h2>{t.food.plateTitle}</h2><ul className="list">{t.food.plate.map(x => <li key={x}>{x}</li>)}</ul></div>
    <div className="box"><h2>{t.food.mealsTitle}</h2><ul className="list">{t.food.meals.map(x => <li key={x}>{x}</li>)}</ul><p className="muted">{t.food.around}</p></div>
    <div className="box"><h2>{t.food.suppTitle}</h2><ul className="list">{t.food.supp.map(s => <li key={s.name}><b>{s.name}.</b> {s.text}</li>)}</ul></div>
    <p className="tip">{t.food.doctor}</p>
  </>
}
