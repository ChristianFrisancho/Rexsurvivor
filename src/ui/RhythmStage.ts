import type { MeteorImpact, RhythmFrame } from '../domain/meteorRhythm';
import type { GuidedSong } from '../domain/musicSongs';
import './rhythmStage.css';

const LANE_KEYS = ['D', 'F', 'J', 'K'] as const;
const STRIKE_PERCENT = 84;
const INSTRUMENT_LABEL = { PIANO: 'Piano', GUITAR: 'Guitarra', MARIMBA: 'Marimba', SYNTH: 'Sintetizador' } as const;
const DEBRIS = [[-30, -32], [7, -36], [34, -15], [27, 22], [-19, 29], [-37, 1]] as const;
const FEEDBACK_TEXT: Record<RhythmFrame['feedback'], string> = {
  ready: 'Atrapa el ritmo',
  hit: '¡Impacto!',
  miss: '¡Uy! Se escapó un meteoro',
  cheer: '¡La grada ruge!',
  finish: 'Fin de la canción',
};

function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

export class RhythmStage {
  private readonly root: HTMLElement;
  private readonly previousFocus: HTMLElement | null;
  private readonly title: HTMLElement;
  private readonly songSelect: HTMLSelectElement;
  private readonly songMeta: HTMLElement;
  private readonly score: HTMLElement;
  private readonly streak: HTMLElement;
  private readonly hits: HTMLElement;
  private readonly countdown: HTMLElement;
  private readonly feedback: HTMLElement;
  private readonly board: HTMLElement;
  private readonly result: HTMLElement;
  private readonly resultScore: HTMLElement;
  private readonly resultHits: HTMLElement;
  private readonly resultBest: HTMLElement;
  private readonly toolbar: HTMLElement;
  private readonly lanes: HTMLElement[];
  private readonly laneButtons: HTMLButtonElement[];
  private readonly effects: HTMLElement;
  private readonly tiles = new Map<number, HTMLElement>();
  private readonly events = new AbortController();
  private lastFeedbackId: number | null = null;
  private lastFeedback: RhythmFrame['feedback'] | null = null;
  private lastCrowdCueId = 0;
  private finished = false;

