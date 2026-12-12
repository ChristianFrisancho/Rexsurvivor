import Phaser from 'phaser';
import type {
  FloatingTextEvent,
  GameEndPayload,
  HudBannerEvent,
  HudSnapshot,
} from '../types/gameTypes';

export const GAME_EVENTS = {
  HUD_UPDATE: 'hud:update',
  HUD_ALERT: 'hud:alert',
  FLOATING_TEXT: 'hud:floating-text',
  AUDIO_MUTE_TOGGLE: 'audio:mute-toggle',
  GAME_OVER: 'game:over',
} as const;

class TypedEventBus {
  private readonly emitter = new Phaser.Events.EventEmitter();

  onHudUpdate(fn: (snapshot: HudSnapshot) => void, context?: unknown): void {
    this.emitter.on(GAME_EVENTS.HUD_UPDATE, fn, context);
  }

  offHudUpdate(fn: (snapshot: HudSnapshot) => void, context?: unknown): void {
    this.emitter.off(GAME_EVENTS.HUD_UPDATE, fn, context);
  }

  emitHudUpdate(snapshot: HudSnapshot): void {
    this.emitter.emit(GAME_EVENTS.HUD_UPDATE, snapshot);
  }

  onHudAlert(fn: (banner: HudBannerEvent) => void, context?: unknown): void {
    this.emitter.on(GAME_EVENTS.HUD_ALERT, fn, context);
  }

  offHudAlert(fn: (banner: HudBannerEvent) => void, context?: unknown): void {
    this.emitter.off(GAME_EVENTS.HUD_ALERT, fn, context);
  }

  emitHudAlert(banner: HudBannerEvent): void {
    this.emitter.emit(GAME_EVENTS.HUD_ALERT, banner);
  }

  onFloatingText(fn: (event: FloatingTextEvent) => void, context?: unknown): void {
    this.emitter.on(GAME_EVENTS.FLOATING_TEXT, fn, context);
  }

  offFloatingText(fn: (event: FloatingTextEvent) => void, context?: unknown): void {
    this.emitter.off(GAME_EVENTS.FLOATING_TEXT, fn, context);
  }

  emitFloatingText(event: FloatingTextEvent): void {
    this.emitter.emit(GAME_EVENTS.FLOATING_TEXT, event);
  }

  onMuteToggle(fn: () => void, context?: unknown): void {
    this.emitter.on(GAME_EVENTS.AUDIO_MUTE_TOGGLE, fn, context);
  }

  offMuteToggle(fn: () => void, context?: unknown): void {
    this.emitter.off(GAME_EVENTS.AUDIO_MUTE_TOGGLE, fn, context);
  }

  emitMuteToggle(): void {
    this.emitter.emit(GAME_EVENTS.AUDIO_MUTE_TOGGLE);
  }

  onGameOver(fn: (payload: GameEndPayload) => void, context?: unknown): void {
    this.emitter.on(GAME_EVENTS.GAME_OVER, fn, context);
  }

  offGameOver(fn: (payload: GameEndPayload) => void, context?: unknown): void {
    this.emitter.off(GAME_EVENTS.GAME_OVER, fn, context);
  }

  emitGameOver(payload: GameEndPayload): void {
    this.emitter.emit(GAME_EVENTS.GAME_OVER, payload);
  }
}

export const EventBus = new TypedEventBus();
