import './ui/styles.css';
import { GameApp3D } from './game3d/GameApp3D';

function updateLoader(pct: number, text: string): void {
  const fill = document.getElementById('rex-loader-fill');
  const status = document.getElementById('rex-loader-status');
  if (fill) fill.style.width = `${Math.min(100, Math.max(0, pct))}%`;
  if (status) status.textContent = text;
}

function dismissLoader(): void {
  const loader = document.getElementById('rex-loader');
  if (!loader) return;
  loader.style.opacity = '0';
  window.setTimeout(() => loader.remove(), 320);
}

async function bootstrap(): Promise<void> {
  const container = document.getElementById('game-container');
  if (!container) {
    throw new Error('Missing #game-container element.');
  }
  await GameApp3D.create(container, updateLoader);
  updateLoader(100, '¡Taquería Prehistórica Lista!');
  dismissLoader();
}

void bootstrap();