  constructor(
    host: HTMLElement,
    onLane: (lane: number) => void,
    onRestart: () => void,
    onExit: () => void,
    songs: readonly GuidedSong[],
    onSelectSong: (song: GuidedSong) => void,
  ) {
    const document = host.ownerDocument;
    this.previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    this.root = document.createElement('section');
    this.root.className = 'rex-rhythm';
    this.root.tabIndex = -1;
    this.root.setAttribute('aria-label', 'Meteoritos al ritmo');
    this.root.innerHTML = `
      <aside class="rex-rhythm-live" aria-hidden="true">
        <span>En vivo</span>
        <strong>Dúo jurásico</strong>
      </aside>
      <div class="rex-rhythm-shell">
        <header class="rex-rhythm-header">
          <div class="rex-rhythm-heading">
            <p class="rex-rhythm-label">Mundo musical · Meteoritos al ritmo</p>
            <h2 data-stage="title">Meteoritos al ritmo</h2>
          </div>
          <div class="rex-rhythm-actions" data-stage="toolbar">
            <button type="button" data-action="restart">Reiniciar</button>
            <button type="button" data-action="exit">Salir</button>
          </div>
        </header>
        <div class="rex-rhythm-setlist">
          <label>Repertorio <select data-stage="song"></select></label>
          <span data-stage="songMeta"></span>
        </div>
        <div class="rex-rhythm-stats">
          <div><span>Puntos</span><strong data-stage="score">0</strong></div>
          <div><span>Racha</span><strong data-stage="streak">0</strong></div>
          <div><span>Aciertos</span><strong data-stage="hits">0 / 0</strong></div>
        </div>
        <div class="rex-rhythm-board" data-stage="board">
          <div class="rex-rhythm-rail" data-stage="rail" aria-hidden="true"></div>
          <div class="rex-rhythm-effects" data-stage="effects" aria-hidden="true"></div>
          <div class="rex-rhythm-countdown" data-stage="countdown" role="status" hidden></div>
          <div class="rex-rhythm-pads" data-stage="pads" role="group" aria-label="Carriles"></div>
        </div>
        <div class="rex-rhythm-result" data-stage="result" tabindex="-1" aria-label="Resultados" hidden>
          <p class="rex-rhythm-label">Resultados</p>
          <h3>¡Fin de la canción!</h3>
          <strong class="rex-rhythm-result-score" data-stage="resultScore">0</strong>
          <span>Puntos</span>
          <p data-stage="resultHits"></p>
          <p data-stage="resultBest"></p>
          <div class="rex-rhythm-actions">
            <button type="button" data-action="restart">Volver a tocar</button>
            <button type="button" data-action="exit">Salir</button>
          </div>
        </div>
        <footer class="rex-rhythm-footer">
          <div class="rex-rhythm-announcer">
            <p class="rex-rhythm-feedback" data-stage="feedback" role="status" aria-live="polite">Atrapa el ritmo</p>
            <p class="rex-rhythm-hint">Pulsa la tecla o toca el botón cuando el meteoro llegue a la línea.</p>
          </div>
        </footer>
      </div>`;
    const part = (name: string) => this.root.querySelector<HTMLElement>(`[data-stage="${name}"]`)!;
    this.title = part('title');
    this.songSelect = this.root.querySelector<HTMLSelectElement>('[data-stage="song"]')!;
    this.songMeta = part('songMeta');
    const setlist = new Map(songs.map((song) => [song.id, song]));
    for (const song of songs) {
      const option = document.createElement('option');
      option.value = song.id;
      option.textContent = song.title;
      this.songSelect.append(option);
    }
    this.songSelect.addEventListener('change', () => {
      const song = setlist.get(this.songSelect.value);
      if (song) {
        onSelectSong(song);
        this.root.focus({ preventScroll: true });
      }
    }, { signal: this.events.signal });
    this.score = part('score');
    this.streak = part('streak');
    this.hits = part('hits');
    this.countdown = part('countdown');
    this.feedback = part('feedback');
    this.board = part('board');
    this.result = part('result');
    this.resultScore = part('resultScore');
    this.resultHits = part('resultHits');
    this.resultBest = part('resultBest');
    this.toolbar = part('toolbar');
    this.effects = part('effects');
    this.root.style.setProperty('--rhythm-strike', `${STRIKE_PERCENT}%`);

    const rail = part('rail');
    const pads = part('pads');
    const { signal } = this.events;
    this.lanes = LANE_KEYS.map((key, lane) => {
      const column = document.createElement('div');
      column.className = 'rex-rhythm-lane';
      column.dataset.lane = String(lane);
      column.dataset.key = key;
      const emitter = document.createElement('span');
      emitter.className = 'rex-rhythm-emitter';
      column.append(emitter);
      column.addEventListener('pointerdown', (event) => {
        if (event.button === 0 && !this.laneButtons[lane].disabled) onLane(lane);
      }, { signal });
      rail.append(column);
      return column;
    });
    this.laneButtons = LANE_KEYS.map((key, lane) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'rex-rhythm-pad';
      button.dataset.lane = String(lane);
      button.textContent = key;
      button.setAttribute('aria-label', `Carril ${lane + 1}: ${key}`);
      button.setAttribute('aria-keyshortcuts', key);
      button.disabled = true;
      button.addEventListener('pointerdown', (event) => {
        if (event.button === 0 && !button.disabled) onLane(lane);
      }, { signal });
      // Pointer input strikes immediately; keyboard and assistive activation arrive as clicks.
      button.addEventListener('click', (event) => {
        if (event.detail === 0 && !button.disabled) onLane(lane);
      }, { signal });
      pads.append(button);
      return button;
    });
    this.root.querySelectorAll('[data-action="restart"]').forEach((button) => {
      button.addEventListener('click', onRestart, { signal });
    });
    this.root.querySelectorAll('[data-action="exit"]').forEach((button) => {
      button.addEventListener('click', onExit, { signal });
    });

