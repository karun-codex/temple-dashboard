// Manglish → Malayalam typing, done in the browser (nothing is sent anywhere).
// In every Malayalam box (name ending in _ml, or data-ml): Latin words turn into Malayalam on space or
// when you leave the box. A Malayalam box next to its English box (name / name_ml) also fills itself from
// the English text until someone edits it by hand.
// Scheme (close to Mozhi): a aa i ee/ii u oo/uu e E ai o O au · k kh g gh ng ch chh j nj T Th D N th d dh n
// p ph/f b bh m y r R l L v/w sh Sh s h zh · nj in a word = ഞ്ജ, nt=ന്റ nd=ണ്ട nk=ങ്ക tt=ട്ട · m at the end = ം, n l r L N at the end = chillu.
const VIRAMA = '\u0D4D';
const CONS = [
  ['ksh', 'ക്ഷ'], ['shn', 'ഷ്ണ'], ['shr', 'ശ്ര'], ['sr', 'ശ്ര'], ['chh', 'ഛ'], ['thh', 'ഥ'], ['kh', 'ഖ'], ['gh', 'ഘ'], ['ng', 'ങ്ങ'], ['nj', 'ഞ'], ['ch', 'ച'], ['jh', 'ഝ'], ['Th', 'ഠ'], ['Dh', 'ഢ'],
  ['th', 'ത'], ['dh', 'ധ'], ['ph', 'ഫ'], ['bh', 'ഭ'], ['Sh', 'ഷ'], ['sh', 'ശ'], ['zh', 'ഴ'], ['nt', 'ന്റ'], ['nd', 'ണ്ട'], ['nk', 'ങ്ക'],
  ['tt', 'ട്ട'], ['k', 'ക'], ['c', 'ക'], ['q', 'ക'], ['g', 'ഗ'], ['j', 'ജ'], ['T', 'ട'], ['D', 'ഡ'], ['N', 'ണ'], ['t', 'ട'], ['d', 'ദ'],
  ['n', 'ന'], ['p', 'പ'], ['f', 'ഫ'], ['b', 'ബ'], ['m', 'മ'], ['y', 'യ'], ['r', 'ര'], ['R', 'റ'], ['l', 'ല'], ['L', 'ള'], ['v', 'വ'],
  ['w', 'വ'], ['S', 'ശ'], ['s', 'സ'], ['h', 'ഹ'], ['z', 'ഴ'], ['x', 'ക്സ'],
];
const VOW = [ // key, letter, sign
  ['aa', 'ആ', 'ാ'], ['ai', 'ഐ', 'ൈ'], ['au', 'ഔ', 'ൗ'], ['ou', 'ഔ', 'ൗ'], ['ee', 'ഈ', 'ീ'], ['ii', 'ഈ', 'ീ'], ['oo', 'ഊ', 'ൂ'], ['uu', 'ഊ', 'ൂ'],
  ['ae', 'ഏ', 'േ'], ['A', 'ആ', 'ാ'], ['I', 'ഈ', 'ീ'], ['U', 'ഊ', 'ൂ'], ['E', 'ഏ', 'േ'], ['O', 'ഓ', 'ോ'],
  ['a', 'അ', ''], ['i', 'ഇ', 'ി'], ['u', 'ഉ', 'ു'], ['e', 'എ', 'െ'], ['o', 'ഒ', 'ൊ'],
];
const CHILLU = { n: 'ൻ', l: 'ൽ', L: 'ൾ', r: 'ർ', R: 'ർ', N: 'ൺ' };

function match(list, w, i) {
  for (const row of list) if (w.startsWith(row[0], i)) return row;
  // A capital that has no meaning of its own (G, K, P …) is read as the small letter.
  const lower = w.slice(i, i + 3).toLowerCase();
  for (const row of list) if (row[0] === row[0].toLowerCase() && lower.startsWith(row[0])) return row;
  return null;
}
function word(w) {
  w = w[0].toLowerCase() + w.slice(1); // "Ganapathi": the capital G is just a capital
  let out = '', open = false, last = null;
  for (let i = 0; i < w.length;) {
    let c = match(CONS, w, i);
    if (c) {
      const next = w.slice(i + c[0].length);
      const consNext = next && !match(VOW, next, 0) && /^[A-Za-z]/.test(next);
      // Habits of Manglish: "pushpam" ഷ, "archana" / "palpayasam" chillu ർ ൽ before another consonant.
      if (c[0] === 'sh' && consNext) c = ['sh', 'ഷ'];
      if (c[0] === 'nj' && i > 0) c = ['nj', 'ഞ്ജ']; // "anjali" അഞ്ജലി, but "njan" ഞാൻ
      if (open && (last === 'r' || last === 'l' || last === 'L') && consNext !== undefined && c[0] !== last && c[0] !== 'y' && c[0] !== 'v') {
        out = out.slice(0, -1) + CHILLU[last]; open = false;
      }
      if (open) out += VIRAMA; out += c[1]; open = true; last = c[0]; i += c[0].length; continue;
    }
    const v = match(VOW, w, i);
    if (v) { out += open ? v[2] : v[1]; open = false; i += v[0].length; continue; }
    out += w[i]; open = false; i++;
  }
  if (open) {
    if (last === 'm') out = out.slice(0, -1) + 'ം';
    else if (CHILLU[last]) out = out.slice(0, -1) + CHILLU[last];
    else out += VIRAMA;
  }
  return out;
}
export const toMalayalam = (text) => String(text || '').replace(/[A-Za-z]+/g, word);
const hasLatin = (s) => /[A-Za-z]/.test(s);

const isMl = (el) => el && (el.matches?.('input[name$="_ml"], textarea[name$="_ml"], [data-ml]')) && !el.readOnly;
function convert(el) {
  if (!hasLatin(el.value)) return;
  const at = el.selectionStart ?? el.value.length;
  const before = toMalayalam(el.value.slice(0, at)), after = toMalayalam(el.value.slice(at));
  el.value = before + after;
  try { el.setSelectionRange(before.length, before.length); } catch (e) {}
}
let on = false;
export function attach() {
  if (on) return; on = true;
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (isMl(el)) {
      el.dataset.mlTouched = '1';
      if (e.data === ' ' || e.inputType === 'insertLineBreak') convert(el);
      return;
    }
    // English box with a Malayalam partner: fill the partner until it is edited by hand.
    const f = el.form, partner = f && el.name && f.elements[el.name + '_ml'];
    if (partner && !partner.dataset.mlTouched && (!partner.value || partner.value === partner.dataset.mlAuto)) {
      partner.value = toMalayalam(el.value).trim();
      partner.dataset.mlAuto = partner.value;
    }
  });
  document.addEventListener('focusout', (e) => { if (isMl(e.target)) convert(e.target); });
}
