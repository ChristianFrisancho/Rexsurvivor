import {
  RHYTHM_KEY_LABELS,
  type CrashSeverity,
  type MeteorImpact,
  type RhythmFrame,
} from '../domain/meteorRhythm';
import { songLengthLabel, type GuidedSong } from '../domain/musicSongs';
import './rhythmStage.css';

const STRIKE_PERCENT = 85;
const INSTRUMENT_LABEL = {
  PIANO: 'Piano',
  GUITAR: 'Guitarra',
  MARIMBA: 'Marimba',
  SYNTH: 'Piano eléctrico',
} as const;
const DEBRIS = [
  [-34, -34],
  [8, -38],
  [38, -16],
  [30, 26],
  [-22, 32],
  [-40, 2],
  [-28, 16],
  [22, -28],
] as const;

const FEEDBACK_TEXT: Record<RhythmFrame['feedback'], string> = {
  ready: 'Toca cuando la nota llegue a la línea.',
  hit: '¡A tiempo!',
  hold: 'Mantén la tecla hasta el final de la barra.',
  partial: 'Nota corta · −0,1 de escudo',
  miss: 'Fuera de tiempo',
  crash: 'Impacto · −1 de escudo',
  shieldBreak: 'Sin escudo. Evita otro impacto.',
  cheer: '¡La grada ruge!',
  finish: '¡Concierto completado!',
  defeat: 'Fin del concierto',
};

function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

