import { exercises, type ExerciseId } from '../core/catalogue'

type Frame = 1 | 2 | 3
// Stand-in drawings. Frames 1 and 3 show the two ends of the movement; the exceptions change viewpoint or barely move.
// An empty list means the drawing shows different equipment from our tips, so none is shown.
const exceptions: Partial<Record<ExerciseId, Frame[]>> = {
  squat: [1, 2], 'romanian-deadlift': [1, 2], 'lat-pulldown': [1], plank: [1], 'side-plank': [1], 'dead-hang': [1],
  'overhead-tricep-extension': [], 'wrist-curl': [],
}
export const media: Record<string, Frame[]> = Object.fromEntries(exercises.map(e => [e.id, exceptions[e.id as ExerciseId] ?? [1, 3]]))
