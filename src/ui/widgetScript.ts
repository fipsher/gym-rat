import words from '../../widget/1-words.js?raw'
import workouts from '../../widget/2-workouts.js?raw'
import garmin from '../../widget/3-garmin.js?raw'
import draw from '../../widget/4-draw.js?raw'
// oxlint-disable-next-line import/default -- ?raw gives the text, whatever the file exports
import main from '../../widget/5-main.js?raw'

/** Scriptable runs one file, so the parts share one scope and follow each other. */
export const widgetScript = [words, workouts, garmin, draw, main].join('\n')