    host.append(this.root);
    this.root.focus({ preventScroll: true });
  }

  setSong(song: GuidedSong): void {
    this.songSelect.value = song.id;
    setText(this.songMeta, `${INSTRUMENT_LABEL[song.instrument]} · ${song.bpm} BPM · ${song.notes.length} notas`);
    this.resetEffects();
  }

  update(frame: RhythmFrame): void {
    if (this.events.signal.aborted) return;

    setText(this.title, frame.title);
    setText(this.score, String(frame.score));
    setText(this.streak, String(frame.streak));
    setText(this.hits, `${frame.hits} / ${frame.total}`);
    this.countdown.hidden = frame.countdown <= 0 || frame.finished;
    setText(this.countdown, this.countdown.hidden ? '' : String(Math.ceil(frame.countdown)));
    for (const button of this.laneButtons) {
      button.disabled = frame.countdown > 0 || frame.finished;
    }

    const activeTiles = new Set<number>();
    for (const tile of frame.tiles) {
      const lane = this.lanes[tile.lane];
      if (!lane || frame.finished) continue;

      activeTiles.add(tile.id);
      let meteor = this.tiles.get(tile.id);
      if (!meteor) {
        meteor = this.root.ownerDocument.createElement('span');
        meteor.className = 'rex-rhythm-meteor';
        lane.append(meteor);
        this.tiles.set(tile.id, meteor);
      }
      meteor.style.top = `${tile.progress * STRIKE_PERCENT}%`;
    }

    if (this.lastFeedbackId !== frame.feedbackId || this.lastFeedback !== frame.feedback) {
      if (frame.impact) this.fireLaser(frame.impact);
      this.react(frame.feedback);
      if (frame.impact?.perfect && frame.feedback === 'hit') setText(this.feedback, '¡Impacto perfecto!');
      this.lastFeedbackId = frame.feedbackId;
      this.lastFeedback = frame.feedback;
    }
    if (frame.crowdCueId !== this.lastCrowdCueId) {
      if (frame.feedback === 'miss' && frame.crowdCue === 'gasp') {
        setText(this.feedback, 'La tribuna contiene el aliento');
      }
      this.lastCrowdCueId = frame.crowdCueId;
    }
    for (const [id, meteor] of this.tiles) {
      if (!activeTiles.has(id)) {
        meteor.remove();
        this.tiles.delete(id);
      }
    }

    if (frame.finished !== this.finished) {
      this.finished = frame.finished;
      this.board.hidden = frame.finished;
      this.toolbar.hidden = frame.finished;
      this.result.hidden = !frame.finished;
      if (frame.finished) {
        setText(this.resultScore, String(frame.score));
        setText(this.resultHits, `${frame.hits} de ${frame.total} meteoros acertados`);
        setText(this.resultBest, `Mejor racha: ${frame.bestStreak}`);
        this.result.focus({ preventScroll: true });
      } else {
        this.root.focus({ preventScroll: true });
      }
    }
  }

  dispose(): void {
    const restoreFocus = this.root.contains(this.root.ownerDocument.activeElement);
    this.events.abort();
    this.tiles.clear();
    this.root.remove();
    if (restoreFocus && this.previousFocus?.isConnected) {
      this.previousFocus.focus({ preventScroll: true });
    }
  }

  private resetEffects(): void {
    this.effects.replaceChildren();
    this.lastFeedbackId = null;
    this.lastCrowdCueId = 0;
  }

  private fireLaser(impact: MeteorImpact): void {
    const document = this.root.ownerDocument;
    const shot = document.createElement('div');
    shot.className = 'rex-rhythm-shot';
    shot.dataset.lane = String(impact.lane);
    shot.dataset.perfect = String(impact.perfect);
    shot.style.setProperty('--impact-y', `${impact.progress * STRIKE_PERCENT}%`);
    shot.style.left = `${(impact.lane + 0.5) * 25}%`;
    const beam = document.createElement('span');
    beam.className = 'rex-rhythm-beam';
    const muzzle = document.createElement('span');
    muzzle.className = 'rex-rhythm-muzzle';
    const burst = document.createElement('span');
    burst.className = 'rex-rhythm-burst';
    for (const [dx, dy] of DEBRIS) {
      const fragment = document.createElement('i');
      fragment.style.setProperty('--dx', `${dx}px`);
      fragment.style.setProperty('--dy', `${dy}px`);
      burst.append(fragment);
    }
    shot.append(beam, muzzle, burst);
    shot.addEventListener('animationend', (event) => {
      if (event.target === shot) shot.remove();
    });
    this.effects.append(shot);
  }

  private react(feedback: RhythmFrame['feedback']): void {
    setText(this.feedback, FEEDBACK_TEXT[feedback]);
    this.root.dataset.feedback = feedback;
  }
}
