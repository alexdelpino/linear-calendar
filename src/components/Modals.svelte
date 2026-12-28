<script>
  import Icon from './Icon.svelte';
  import ColorPicker from './ColorPicker.svelte';
  import DatePicker from './DatePicker.svelte';
  import TimePicker from './TimePicker.svelte';
  import PreviewSelect from './PreviewSelect.svelte';
  import IconPicker from './IconPicker.svelte';
  import SelectChips from './SelectChips.svelte';
  import { appState, catOf, styleOf, countdown, mapsUrl, STATUS, PRIORITY,
           parse, uid, iso, SHAPES, LINE_STYLES, YEARS, THIS_YEAR, ACCENT_COLORS, accentHex, savedPeople, savedLocations, savedDeliveryPlaces, addStage, addLibraryItem, duplicateEvent, deleteStage, stageEvents,
           deleteSavedValue, restoreSavedValue, personMeta, locationMeta, deliveryMeta, setSavedMeta, renameSavedValue, renameStage, eventPeople, eventLocations,
           cycleStatus, cyclePriority } from '../lib/store.js';
  import { strings } from '../lib/i18n.js';
  import { login, auth, agentTokenStatus, generateAgentToken, revokeAgentToken } from '../lib/sync.js';
  let authForm = $state({ email: '', password: '', signup: false, error: '', busy: false });
  async function submitAuth(e) {
    e.preventDefault();
    authForm.busy = true; authForm.error = '';
    try { await login(authForm.email.trim(), authForm.password, authForm.signup); authForm.password = ''; close(); }
    catch (err) { authForm.error = err.message; }
    authForm.busy = false;
  }
  const T = $derived(strings($appState.settings.lang));
  /* Login vs Android keyboard: size/position the overlay to the
     visual viewport so the sheet sits above the keyboard instead of
     behind it, and scroll the focused input into view. */
  let vvBox = $state(null); // {h, top} from visualViewport while auth open
  $effect(() => {
    if (modal?.type !== 'auth' || !window.visualViewport) { vvBox = null; return; }
    const vv = window.visualViewport;
    const sync = () => vvBox = { h: vv.height, top: vv.offsetTop };
    sync();
    vv.addEventListener('resize', sync);
    vv.addEventListener('scroll', sync);
    return () => { vv.removeEventListener('resize', sync);
                   vv.removeEventListener('scroll', sync); vvBox = null; };
  });
  const authFocus = e => setTimeout(() =>
    e.target.scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 250);
  /* Personal API token (Dustin/agent): status loads when Settings
     opens logged in; the plaintext exists only in this component
     state right after generating, and is wiped when Settings closes. */
  let tokenInfo = $state(null); // {exists, created_at, last_used_at}
  let shownToken = $state('');
  let tokenBusy = $state(false);
  let tokenError = $state('');
  let tokenCopied = $state(false);
  let tokenLoadedFor = null;
  $effect(() => {
    if (modal?.type !== 'settings') {
      shownToken = ''; tokenCopied = false; tokenLoadedFor = null; return;
    }
    if ($auth.email && tokenLoadedFor !== $auth.email) {
      tokenLoadedFor = $auth.email; tokenError = '';
      agentTokenStatus().then(info => tokenInfo = info)
        .catch(err => tokenError = err.message);
    }
  });
  async function makeToken() {
    tokenBusy = true; tokenError = ''; tokenCopied = false;
    try {
      const data = await generateAgentToken();
      shownToken = data.token;
      tokenInfo = { exists: true, created_at: data.created_at, last_used_at: null };
    } catch (err) { tokenError = err.message; }
    tokenBusy = false;
  }
  async function killToken() {
    tokenBusy = true; tokenError = '';
    try {
      await revokeAgentToken();
      shownToken = ''; tokenCopied = false;
      tokenInfo = { exists: false, created_at: null, last_used_at: null };
    } catch (err) { tokenError = err.message; }
    tokenBusy = false;
  }
  async function copyToken() {
    try { await navigator.clipboard.writeText(shownToken); tokenCopied = true; }
    catch { tokenError = shownToken; }
  }
  let { modal, close, openForm, printYear = THIS_YEAR, onPrint = () => {} } = $props();
  let chosenYear = $state(THIS_YEAR);
  $effect(() => { if (modal?.type === 'print') chosenYear = printYear; });
  // modal: {type:'form'|'detail'|'settings'|'stages', ev?, preset?}

  let form = $state(null);
  let formFor = null; // modal identity the form was built for
  let newStageName = $state('');
  let newStageKind = $state('other');
  let newLibName = $state({ people: '', locations: '', delivery: '' });
  let pendingStageDelete = $state(null);
  let editingItem = $state(null); // {kind:'stage'|'people'|'locations', key, name, icon, color, stageKind, error}
  let lastModalSeen = null;
  $effect(() => { if (modal !== lastModalSeen) { lastModalSeen = modal; pendingStageDelete = null; editingItem = null; } });
  let lastDeletedSaved = $state(null); // {kind, value} for undo
  $effect(() => {
    /* Only (re)build when a different form opens: creating a stage
       updates appState, and rebuilding then would wipe the user's input. */
    if (modal?.type === 'form' && formFor !== modal) {
      formFor = modal;
      const ev = modal.ev, preset = modal.preset || {};
      const sometime = ev ? !!ev.sometime : !!preset.sometime;
      form = {
        title: ev?.title || '', sometime,
        start: ev && !sometime ? ev.start : (preset.start || iso(new Date())),
        end: ev && !sometime ? ev.end : (preset.end || preset.start || iso(new Date())),
        time: ev?.time || '',
        month: ev && sometime ? ev.sometime : (preset.month || iso(new Date()).slice(0, 7)),
        category: ev?.category || $appState.categories[0].name,
        status: ev ? (ev.status ?? null) : ($appState.settings.defaultStatus ?? null),
        priority: ev ? (ev.priority ?? null) : ($appState.settings.defaultPriority ?? null),
        repeat: ev?.repeat || '',
        peopleList: ev ? eventPeople(ev) : [], locationList: ev ? eventLocations(ev) : [],
        deliveryList: ev?.delivery ? [ev.delivery] : [],
        description: ev?.description || '',
      };
    }
  });

  function submitForm(e) {
    e.preventDefault();
    let { start, end } = form;
    if (end < start) [start, end] = [end, start];
    const data = { title: form.title.normalize('NFC').trim(), category: form.category, status: form.status,
      priority: form.priority,
      time: form.sometime ? '' : form.time,
      start: form.sometime ? '' : start, end: form.sometime ? '' : end,
      sometime: form.sometime ? form.month : '', repeat: form.sometime ? '' : form.repeat,
      people: form.peopleList.join(', '), locations: [...form.locationList],
      location: form.locationList[0] || '', delivery: form.deliveryList[0] || '',
      description: form.description.normalize('NFC').trim() };
    appState.update(s => {
      if (modal.ev) { const target = s.events.find(v => v.id === modal.ev.id);
        if (target) Object.assign(target, data); else s.events.push({ id: uid(), ...data }); }
      else s.events.push({ id: uid(), ...data });
      return s;
    });
    close();
  }
  function deleteEvent(id) {
    appState.update(s => { s.events = s.events.filter(e => e.id !== id); return s; });
    close();
  }
  const fmtDate = s => { const d = parse(s); return `${d.getDate()} ${T.monthsFull[d.getMonth()]} ${d.getFullYear()}`; };

  function renameCategory(i, name) {
    const old = $appState.categories[i]?.name;
    if (!old) return;
    appState.update(s => renameStage(s, old, name));
  }
  /* One clear Edit panel per saved person / location / stage:
     rename + icon + color together. Renaming updates every event
     using it — no delete + recreate. */
  const openEdit = (kind, key, name, icon, color, stageKind = 'other') =>
    editingItem = { kind, key, name, icon, color, stageKind, error: '' };
  const foldName = v => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function saveEdit() {
    const it = editingItem, name = it.name.normalize('NFC').trim();
    if (!name) { editingItem = { ...it, error: T.nameTaken }; return; }
    if (it.kind === 'stage') {
      if ($appState.categories.some(c => c.name !== it.key && foldName(c.name) === foldName(name))) {
        editingItem = { ...it, error: T.nameTaken }; return;
      }
      appState.update(s => {
        s = renameStage(s, it.key, name);
        return { ...s, categories: s.categories.map(c => c.name === name
          ? { ...c, icon: it.icon, color: it.color, kind: it.stageKind } : c) };
      });
    } else {
      appState.update(s => setSavedMeta(
        renameSavedValue(s, it.kind, it.key, name), it.kind, name,
        { icon: it.icon, color: it.color }));
    }
    editingItem = null;
  }
  /* Immutable stage edits: new arrays every time, so the list always
     re-renders and persists. */
  const patchStage = (i, patch) => appState.update(s => ({ ...s,
    categories: s.categories.map((c, j) => j === i ? { ...c, ...patch } : c) }));
  function createStage(name) {
    appState.update(s => addStage(s, (name || T.newName).normalize('NFC'),
      { kind: newStageKind }));
    newStageName = '';
    newStageKind = 'other';
  }
  function createLibraryItem(kind) {
    const name = newLibName[kind].normalize('NFC').trim();
    if (!name) return;
    appState.update(s => addLibraryItem(s, kind, name));
    newLibName = { ...newLibName, [kind]: '' };
  }
  /* Settings always go through these helpers: new settings object every
     time, so subscribers, persistence and visual effects all fire. */
  const setSetting = (key, value) =>
    appState.update(s => ({ ...s, settings: { ...s.settings, [key]: value } }));
  const setDisplay = (key, value) =>
    appState.update(s => ({ ...s, settings: { ...s.settings,
      display: { ...s.settings.display, [key]: value } } }));
  const shapeLabel = k => ({ dot: T.shapeDot, diamond: T.shapeDiamond,
    square: T.shapeSquare, ring: T.shapeRing })[k];
  const lineLabel = k => ({ solid: T.lineSolid, dashed: T.lineDashed,
    gradient: T.lineGradient })[k];
  const shapeOptions = color => SHAPES.map(k => ({ value: k, label: shapeLabel(k), shape: k, color }));
  const lineOptions = color => LINE_STYLES.map(k => ({ value: k, label: lineLabel(k), line: k, color }));
