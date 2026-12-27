import { api } from './api.js';
import { createForms } from './forms.js';

const byId = (id) => document.getElementById(id);
const state = { profiles: [], managers: [], clients: [], limit: 0, profile: null, selected: null };
const search = byId('manager-search');
const profileList = byId('profile-list');
const allManagers = byId('all-managers');

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  return node;
}

const iconPaths = {
  plus: 'M12 5v14 M5 12h14',
  search: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0 M14.5 14.5 20 20',
  edit: 'M5 14.5 15 4.5l4.5 4.5-10 10L4 20z M12.5 7l4.5 4.5',
  swap: 'M4 8h15.5L16 4.5 M20 16H4.5L8 19.5',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10.5 10v6.5 M13.5 10v6.5',
  percent: 'M9 6.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0 M20 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0 M5 19 19 5',
  car: 'M5 10 7 6h10l2 4 M5 10h14l2 2v5H3v-5z M5 17v2 M19 17v2 M6.5 13.5h2 M15.5 13.5h2',
  payment: 'M3 6h18v13H3z M3 10h18 M6 15h4',
  shield: 'M12 3l7 3v6l-2 4.5-5 4.5-5-4.5L5 12V6z M9 12l2 2 4-4',
  grid: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
};

const iconTones = { green: '#176a50', teal: '#215f70', red: '#a02634', muted: '#4e7164', white: '#fff' };

function icon(name, tone = 'green') {
  const mark = element('canvas', undefined, 'icon');
  mark.width = mark.height = 72;
  mark.setAttribute('aria-hidden', 'true');
  const context = mark.getContext('2d');
  if (context) {
    context.scale(3, 3);
    context.strokeStyle = iconTones[tone] ?? iconTones.green;
    context.lineWidth = 1.7;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.stroke(new Path2D(iconPaths[name]));
  }
  return mark;
}

function button(label, className, handler, iconName) {
  const control = element('button', undefined, `button ${className}`);
  const tone = className.includes('primary') ? 'white'
    : iconName === 'trash' ? 'red' : iconName === 'swap' ? 'teal' : 'green';
  if (iconName) control.append(icon(iconName, tone));
  if (label) control.append(document.createTextNode(label));
  control.type = 'button';
  control.addEventListener('click', handler);
  return control;
}

let noticeTimer;

function notice(message, error = false) {
  clearTimeout(noticeTimer);
  const node = byId('notice');
  node.textContent = message;
  node.classList.toggle('error', error);
  node.hidden = !message;
  if (message && !error) {
    noticeTimer = setTimeout(() => {
      node.hidden = true;
      node.textContent = '';
    }, 3000);
  }
}

async function load(preferred = state.selected, reveal = false) {
  const [profiles, managers, clients, settings] = await Promise.all([
    api('profiles'), api('managers'), api('clients'), api('settings'),
  ]);
  const compare = (a, b) => a.localeCompare(b, 'ru');
  profiles.sort((a, b) => compare(a.name, b.name));
  managers.sort((a, b) => compare(a.full_name, b.full_name));
  clients.sort((a, b) => compare(a.name, b.name));
  Object.assign(state, { profiles, managers, clients, limit: settings.client_limit });
  const manager = managers.find(item => item.id === preferred);
  if (reveal && manager && !visibleManagers().some(item => item.id === manager.id)) {
    search.value = '';
    state.profile = manager.profile_id;
  }
  state.selected = manager?.id ?? null;
  renderProfiles();
  render();
}

function visibleManagers() {
  const query = search.value.trim().toLocaleLowerCase('ru');
  if (state.profile === null && !query) return [];
  return state.managers.filter(manager =>
    (!state.profile || manager.profile_id === state.profile) &&
    manager.full_name.toLocaleLowerCase('ru').includes(query));
}

const seedProfileIcons = {
  'P-001': 'percent', 'P-002': 'shield', 'P-003': 'car', 'P-004': 'payment',
};

