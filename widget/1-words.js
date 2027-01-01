// Gym Rat widget for Scriptable (iOS 17 or later, Scriptable 1.8 or later).
// Name the script "Gym Rat". Gym Rat, Me, Widget explains the setup and makes the plan this script reads.
const PICTURES = 'https://fipsher.github.io/gym-rat/demo/'
const GARMIN = 'https://personal.connectapi.garmin.com'
const TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token'
const KEY = 'gymrat-garmin-key'
const TOKEN = 'gymrat-garmin-token'
const MINUTE = 60_000
/** Garmin blocks a key that asks for tokens too often. One lasts 24 hours. */
const TOKEN_LIFE = 23 * 60 * MINUTE
const TOKEN_PAUSE = 60 * MINUTE
/** Without a connection the question did not reach Garmin. */
const OFFLINE_PAUSE = 5 * MINUTE
const FEEDBACK = ['easy', 'good', 'hard', 'failed', 'pain']

const WORDS = {
  en: {
    days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    today: 'Today', next: 'Next', copied: 'Copied', allDone: 'all done', back: 'Back to the list', previous: 'Previous workout', following: 'Next workout',
    ready: 'ready to train', easier: 'go easier: tap for 1 set fewer', eased: '1 set fewer, tap to undo', old: 'Update the plan in Gym Rat',
    of: (n, all) => `${n} of ${all} done`, copy: 'Copy results', refresh: 'Refresh', more: 'More exercises', tick: 'Tick', info: 'Info',
    set: 'Set', setDone: n => `Set ${n} done`, setUndo: n => `Set ${n}: not done`, forward: 'Next exercise', how: 'How was it?', less: 'Less', plus: 'More',
    feedback: { easy: 'Easy', good: 'Good', hard: 'Hard', failed: 'Missed', pain: 'Pain' },
    reps: 'reps', seconds: 'seconds', s: 's', kg: 'kg', each: 'kg each hand', help: 'kg of help', last: 'Last time', target: 'Target', toExercise: 'Back to the exercise',
    noPlan: 'No plan yet', noPlanText: 'In Gym Rat, open Me, Widget and tap Update widget.', sleep: 'Sleep', hrv: 'HRV', battery: 'Battery', h: 'h',
    go: 'Ready to train', goEasier: 'Go easier today', noAdvice: 'No advice yet', rest: 'No gym today', done: 'Done for today', exercises: n => `${n} exercises`,
    poor: { sleep: 'Short sleep', hrv: 'Low HRV', battery: 'Low battery' }, fine: 'Sleep and HRV are fine', sync: 'Sync your watch', noKey: 'Add your Garmin key', badKey: 'Garmin refused the key',
    menu: 'Load the plan that you copied in Gym Rat, or add your Garmin key.', load: 'Load the plan', key: 'Garmin key', show: 'Show the widget', close: 'Close', ok: 'OK', save: 'Save', removeKey: 'Remove the key',
    loaded: 'The plan is loaded. The widget shows it after a tap on its refresh button.', notPlan: 'There is no Gym Rat plan to paste. In Gym Rat, tap Update widget first.', newer: 'This plan needs a newer script. Copy the script from Gym Rat again.',
    keyText: 'Paste your Garmin Personal API key. It stays on this phone and goes only to Garmin.', keySaved: 'Garmin accepts the key.', keyKept: 'Garmin did not answer. The key is saved and the widget tries again later.', keyPause: 'Wait an hour before you try another key. Garmin blocks keys that are checked too often.',
    results: 'Copied. Open Gym Rat and tap Paste workout.', nothing: 'Nothing is ticked in this workout yet.', waiting: 'The widget has results that Gym Rat has not saved.', copyFirst: 'Copy the results', drop: 'Delete them and load the plan',
  },
  uk: {
    days: ['Неділя', 'Понеділок', 'Вівторок', 'Середа', 'Четвер', 'П’ятниця', 'Субота'],
    today: 'Сьогодні', next: 'Далі', copied: 'Скопійовано', allDone: 'усе зроблено', back: 'До списку', previous: 'Попереднє тренування', following: 'Наступне тренування',
    ready: 'можна тренуватися', easier: 'легше: мінус 1 підхід', eased: 'мінус 1 підхід, скасувати', old: 'Оновіть план у Gym Rat',
    of: (n, all) => `Зроблено ${n} з ${all}`, copy: 'Скопіювати', refresh: 'Оновити', more: 'Ще вправи', tick: 'Позначити', info: 'Опис',
    set: 'Підхід', setDone: n => `Підхід ${n} зроблено`, setUndo: n => `Підхід ${n}: не зроблено`, forward: 'Наступна вправа', how: 'Як було?', less: 'Менше', plus: 'Більше',
    feedback: { easy: 'Легко', good: 'Добре', hard: 'Важко', failed: 'Не всі', pain: 'Біль' },
    reps: 'повторення', seconds: 'секунди', s: 'с', kg: 'кг', each: 'кг у руці', help: 'кг допомоги', last: 'Минулого разу', target: 'Ціль', toExercise: 'Назад до вправи',
    noPlan: 'Плану ще немає', noPlanText: 'У Gym Rat відкрийте «Профіль», «Віджет» і натисніть «Оновити віджет».', sleep: 'Сон', hrv: 'HRV', battery: 'Battery', h: ' год',
    go: 'Можна тренуватися', goEasier: 'Сьогодні легше', noAdvice: 'Поради ще немає', rest: 'Сьогодні без залу', done: 'На сьогодні все', exercises: n => `Вправ: ${n}`,
    poor: { sleep: 'Мало сну', hrv: 'Низький HRV', battery: 'Мало енергії' }, fine: 'Сон і HRV в нормі', sync: 'Синхронізуйте годинник', noKey: 'Додайте ключ Garmin', badKey: 'Garmin відхилив ключ',
    menu: 'Завантажте план, скопійований у Gym Rat, або додайте ключ Garmin.', load: 'Завантажити план', key: 'Ключ Garmin', show: 'Показати віджет', close: 'Закрити', ok: 'Гаразд', save: 'Зберегти', removeKey: 'Видалити ключ',
    loaded: 'План завантажено. Віджет покаже його, коли натиснете на ньому кнопку оновлення.', notPlan: 'Немає плану Gym Rat для вставлення. Спершу натисніть «Оновити віджет» у Gym Rat.', newer: 'Для цього плану потрібен новіший скрипт. Скопіюйте скрипт із Gym Rat ще раз.',
    keyText: 'Вставте ключ Garmin Personal API. Він зберігається на цьому телефоні й надсилається лише в Garmin.', keySaved: 'Garmin приймає ключ.', keyKept: 'Garmin не відповів. Ключ збережено, віджет спробує ще раз пізніше.', keyPause: 'Зачекайте годину, перш ніж пробувати інший ключ. Garmin блокує ключі за надто часті перевірки.',
    results: 'Скопійовано. Відкрийте Gym Rat і натисніть «Вставити тренування».', nothing: 'У цьому тренуванні ще нічого не позначено.', waiting: 'У віджеті є результати, яких ще немає в Gym Rat.', copyFirst: 'Скопіювати результати', drop: 'Видалити їх і завантажити план',
  },
}
