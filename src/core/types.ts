import type { Recording } from './garmin'

export type Kind = 'B' | 'D' | 'M' | 'W' | 'H' // barbell, dumbbell, machine, bodyweight, hold
export type Pain = 'knee' | 'lowerBack' | 'shoulder' | 'elbow' | 'wrist' | 'fingers'
export type Tag = 'legs' | 'glutes' | 'back' | 'push' | 'pull' | 'grip' | 'upper' | 'arms' | 'core' | 'climbing'
export type Focus = 'upper' | 'climbing' | 'glutes' | 'back' | 'arms' | 'legs' | 'core' | 'allRound'
export type Muscle =
  | 'trapezius' | 'upper-back' | 'lower-back' | 'chest' | 'biceps' | 'triceps' | 'forearm'
  | 'back-deltoids' | 'front-deltoids' | 'abs' | 'obliques' | 'adductor' | 'hamstring' | 'quadriceps'
  | 'abductors' | 'calves' | 'gluteal'

export interface Exercise {
  id: string
  step?: number
  kind: Kind
  level: 1 | 2 | 3
  /** Fraction of body weight for a first weight: female, male. */
  start?: readonly [female: number, male: number]
  avoid: readonly Pain[]
  tags: readonly Tag[]
  primary: readonly Muscle[]
  secondary: readonly Muscle[]
  oneDumbbell?: true
  eachSide?: true
}

export type Style = 'stronger' | 'shape'
export type Experience = 0 | 1 | 2 | 3 // just starting … longer

export interface Profile {
  sex: 'f' | 'm'
  birthday: string
  heightCm: number
  weightKg: number
  focus: Focus[]
  style: Style
  experience: Experience
  pain: Pain[]
  known: Record<string, number>
}

/** A place in a training day; its candidates are in days.ts. */
export type Place =
  | 'squat' | 'hip' | 'hinge' | 'oneLeg' | 'glute' | 'legPress' | 'legCurl' | 'calves' | 'chest' | 'incline' | 'chestMore' | 'shoulders' | 'side' | 'rear'
  | 'pulldown' | 'pullUp' | 'row' | 'rowMore' | 'biceps' | 'hammer' | 'triceps' | 'tricepsMore' | 'grip' | 'gripMore' | 'core' | 'hangingCore'
export type Theme =
  | 'fullA' | 'fullB' | 'fullBody' | 'legsGlutes' | 'legsCore' | 'glutes' | 'backArms' | 'backLegs' | 'back' | 'backUpper'
  | 'chest' | 'chestShoulders' | 'chestShouldersArms' | 'shouldersArms' | 'upperBody'
/** A and B are the two workouts of version 1. */
export type DayName = Theme | 'A' | 'B'
/**
 * filled: from the fill list, because nothing in the place's own list was suitable.
 * sets: explicit prescription or the count of a workout begun in version 1.
 * was: the exercise marked with Pain that this one stands in for, so it can be put back.
 * extra: added to this workout by the person; never in the plan.
 */
export interface PlanItem { place: Place; main: boolean; id: string | null; filled?: true; sets?: number; was?: string; extra?: true }
export interface TrainingDay { theme: Theme; items: PlanItem[] }
export interface Plan { days: TrainingDay[]; /** Date extras were last chosen or declined. */ extrasSince: string; /** Date main-lift variants were last offered; missing means extrasSince. */ mainSince?: string }
export type Feedback = 'easy' | 'good' | 'hard' | 'failed' | 'pain'
/** reps: current reps inside the range of a loaded exercise; missing means the bottom. */
export interface Target { value: number; good: number; hard: number; sessions: number; last: string; reps?: number; /** Day Claude's advice set it, until a workout counts for it. */ advised?: string }
export type Activity = 'gym' | 'climbing' | 'dance' | 'sport'
export type WeekDays = Record<Activity, number[]> // 0 = Monday
export interface Week { from: string; days: WeekDays }

/** value: kg for loaded exercises, reps for bodyweight, seconds for holds. reps: 0 unless loaded and counted. */
export interface WorkSet { amount: number; weight?: number; done: boolean }
export interface WarmSet { reps: number; weight: number }
export interface Moved { day: Theme; to: string }
/** What a workout asked for and the target before it, so that a correction can work the next weight out again. */
export interface Goal {
  value: number; /** Reps, or seconds, every set needed. */ least: number; /** Top of the rep range. */ high: number
  /** What it did ask for, where a corrected target asks for something else. */ asked?: { value: number; least: number }
  /** Days off it was eased for, if long enough to matter. */ off?: number; /** The plan was built anew since. */ oldPlan?: true
  /** Weight step at the time. */ step?: number; /** A set was left out. */ missed?: true; learning?: true; target: Target | null
  /** Easier exercises this result put in the plan. */ moved?: Moved[]
  /** Of an easy workout, so it does not count for the target. Pain always does. */ light?: true
}
export interface Entry {
  /** Missing when the workout did not touch the targets, and in older saves. */ goal?: Goal
  /** Parallel working-set logs. Uniform loads use value alone. */
  amounts?: number[]; weights?: number[]; warmWeights?: number[]
  id: string; sets: number; reps: number; value: number; feedback?: Feedback
  /** Bottom of the rep range, which the key and Progress lines use; missing means reps. */ low?: number }
export interface Session { date: string; day: DayName; entries: Entry[]; garmin?: Recording; /** An easy workout by choice: charts, records and targets leave it out. */ light?: true }
/** asked: sets a workout from the widget asked for; only while it is imported. */
export interface DraftItem { asked?: number; warmPlan?: WarmSet[]; work?: WorkSet[]; warmWeights?: number[]; done: boolean; value?: number; feedback?: Feedback; swap?: string; /** Marked with Pain, then swapped away in this workout. */ hurt?: string[] }
/** workout and profile are copies, so a change of goals halfway does not touch what is already ticked. */
export interface Draft {
  /** Day it was begun. */ date: string
  day: DayName; short: boolean; profile: Profile; workout: PlanItem[]
  /** One set fewer, after poor recovery or on Claude's advice. */ easier?: true
  /** An easy workout by choice, see Session. */ light?: true
  /** By index in workout. */ items: Partial<Record<string, DraftItem>>
}
export interface Measurement { date: string; weightKg?: number; waist?: number; hips?: number; arm?: number }
/** pain: `to` replaced `from`, or is the same exercise when it only got lighter. */
export interface Notice { kind: 'easier' | 'offerHarder' | 'rotated' | 'variant' | 'pain'; from: string; to: string }

export interface Data {
  version: 2
  language: 'en' | 'uk'
  profile: Profile | null
  plan: Plan | null
  targets: Record<string, Target>
  swappedOut: string[]
  weeks: Week[]
  days: Record<string, Activity[]>
  sessions: Session[]
  draft: Draft | null
  measurements: Measurement[]
  lastBackup: string | null
  /** When the backup reminder was last dismissed. */
  reminded: string | null
  /** Days between weigh-in reminders; 14 when unset. */
  weighEvery?: number
  /** When the weigh-in reminder was last dismissed. */
  weighReminded?: string
  steps?: Record<string, number>
  timerMuted?: boolean
  /** The next workout has one set fewer; finishing it clears this. */
  easierNext?: true
  undo: Omit<Data, 'undo'> | null
  notices: Notice[]
}
