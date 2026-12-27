<script>
  import Icon from './Icon.svelte';
  import { appState, hiddenCats, upcoming, countdown, catOf, STATUS, parse, clearFiltersState,
           activeFilterCount, personMeta, locationMeta, deliveryMeta, eventPeople, eventLocations, PRIORITY, mapsUrl,
           cycleStatus, cyclePriority } from '../lib/store.js';
  import { strings } from '../lib/i18n.js';
  let { onOpen } = $props();
  let now = $state(new Date());
  $effect(() => { const t = setInterval(() => now = new Date(), 60000); return () => clearInterval(t); });
  const T = $derived(strings($appState.settings.lang));
  const filters = $derived($appState.settings.filters || {});
  /* Every stage kind has a board: tasks, meetups, and events
     (other stages, plus sneaky ones while that layer is visible),
     so no stage's events vanish from the sidebar. */
  const boards = $derived([
    { kind: 'task', title: T.upcomingTasks, ic: 'flag', empty: T.emptyTasks },
    { kind: 'social', title: T.upcomingMeetups, ic: 'users', empty: T.emptyMeetups },
    { kind: ($appState.settings.hiddenLayers || []).includes('sneaky')
        ? ['other'] : ['other', 'sneaky'],
      title: T.upcomingEvents, ic: 'calendar', empty: T.emptyEvents },
  ]);
  const clearFilters = () => { hiddenCats.set(new Set());
    appState.update(clearFiltersState); };
</script>

<section id="boards" aria-label={T.boards}>
  {#if !$appState.events.length}
    <div class="board empty-state"><p class="empty">{T.emptyCalendar}</p></div>
  {/if}
  {#if activeFilterCount(filters)}
    <div class="board-filters board-filter-summary">
      <span>{T.filters}: {activeFilterCount(filters)}</span>
      <button type="button" onclick={clearFilters}>{T.clearFilters}</button>
    </div>
  {/if}
  {#each boards as b}
    {@const items = upcoming($appState, b.kind, filters)}
    <div class="board">
      <h3><Icon name={b.ic} />{b.title}</h3>
      {#if items.length}
        <ul>
          {#each items as e (e.id)}
            {@const c = catOf($appState, e.category)}
            {@const cd = countdown(e, now, $appState.settings.lang, $appState)}
            <li class="status-outline" class:done={e.status === 'done'}
                style="--cat:{c.color};--status:{STATUS[e.status]?.color || 'transparent'}"
                title={e.status ? T.statusLabels[e.status] : ''}
                aria-label={[e.title,
                  e.status ? T.statusLabels[e.status] : '',
                  e.priority ? T.priorityLabels[e.priority] : '',
                  eventPeople(e).join(', '),
                  eventLocations(e).join(', '),
                  e.delivery ? `${T.delivery}: ${e.delivery}` : '',
                ].filter(Boolean).join(' · ')}
                tabindex="0" role="button" onclick={() => onOpen(e)} onkeydown={ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); onOpen(e); } }}>
              <span class="board-row board-title-row">
                <span class="dot" style="background:{c.color}"></span>
                <span class="t">{e.title}</span>
                  <button type="button" class="status-chip status-{e.status || 'none'} on" data-board-status-cycle={e.id}
                    style="--status:{STATUS[e.status]?.color || 'var(--border)'}"
                    title="{T.status}: {e.status ? T.statusLabels[e.status] : T.noneLabel}"
                    aria-label="{T.status}: {e.status ? T.statusLabels[e.status] : T.noneLabel}"
                    onclick={ev => { ev.stopPropagation(); appState.update(s => cycleStatus(s, e.id)); }}
                    onkeydown={ev => ev.stopPropagation()}>{#if e.status}<Icon name={STATUS[e.status].ic} />{T.statusLabels[e.status]}{:else}✕{/if}</button>
                  <button type="button" class="priority-chip priority-{e.priority || 'none'} on" data-board-priority-cycle={e.id}
                    style="--prio:{PRIORITY[e.priority]?.color || 'var(--border)'}"
                    title="{T.priority}: {e.priority ? T.priorityLabels[e.priority] : T.noneLabel}"
                    aria-label="{T.priority}: {e.priority ? T.priorityLabels[e.priority] : T.noneLabel}"
                    onclick={ev => { ev.stopPropagation(); appState.update(s => cyclePriority(s, e.id)); }}
                    onkeydown={ev => ev.stopPropagation()}>{#if e.priority}<Icon name="flag" />{T.priorityLabels[e.priority]}{:else}✕{/if}</button>
              </span>
              {#if eventPeople(e).length || eventLocations(e).length || e.delivery}
                <span class="board-row board-meta-row">
                  {#each eventPeople(e) as person}
                    {@const pm = personMeta($appState, person)}
                    <span class="person-chip" style="--cat:{pm.color}" title={person}><Icon name={pm.icon} /><span class="chip-text">{person}</span></span>
                  {/each}
                  {#each eventLocations(e) as loc}
                    {@const lm = locationMeta($appState, loc)}
                    <a class="person-chip location-chip maps-chip" style="--cat:{lm.color}" title={loc}
                       href={mapsUrl(loc)} target="_blank" rel="noopener noreferrer"
                       aria-label="{T.takeMeThere}: {loc}"
                       onclick={ev => ev.stopPropagation()}><Icon name={lm.icon} /><span class="chip-text">{loc}</span><Icon name="pin" /></a>
                  {/each}
                  {#if e.delivery}
                    {@const dm = deliveryMeta($appState, e.delivery)}
                    <a class="person-chip location-chip maps-chip delivery-chip" style="--cat:{dm.color}" title="{T.delivery}: {e.delivery}"
                       href={mapsUrl(e.delivery)} target="_blank" rel="noopener noreferrer"
                       aria-label="{T.delivery}: {e.delivery}"
                       onclick={ev => ev.stopPropagation()}><Icon name={dm.icon} /><span class="chip-text">{e.delivery}</span><Icon name="pin" /></a>
                  {/if}
                </span>
              {/if}
              {#if e.description}
                <span class="board-desc" title={e.description}>{e.description}</span>
              {/if}
              <span class="board-row board-when-row">
                <span class="when">{parse(e.start).getDate()} {T.months[parse(e.start).getMonth()]} {parse(e.start).getFullYear()}{e.time ? ' · ' + e.time : ''}{e.repeat ? ' · ' + (e.repeat === 'weekly' ? T.repeatsWeekly : T.repeatsMonthly) : ''}</span>
                <span class="count {cd.cls}">{cd.text}</span>
              </span>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="empty">{activeFilterCount(filters) ? T.emptyFiltered : b.empty}</p>
      {/if}
    </div>
  {/each}
</section>
