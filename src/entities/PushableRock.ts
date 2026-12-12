import Phaser from 'phaser';

export class PushableRock {
  readonly sprite: Phaser.Physics.Arcade.Image;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.sprite = scene.physics.add
      .image(x, y, 'pushable_rock')
      .setDepth(8);

    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    body.setCircle(20, 4, 4);
    body.setDrag(950, 950);
    body.setMaxVelocity(320, 320);
    body.setBounce(0.15, 0.15);
    body.setMass(2.2);
    body.setCollideWorldBounds(true);
  }

  get x(): number {
    return this.sprite.x;
  }

  get y(): number {
    return this.sprite.y;
  }

  shove(dirX: number, dirY: number, speed = 290): void {
    const len = Math.hypot(dirX, dirY) || 1;
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    body.setVelocity((dirX / len) * speed, (dirY / len) * speed);
  }
}
