<script>
  import Icon from './Icon.svelte';
  import { appState, pad } from '../lib/store.js';
  import { strings } from '../lib/i18n.js';
  const T = $derived(strings($appState.settings.lang));
  const cfg = $derived({ focus: 25, break: 5, longBreak: 15, cycles: 4, sound: true,
                         ...($appState.settings.pomodoro || {}) });
  let open = $state(false);
  let phase = $state('focus');           // 'focus' | 'break' | 'longBreak'
  let completed = $state(0);             // finished focus sessions
  let running = $state(false);
  let paused = $state(false);
  let remain = $state(null);             // seconds left when paused/idle
  let endsAt = 0;
  let nowMs = $state(Date.now());
  const total = $derived((phase === 'focus' ? cfg.focus
    : phase === 'longBreak' ? cfg.longBreak : cfg.break) * 60);
  const left = $derived(running
    ? Math.max(0, Math.ceil((endsAt - nowMs) / 1000))
    : Math.min(remain ?? total, total));
  const label = $derived(`${pad(Math.floor(left / 60))}:${pad(left % 60)}`);
  const pct = $derived(total ? Math.round((1 - left / total) * 100) : 0);
  const cycleNow = $derived(Math.min(cfg.cycles, completed % cfg.cycles + 1));

  /* Fully editable from the panel itself; persisted in settings. */
  function setCfg(patch) {
    appState.update(s => ({ ...s, settings: { ...s.settings,
      pomodoro: { ...cfg, ...patch } } }));
    if (!running) remain = null; // idle/paused timer follows new lengths
  }
  const num = (v, min, max, fallback) =>
    Math.min(max, Math.max(min, Math.round(+v) || fallback));

  function beep() {
    if (!cfg.sound) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [0, .25, .5].forEach(off => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(.18, ctx.currentTime + off);
        g.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + off + .22);
        o.start(ctx.currentTime + off); o.stop(ctx.currentTime + off + .24);
      });
    } catch {}
    try { if (window.Notification?.permission === 'granted')
      new Notification(T.pomodoro, { body: T.pomodoroDone }); } catch {}
  }
  $effect(() => {
    if (!running) return;
    const t = setInterval(() => {
      nowMs = Date.now();
      if (endsAt - nowMs <= 0) {
        running = false; paused = false; beep();
        if (phase === 'focus') {
          completed += 1;
          phase = completed % cfg.cycles === 0 ? 'longBreak' : 'break';
        } else phase = 'focus';
        remain = null; open = true;
      }
    }, 250);
    return () => clearInterval(t);
  });
  function toggle() {
    if (running) { remain = left; running = false; paused = true; }
    else {
      if (remain === null || remain <= 0 || remain > total) remain = total;
      endsAt = Date.now() + remain * 1000; nowMs = Date.now(); running = true; paused = false;
      try { if (cfg.sound && window.Notification?.permission === 'default')
        Notification.requestPermission(); } catch {}
    }
  }
  function reset() { running = false; paused = false; remain = null; phase = 'focus'; completed = 0; }
  function setPhase(p) { phase = p; running = false; paused = false; remain = null; }
  /* Mobile: header actions are display:none when nav closed, which would
     hide this dialog too. Portal it to <body> so bottom-nav Focus works. */
  function portal(node) {
    if (window.innerWidth > 760) return {};
    node.classList.add('pomodoro-portal');
    document.body.appendChild(node);
    return { destroy() { node.remove(); } };
  }
  $effect(() => { const h = () => open = true;
    window.addEventListener('open-pomodoro', h);
    return () => window.removeEventListener('open-pomodoro', h); });
</script>

<span class="menu-wrap pomodoro-wrap">
  <button class="focus-btn" class:running aria-haspopup="true" aria-expanded={open}
    title={T.pomodoro} onclick={() => open = !open}>
    <Icon name="timer" />{running || remain !== null ? label : T.focus}</button>
  {#if open}
    <div class="menu pomodoro" use:portal role="dialog" aria-modal="true" aria-label={T.pomodoro}>
      <div class="pomo-head"><span><Icon name="timer" />{T.pomodoro}</span>
        <button type="button" class="pomo-close" data-pomo="close"
          aria-label={T.close} onclick={() => open = false}>✕</button></div>
      <div class="pomo-phase" role="group" aria-label={T.pomodoro}>
        <button class:on={phase === 'focus'} aria-pressed={phase === 'focus'}
          onclick={() => setPhase('focus')}><span>{T.pomodoroFocusPhase}</span><small>{cfg.focus}m</small></button>
        <button class:on={phase === 'break'} aria-pressed={phase === 'break'}
          onclick={() => setPhase('break')}><span>{T.pomodoroBreakPhase}</span><small>{cfg.break}m</small></button>
        <button class:on={phase === 'longBreak'} aria-pressed={phase === 'longBreak'}
          onclick={() => setPhase('longBreak')}><span>{T.pomodoroLongPhase}</span><small>{cfg.longBreak}m</small></button>
      </div>
      <div class="pomo-time" aria-live="off">{label}</div>
      <div class="pomo-bar"><span style="width:{pct}%"></span></div>
      <div class="pomo-cycle" aria-label={T.pomodoroCycle(cycleNow, cfg.cycles)}>
        <span>{T.pomodoroCycle(cycleNow, cfg.cycles)}</span>
        <span class="pomo-dots" aria-hidden="true">
          {#each Array(cfg.cycles) as _, i}
            <i class:done={i < completed % cfg.cycles || (completed > 0 && completed % cfg.cycles === 0)}></i>
          {/each}
        </span>
      </div>
      <div class="pomo-actions">
        <button class="primary" data-pomo="toggle" onclick={toggle}>
          {running ? T.pomodoroPause : paused ? T.pomodoroResume : T.pomodoroStart}</button>
        <button data-pomo="reset" onclick={reset}>{T.pomodoroReset}</button>
      </div>
      <div class="pomo-edit">
        <label>{T.focusTime}
          <input type="number" min="1" max="180" data-pomo-edit="focus" value={cfg.focus}
            onchange={e => setCfg({ focus: num(e.target.value, 1, 180, 25) })}></label>
        <label>{T.breakTime}
          <input type="number" min="1" max="60" data-pomo-edit="break" value={cfg.break}
            onchange={e => setCfg({ break: num(e.target.value, 1, 60, 5) })}></label>
        <label>{T.longBreakTime}
          <input type="number" min="1" max="120" data-pomo-edit="longBreak" value={cfg.longBreak}
            onchange={e => setCfg({ longBreak: num(e.target.value, 1, 120, 15) })}></label>
        <label>{T.pomodoroCycles}
          <input type="number" min="1" max="12" data-pomo-edit="cycles" value={cfg.cycles}
            onchange={e => setCfg({ cycles: num(e.target.value, 1, 12, 4) })}></label>
        <div class="set-row"><span>{T.pomodoroSound}</span>
          <button type="button" class="switch" class:on={cfg.sound} role="switch"
            aria-checked={cfg.sound} data-pomo-edit="sound" aria-label={T.pomodoroSound}
            onclick={() => setCfg({ sound: !cfg.sound })}><span class="knob"></span></button></div>
      </div>
    </div>
  {/if}
</span>
