const FORBIDDEN_WORDS = [
  'бля', 'блядь', 'блядью', 'блядский', 'блядство', 'бляди', 'блядина', 'блять',
  'сука', 'суки', 'суке', 'суку', 'сукой', 'сукою', 'суками', 'суках',
  'сучка', 'сучки', 'сучке', 'сучку', 'сучкой', 'сучкам', 'сучками', 'сучках',
  'хуй', 'хуя', 'хуе', 'хую', 'хуи', 'хуев', 'хуевый', 'хуйня', 'хуйни', 'хуйню', 'хуйне', 'хуйло',
  'нахуй', 'похуй',
  'пизда', 'пизды', 'пизде', 'пизду', 'пиздой', 'пиздец', 'пиздеца', 'пиздецу',
  'пиздеть', 'пиздит', 'пиздишь', 'пиздите', 'пиздят', 'пиздёж', 'пиздеж', 'пиздобол',
  'ебать', 'ебал', 'ебала', 'ебало', 'ебали', 'ебет', 'ебут', 'ебись', 'ебаться',
  'ебаный', 'ебанутый', 'ебучий', 'еблан', 'ебло', 'заебать', 'заебал', 'заебали',
  'заебись', 'выебать', 'выебал', 'уебать', 'уебок',
  'манда', 'мандавошка', 'говно', 'говнюк', 'жопа',
  'blya', 'blyad', 'blyat', 'cyka', 'suka', 'hui', 'huy', 'xui', 'xuy',
  'pizda', 'pizdec', 'pizdets', 'ebat', 'yebat',
]

const CONFUSABLES = {
  a: 'а', e: 'е', o: 'о', p: 'р', c: 'с', y: 'у', x: 'х', k: 'к',
  0: 'о', 3: 'з', 4: 'ч', 6: 'б', 9: 'я',
}
const SEPARATOR = String.raw`[\p{P}\p{S}\p{Z}\p{M}_]*`
const escapeRegExp = (character) => character.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function normalize(text) {
  return String(text)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[aeopcyxk03469]/g, (character) => CONFUSABLES[character])
    .replace(/([\p{L}\p{N}])\1+/gu, '$1')
}

const forbiddenPatterns = [...new Set(FORBIDDEN_WORDS.map(normalize))]
  .map((word) => [...word].map(escapeRegExp).join(SEPARATOR))
const forbiddenText = new RegExp(
  `(?:^|[^\\p{L}\\p{N}])(?:${forbiddenPatterns.join('|')})(?=$|[^\\p{L}\\p{N}])`,
  'u',
)

export const MODERATION_MESSAGE = 'В записи обнаружена ненормативная лексика. Пожалуйста, отредактируйте текст'

export function containsProfanity(text) {
  return forbiddenText.test(normalize(text))
}
