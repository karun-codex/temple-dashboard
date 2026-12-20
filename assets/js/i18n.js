// Staff app language (Malayalam or English) and the 27 stars (nakshatram).
import { state } from './api.js';

export const STARS = [
  null,
  ['അശ്വതി', 'Ashwathi', 'ashwini aswathi'], ['ഭരണി', 'Bharani', ''], ['കാർത്തിക', 'Karthika', 'karthigai krittika'], ['രോഹിണി', 'Rohini', ''],
  ['മകയിരം', 'Makayiram', 'mrigashira makeeryam'], ['തിരുവാതിര', 'Thiruvathira', 'ardra thiruvadira'], ['പുണർതം', 'Punartham', 'punarvasu punartham'],
  ['പൂയം', 'Pooyam', 'pushya pooyam'], ['ആയില്യം', 'Ayilyam', 'ashlesha ayilyam aayilyam'], ['മകം', 'Makam', 'magha'], ['പൂരം', 'Pooram', 'purva phalguni'],
  ['ഉത്രം', 'Uthram', 'uttara phalguni utram'], ['അത്തം', 'Atham', 'hasta hastham'], ['ചിത്തിര', 'Chithira', 'chitra chithra'], ['ചോതി', 'Chothi', 'swati swathi'],
  ['വിശാഖം', 'Vishakham', 'visakham vishaka'], ['അനിഴം', 'Anizham', 'anuradha anizhom'], ['തൃക്കേട്ട', 'Thrikketta', 'jyeshta kettai trikketta'],
  ['മൂലം', 'Moolam', 'moola mula'], ['പൂരാടം', 'Pooradam', 'purvashadha'], ['ഉത്രാടം', 'Uthradam', 'uttarashadha utradam'], ['തിരുവോണം', 'Thiruvonam', 'shravana onam'],
  ['അവിട്ടം', 'Avittam', 'dhanishta'], ['ചതയം', 'Chathayam', 'shatabhisha sathayam'], ['പൂരുരുട്ടാതി', 'Pooruruttathi', 'purva bhadrapada pururuttathi'],
  ['ഉത്തൃട്ടാതി', 'Uthruttathi', 'uttara bhadrapada uthrattathi'], ['രേവതി', 'Revathi', 'revati'],
];