function formatShieldValue(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function computeRhythmRank(hits: number, total: number, defeated: boolean): string {
  if (defeated) return 'D';
  const ratio = total > 0 ? hits / total : 1;
  if (ratio >= 0.92) return 'S';
  if (ratio >= 0.8) return 'A';
  if (ratio >= 0.65) return 'B';
  return 'C';
}

export class RhythmStage {
  private readonly root: HTMLElement;
  private readonly shell: HTMLElement;
  private readonly previousFocus: HTMLElement | null;
  private readonly livePhase: HTMLElement;
  private readonly headerLabel: HTMLElement;
  private readonly title: HTMLElement;
  private readonly pickerEl: HTMLElement;
  private readonly setlistEl: HTMLElement;
  private readonly statsEl: HTMLElement;
  private readonly footerEl: HTMLElement;
  private readonly hintEl: HTMLElement;
  private readonly pickerCards = new Map<string, HTMLButtonElement>();
  private readonly pickerBtn: HTMLButtonElement;
  private readonly restartBtn: HTMLButtonElement;
  private readonly songSelect: HTMLSelectElement;
  private readonly songMeta: HTMLElement;
  private readonly score: HTMLElement;
  private readonly streak: HTMLElement;
  private readonly hits: HTMLElement;
  private readonly healthCountEl: HTMLElement;
  private readonly healthRowEl: HTMLElement;
  private readonly healthPips: HTMLElement[] = [];
  private readonly healthPipFills: HTMLElement[] = [];
  private readonly countdown: HTMLElement;
  private readonly phaseBanner: HTMLElement;
  private readonly musicCutBanner: HTMLElement;
  private readonly feedback: HTMLElement;
  private readonly board: HTMLElement;
  private readonly result: HTMLElement;
  private readonly resultBadge: HTMLElement;
  private readonly resultHeading: HTMLElement;
  private readonly resultScore: HTMLElement;
  private readonly resultHits: HTMLElement;
  private readonly resultBest: HTMLElement;
  private readonly resultHealth: HTMLElement;
  private readonly toolbar: HTMLElement;
  private readonly lanes: HTMLElement[];
  private readonly laneButtons: HTMLButtonElement[];
  private readonly effects: HTMLElement;
  private readonly tiles = new Map<number, HTMLElement>();
  private readonly events = new AbortController();
  private readonly activePointers = new Map<number, number>();
  private readonly songs: readonly GuidedSong[];
  private laneLabels: readonly string[];
  private selectedSong: GuidedSong;
  private lastFeedbackId: number | null = null;
  private lastFeedback: RhythmFrame['feedback'] | null = null;
  private lastCrowdCueId = 0;
  private lastCrashEventId = 0;
  private lastPhaseIndex = 0;
  private finished = false;
  private crashTimerId: number | null = null;
  private phaseBannerTimerId: number | null = null;
  private readonly laneFireTimers = new Map<number, number>();

  constructor(
    host: HTMLElement,
    onLaneDown: (lane: number) => void,
    onLaneUp: (lane: number) => void,
    onRestart: () => void,
    onExit: () => void,
    songs: readonly GuidedSong[],
    onSelectSong: (song: GuidedSong) => void,
    onOpenPicker: () => void,
    onOpenControls?: () => void,
    onGoMenu?: () => void,
    laneLabels: readonly string[] = RHYTHM_KEY_LABELS,
  ) {
    this.songs = songs;
    this.laneLabels = laneLabels.length === 5 ? laneLabels : RHYTHM_KEY_LABELS;
    this.selectedSong =
      songs.find((s) => s.id === 'ost_taqueria_frenetica') ?? songs[0];

    const document = host.ownerDocument;
    this.previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    this.root = document.createElement('section');
    this.root.className = 'rex-rhythm';
    this.root.tabIndex = -1;
    this.root.setAttribute('aria-label', 'Mundo Musical · Concierto de meteoritos');
    this.root.innerHTML = `
      <aside class="rex-rhythm-live" aria-hidden="true">
        <span data-stage="livePhase">Mundo Musical · En vivo</span>
        <strong>Concierto de meteoritos</strong>
      </aside>
      <div class="rex-rhythm-shell" data-stage="shell">
        <header class="rex-rhythm-header">
          <div class="rex-rhythm-heading">
            <p class="rex-rhythm-label" data-stage="headerLabel">Mundo Musical</p>
            <h2 data-stage="title">Concierto</h2>
          </div>
          <div class="rex-rhythm-actions" data-stage="toolbar">
            <button type="button" data-action="picker">Elegir</button>
            <button type="button" data-action="controls" title="Personalizar teclas">Teclas</button>
            <button type="button" data-action="restart">Reiniciar</button>
            <button type="button" data-action="exit" title="Volver al Mundo Musical">Piano</button>
            <button type="button" data-action="menu" title="Ir al Menú Principal">Menú</button>
          </div>
        </header>
        <section class="rex-rhythm-picker" data-stage="picker" aria-label="Elegir canción" hidden>
          <p class="rex-picker-intro">Sigue el ritmo para proteger el escenario. Mantén pulsadas las notas largas.</p>
          <div class="rex-picker-list" data-stage="pickerList"></div>
          <div class="rex-picker-cta">
            <button type="button" class="rex-picker-start" data-action="start-selected">Empezar concierto</button>
          </div>
        </section>
        <div class="rex-rhythm-setlist" data-stage="setlist">
          <label>Repertorio <select data-stage="song"></select></label>
          <span data-stage="songMeta"></span>
        </div>
        <div class="rex-rhythm-health" data-stage="healthRow" aria-label="Vida del escenario">
          <span class="rex-rhythm-health-label">Escudo <strong data-stage="healthCount">9 / 9</strong></span>
          <div class="rex-rhythm-pips" data-stage="pips" aria-hidden="true"></div>
        </div>
        <div class="rex-rhythm-stats" data-stage="stats">
          <div><span>Puntos</span><strong data-stage="score">0</strong></div>
          <div><span>Racha</span><strong data-stage="streak">0</strong></div>
          <div><span>Aciertos</span><strong data-stage="hits">0 / 0</strong></div>
        </div>
        <div class="rex-rhythm-board" data-stage="board">
          <div class="rex-rhythm-rail" data-stage="rail" aria-hidden="true"></div>
          <div class="rex-rhythm-effects" data-stage="effects" aria-hidden="true"></div>
          <div class="rex-rhythm-phase-banner" data-stage="phaseBanner" role="status" hidden></div>
          <div class="rex-rhythm-countdown" data-stage="countdown" role="status" hidden></div>
          <div class="rex-rhythm-pads" data-stage="pads" role="group" aria-label="Teclas de Concierto"></div>
        </div>
        <div class="rex-rhythm-result" data-stage="result" tabindex="-1" aria-label="Resultados" hidden>
          <p class="rex-rhythm-label" data-stage="resultBadge">RANGO S</p>
          <h3 data-stage="resultHeading">¡Concierto completado!</h3>
          <strong class="rex-rhythm-result-score" data-stage="resultScore">0</strong>
          <span>Puntos</span>
          <p data-stage="resultHits"></p>
          <p data-stage="resultBest"></p>
          <p data-stage="resultHealth"></p>
          <div class="rex-rhythm-actions">
            <button type="button" data-action="restart">Volver a tocar</button>
            <button type="button" data-action="picker">Elegir otra canción</button>
            <button type="button" data-action="controls">Teclas</button>
            <button type="button" data-action="exit">Volver al piano</button>
            <button type="button" data-action="menu">Menú</button>
          </div>
        </div>
        <footer class="rex-rhythm-footer" data-stage="footer">
          <div class="rex-rhythm-announcer">
            <p class="rex-rhythm-feedback" data-stage="feedback" role="status" aria-live="polite">Toca cuando la nota llegue a la línea.</p>
            <p class="rex-rhythm-hint rex-rhythm-music-cut" data-stage="musicCut" role="status" hidden>Recupera el ritmo con la próxima nota</p>
            <p class="rex-rhythm-hint" data-stage="hint"></p>
          </div>
        </footer>
      </div>`;

    const part = (name: string) =>
      this.root.querySelector<HTMLElement>(`[data-stage="${name}"]`)!;
    this.shell = part('shell');
    this.livePhase = part('livePhase');
    this.headerLabel = part('headerLabel');
    this.title = part('title');
    this.pickerEl = part('picker');
    const pickerList = part('pickerList');
    this.setlistEl = part('setlist');
    this.statsEl = part('stats');
    this.footerEl = part('footer');
    this.hintEl = part('hint');
    this.toolbar = part('toolbar');
    this.pickerBtn = this.toolbar.querySelector<HTMLButtonElement>('[data-action="picker"]')!;
    this.restartBtn = this.toolbar.querySelector<HTMLButtonElement>('[data-action="restart"]')!;
    this.songSelect = this.root.querySelector<HTMLSelectElement>('[data-stage="song"]')!;
    this.songMeta = part('songMeta');
    setText(
      this.hintEl,
      `${this.laneLabels.join(' · ')} · Mantén las notas largas hasta el final.`,
    );

    const { signal } = this.events;
    const setlist = new Map(songs.map((song) => [song.id, song]));
    for (const song of songs) {
      const option = document.createElement('option');
      option.value = song.id;
      option.textContent = song.title;
      this.songSelect.append(option);

      const isFeatured = song.id === 'ost_taqueria_frenetica';
      const card = document.createElement('button');
      card.type = 'button';
      card.className = isFeatured ? 'rex-picker-card is-featured' : 'rex-picker-card';
      card.dataset.songId = song.id;
      const metaBadge = `${song.difficultyLabel ?? 'Pista'} · ${songLengthLabel(song)}`;
      const desc = isFeatured
        ? `${song.audioSegments?.slice(0, 2).map(part => part.label).join(' y ')} · ${song.notes.length} notas`
        : `${song.audioSegments ? 'Banda sonora' : INSTRUMENT_LABEL[song.instrument]} · ${song.bpm} BPM · ${song.notes.length} notas`;
      card.innerHTML = `
        <div class="rex-picker-card-top">
          <strong>${song.title}</strong>
          <span class="rex-picker-badge">${metaBadge}</span>
        </div>
        <span class="rex-picker-card-sub">${desc}</span>`;
      card.addEventListener(
        'click',
        () => {
          this.selectPickerSong(song);
        },
        { signal },
      );
      card.addEventListener(
        'dblclick',
        () => {
          this.selectPickerSong(song);
          onSelectSong(song);
        },
        { signal },
      );
      this.pickerCards.set(song.id, card);
      pickerList.append(card);
    }

    this.songSelect.addEventListener(
      'change',
      () => {
        const song = setlist.get(this.songSelect.value);
        if (song) {
          onSelectSong(song);
          this.root.focus({ preventScroll: true });
        }
      },
      { signal },
    );

    this.score = part('score');
    this.streak = part('streak');
    this.hits = part('hits');
    this.healthRowEl = part('healthRow');
    this.healthCountEl = part('healthCount');
    const pipsWrap = part('pips');
    for (let i = 0; i < 9; i++) {
      const pip = document.createElement('span');
      pip.className = 'rex-rhythm-pip';
      const fill = document.createElement('span');
      fill.className = 'rex-rhythm-pip-fill';
      fill.style.width = '100%';
      pip.append(fill);
      this.healthPips.push(pip);
      this.healthPipFills.push(fill);
      pipsWrap.append(pip);
    }

    this.countdown = part('countdown');
    this.phaseBanner = part('phaseBanner');
    this.musicCutBanner = part('musicCut');
    this.feedback = part('feedback');
    this.board = part('board');
    this.result = part('result');
    this.resultBadge = part('resultBadge');
    this.resultHeading = part('resultHeading');
    this.resultScore = part('resultScore');
    this.resultHits = part('resultHits');
    this.resultBest = part('resultBest');
    this.resultHealth = part('resultHealth');
    this.effects = part('effects');
    this.root.style.setProperty('--rhythm-strike', `${STRIKE_PERCENT}%`);

    const rail = part('rail');
    const pads = part('pads');

    const releasePointer = (ev: PointerEvent) => {
      const lane = this.activePointers.get(ev.pointerId);
      if (lane === undefined) return;
      this.activePointers.delete(ev.pointerId);
      this.setLanePressed(lane, false);
      onLaneUp(lane);
    };

    this.root.addEventListener('pointerup', releasePointer, { signal });
    this.root.addEventListener('pointercancel', releasePointer, { signal });

    this.lanes = this.laneLabels.map((key, lane) => {
      const column = document.createElement('div');
      column.className = 'rex-rhythm-lane';
      column.dataset.lane = String(lane);
      column.dataset.key = key;

      const holdBeamWrap = document.createElement('div');
      holdBeamWrap.className = 'rex-rhythm-hold-beams';
      holdBeamWrap.innerHTML =
        '<span class="rex-rhythm-hold-beam-l"></span><span class="rex-rhythm-hold-beam-r"></span>';

      const emitter = document.createElement('div');
      emitter.className = 'rex-rhythm-emitter';
      emitter.innerHTML = '<i></i><i></i>';

      column.append(holdBeamWrap, emitter);
      column.addEventListener(
        'pointerdown',
        (event) => {
          if (event.button === 0 && !this.laneButtons[lane].disabled) {
            event.preventDefault();
            this.activePointers.set(event.pointerId, lane);
            this.setLanePressed(lane, true);
            onLaneDown(lane);
          }
        },
        { signal },
      );
      rail.append(column);
      return column;
    });

    this.laneButtons = this.laneLabels.map((key, lane) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'rex-rhythm-pad';
      button.dataset.lane = String(lane);
      button.innerHTML = `<span class="rex-pad-key">${key}</span><span class="rex-pad-bar"></span>`;
      button.setAttribute('aria-label', `Tecla Piano ${lane + 1}: ${key}`);
      button.setAttribute('aria-keyshortcuts', key);
      button.disabled = true;
      button.addEventListener(
        'pointerdown',
        (event) => {
          if (event.button === 0 && !button.disabled) {
            event.preventDefault();
            this.activePointers.set(event.pointerId, lane);
            this.setLanePressed(lane, true);
            onLaneDown(lane);
          }
        },
        { signal },
      );
      button.addEventListener(
        'click',
        (event) => {
          if (event.detail === 0 && !button.disabled) {
            onLaneDown(lane);
            onLaneUp(lane);
          }
        },
        { signal },
      );
      pads.append(button);
      return button;
    });

    this.root.querySelectorAll('[data-action="restart"]').forEach((button) => {
      button.addEventListener('click', onRestart, { signal });
    });
    this.root.querySelectorAll('[data-action="exit"]').forEach((button) => {
      button.addEventListener('click', onExit, { signal });
    });
    this.root.querySelectorAll('[data-action="picker"]').forEach((button) => {
      button.addEventListener('click', onOpenPicker, { signal });
    });
    this.root.querySelectorAll('[data-action="controls"]').forEach((button) => {
      button.addEventListener('click', () => onOpenControls?.(), { signal });
    });
    this.root.querySelectorAll('[data-action="menu"]').forEach((button) => {
      button.addEventListener('click', () => (onGoMenu ?? onExit)(), { signal });
    });
    this.root
      .querySelector('[data-action="start-selected"]')
      ?.addEventListener(
        'click',
        () => {
          onSelectSong(this.selectedSong);
        },
        { signal },
      );

    host.append(this.root);
    this.root.focus({ preventScroll: true });
  }

  private selectPickerSong(song: GuidedSong): void {
    this.selectedSong = song;
    for (const [id, card] of this.pickerCards.entries()) {
      card.classList.toggle('is-selected', id === song.id);
    }
  }

  showPicker(defaultSongId?: string): void {
    const chosen =
      (defaultSongId && this.songs.find((s) => s.id === defaultSongId)) ??
      this.songs.find((s) => s.id === 'ost_taqueria_frenetica') ??
      this.songs[0];
    if (chosen) {
      this.selectPickerSong(chosen);
    }

    this.finished = false;
    this.resetEffects();
    this.tiles.forEach((el) => el.remove());
    this.tiles.clear();

    this.shell.classList.add('is-picking');
    this.pickerEl.hidden = false;
    this.setlistEl.hidden = true;
    this.healthRowEl.hidden = true;
    this.statsEl.hidden = true;
    this.board.hidden = true;
    this.result.hidden = true;
    this.footerEl.hidden = true;
    this.toolbar.hidden = false;
    this.pickerBtn.hidden = true;
    this.restartBtn.hidden = true;

    setText(this.headerLabel, 'Mundo Musical · Repertorio');
    setText(this.title, 'Elige una canción');
    setText(this.livePhase, 'Mundo Musical');
    this.root.focus({ preventScroll: true });
  }

  showGameplay(song: GuidedSong): void {
    this.finished = false;
    this.shell.classList.remove('is-picking');
    this.pickerEl.hidden = true;
    this.setlistEl.hidden = false;
    this.healthRowEl.hidden = false;
    this.statsEl.hidden = false;
    this.board.hidden = false;
    this.result.hidden = true;
    this.footerEl.hidden = false;
    this.toolbar.hidden = false;
    this.pickerBtn.hidden = false;
    this.restartBtn.hidden = false;
    setText(this.headerLabel, 'Concierto de meteoritos');
    this.setSong(song);
    this.root.focus({ preventScroll: true });
  }

  setLanePressed(lane: number, pressed: boolean): void {
    const btn = this.laneButtons[lane];
    const col = this.lanes[lane];
    if (btn) btn.classList.toggle('is-pressed', pressed);
    if (col) col.classList.toggle('is-pressed', pressed);
  }

  private panelRatio = 0;
  private panelViewportWidth = 0;
  private panelViewportHeight = 0;

  panelFraction(): number {
    if (this.panelViewportWidth !== window.innerWidth || this.panelViewportHeight !== window.innerHeight) {
      this.panelViewportWidth = window.innerWidth;
      this.panelViewportHeight = window.innerHeight;
      const viewport = this.root.getBoundingClientRect();
      this.panelRatio = (viewport.right - this.shell.getBoundingClientRect().left) / viewport.width;
    }
    return this.panelRatio;
  }

  setLaneLabels(labels: readonly string[]): void {
    if (labels.length !== 5) return;
    this.laneLabels = labels;
    for (let i = 0; i < 5; i++) {
      const label = labels[i];
      if (this.lanes[i]) {
        this.lanes[i].dataset.key = label;
      }
      const btn = this.laneButtons[i];
      if (btn) {
        const keyEl = btn.querySelector<HTMLElement>('.rex-pad-key');
        if (keyEl) setText(keyEl, label);
        btn.setAttribute('aria-label', `Tecla Piano ${i + 1}: ${label}`);
        btn.setAttribute('aria-keyshortcuts', label);
      }
    }
    setText(
      this.hintEl,
      `${this.laneLabels.join(' · ')} · Mantén las notas largas hasta el final.`,
    );
  }

  setSong(song: GuidedSong): void {
    this.selectedSong = song;
    this.songSelect.value = song.id;
    const tempos = [...new Set(song.audioSegments?.map(s => s.bpm) ?? [song.bpm])];
    setText(
      this.songMeta,
      `${tempos.join(' / ')} BPM · ${song.notes.length} notas`,
    );
    this.resetEffects();
  }

  update(frame: RhythmFrame): void {
    if (this.events.signal.aborted) return;

    setText(this.title, frame.title);
    setText(this.score, String(frame.score));
    setText(this.streak, String(frame.streak));
    setText(this.hits, `${frame.hits} / ${frame.total}`);

    if (frame.phaseLabel) {
      setText(this.livePhase, frame.phaseLabel);
      if (frame.phaseIndex !== this.lastPhaseIndex) {
        this.lastPhaseIndex = frame.phaseIndex;
        if (frame.phaseIndex > 0 && frame.countdown <= 0) {
          this.showPhaseBanner(frame.phaseLabel);
        }
      }
    } else {
      setText(this.livePhase, 'Mundo Musical · En vivo');
    }

    // Update 9-HP Shield Pips with 0.1 precision fractional bar fills
    const shieldLabelText =
      frame.shieldBroken && !frame.finished
        ? `0 / ${frame.maxHealth} · ¡SIN ESCUDO!`
        : `${formatShieldValue(frame.health)} / ${frame.maxHealth}`;
    setText(this.healthCountEl, shieldLabelText);
    this.healthRowEl.classList.toggle('is-critical', frame.health > 0 && frame.health <= 3);
    this.healthRowEl.classList.toggle('is-empty', frame.health <= 0);
    for (let i = 0; i < this.healthPips.length; i++) {
      const fillFrac = Math.max(0, Math.min(1, frame.health - i));
      this.healthPipFills[i].style.width = `${Math.round(fillFrac * 100)}%`;
      this.healthPips[i].classList.toggle('lost', fillFrac <= 0.001);
      this.healthPips[i].classList.toggle('is-partial', fillFrac > 0.001 && fillFrac < 0.999);
    }

    this.musicCutBanner.hidden =
      !frame.recoveryNeeded || frame.finished || frame.countdown > 0;

    this.countdown.hidden = frame.countdown <= 0 || frame.finished;
    setText(this.countdown, this.countdown.hidden ? '' : String(Math.ceil(frame.countdown)));
    for (const button of this.laneButtons) {
      button.disabled = frame.countdown > 0 || frame.finished;
    }

    const holdSet = new Set(frame.activeHoldLanes);
    for (let i = 0; i < this.lanes.length; i++) {
      this.lanes[i].classList.toggle('is-hold-active', holdSet.has(i));
    }

    const activeTiles = new Set<number>();
    for (const tile of frame.tiles) {
      const lane = this.lanes[tile.lane];
      if (!lane || frame.finished) continue;

      activeTiles.add(tile.id);
      let el = this.tiles.get(tile.id);
      if (!el) {
        el = this.root.ownerDocument.createElement('span');
        el.className = tile.isHold ? 'rex-rhythm-tile is-hold' : 'rex-rhythm-tile';
        el.innerHTML = tile.isHold
          ? '<span class="rex-tile-hold-fill"></span><span class="rex-hold-tag">MANTÉN</span><span class="rex-tile-meteor is-mega" aria-hidden="true"><span class="rex-meteor-flame"></span><span class="rex-meteor-rock"></span></span>'
          : '<span class="rex-tile-meteor" aria-hidden="true"><span class="rex-meteor-flame"></span><span class="rex-meteor-rock"></span></span>';
        lane.append(el);
        this.tiles.set(tile.id, el);
      }

      el.classList.toggle('is-near', !tile.holding && tile.progress >= 0.72);

      if (tile.isHold) {
        const headPct = Math.min(STRIKE_PERCENT + 4, tile.progress * STRIKE_PERCENT);
        const rawTailPct = tile.tailProgress * STRIKE_PERCENT;
        const topPct = Math.max(-18, rawTailPct);
        const heightPct = Math.max(0, headPct - topPct);
        el.style.top = `${topPct}%`;
        el.style.height = `${heightPct}%`;
        el.classList.toggle('is-holding', tile.holding);
        const fillEl = el.querySelector<HTMLElement>('.rex-tile-hold-fill');
        if (fillEl) {
          fillEl.style.height = `${Math.round(tile.holdRatio * 100)}%`;
        }
      } else {
        el.style.top = `${tile.progress * STRIKE_PERCENT}%`;
      }
    }

    if (this.lastFeedbackId !== frame.feedbackId || this.lastFeedback !== frame.feedback) {
      if (frame.impact) this.fireDualLaser(frame.impact);
      this.react(frame.feedback);
      if (frame.impact?.perfect && frame.feedback === 'hit') {
        setText(this.feedback, '¡Perfecto!');
      }
      this.lastFeedbackId = frame.feedbackId;
      this.lastFeedback = frame.feedback;
    }

    if (frame.crashEventId !== this.lastCrashEventId) {
      this.lastCrashEventId = frame.crashEventId;
      const severity = frame.lastCrashSeverity ?? 'impact';
      if (severity === 'break' && !frame.finished) {
        this.showPhaseBanner('Sin escudo. Evita otro impacto.');
      }
      this.triggerCrashEffect(
        frame.lastCrashLane ?? 2,
        severity,
        frame.lastCrashDamage,
      );
    }

    if (frame.crowdCueId !== this.lastCrowdCueId) {
      if (frame.feedback === 'miss' && frame.crowdCue === 'gasp') {
        setText(this.feedback, 'La tribuna contiene el aliento');
      }
      this.lastCrowdCueId = frame.crowdCueId;
    }

    for (const [id, tileEl] of this.tiles) {
      if (!activeTiles.has(id)) {
        tileEl.remove();
        this.tiles.delete(id);
      }
    }

    if (frame.finished !== this.finished) {
      this.finished = frame.finished;
      this.board.hidden = frame.finished;
      this.toolbar.hidden = frame.finished;
      this.musicCutBanner.hidden = true;
      this.result.hidden = !frame.finished;
      this.result.classList.toggle('is-defeat', frame.defeated);
      if (frame.finished) {
        const rank = computeRhythmRank(frame.hits, frame.total, frame.defeated);
        setText(
          this.resultBadge,
          frame.defeated ? 'IMPACTO SIN ESCUDO · DERROTA' : `CONCIERTO COMPLETADO · RANGO ${rank}`,
        );
        setText(
          this.resultHeading,
          frame.defeated ? 'Fin del concierto' : '¡Concierto completado!',
        );
        setText(this.resultScore, String(frame.score));
        setText(this.resultHits, `${frame.hits} de ${frame.total} meteoros destruidos`);
        setText(this.resultBest, `Mejor racha: x${frame.bestStreak}`);
        setText(
          this.resultHealth,
          `Escudo restante: ${formatShieldValue(frame.health)} / ${frame.maxHealth} (${frame.meteorsCrashed} impactos)`,
        );
        this.result.focus({ preventScroll: true });
      } else {
        this.root.focus({ preventScroll: true });
      }
    }
  }

  dispose(): void {
    if (this.crashTimerId !== null) {
      window.clearTimeout(this.crashTimerId);
      this.crashTimerId = null;
    }
    if (this.phaseBannerTimerId !== null) {
      window.clearTimeout(this.phaseBannerTimerId);
      this.phaseBannerTimerId = null;
    }
    for (const timerId of this.laneFireTimers.values()) {
      window.clearTimeout(timerId);
    }
    this.laneFireTimers.clear();
    const restoreFocus = this.root.contains(this.root.ownerDocument.activeElement);
    this.events.abort();
    this.tiles.clear();
    this.activePointers.clear();
    this.root.remove();
    if (restoreFocus && this.previousFocus?.isConnected) {
      this.previousFocus.focus({ preventScroll: true });
    }
  }

  private showPhaseBanner(text: string): void {
    setText(this.phaseBanner, text);
    this.phaseBanner.hidden = false;
    this.phaseBanner.classList.remove('is-active');
    void this.phaseBanner.offsetWidth;
    this.phaseBanner.classList.add('is-active');
    if (this.phaseBannerTimerId !== null) {
      window.clearTimeout(this.phaseBannerTimerId);
    }
    this.phaseBannerTimerId = window.setTimeout(() => {
      this.phaseBanner.hidden = true;
      this.phaseBanner.classList.remove('is-active');
    }, 2600);
  }

  private resetEffects(): void {
    this.effects.replaceChildren();
    this.lastFeedbackId = null;
    this.lastCrowdCueId = 0;
    this.lastCrashEventId = 0;
    this.lastPhaseIndex = 0;
    this.phaseBanner.hidden = true;
    this.musicCutBanner.hidden = true;
    for (const lane of this.lanes) {
      lane.classList.remove('is-hold-active', 'is-pressed', 'is-firing');
    }
    for (const btn of this.laneButtons) {
      btn.classList.remove('is-pressed');
    }
  }

  private fireDualLaser(impact: MeteorImpact): void {
    const laneEl = this.lanes[impact.lane];
    if (laneEl) {
      laneEl.classList.add('is-firing');
      const prevTimer = this.laneFireTimers.get(impact.lane);
      if (prevTimer !== undefined) window.clearTimeout(prevTimer);
      this.laneFireTimers.set(
        impact.lane,
        window.setTimeout(() => {
          laneEl.classList.remove('is-firing');
        }, 160),
      );
    }

    const document = this.root.ownerDocument;
    const shot = document.createElement('div');
    shot.className = 'rex-rhythm-shot';
    shot.dataset.lane = String(impact.lane);
    shot.dataset.perfect = String(impact.perfect);
    shot.style.setProperty('--impact-y', `${impact.progress * STRIKE_PERCENT}%`);
    shot.style.left = `${((impact.lane + 0.5) / Math.max(1, this.laneLabels.length)) * 100}%`;

    const beamL = document.createElement('span');
    beamL.className = 'rex-rhythm-beam rex-rhythm-beam-l';
    const beamR = document.createElement('span');
    beamR.className = 'rex-rhythm-beam rex-rhythm-beam-r';
    const muzzle = document.createElement('span');
    muzzle.className = 'rex-rhythm-muzzle';
    const ring = document.createElement('span');
    ring.className = 'rex-rhythm-ring';
    const burst = document.createElement('span');
    burst.className = 'rex-rhythm-burst';
    for (const [dx, dy] of DEBRIS) {
      const fragment = document.createElement('i');
      fragment.style.setProperty('--dx', `${dx}px`);
      fragment.style.setProperty('--dy', `${dy}px`);
      burst.append(fragment);
    }
    shot.append(beamL, beamR, muzzle, ring, burst);
    shot.addEventListener('animationend', (event) => {
      if (event.target === shot) shot.remove();
    });
    this.effects.append(shot);
  }

  private triggerCrashEffect(
    lane: number,
    severity: CrashSeverity = 'impact',
    damage = 1,
  ): void {
    if (severity !== 'graze') {
      this.board.classList.remove('is-crashing');
      void this.board.offsetWidth;
      this.board.classList.add('is-crashing');
      if (this.crashTimerId !== null) window.clearTimeout(this.crashTimerId);
      this.crashTimerId = window.setTimeout(() => {
        this.board.classList.remove('is-crashing');
      }, 340);
    }

    const document = this.root.ownerDocument;
    const wave = document.createElement('div');
    wave.style.left = `${((lane + 0.5) / Math.max(1, this.laneLabels.length)) * 100}%`;
    if (severity === 'break') {
      wave.className = 'rex-rhythm-crash-wave is-break';
      wave.textContent = '¡ESCUDO ROTO!';
    } else if (severity === 'fatal') {
      wave.className = 'rex-rhythm-crash-wave';
      wave.textContent = '¡IMPACTO!';
    } else if (severity === 'graze') {
      wave.className = 'rex-rhythm-crash-wave is-graze';
      wave.textContent = damage > 0 ? `-${formatShieldValue(damage)}` : '¡SIN ESCUDO!';
    } else {
      wave.className = 'rex-rhythm-crash-wave';
      wave.textContent = `-${formatShieldValue(damage)}`;
    }
    wave.addEventListener('animationend', () => wave.remove());
    this.effects.append(wave);
  }

  private react(feedback: RhythmFrame['feedback']): void {
    setText(this.feedback, FEEDBACK_TEXT[feedback]);
    this.root.dataset.feedback = feedback;
  }
}
