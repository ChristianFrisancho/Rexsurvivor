import { PhysicsWorld } from './engine3d/PhysicsWorld';

async function bootstrapCheck(): Promise<void> {
  const world = await PhysicsWorld.create();
  console.log('RexSurvivor 3D Physics ready, bodies:', world.getBodyCount());
  world.dispose();
}

void bootstrapCheck();