function profileBadge(profileId, name) {
  const badge = element('span', undefined, 'profile-icon');
  badge.setAttribute('aria-hidden', 'true');
  const pictogram = seedProfileIcons[profileId];
  if (pictogram || !profileId) {
    badge.append(icon(pictogram ?? 'grid'));
    return badge;
  }
  const words = name.match(/[\p{L}\p{N}]+/gu) ?? [];
  const letters = words.length > 1 ? words.slice(0, 2).map(word => [...word][0]) : [...(words[0] ?? '–')].slice(0, 2);
  badge.textContent = letters.join('').toLocaleUpperCase('ru');
  const tone = [...name].reduce((sum, char) => sum + char.codePointAt(0), 0) % 4;
  badge.classList.add('profile-initials', `profile-tone-${tone}`);
  return badge;
}

function selectProfile(profile) {
  state.profile = profile;
  state.selected = null;
  search.value = '';
  renderProfiles();
  render();
  if (profile) profileList.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
}

function renderProfiles() {
  allManagers.setAttribute('aria-pressed', String(state.profile === ''));
  profileList.replaceChildren(...state.profiles.map(({ id, name }) => {
    const count = state.managers.filter(item => item.profile_id === id).length;
    const card = button('', 'profile-card', () => selectProfile(id));
    card.setAttribute('aria-pressed', String(state.profile === id));
    card.append(profileBadge(id, name), element('strong', name), element('span', `Менеджеры: ${count}`, 'muted'));
    const tile = element('div', undefined, count === 0 ? 'profile-tile profile-tile-empty' : 'profile-tile');
    tile.append(card);
    if (count === 0) {
      const cross = button('×', 'profile-delete', () => removeProfile({ id, name }));
      cross.setAttribute('aria-label', `Удалить профиль «${name}»`);
      cross.title = 'Удалить профиль';
      tile.append(cross);
    }
    return tile;
  }));
}

function profileName(id) {
  return state.profiles.find((profile) => profile.id === id)?.name ?? id;
}

function clientCount(id) {
  return state.clients.filter((client) => client.manager_id === id).length;
}

