import type { GameState } from '../data/types.js';

const STYLE = [
  'position:fixed',
  'top:8px',
  'left:8px',
  'z-index:100',
  'margin:0',
  'padding:6px 10px',
  'font:12px/1.35 ui-monospace,Consolas,monospace',
  'color:#d1ef7a',
  'background:rgba(12,22,18,0.82)',
  'border:1px solid rgba(129,148,122,0.55)',
  'border-radius:4px',
  'pointer-events:none',
  'white-space:pre',
  'text-shadow:0 1px 2px #000',
].join(';');

export class FpsOverlay {
  private readonly el: HTMLDivElement;
  private acc = 0;
  private frames = 0;
  private fps = 0;

  constructor(private readonly enabled: boolean) {
    this.el = document.createElement('div');
    this.el.id = 'fps-overlay';
    this.el.setAttribute('aria-hidden', 'true');
    this.el.style.cssText = STYLE;
    if (!enabled) this.el.classList.add('hidden');
    document.body.appendChild(this.el);
  }

  tick(dt: number, game: GameState | null): void {
    if (!this.enabled) return;
    this.acc += dt;
    this.frames += 1;
    if (this.acc >= 0.5) {
      this.fps = Math.round(this.frames / this.acc);
      this.frames = 0;
      this.acc = 0;
    }
    this.el.textContent = this.format(game);
  }

  private format(game: GameState | null): string {
    const head = `FPS ${this.fps}`;
    if (!game) return head;
    const liveEnemies = game.enemies.filter((e) => !e.dead).length;
    return [
      head,
      `t ${game.t.toFixed(0)}s`,
      `E ${liveEnemies}/${game.enemies.length}`,
      `B ${game.bullets.length}`,
      `P ${game.particles.length}`,
      `G ${game.gems.length}`,
    ].join('\n');
  }
}