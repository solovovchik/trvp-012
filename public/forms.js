import { api } from './api.js';

const byId = id => document.getElementById(id);

export function createForms({ state, profileName, clientCount, element, onSaved }) {
  const editor = byId('editor');
  const form = byId('editor-form');
  const submit = byId('submit-editor');
  let save;
  let saving = false;

  function input(name, label, value, maxLength) {
    const wrap = element('label', label, 'field');
    const control = element('input');
    control.name = name;
    control.value = value;
    control.required = true;
    control.maxLength = maxLength;
    wrap.append(control);
    return wrap;
  }

  function select(name, label, value, choices) {
    const wrap = element('label', label, 'field');
    const control = element('select');
    control.name = name;
    control.required = true;
    setChoices(control, value, choices);
    wrap.append(control);
    return wrap;
  }

  function setChoices(control, value, choices) {
    const placeholder = new Option('Выберите из списка', '');
    placeholder.disabled = true;
    control.replaceChildren(placeholder);
    for (const [id, text, disabled] of choices) {
      const option = new Option(text, id);
      option.disabled = Boolean(disabled);
      control.add(option);
    }
    control.value = choices.some(([id, , disabled]) => id === value && !disabled) ? value : '';
  }

  function profileField(value) {
    return select('profile_id', 'Профиль обслуживания', value, state.profiles.map(({ id, name }) => [id, name]));
  }

  function managerOptions(profile, { exclude, allowAuto = false, clientManager } = {}) {
    const choices = state.managers
      .filter(manager => manager.profile_id === profile && manager.id !== exclude)
      .map(manager => {
        const free = Math.max(0, state.limit - clientCount(manager.id));
        const disabled = free === 0 && manager.id !== clientManager;
        const places = free ? `свободно ${free} из ${state.limit}` : 'лимит достигнут';
        return [manager.id, `${manager.full_name} · ${profileName(profile)} · ${places}`, disabled];
      });
    if (allowAuto) {
      choices.unshift(['auto', 'Автоматически по профилю и загрузке', !choices.some(([, , disabled]) => !disabled)]);
    }
    return choices;
  }

  function openEditor(title, fields, label, handler, destructive = false) {
    save = handler;
    byId('editor-title').textContent = title;
    byId('editor-fields').replaceChildren(...fields);
    byId('editor-error').hidden = true;
    submit.textContent = label;
    submit.disabled = false;
    submit.classList.toggle('danger', destructive);
    editor.showModal();
  }

  function editManager(manager, preferredProfile) {
    const fields = [input('full_name', 'ФИО', manager?.full_name ?? '', 120), profileField(manager?.profile_id ?? preferredProfile)];
    openEditor(manager ? 'Редактировать менеджера' : 'Добавить менеджера', fields, 'Сохранить', async (data) => {
      const saved = await api(manager ? `managers/${manager.id}` : 'managers', manager ? 'PUT' : 'POST', data);
      return [saved.id, manager ? 'Данные менеджера обновлены.' : 'Менеджер добавлен.'];
    });
  }

  function editClient(client, manager) {
    const profile = client?.profile_id ?? manager.profile_id;
    const profileInput = profileField(profile);
    const options = { allowAuto: true, clientManager: client?.manager_id };
    const managerInput = select('manager_id', 'Сопровождающий менеджер',
      manager.id, managerOptions(profile, options));
    const profileControl = profileInput.querySelector('select');
    const managerControl = managerInput.querySelector('select');
    const guidance = element('p', '', 'form-hint');

    function updateAvailability() {
      const hasChoice = Array.from(managerControl.options).some(option => option.value && !option.disabled);
      guidance.textContent = hasChoice ? '' : 'Для выбранного профиля пока нет подходящего менеджера со свободным местом.';
      guidance.hidden = hasChoice;
      if (!saving) submit.disabled = !hasChoice;
    }
    profileControl.addEventListener('change', () => {
      setChoices(managerControl, managerControl.value, managerOptions(profileControl.value, options));
      updateAvailability();
    });

    const fields = [
      input('name', 'Наименование', client?.name ?? '', 120),
      input('legal_form', 'Организационно-правовая форма', client?.legal_form ?? '', 60),
      profileInput, managerInput, guidance,
    ];
    openEditor(client ? 'Редактировать юрлицо' : 'Добавить юрлицо', fields, 'Сохранить', async data => {
      const saved = await api(client ? `clients/${client.id}` : 'clients', client ? 'PUT' : 'POST', data);
      return [saved.manager_id, client ? 'Данные клиента обновлены.' : 'Клиент добавлен.'];
    });
    updateAvailability();
  }

  function transfer(client) {
    const choices = managerOptions(client.profile_id, { exclude: client.manager_id });
    const canTransfer = choices.some(([, , disabled]) => !disabled);
    const hint = canTransfer
      ? `Требуемый профиль — ${profileName(client.profile_id)}. В списке указаны свободные места.`
      : `Для профиля «${profileName(client.profile_id)}» сейчас нет другого менеджера со свободным местом.`;
    openEditor('Перевести клиента', [
      element('p', `${client.legal_form} «${client.name}»`),
      element('p', hint, canTransfer ? 'muted' : 'form-hint'),
      select('manager_id', 'Принимающий менеджер', '', choices),
    ], 'Перевести', async ({ manager_id }) => {
      await api(`clients/${client.id}`, 'PUT', {
        name: client.name, legal_form: client.legal_form, profile_id: client.profile_id, manager_id,
      });
      return [manager_id, 'Клиент переведён к другому менеджеру.'];
    });
    submit.disabled = !canTransfer;
  }

  function remove(entity, item, name) {
    const manager = entity === 'managers';
    const hint = manager ? 'Перед удалением менеджера переведите его клиентов к подходящим коллегам.'
      : 'Запись о юрлице будет удалена из списка обслуживания.';
    openEditor(manager ? 'Удалить менеджера?' : 'Удалить юрлицо?', [
      element('strong', name), element('p', hint, 'muted'),
    ], 'Удалить', async () => {
      await api(`${entity}/${item.id}`, 'DELETE');
      return [state.selected, manager ? 'Менеджер удалён.' : 'Юрлицо удалено.'];
    }, true);
  }

  function removeProfile(profile) {
    openEditor('Точно ли вы хотите удалить профиль?', [
      element('strong', profile.name),
    ], 'Удалить', async () => {
      await api(`profiles/${profile.id}`, 'DELETE');
      return [state.selected, 'Профиль удалён.', state.profile === profile.id ? null : undefined];
    }, true);
  }

  function editProfiles() {
    const fields = [input('name', 'Название нового профиля', '', 100)];
    openEditor('Добавить профиль', fields, 'Сохранить', async data => {
      const profile = await api('profiles', 'POST', data);
      return [null, 'Профиль добавлен.', profile.id];
    });
  }

  for (const id of ['close-editor', 'cancel-editor']) {
    byId(id).addEventListener('click', () => { if (!saving) editor.close(); });
  }
  editor.addEventListener('cancel', (event) => {
    if (saving) event.preventDefault();
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saving) return;
    const errorBox = byId('editor-error');
    errorBox.hidden = true;
    saving = true;
    submit.disabled = true;
    try {
      let result;
      try {
        result = await save(Object.fromEntries(new FormData(form)));
      } catch (error) {
        errorBox.textContent = error.message;
        errorBox.hidden = false;
        return;
      }
      editor.close();
      await onSaved(...result);
    } finally {
      saving = false;
      submit.disabled = false;
    }
  });

  return { editManager, editClient, transfer, remove, editProfiles, removeProfile };
}
