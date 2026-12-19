// "More" on phones: the pages that do not fit in the bottom bar.
import { state } from '../api.js';
import { esc, icon, can } from '../ui.js';
import { t } from '../i18n.js';
import { NAV } from '../shell.js';

const DESC = { reports: 'Summary, priest list, month', offerings: 'Vazhipadu list and prices', expenses: 'Monthly temple costs', team: 'Who can sign in', settings: 'Name, colours, slips, payments' };
export function render(el) {
  const items = NAV.filter(n => n.extra && (!n.min || can(n.min)));
  el.innerHTML = `<div class="page-head"><div><h1>${esc(t('More'))}</h1><p>${esc(state.temple.name)}</p></div></div>
    <div class="more-grid">${items.map(n => `<a class="more-card" href="/${n.id}" data-link>${icon(n.icon)}<div><strong>${esc(t(n.label))}</strong><br><span>${esc(DESC[n.id] || '')}</span></div></a>`).join('')}</div>`;
}
