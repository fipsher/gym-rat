import type { Data, Profile } from './types'

export const strongClimber: Profile = {
  sex: 'm', birthday: '1996-01-01', heightCm: 180, weightKg: 80,
  focus: ['upper', 'climbing'], style: 'stronger', experience: 1, pain: [], known: {},
}

export const shapeGlutes: Profile = {
  sex: 'f', birthday: '1998-01-01', heightCm: 168, weightKg: 60,
  focus: ['glutes', 'back', 'arms'], style: 'shape', experience: 1, pain: [], known: {},
}

/** Every field filled in, for backup and storage tests. */
export const fullData: Data = {
  version: 1, language: 'uk', profile: { ...strongClimber, known: { squat: 60 }, pain: ['knee'] },
  plan: {
    A: { legs: 'squat', push: 'bench-press', pull: 'seated-row', focus1: 'assisted-pull-up', focus2: 'dead-hang', core: null },
    B: { legs: 'romanian-deadlift', push: 'seated-dumbbell-press', pull: 'lat-pulldown', focus1: 'incline-dumbbell-press', focus2: 'farmer-carry', core: 'pallof-press' },
    extrasSince: '2026-11-01',
  },
  targets: { 'bench-press@6': { value: 40, good: 1, hard: 0, sessions: 2, last: '2026-12-01' }, plank: { value: 30, good: 0, hard: 1, sessions: 1, last: '2026-12-01' } },
  swappedOut: ['leg-press'],
  weeks: [{ from: '2026-11-02', days: { gym: [1, 4], climbing: [5], dance: [], sport: [6] } }],
  days: { '2026-12-04': ['gym', 'sport'], '2026-12-05': [] },
  sessions: [{ date: '2026-12-01', letter: 'A', entries: [{ id: 'bench-press', sets: 3, reps: 6, value: 40, feedback: 'good' }, { id: 'plank', sets: 2, reps: 0, value: 30 }] }],
  draft: {
    date: '2026-12-03', letter: 'B', short: false, profile: strongClimber,
    workout: { legs: 'romanian-deadlift', push: 'seated-dumbbell-press', pull: 'lat-pulldown', focus1: null, focus2: null, core: 'pallof-press' },
    items: { legs: { done: true, value: 32.5, feedback: 'hard' }, core: { done: false, swap: 'dead-bug' } },
  },
  measurements: [{ date: '2026-12-01', weightKg: 79.5, waist: 82 }],
  lastBackup: '2026-11-20', reminded: null, undo: null,
  notices: [{ kind: 'easier', from: 'pull-up', to: 'assisted-pull-up' }],
}