</script>

{#snippet editPanel(kind, key)}
  {#if editingItem?.kind === kind && editingItem?.key === key}
    <div class="edit-panel" data-edit-panel="{kind}:{key}">
      <label class="set-col">{T.name}
        <input bind:value={editingItem.name} data-edit-name aria-label={T.name}
          onkeydown={e => { if (e.key === 'Enter') { e.preventDefault(); saveEdit(); } }}></label>
      <span class="edit-style">
        <IconPicker label={T.iconLibrary} value={editingItem.icon}
          onchange={v => editingItem = { ...editingItem, icon: v }} />
        <ColorPicker label={T.customColor} value={editingItem.color}
          onchange={v => editingItem = { ...editingItem, color: v }} />
        {#if kind === 'stage'}
          <select value={editingItem.stageKind} aria-label={T.type} data-edit-kind
            onchange={e => editingItem = { ...editingItem, stageKind: e.target.value }}>
            <option value="task">{T.kindTask}</option>
            <option value="social">{T.kindSocial}</option>
            <option value="other">{T.kindOther}</option>
            <option value="sneaky">{T.kindSneaky}</option>
          </select>
        {/if}
      </span>
      {#if editingItem.error}<p class="auth-error" role="alert">{editingItem.error}</p>{/if}
      <span class="edit-actions">
        <button type="button" data-edit-cancel onclick={() => editingItem = null}>{T.cancel}</button>
        <button type="button" class="primary" data-edit-save onclick={saveEdit}>{T.save}</button>
      </span>
    </div>
  {/if}
{/snippet}

{#snippet stageCreate()}
  <span class="stage-create">
    <span class="inline-create">
      <input bind:value={newStageName} placeholder={T.newStageName} aria-label={T.newStageName}
        onkeydown={e => { if (e.key === 'Enter') { e.preventDefault(); createStage(newStageName); } }}>
      <select value={newStageKind} aria-label={T.type} data-new-stage-kind
        onchange={e => newStageKind = e.target.value}>
        <option value="task">{T.kindTask}</option>
        <option value="social">{T.kindSocial}</option>
        <option value="other">{T.kindOther}</option>
        <option value="sneaky">{T.kindSneaky}</option>
      </select>
      <button type="button" onclick={() => createStage(newStageName)}>{T.newCategory}</button>
    </span>
  </span>
{/snippet}

{#snippet stageDeleteConfirm()}
    {#if pendingStageDelete}
      {@const doomed = stageEvents($appState, pendingStageDelete)}
      <div class="confirm-box" role="alertdialog" aria-label={T.deleteStageTitle}>
        <h3>{T.deleteStageTitle}</h3>
        {#if doomed.length}
          <p>{T.deleteStageWarn(pendingStageDelete, doomed.length)}</p>
          <ul class="doomed-list">
            {#each doomed.slice(0, 12) as e}<li>{e.title}{e.start ? ` · ${e.start}` : ''}</li>{/each}
            {#if doomed.length > 12}<li>{T.andMore(doomed.length - 12)}</li>{/if}
          </ul>
        {:else}<p>{T.deleteStageNoEvents(pendingStageDelete)}</p>{/if}
        <div class="form-actions">
          <button onclick={() => pendingStageDelete = null}>{T.cancel}</button>
          <span class="spacer"></span>
          <button class="danger solid" data-confirm-stage-delete
            onclick={() => { const name = pendingStageDelete; pendingStageDelete = null;
              appState.update(s => deleteStage(s, name)); }}>
            {doomed.length ? T.deleteStageConfirm : T.delete}</button>
        </div>
      </div>
    {/if}
{/snippet}


{#snippet librarySection(kind, title, items, metaFn, newPlaceholder, editAttr, deleteAttr)}
  <h3 class="set-head">{title}</h3>
  <p class="muted">{T.libraryHelp}</p>
  <span class="inline-create">
    <input bind:value={newLibName[kind]} placeholder={newPlaceholder}
      aria-label={newPlaceholder} data-new-library={kind}
      onkeydown={e => { if (e.key === 'Enter') { e.preventDefault(); createLibraryItem(kind); } }}>
    <button type="button" data-create-library={kind}
      onclick={() => createLibraryItem(kind)}>{T.add}</button>
  </span>
  {#if items.length}
    <div class="saved-list">
      {#each items as item}
        {@const m = metaFn(item)}
        <div class="saved-item">
          <span class="saved-row" style="--cat:{m.color}">
            <span class="person-chip" style="--cat:{m.color}" title={item}><Icon name={m.icon} /><span class="chip-text">{item}</span></span>
            <button type="button" class="edit-btn" {...{[editAttr]: item}}
              aria-expanded={editingItem?.kind === kind && editingItem?.key === item}
              onclick={() => openEdit(kind, item, item, m.icon, m.color)}>{T.edit}</button>
            <button type="button" class="saved-delete" {...{[deleteAttr]: item}}
              title={T.deleteSaved(item)} aria-label={T.deleteSaved(item)}
              onclick={() => { lastDeletedSaved = { kind, value: item };
                appState.update(st => deleteSavedValue(st, kind, item)); }}>✕</button></span>
          {@render editPanel(kind, item)}
        </div>
      {/each}
    </div>
  {:else}<p class="muted">{T.noSaved}</p>{/if}
{/snippet}

{#if modal?.type === 'form' && form}
  <div class="overlay" role="dialog" aria-modal="true" tabindex="-1" onpointerdown={e => e.target === e.currentTarget && close()}>
    <form id="eventForm" onsubmit={submitForm}>
      <h2>{modal.ev ? T.editEvent : T.newEvent.replace('+ ','')}</h2>
      <label>{T.title} <input bind:value={form.title} required pattern=".*\S.*"></label>
      <div class="set-row"><span>{T.sometime}</span><button type="button" class="switch" class:on={form.sometime} role="switch" aria-checked={form.sometime} aria-label={T.sometime} onclick={() => form.sometime = !form.sometime}><span class="knob"></span></button></div>
      {#if !form.sometime}
        <div id="dateFields">
          <div class="row2">
            <label>{T.start} <DatePicker {T} label={T.start} value={form.start} onchange={v => form.start = v} /></label>
            <label data-form-field="time">{T.time} <TimePicker {T} label={T.time} value={form.time} onchange={v => form.time = v} /></label>
          </div>
          <div class="row2">
            <label>{T.end} <DatePicker {T} label={T.end} value={form.end} onchange={v => form.end = v} /></label>
            <label data-form-field="repeat">{T.repeat}
              <select bind:value={form.repeat}>
                <option value="">{T.no}</option>
                <option value="weekly">{T.weekly}</option>
                <option value="monthly">{T.monthly}</option>
                <option value="yearly">{T.yearly}</option>
              </select></label>
          </div>
        </div>
      {:else}
        <label>{T.month} <DatePicker {T} mode="month" label={T.month} value={form.month} onchange={v => form.month = v} /></label>
      {/if}
      <div class="set-col">{T.category} <small class="muted">{T.stageHelp}</small>
        <span class="tag-picker" role="radiogroup" aria-label={T.category}>
          {#each $appState.categories as c}
            <button type="button" class="tag-check" class:on={form.category === c.name}
              role="radio" aria-checked={form.category === c.name}
              style={form.category === c.name ? `--cat:${c.color}` : ''}
              onclick={() => form.category = c.name}><Icon name={c.icon} />{c.name}</button>
          {/each}
        </span>
              </div>
      <div class="row2">
        <div class="set-col" data-form-field="status">{T.status}
          <span class="tag-picker" role="radiogroup" aria-label={T.status}>
            <button type="button" class="status-chip none-chip" class:on={form.status === null}
              role="radio" aria-checked={form.status === null} data-form-status="none"
              onclick={() => form.status = null}>✕ {T.noneLabel}</button>
            {#each Object.entries(STATUS) as [k, v]}
              <button type="button" class="status-chip status-{k}" class:on={form.status === k}
                role="radio" aria-checked={form.status === k} data-form-status={k}
                style="--status:{v.color}" onclick={() => form.status = k}>
                <Icon name={v.ic} />{T.statusLabels[k]}</button>
            {/each}
          </span></div>
        <div class="set-col" data-form-field="priority">{T.priority}
          <span class="tag-picker" role="radiogroup" aria-label={T.priority}>
            <button type="button" class="priority-chip none-chip" class:on={form.priority === null}
              role="radio" aria-checked={form.priority === null} data-form-priority="none"
              onclick={() => form.priority = null}>✕ {T.noneLabel}</button>
            {#each Object.entries(PRIORITY) as [k, v]}
              <button type="button" class="priority-chip priority-{k}" class:on={form.priority === k}
                role="radio" aria-checked={form.priority === k} data-form-priority={k}
                style="--prio:{v.color}" onclick={() => form.priority = k}>
                <Icon name={v.ic} />{T.priorityLabels[k]}</button>
            {/each}
          </span></div>
      </div>
      <div class="set-col" data-form-field="people">{T.people}
        <SelectChips label={T.people} icon="users" placeholder={T.selectPh}
          emptyHint={T.createInSettings} options={savedPeople($appState)}
          metaFor={n => personMeta($appState, n)}
          values={form.peopleList} onchange={v => form.peopleList = v}
          removeLabel={T.removeChip} /></div>
      <div class="set-col" data-form-field="location">{T.location}
        <SelectChips label={T.location} icon="pin" placeholder={T.selectPh}
          emptyHint={T.createInSettings} options={savedLocations($appState)}
          metaFor={n => locationMeta($appState, n)}
          values={form.locationList} onchange={v => form.locationList = v}
          removeLabel={T.removeChip} /></div>
      <div class="set-col" data-form-field="delivery">{T.delivery}
        <SelectChips label={T.delivery} icon="pin" single placeholder={T.selectPh}
          emptyHint={T.createInSettings} options={savedDeliveryPlaces($appState)}
          metaFor={n => deliveryMeta($appState, n)}
          values={form.deliveryList} onchange={v => form.deliveryList = v}
          removeLabel={T.removeChip} /></div>
      <label data-form-field="description">{T.description} <textarea bind:value={form.description} rows="3" placeholder={T.descriptionPh}></textarea></label>
      <div class="form-actions">
        {#if modal.ev}<button type="button" class="danger" onclick={() => deleteEvent(modal.ev.id)}>{T.delete}</button>{/if}
        <span class="spacer"></span>
        <button type="button" onclick={close}>{T.cancel}</button>
        <button type="submit" class="primary">{T.save}</button>
      </div>
    </form>
  </div>
{/if}

{#if modal?.type === 'detail' && modal.ev}
  {@const ev = $appState.events.find(e => e.id === modal.ev.id) || modal.ev}
  {@const c = catOf($appState, ev.category)}
  {@const cd = ev.sometime ? { text: T.sometimeShort, cls: '' } : countdown(ev, new Date(), $appState.settings.lang, $appState)}
  <div class="overlay" role="dialog" aria-modal="true" tabindex="-1" onpointerdown={e => e.target === e.currentTarget && close()}>
    <div class="sheet detail">
      <div class="detail-head">
        <span class="detail-icon" style="--cat:{styleOf($appState, ev).color}"><Icon name={styleOf($appState, ev).icon} /></span>
        <div>
          <h2>{ev.title}</h2>
          <div class="detail-meta">
            <span class="chip mini" style="--cat:{c.color}"><Icon name={c.icon} />{ev.category}</span>
            <button type="button" class="status-chip status-{ev.status || 'none'} on" data-detail-status-cycle
              style="--status:{STATUS[ev.status]?.color || 'var(--border)'}"
              title="{T.status}: {ev.status ? T.statusLabels[ev.status] : T.noneLabel}"
              aria-label="{T.status}: {ev.status ? T.statusLabels[ev.status] : T.noneLabel}"
              onclick={() => appState.update(s => cycleStatus(s, ev.id))}>{#if ev.status}<Icon name={STATUS[ev.status].ic} />{T.statusLabels[ev.status]}{:else}✕ {T.noneLabel}{/if}</button>
            <button type="button" class="priority-chip priority-{ev.priority || 'none'} on" data-detail-priority-cycle
              style="--prio:{PRIORITY[ev.priority]?.color || 'var(--border)'}"
              title="{T.priority}: {ev.priority ? T.priorityLabels[ev.priority] : T.noneLabel}"
              aria-label="{T.priority}: {ev.priority ? T.priorityLabels[ev.priority] : T.noneLabel}"
              onclick={() => appState.update(s => cyclePriority(s, ev.id))}>{#if ev.priority}<Icon name="flag" />{T.priorityLabels[ev.priority]}{:else}✕ {T.noneLabel}{/if}</button>
            {#if ev.repeat}· {ev.repeat === 'weekly' ? T.repeatsWeekly : ev.repeat === 'yearly' ? T.repeatsYearly : T.repeatsMonthly}{/if}
          </div>
        </div>
        <span class="spacer"></span>
        <span class="count {cd.cls}">{cd.text}</span>
      </div>
      <div class="detail-rows">
        <div class="detail-row"><Icon name="calendar" /><span class="detail-label">{T.when}</span>
          <span>{#if ev.sometime}{T.sometimeShort} · {T.monthsFull[Number(ev.sometime.slice(5)) - 1]} {ev.sometime.slice(0, 4)}
                {:else if ev.end !== ev.start}{fmtDate(ev.start)} → {fmtDate(ev.end)}
                {:else}{fmtDate(ev.start)}{/if}</span></div>
        {#if ev.time}<div class="detail-row" data-detail-field="time"><Icon name="clock" /><span class="detail-label">{T.time}</span><span>{ev.time}</span></div>{/if}
        {#if ev.people}<div class="detail-row" data-detail-field="people"><Icon name="users" /><span class="detail-label">{T.people}</span>
          <span class="chip-row">{#each eventPeople(ev) as person}
            {@const pm = personMeta($appState, person)}
            <span class="person-chip" style="--cat:{pm.color}" title={person}><Icon name={pm.icon} /><span class="chip-text">{person}</span></span>
          {/each}</span></div>{/if}
        {#if eventLocations(ev).length}<div class="detail-row" data-detail-field="location"><Icon name="pin" /><span class="detail-label">{T.location}</span>
          <span class="chip-row">{#each eventLocations(ev) as loc}
            {@const lm = locationMeta($appState, loc)}
            <a class="person-chip location-chip maps-chip" style="--cat:{lm.color}" title={loc}
               href={mapsUrl(loc)} target="_blank" rel="noopener noreferrer"
               aria-label="{T.takeMeThere}: {loc}"><Icon name={lm.icon} /><span class="chip-text">{loc}</span><Icon name="pin" /></a>
          {/each}</span></div>{/if}
        {#if ev.delivery}
          {@const dm = deliveryMeta($appState, ev.delivery)}
          <div class="detail-row" data-detail-field="delivery"><Icon name="pin" /><span class="detail-label">{T.delivery}</span>
            <a class="person-chip location-chip maps-chip delivery-chip" style="--cat:{dm.color}" title={ev.delivery}
               href={mapsUrl(ev.delivery)} target="_blank" rel="noopener noreferrer"
               aria-label="{T.takeMeThere}: {ev.delivery}"><Icon name={dm.icon} /><span class="chip-text">{ev.delivery}</span><Icon name="pin" /></a></div>
        {/if}
        {#if ev.description}
          <div class="detail-row detail-desc-row" data-detail-field="description"><Icon name="note" /><span class="detail-label">{T.description}</span>
            <p class="detail-desc">{ev.description}</p></div>
        {/if}
      </div>
      <div class="form-actions">
        <button class="danger" onclick={() => deleteEvent(ev.id)}>{T.delete}</button>
        <button onclick={() => { appState.update(s => duplicateEvent(s, ev.id)); close(); }}><Icon name="copy" /> {T.duplicate}</button>
        <span class="spacer"></span>
        <button onclick={close}>{T.close}</button>
        <button class="primary" onclick={() => openForm(ev)}>{T.edit}</button>
      </div>
    </div>
  </div>
{/if}

{#if modal?.type === 'settings'}
  <div class="overlay" role="dialog" aria-modal="true" tabindex="-1" onpointerdown={e => e.target === e.currentTarget && close()}>
    <div class="sheet">
      <h2>{T.settings}</h2>
      <h3 class="set-head">{T.general}</h3>
      <label class="set-col">{T.spacing}
        <select data-setting="spacing" value={$appState.settings.spacing || 'normal'}
                onchange={e => setSetting('spacing', e.target.value)}>
          <option value="compact">{T.spacingCompact}</option>
          <option value="normal">{T.spacingNormal}</option>
          <option value="roomy">{T.spacingRoomy}</option>
        </select></label>
      <label class="set-col">{T.contrast}
        <select data-setting="contrast" value={$appState.settings.contrast || 'normal'}
                onchange={e => setSetting('contrast', e.target.value)}>
          <option value="normal">{T.contrastNormal}</option>
          <option value="high">{T.contrastHigh}</option>
        </select></label>
      <div class="set-col">{T.accent}
        <span class="accent-row">
          {#each ACCENT_COLORS as [name, hex]}
            <button type="button" class="swatch" class:on={$appState.settings.accent === name}
              style="background:{hex}" title={name} aria-label={name}
              onclick={() => setSetting('accent', name)}></button>
          {/each}
          <ColorPicker label={T.customColor} colors={ACCENT_COLORS.map(([,h]) => h)}
            value={accentHex($appState.settings.accent)}
            onchange={v => setSetting('accent', v)} />
        </span></div>
      <label class="set-col">{T.clockFormat}
        <select data-setting="clockFormat" value={$appState.settings.clockFormat || '24'}
                onchange={e => setSetting('clockFormat', e.target.value)}>
          <option value="24">{T.clock24}</option>
          <option value="12">{T.clock12}</option>
        </select></label>
      <h3 class="set-head">{T.pomodoro}</h3>
      <div class="row2">
        <label class="set-col">{T.focusTime}
          <input type="number" min="1" max="180" data-setting="pomodoro-focus"
            value={$appState.settings.pomodoro?.focus ?? 25}
            onchange={e => setSetting('pomodoro', { ...$appState.settings.pomodoro,
              focus: Math.min(180, Math.max(1, Math.round(+e.target.value) || 25)) })}></label>
        <label class="set-col">{T.breakTime}
          <input type="number" min="1" max="60" data-setting="pomodoro-break"
            value={$appState.settings.pomodoro?.break ?? 5}
            onchange={e => setSetting('pomodoro', { ...$appState.settings.pomodoro,
              break: Math.min(60, Math.max(1, Math.round(+e.target.value) || 5)) })}></label>
      </div>
      <div class="row2">
        <label class="set-col">{T.longBreakTime}
          <input type="number" min="1" max="120" data-setting="pomodoro-longBreak"
            value={$appState.settings.pomodoro?.longBreak ?? 15}
            onchange={e => setSetting('pomodoro', { ...$appState.settings.pomodoro,
              longBreak: Math.min(120, Math.max(1, Math.round(+e.target.value) || 15)) })}></label>
        <label class="set-col">{T.pomodoroCycles}
          <input type="number" min="1" max="12" data-setting="pomodoro-cycles"
            value={$appState.settings.pomodoro?.cycles ?? 4}
            onchange={e => setSetting('pomodoro', { ...$appState.settings.pomodoro,
              cycles: Math.min(12, Math.max(1, Math.round(+e.target.value) || 4)) })}></label>
      </div>
      <div class="set-row"><span>{T.pomodoroSound}</span>
        <button type="button" class="switch" class:on={$appState.settings.pomodoro?.sound}
          role="switch" aria-checked={$appState.settings.pomodoro?.sound} data-setting="pomodoro-sound"
          aria-label={T.pomodoroSound}
          onclick={() => setSetting('pomodoro', { ...$appState.settings.pomodoro,
            sound: !$appState.settings.pomodoro?.sound })}><span class="knob"></span></button></div>
      {#each [['showWeekends', T.showWeekends],
               ['weekendShade', T.weekendShade], ['dyslexic', T.dyslexic]] as [key, label]}
        <div class="set-row"><span>{label}</span>
          <button type="button" class="switch" class:on={$appState.settings[key]}
            role="switch" aria-checked={$appState.settings[key]} data-setting={key}
            aria-label={label}
            onclick={() => setSetting(key, !$appState.settings[key])}><span class="knob"></span></button></div>
      {/each}
      <label class="set-col">{T.layout}
        <select data-setting="layout" value={$appState.settings.layout}
                onchange={e => setSetting('layout', e.target.value)}>
          <option value="linear">{T.layoutLinear}</option>
          <option value="stacked">{T.layoutStacked}</option>
        </select></label>
      <label class="set-col">{T.cellSize}
        <select data-setting="density" value={$appState.settings.density}
                onchange={e => setSetting('density', e.target.value)}>
          <option value="compact">{T.compact}</option>
          <option value="normal">{T.normal}</option>
          <option value="ample">{T.ample}</option>
        </select></label>
      <h3 class="set-head">{T.stages}</h3>
      <div class="saved-list">
        {#each $appState.categories as c, i (c.name)}
          <div class="stage-settings-item">
            <span class="saved-row" style="--cat:{c.color}">
              <span class="person-chip" style="--cat:{c.color}" title={c.name}><Icon name={c.icon} /><span class="chip-text">{c.name}</span></span>
              <button type="button" class="edit-btn" data-edit-stage={c.name}
                aria-expanded={editingItem?.kind === 'stage' && editingItem?.key === c.name}
                onclick={() => openEdit('stage', c.name, c.name, c.icon, c.color, c.kind)}>{T.edit}</button>
              <button type="button" class="saved-delete stage-delete-btn" data-delete-stage={c.name}
                title={T.deleteCategory} aria-label="{T.deleteCategory}: {c.name}"
                disabled={$appState.categories.length <= 1}
                onclick={() => pendingStageDelete = c.name}>✕</button>
            </span>
            {@render editPanel('stage', c.name)}
          </div>
        {/each}
      </div>
      {@render stageDeleteConfirm()}
      {@render stageCreate()}
      {@render librarySection('people', T.savedPeople, savedPeople($appState),
        n => personMeta($appState, n), T.newPersonName,
        'data-edit-person', 'data-delete-saved-person')}
      {@render librarySection('locations', T.savedLocations, savedLocations($appState),
        n => locationMeta($appState, n), T.newLocationName,
        'data-edit-location', 'data-delete-saved-location')}
      {@render librarySection('delivery', T.savedDelivery, savedDeliveryPlaces($appState),
        n => deliveryMeta($appState, n), T.newDeliveryName,
        'data-edit-delivery', 'data-delete-saved-delivery')}
      {#if lastDeletedSaved}
        <div class="saved-undo settings-undo" role="status">
          <span>{T.deletedSaved(lastDeletedSaved.value)}</span>
          <button type="button" data-undo-saved-settings
            onclick={() => { const d = lastDeletedSaved; lastDeletedSaved = null;
              appState.update(st => restoreSavedValue(st, d.kind, d.value)); }}>{T.undo}</button>
        </div>
      {/if}
      <h3 class="set-head">{T.defaults}</h3>
      <div class="row2">
        <div class="set-col">{T.defaultStatus}
          <span class="tag-picker" role="radiogroup" aria-label={T.defaultStatus}>
            <button type="button" class="status-chip none-chip"
              class:on={$appState.settings.defaultStatus === null}
              role="radio" aria-checked={$appState.settings.defaultStatus === null}
              data-default-status="none"
              onclick={() => setSetting('defaultStatus', null)}>✕ {T.noneLabel}</button>
            {#each Object.entries(STATUS) as [k, v]}
              <button type="button" class="status-chip status-{k}"
                class:on={$appState.settings.defaultStatus === k}
                role="radio" aria-checked={$appState.settings.defaultStatus === k}
                data-default-status={k} style="--status:{v.color}"
                onclick={() => setSetting('defaultStatus', k)}>
                <Icon name={v.ic} />{T.statusLabels[k]}</button>
            {/each}
          </span></div>
        <div class="set-col">{T.defaultPriority}
          <span class="tag-picker" role="radiogroup" aria-label={T.defaultPriority}>
            <button type="button" class="priority-chip none-chip"
              class:on={$appState.settings.defaultPriority === null}
              role="radio" aria-checked={$appState.settings.defaultPriority === null}
              data-default-priority="none"
              onclick={() => setSetting('defaultPriority', null)}>✕ {T.noneLabel}</button>
            {#each Object.entries(PRIORITY) as [k, v]}
              <button type="button" class="priority-chip priority-{k}"
                class:on={$appState.settings.defaultPriority === k}
                role="radio" aria-checked={$appState.settings.defaultPriority === k}
                data-default-priority={k} style="--prio:{v.color}"
                onclick={() => setSetting('defaultPriority', k)}>
                <Icon name={v.ic} />{T.priorityLabels[k]}</button>
            {/each}
          </span></div>
      </div>
      <h3 class="set-head">{T.display}</h3>
      {#each [['name', T.showName], ['daysLeft', T.showDaysLeft], ['icon', T.showIcon],
               ['time', T.showTime], ['people', T.showPeople]] as [key, label]}
        <div class="set-row"><span>{label}</span>
          <button type="button" class="switch" class:on={$appState.settings.display[key]}
            role="switch" aria-checked={$appState.settings.display[key]} data-display={key}
            aria-label={label}
            onclick={() => setDisplay(key, !$appState.settings.display[key])}><span class="knob"></span></button></div>
      {/each}
      <div class="set-col">{T.markerShape}
        <PreviewSelect label={T.markerShape} options={shapeOptions(accentHex($appState.settings.accent))}
          value={$appState.settings.display.shape} onchange={v => setDisplay('shape', v)} /></div>
      <div class="set-col">{T.lineStyle}
        <PreviewSelect label={T.lineStyle} options={lineOptions(accentHex($appState.settings.accent))}
          value={$appState.settings.display.lineStyle} onchange={v => setDisplay('lineStyle', v)} /></div>
      <label class="set-col">{T.labelPos}
        <select data-setting="display-labelpos" value={$appState.settings.display.labelPos}
                onchange={e => setDisplay('labelPos', e.target.value)}>
          <option value="above">{T.labelAbove}</option>
          <option value="below">{T.labelBelow}</option>
        </select></label>
      <h3 class="set-head">{T.agentToken}</h3>
      {#if $auth.available && $auth.email}
        <p class="muted">{T.agentTokenHint}</p>
        {#if shownToken}
          <p class="muted"><strong>{T.agentTokenOnce}</strong></p>
          <div class="token-row">
            <input readonly value={shownToken} data-agent-token
              aria-label={T.agentToken} onclick={e => e.target.select()}>
            <button type="button" data-copy-token onclick={copyToken}>
              {tokenCopied ? T.agentTokenCopied : T.agentTokenCopy}</button>
          </div>
        {:else if tokenInfo}
          <p class="muted">{tokenInfo.exists ? T.agentTokenExists : T.agentTokenNone}</p>
        {/if}
        {#if tokenError}<p class="auth-error" role="alert">{tokenError}</p>{/if}
        <div class="form-actions">
          <button type="button" class="primary" data-generate-token
            disabled={tokenBusy} onclick={makeToken}>
            {tokenInfo?.exists ? T.agentTokenRegenerate : T.agentTokenGenerate}</button>
          {#if tokenInfo?.exists}
            <button type="button" class="danger" data-revoke-token
              disabled={tokenBusy} onclick={killToken}>{T.agentTokenRevoke}</button>
          {/if}
        </div>
      {:else}
        <p class="muted">{T.agentTokenLogin}</p>
      {/if}
      <div class="form-actions"><span class="spacer"></span>
        <button class="primary" onclick={close}>{T.doneBtn}</button></div>
    </div>
  </div>
{/if}

{#if modal?.type === 'stages'}
  <div class="overlay" role="dialog" aria-modal="true" tabindex="-1" onpointerdown={e => e.target === e.currentTarget && close()}>
    <div class="sheet">
      <h2>{T.stages}</h2>
      <p class="muted">{T.stageHelp}</p>
      {#each $appState.categories as c, i (c.name)}
        <div class="cat-row">
          <input value={c.name} aria-label={T.name} onchange={e => { renameCategory(i, e.target.value); e.target.value = $appState.categories[i].name; }}>
          <IconPicker label={T.iconLibrary} value={c.icon} onchange={v => patchStage(i, { icon: v })} />
          <select value={c.kind} aria-label={T.type} onchange={e => patchStage(i, { kind: e.target.value })}>
            <option value="task">{T.kindTask}</option>
            <option value="social">{T.kindSocial}</option>
            <option value="other">{T.kindOther}</option>
            <option value="sneaky">{T.kindSneaky}</option>
          </select>
          <button class="del danger" title={T.deleteCategory} aria-label={T.deleteCategory}
            disabled={$appState.categories.length <= 1}
            onclick={() => pendingStageDelete = c.name}>✕</button>
        </div>
        <div class="style-row">
          <ColorPicker label={T.customColor} value={c.color} onchange={v => patchStage(i, { color: v })} />
        </div>
      {/each}
      {@render stageCreate()}
      {@render stageDeleteConfirm()}
<div class="form-actions"><span class="spacer"></span>
        <button class="primary" onclick={close}>{T.doneBtn}</button></div>
    </div>
  </div>
{/if}

{#if modal?.type === 'auth'}
  <div class="overlay auth-overlay" role="dialog" aria-modal="true" tabindex="-1"
       style={vvBox ? `height:${vvBox.h}px;top:${vvBox.top}px;bottom:auto` : ''}
       onpointerdown={e => e.target === e.currentTarget && close()}>
    <form class="sheet auth-sheet" onsubmit={submitAuth}>
      <h2>{authForm.signup ? T.signup : T.login}</h2>
      <p class="muted">{T.syncHint}</p>
      <label class="set-col">{T.email}
        <input type="email" required autocomplete="email" inputmode="email"
          onfocus={authFocus} bind:value={authForm.email}></label>
      <label class="set-col">{T.password}
        <input type="password" required minlength="8"
          autocomplete={authForm.signup ? 'new-password' : 'current-password'}
          onfocus={authFocus} bind:value={authForm.password}></label>
      {#if authForm.signup}<p class="muted">{T.passwordHint}</p>{/if}
      {#if authForm.error}<p class="auth-error">{authForm.error}</p>{/if}
      <button type="submit" class="primary" disabled={authForm.busy}>
        {authForm.signup ? T.signup : T.login}</button>
      <button type="button" class="link-btn"
        onclick={() => { authForm.signup = !authForm.signup; authForm.error = ''; }}>
        {authForm.signup ? T.haveAccount : T.noAccount}
        {authForm.signup ? T.login : T.signup}</button>
    </form>
  </div>
{/if}

{#if modal?.type === 'print'}
  <div class="overlay" role="dialog" aria-modal="true" tabindex="-1" onpointerdown={e => e.target === e.currentTarget && close()}>
    <div class="sheet auth-sheet">
      <h2>{T.print}</h2>
      <label class="set-col">{T.printYear}
        <select data-setting="print-year" bind:value={chosenYear}>
          {#each YEARS as y}<option value={y}>{y}</option>{/each}
        </select></label>
      <div class="form-actions">
        <button onclick={close}>{T.cancel}</button>
        <span class="spacer"></span>
        <button class="primary" onclick={() => onPrint(chosenYear)}>{T.print}</button>
      </div>
    </div>
  </div>
{/if}