function render() {
  const list = byId('manager-list');
  const detail = byId('detail');
  const scrollTop = list.scrollTop;
  const managers = visibleManagers();
  list.replaceChildren();
  detail.replaceChildren();
  const total = state.managers.length;
  byId('manager-count').textContent = `Всего: ${managers.length}`;
  const scope = byId('manager-scope');
  const scopeName = state.profile
    ? profileName(state.profile)
    : search.value.trim() ? 'Поиск по всем профилям' : state.profile === '' ? 'Все профили' : '';
  scope.replaceChildren();
  if (scopeName) scope.append(profileBadge(state.profile, scopeName), element('span', scopeName));
  scope.hidden = !scopeName;
  const manager = managers.find(item => item.id === state.selected);
  state.selected = manager?.id ?? null;

  for (const item of managers) {
    const count = clientCount(item.id);
    const entry = button('', 'manager-item', () => {
      state.selected = item.id;
      notice('');
      render();
      if (matchMedia('(max-width: 820px)').matches) {
        const heading = detail.querySelector('h2');
        heading?.focus({ preventScroll: true });
        detail.scrollIntoView({ block: 'start' });
      } else {
        list.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
      }
    });
    entry.setAttribute('aria-pressed', String(state.selected === item.id));
    const text = element('span', undefined, 'manager-text');
    text.append(element('strong', item.full_name), element('span', profileName(item.profile_id), 'muted'));
    const full = count >= state.limit;
    const badge = element('span', `${count} / ${state.limit}`, full ? 'load-label full' : 'load-label');
    badge.title = full ? 'Лимит достигнут' : `Свободно мест: ${state.limit - count}`;
    badge.setAttribute('aria-label', `${count} клиентов из ${state.limit}. ${badge.title}`);
    entry.append(text, badge);
    list.append(entry);
  }
  list.scrollTop = scrollTop;

  if (!managers.length) {
    const message = state.profile === null && !search.value.trim()
      ? 'Выберите профиль выше или найдите менеджера по ФИО.'
      : search.value.trim() ? 'По этому запросу менеджеров нет.'
        : total ? 'В этом профиле пока нет менеджеров.' : 'Менеджеров пока нет.';
    list.append(element('p', message, 'muted empty'));
  }
  if (!manager) {
    detail.append(element('h2', 'Компании', 'empty-title'),
      element('p', 'Выберите менеджера, чтобы открыть его список юрлиц.', 'muted empty'));
    return;
  }

  const clients = state.clients.filter((client) => client.manager_id === manager.id);
  const header = element('div', undefined, 'detail-heading');
  const managerTitle = element('h2', manager.full_name);
  managerTitle.tabIndex = -1;
  const actions = element('div', undefined, 'actions');
  actions.append(button('Редактировать', 'secondary', () => editManager(manager), 'edit'),
    button('Удалить', 'danger-link', () => remove('managers', manager, manager.full_name), 'trash'));
  header.append(managerTitle, actions);

  const metadata = element('div', undefined, 'metadata');
  const profile = element('div');
  profile.append(element('span', 'Профиль обслуживания', 'muted'), element('strong', profileName(manager.profile_id)));
  const capacity = element('div');
  const progress = element('progress');
  progress.max = state.limit;
  progress.value = clients.length;
  progress.setAttribute('aria-label', 'Загрузка менеджера');
  capacity.append(element('span', 'Загрузка', 'muted'),
    element('strong', `${clients.length} из ${state.limit}`), progress,
    element('span', clients.length >= state.limit ? 'Лимит достигнут' : `Свободно мест: ${state.limit - clients.length}`,
      clients.length >= state.limit ? 'capacity-status full' : 'capacity-status'));
  metadata.append(profile, capacity);

  const clientHeader = element('div', undefined, 'client-heading');
  clientHeader.append(element('h3', 'Компании'),
    button('Добавить', 'primary small', () => editClient(null, manager), 'plus'));
  detail.append(header, metadata, clientHeader);

  if (!clients.length) {
    detail.append(element('p', 'У менеджера пока нет клиентов.', 'empty muted'));
    return;
  }

  const table = element('table');
  const heading = table.createTHead().insertRow();
  for (const label of ['Юридическое лицо', 'Профиль', 'Действия']) {
    const cell = element('th', label);
    cell.scope = 'col';
    heading.append(cell);
  }
  const tbody = table.createTBody();
  for (const client of clients) {
    const row = tbody.insertRow();
    const name = row.insertCell();
    name.append(element('strong', `${client.legal_form} «${client.name}»`));
    row.insertCell().textContent = profileName(client.profile_id);
    const clientActions = element('div', undefined, 'row-actions');
    clientActions.append(button('Изменить', 'row-edit', () => editClient(client, manager), 'edit'),
      button('Перевести', 'row-transfer', () => transfer(client), 'swap'),
      button('Удалить', 'danger-link', () => remove('clients', client, client.name), 'trash'));
    row.insertCell().append(clientActions);
  }
  const scroll = element('div', undefined, 'table-scroll');
  scroll.append(table);
  detail.append(scroll);
}

const { editManager, editClient, transfer, remove, editProfiles, removeProfile } = createForms({
  state, profileName, clientCount, element,
  async onSaved(selected, message, profile) {
    if (profile !== undefined) {
      state.profile = profile;
      search.value = '';
    }
    try {
      await load(selected, true);
      notice(message);
    } catch {
      notice('Изменение сохранено. Обновите страницу, чтобы увидеть его в списке.', true);
    }
  },
});

for (const placeholder of document.querySelectorAll('[data-icon]')) {
  placeholder.replaceWith(icon(placeholder.dataset.icon, placeholder.dataset.tone));
}
search.addEventListener('input', render);
allManagers.addEventListener('click', () => selectProfile(''));

const profilesButton = byId('profiles-button');
const newManager = byId('new-manager');
profilesButton.disabled = newManager.disabled = true;
profilesButton.addEventListener('click', editProfiles);
newManager.addEventListener('click', () => editManager(null, state.profile));
load().then(() => {
  profilesButton.disabled = newManager.disabled = search.disabled = allManagers.disabled = false;
}).catch(() => notice('Не удалось загрузить данные. Проверьте запуск сервера и обновите страницу.', true));