const ML = {
  'Counter': 'കൗണ്ടർ', 'Today': 'ഇന്ന്', 'Receipts': 'രസീതുകൾ', 'Reports': 'റിപ്പോർട്ടുകൾ', 'More': 'കൂടുതൽ',
  'Offerings': 'വഴിപാടുകൾ', 'Expenses': 'ചെലവുകൾ', 'Team': 'ജീവനക്കാർ', 'Settings': 'ക്രമീകരണങ്ങൾ',
  'Name': 'പേര്', 'Star': 'നാൾ', 'Choose star': 'നാൾ തിരഞ്ഞെടുക്കുക', 'Phone': 'ഫോൺ', 'optional': 'നിർബന്ധമില്ല',
  'Puja date': 'പൂജ തീയതി', 'Tomorrow': 'നാളെ', 'Other day': 'മറ്റൊരു ദിവസം',
  'Add another name': 'മറ്റൊരു പേര് ചേർക്കുക', 'Name': 'പേര്', 'Collect': 'തുക വാങ്ങുക', 'Total': 'ആകെ',
  'Cash': 'ക്യാഷ്', 'Card': 'കാർഡ്', 'Pay link': 'പേയ്‌മെന്റ് ലിങ്ക്', 'Print': 'പ്രിന്റ്', 'Save only': 'സേവ് മാത്രം',
  'Search offerings': 'വഴിപാട് തിരയുക', 'Other offering': 'മറ്റു വഴിപാട്', 'Offerings for': 'വഴിപാടുകൾ:', 'Same for all names': 'എല്ലാ പേർക്കും ഒരേ വഴിപാട്', 'Different for each': 'ഓരോ പേരിനും വെവ്വേറെ', 'For every name': 'എല്ലാ പേർക്കും', 'all names': 'എല്ലാ പേർക്കും', 'Tap offerings once. Every name you add gets them.': 'വഴിപാടുകൾ ഒരിക്കൽ തൊടുക. ചേർക്കുന്ന എല്ലാ പേർക്കും അത് വരും.',
  'Sign in': 'ലോഗിൻ', 'Password': 'പാസ്‌വേഡ്', 'Phone number': 'ഫോൺ നമ്പർ', 'Phone number or email': 'ഫോൺ നമ്പർ അല്ലെങ്കിൽ ഇമെയിൽ', 'Forgot password?': 'പാസ്‌വേഡ് മറന്നോ?', 'By staff': 'സ്റ്റാഫ് തിരിച്ച്', 'Adjust amount': 'തുക ക്രമീകരിക്കുക', 'Add': 'കൂട്ടുക', 'earlier balance': 'മുൻ ബാക്കി', 'Reduce': 'കുറയ്ക്കുക', 'Amount': 'തുക', 'Reason': 'കാരണം', 'shown on the receipt': 'രസീതിൽ കാണിക്കും', 'e.g. last balance': 'ഉദാ: മുൻ ബാക്കി', 'Last balance': 'മുൻ ബാക്കി', 'Paid extra last time': 'കഴിഞ്ഞ തവണ അധികം തന്നത്', 'Rounded off': 'റൗണ്ട് ചെയ്തു', 'Concession': 'ഇളവ്', 'Adjustment': 'ക്രമീകരണം', 'Please write why the amount is adjusted.': 'തുക മാറ്റുന്നതിന്റെ കാരണം എഴുതുക.', 'The reduction cannot be more than the total.': 'കുറയ്ക്കുന്ന തുക ആകെ തുകയേക്കാൾ കൂടരുത്.', 'Adjustments': 'ക്രമീകരണങ്ങൾ (തുക)', 'No internet': 'ഇന്റർനെറ്റ് ഇല്ല', 'waiting to send': 'അയക്കാനുണ്ട്', 'need a look': 'ശ്രദ്ധിക്കണം', 'Online': 'ഓൺലൈൻ', 'Saved on this device': 'ഈ ഉപകരണത്തിൽ സൂക്ഷിച്ചത്', 'Send now': 'ഇപ്പോൾ അയക്കുക', 'Saved on this device ✓': 'ഈ ഉപകരണത്തിൽ സേവ് ചെയ്തു ✓', 'Sign out': 'ലോഗൗട്ട്',
  'Not paid': 'പണം ബാക്കി', 'Paid': 'അടച്ചു', 'Verified': 'ഉറപ്പാക്കി', 'Cancelled': 'റദ്ദാക്കി',
  'Priest list': 'ശാന്തിക്കുള്ള ലിസ്റ്റ്', 'Download': 'ഡൗൺലോഡ്', 'Smart': 'സ്മാർട്ട്', 'One slip': 'ഒറ്റ രസീത്', 'Per name': 'ഓരോ പേരിനും',
  'Payment': 'പണമടയ്ക്കൽ', 'How to print': 'പ്രിന്റ് രീതി', 'Saved': 'സേവ് ചെയ്തു', 'Next devotee': 'അടുത്ത ഭക്തൻ',
  'Send to verify': 'ഉറപ്പാക്കാൻ അയയ്ക്കുക', 'Receipt': 'രസീത്', 'names': 'പേരുകൾ', 'offerings': 'വഴിപാടുകൾ',
  'Collected today': 'ഇന്നത്തെ വരവ്', 'No star': 'നാൾ അറിയില്ല', 'Type to find a star': 'നാൾ ടൈപ്പ് ചെയ്യൂ',
  'Earlier names for this number': 'ഈ നമ്പറിലെ മുൻ പേരുകൾ', 'Remove': 'നീക്കുക', 'Search': 'തിരയുക',
  'Month': 'മാസം', 'Income': 'വരവ്', 'Balance': 'ബാക്കി', 'Add expense': 'ചെലവ് ചേർക്കുക', 'Add offering': 'വഴിപാട് ചേർക്കുക',
  'Save': 'സേവ് ചെയ്യുക', 'Cancel': 'വേണ്ട', 'Close': 'അടയ്ക്കുക', 'Price': 'തുക', 'Own slip': 'പ്രത്യേക രസീത്',
  'Reprint': 'വീണ്ടും പ്രിന്റ്', 'Mark paid': 'പണം കിട്ടി', 'Cancel receipt': 'രസീത് റദ്ദാക്കുക',
  'Who does what': 'ആര് എന്ത് ചെയ്യും', 'Add person': 'ആളെ ചേർക്കുക', 'Temple': 'ക്ഷേത്രം', 'Look': 'രൂപം',
  'Payments': 'പേയ്‌മെന്റ്', 'Slips': 'രസീത്', 'Language': 'ഭാഷ', 'Payment received': 'പണം കിട്ടി', 'Save as not paid': 'ബാക്കിയായി സേവ് ചെയ്യുക',
  'Money collected': 'പണം വന്ന ദിവസം', 'By puja date': 'പൂജ തീയതി പ്രകാരം', 'Summary': 'ചുരുക്കം', 'Staff': 'ജീവനക്കാർ',
  'Share on WhatsApp': 'വാട്സാപ്പിൽ അയയ്ക്കുക', 'Recent receipts': 'പുതിയ രസീതുകൾ', 'By offering': 'വഴിപാട് പ്രകാരം',
};

export function lang() { return state.temple?.settings?.ui_lang === 'en' ? 'en' : 'ml'; }
export function t(s) { return lang() === 'ml' && ML[s] ? ML[s] : s; }
// Both languages for key labels on the counter: "നാൾ · Star".
export function tt(s) { return lang() === 'ml' && ML[s] ? `${ML[s]}` : s; }

export function starLabel(n, mode = 'both') {
  const s = STARS[n]; if (!s) return '';
  return mode === 'ml' ? s[0] : mode === 'en' ? s[1] : `${s[0]} · ${s[1]}`;
}
export function findStars(q) {
  q = (q || '').trim().toLowerCase();
  const out = [];
  for (let i = 1; i <= 27; i++) {
    const [ml, en, alt] = STARS[i];
    if (!q || ml.startsWith(q) || en.toLowerCase().startsWith(q) || alt.split(' ').some(a => a && a.startsWith(q)) || String(i) === q) out.push(i);
  }
  if (q && !out.length) for (let i = 1; i <= 27; i++) { const [ml, en, alt] = STARS[i]; if (ml.includes(q) || en.toLowerCase().includes(q) || alt.includes(q)) out.push(i); }
  return out;
}
export function offName(o, mode) {
  mode = mode || (lang() === 'en' ? 'en' : 'both');
  if (!o.name_ml || mode === 'en') return o.name;
  if (mode === 'ml') return o.name_ml;
  return `${o.name_ml} · ${o.name}`;
}
