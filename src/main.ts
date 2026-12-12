import './ui/styles.css';
import { GameApp3D } from './game3d/GameApp3D';

async function bootstrap(): Promise<void> {
  const container = document.getElementById('game-container');
  if (!container) {
    throw new Error('Missing #game-container element.');
  }
  await GameApp3D.create(container);
}

void bootstrap();
