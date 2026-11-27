import { SAVE_KEY } from '../core/Config.js';
import { SaveManager } from '../core/SaveManager.js';
import type { CharacterId } from '../data/characters.js';
import { characters, characterIds } from '../data/characters.js';
import { maps, type MapId } from '../data/maps.js';
import { contracts } from '../data/contracts.js';
import { passives } from '../data/passives.js';
import type { GamePhase, GameState, UpgradeChoice, Viewport } from '../data/types.js';
import { weapons } from '../data/weapons.js';
import type { WeaponId } from '../data/weapons.js';
import {
  applyUpgradeChoice,
  createGame,
  finishUpgrade,
  passiveDescription,
  step,
  type SimulationEnemy,
} from '../gameplay/Simulation.js';
import type { KillBurstEvent } from '../effects/WeaponVfx.js';
import type { Enemy } from '../data/types.js';
import { WorldRenderer } from '../render/WorldRenderer.js';
import { bindAudioOnFirstPointer, musicBeat, sound } from './audio.js';
import { fmt } from './format.js';
import { FpsOverlay } from '../debug/FpsOverlay.js';

function $(sel: string): HTMLElement {
  const el = document.querySelector(sel);
  if (!el) throw new Error('Missing element ' + sel);
  return el as HTMLElement;
}

function $btn(sel: string): HTMLButtonElement {
  return $(sel) as HTMLButtonElement;
}

const SHOP_ITEMS = [
  { id: 'mage', type: 'characters' as const, name: '法师', desc: '以追踪飞弹开始旅程', icon: '✦', cost: 60 },
  { id: 'ranger', type: 'characters' as const, name: '游侠', desc: '以短匕首开始旅程', icon: '➶', cost: 90 },
  { id: 'chain', type: 'weaponPool' as const, name: '雷电链', desc: '解锁链式武器奖励', icon: 'ϟ', cost: 70 },
  { id: 'nova', type: 'weaponPool' as const, name: '余烬新星', desc: '解锁范围弹幕武器奖励', icon: '✺', cost: 90 },
  { id: 'frost', type: 'weaponPool' as const, name: '霜刃', desc: '解锁寒冰投射武器奖励', icon: '❄', cost: 110 },
  { id: 'leech', type: 'passivePool' as const, name: '嗜血', desc: '解锁吸血强化词条', icon: '♠', cost: 50 },
  { id: 'crit', type: 'passivePool' as const, name: '弱点洞悉', desc: '解锁暴击强化词条', icon: '✷', cost: 50 },
] as const;

const CODEX_MONSTERS: Record<string, [string, string, string]> = {
  grunt: ['荒野游魂', '缓慢靠近的普通敌人。', '◈'],
  runner: ['疾行者', '脆弱，但速度极快。', '▲'],
  elite: ['荒野巨像', '生命和伤害都更高的精英。', '⬟'],
  boss: ['深渊主宰', '巨型变异 Boss，击败可获得大量奖励。', '☠'],
};

export class GameApp {
  phase: GamePhase = 'home';
  game: GameState | null = null;
  selected: CharacterId = 'warrior';
  modalType = '';
  options: UpgradeChoice[] = [];
  autoLeft = 45;
  private targetBar: HTMLDivElement | null = null;
  last = performance.now();
  w = 0;
  h = 0;
  dpr = 1;
  keys: Record<string, boolean> = {};
  joy = { x: 0, y: 0, id: null as number | null };
  toastTime = 0;
  blocked = false;
  displayToken = 0;
  gameFullscreenOwned = false;
  gameOrientationLocked = false;
  private homePreviewGen = 0;

  private readonly saveManager: SaveManager;
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: WorldRenderer;
  private lastKills = 0;
  private lastHp = 0;
  private frameBound: (now: number) => void;
  private readonly fpsOverlay: FpsOverlay;

  constructor() {
    const storage = {
      getItem: (key: string) => localStorage.getItem(key),
      setItem: (key: string, value: string) => localStorage.setItem(key, value),
    };
    this.saveManager = new SaveManager(storage, {
      onCorrupted: () => alert('存档数据损坏，已重置为新存档'),
      onPersistError: () => this.toast('无法保存进度，请检查浏览器存储设置'),
    });
    if (localStorage.getItem(SAVE_KEY) === null) {
      this.saveManager.persist();
    }

    const canvas = document.querySelector<HTMLCanvasElement>('#game');
    if (!canvas) throw new Error('#game canvas missing');
    this.canvas = canvas;
    this.renderer = new WorldRenderer(canvas, this.saveManager.save.settings.quality);
    this.frameBound = (now) => this.frame(now);
    const fpsDebug = new URLSearchParams(location.search).get('fps') === '1';
    this.fpsOverlay = new FpsOverlay(fpsDebug);
  }

  get save() {
    return this.saveManager.save;
  }

  init(): void {
    bindAudioOnFirstPointer();
    $btn('#openSettings').onclick = () => this.settings();
    $btn('#openShop').onclick = () => this.shop();
    $btn('#openCodex').onclick = () => this.codex();
    $btn('#start').onclick = () => this.startGame();
    $btn('#pauseBtn').onclick = () => {
      if (this.phase === 'playing') {
        this.phase = 'paused';
        this.modal(
          '暂停中',
          '喘口气，荒野会等你。',
          '<div class="actions"><button class="primary" id="resume">继续游戏 →</button><button class="secondary" id="pauseSettings">设置</button><button class="secondary" id="quit">返回首页</button></div>',
          false,
        );
        $btn('#resume').onclick = () => this.closeModal();
        $btn('#pauseSettings').onclick = () => this.settings();
        $btn('#quit').onclick = () => this.renderHome();
      }
    };

    addEventListener('resize', () => this.resize());
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement) this.gameFullscreenOwned = false;
      this.resize();
    });
    document.addEventListener('visibilitychange', () => {
      this.last = performance.now();
      this.keys = {};
      this.joy.x = 0;
      this.joy.y = 0;
    });
    addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      this.keys[k] = true;
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (k === 'escape' && this.phase === 'playing') $btn('#pauseBtn').click();
    });
    addEventListener('keyup', (e) => {
      this.keys[e.key.toLowerCase()] = false;
    });

    const joystick = $('#joystick');
    joystick.addEventListener('pointerdown', (ev) => {
      const e = ev as PointerEvent;
      if (this.phase !== 'playing') return;
      this.joy.id = e.pointerId;
      joystick.setPointerCapture(e.pointerId);
      this.moveJoy(e);
    });
    joystick.addEventListener('pointermove', (ev) => {
      const e = ev as PointerEvent;
      if (e.pointerId === this.joy.id && this.phase === 'playing') this.moveJoy(e);
    });
    const endJoy = (ev: Event) => {
      const e = ev as PointerEvent;
      if (e.pointerId !== this.joy.id) return;
      this.joy.id = null;
      this.joy.x = 0;
      this.joy.y = 0;
      $('#stick').style.transform = '';
    };
    joystick.addEventListener('pointerup', endJoy);
    joystick.addEventListener('pointercancel', endJoy);

    this.resize();
    this.renderHome();
    requestAnimationFrame(this.frameBound);
  }

  private persist(): void {
    this.saveManager.persist();
  }

  private toast(msg: string): void {
    $('#toast').textContent = msg;
    $('#toast').classList.remove('hidden');
    this.toastTime = 3;
  }

  private requestLandscapeDisplay(): void {
    if (!matchMedia('(pointer:coarse)').matches) return;
    const token = ++this.displayToken;
    const target = document.documentElement;
    const lock = () => {
      if (token !== this.displayToken || this.phase === 'home') return;
      const o = typeof screen !== 'undefined' ? screen.orientation : null;
      const locker = o as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
      if (!locker?.lock) return;
      try {
        const p = locker.lock('landscape');
        Promise.resolve(p)
          .then(() => {
            if (token !== this.displayToken || this.phase === 'home') {
              if (typeof locker.unlock === 'function') locker.unlock();
              return;
            }
            this.gameOrientationLocked = true;
            this.resize();
          })
          .catch(() => {});
      } catch {
        /* 静默 */
      }
    };
    if (!document.fullscreenElement && target?.requestFullscreen) {
      try {
        const p = target.requestFullscreen({ navigationUI: 'hide' });
        Promise.resolve(p)
          .then(() => {
            if (token !== this.displayToken || this.phase === 'home') {
              if (document.fullscreenElement === target && document.exitFullscreen) {
                Promise.resolve(document.exitFullscreen()).catch(() => {});
              }
              return;
            }
            this.gameFullscreenOwned = true;
            lock();
          })
          .catch(lock);
      } catch {
        lock();
      }
    } else lock();
  }

  private restoreGameDisplay(): void {
    this.displayToken++;
    const o = typeof screen !== 'undefined' ? screen.orientation : null;
    if (this.gameOrientationLocked && o?.unlock) {
      try {
        o.unlock();
      } catch {
        /* 静默 */
      }
    }
    this.gameOrientationLocked = false;
    if (this.gameFullscreenOwned && document.fullscreenElement && document.exitFullscreen) {
      try {
        Promise.resolve(document.exitFullscreen()).catch(() => {});
      } catch {
        /* 静默 */
      }
    }
    this.gameFullscreenOwned = false;
    this.keys = {};
    this.joy.x = 0;
    this.joy.y = 0;
    this.joy.id = null;
  }

  renderHome(): void {
    this.restoreGameDisplay();
    this.phase = 'home';
    this.game = null;
    this.resize();
    this.renderer.setMenuMode(true);
    void this.syncHomePreview();
    $('#home').classList.remove('hidden');
    $('#hud').classList.add('hidden');
    this.closeModal();
    $('#best').textContent = fmt(this.save.best);
    $('#coins').textContent = String(this.save.coins);
    $('#characters').innerHTML = characterIds
      .map((id) => {
        const c = characters[id];
        const locked = !this.save.characters.includes(id);
        const active = this.selected === id;
        return (
          '<button class="char ' +
          (active ? 'active ' : '') +
          (locked ? 'locked' : '') +
          '" data-char="' +
          id +
          '"><span class="avatar">' +
          c.icon +
          '</span><span class="char-info"><b>' +
          c.name +
          '</b><small>' +
          c.sub +
          '</small></span><span class="check">' +
          (this.save.characters.includes(id) ? (active ? '●' : '○') : '🔒') +
          '</span></button>'
        );
      })
      .join('');
    document.querySelectorAll<HTMLButtonElement>('[data-char]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.char as CharacterId;
        if (this.save.characters.includes(id)) {
          this.selected = id;
          this.renderHome();
        } else this.toast('在商店解锁该角色');
      };
    });
  }

  /** 等可选 GLB 预加载完成后再刷新菜单角色预览，避免 capsule→GLB 闪烁 */
  private async syncHomePreview(): Promise<void> {
    const gen = ++this.homePreviewGen;
    await this.renderer.whenOptionalModelsLoaded();
    if (gen !== this.homePreviewGen || this.phase !== 'home') return;
    this.renderer.setPreviewCharacter(this.selected);
  }

  private modal(title: string, sub: string, body: string, close = true): void {
    this.modalType = title;
    $('#modalContent').innerHTML =
      '<div class="modal-head"><div><div class="kicker">ASHLANDS / SURVIVORS</div><h2>' +
      title +
      '</h2><p>' +
      sub +
      '</p></div>' +
      (close ? '<button class="close" aria-label="关闭">×</button>' : '') +
      '</div>' +
      body;
    $('#modal').classList.remove('hidden');
    const b = document.querySelector<HTMLButtonElement>('#modal .close');
    if (b) b.onclick = () => this.closeModal();
  }

  private closeModal(): void {
    $('#modal').classList.add('hidden');
    this.modalType = '';
    if (this.phase === 'paused') this.phase = 'playing';
  }

  private shop(): void {
    this.modal(
      '荒野商店',
      '永久金币 ✦ ' + this.save.coins + ' · 解锁新的可能，战斗属性只在局内获得。',
      '<div class="modal-grid" id="shopItems"></div>',
    );
    const save = this.save;
    $('#shopItems').innerHTML = SHOP_ITEMS.map(
      (x) =>
        '<div class="item"><span>' +
        x.icon +
        '</span><div><b>' +
        x.name +
        '</b><small>' +
        x.desc +
        '</small></div><button data-buy="' +
        x.id +
        '" ' +
        (save[x.type].includes(x.id as never) || save.coins < x.cost ? 'disabled' : '') +
        '>' +
        (save[x.type].includes(x.id as never) ? '已解锁' : '✦ ' + x.cost) +
        '</button></div>',
    ).join('');
    document.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((b) => {
      b.onclick = () => {
        const x = SHOP_ITEMS.find((i) => i.id === b.dataset.buy);
        if (!x) return;
        if (this.save.coins >= x.cost && !this.save[x.type].includes(x.id as never)) {
          this.save.coins -= x.cost;
          this.save[x.type].push(x.id as never);
          this.persist();
          this.shop();
        }
      };
    });
  }

  private codex(): void {
    const all = [
      ...Object.entries(CODEX_MONSTERS).map(([id, v]) => ({
        seen: this.save.seenMonsters.includes(id),
        unlocked: true,
        name: v[0],
        desc: v[1],
        icon: v[2],
      })),
      ...Object.entries(weapons).map(([id, v]) => ({
        seen: this.save.seenWeapons.includes(id as WeaponId),
        unlocked: this.save.weaponPool.includes(id as WeaponId),
        name: v.name,
        desc: v.desc,
        icon: v.icon,
      })),
    ];
    this.modal(
      '荒野图鉴',
      '战斗结束后，本局遇见的怪物与武器会点亮图鉴。',
      '<div class="modal-grid">' +
        all
          .map(
            (x) =>
              '<div class="item"><span>' +
              (x.seen ? x.icon : '🔒') +
              '</span><div><b>' +
              (x.seen ? x.name : x.unlocked ? '？？？' : '未解锁') +
              '</b><small>' +
              (x.seen ? x.desc : x.unlocked ? '等待在荒野中遇见' : '前往商店解锁') +
              '</small></div></div>',
          )
          .join('') +
        '</div>',
    );
  }

  private settings(): void {
    if (this.phase === 'playing') this.phase = 'paused';
    const s = this.save.settings;
    this.modal(
      '设置',
      '调整适合你的游玩体验。',
      '<div class="settings-row">画质 <select id="quality"><option value="low">低</option><option value="medium">中</option><option value="high">高</option></select></div>' +
        '<label class="settings-row">移动端虚拟摇杆 <input id="joystickSetting" type="checkbox" ' +
        (s.joystick ? 'checked' : '') +
        '></label>' +
        '<label class="settings-row">升级 45 秒后自动选择 <input id="autoSetting" type="checkbox" ' +
        (s.auto ? 'checked' : '') +
        '></label>' +
        '<label class="settings-row">音效 <input id="sfxSetting" type="checkbox" ' +
        (s.sfx ? 'checked' : '') +
        '></label>' +
        '<label class="settings-row">背景音乐 <input id="bgmSetting" type="checkbox" ' +
        (s.bgm ? 'checked' : '') +
        '></label>' +
        '<label class="settings-row">音乐音量 <input id="bgmVolume" type="range" min="0" max="1" step="0.05" value="' +
        s.bgmVolume +
        '"></label>' +
        '<label class="settings-row">音效音量 <input id="volume" type="range" min="0" max="1" step="0.05" value="' +
        s.volume +
        '"></label>' +
        '<div class="settings-row"><span>本地存档</span><button class="small-btn" id="resetSave">重置存档</button></div>',
    );
    const qualityEl = $('#quality') as HTMLSelectElement;
    qualityEl.value = s.quality;
    const bind = (id: string, key: keyof typeof s) => {
      const el = $(id) as HTMLInputElement | HTMLSelectElement;
      el.onchange = (e) => {
        const t = e.target as HTMLInputElement;
        (s as Record<string, unknown>)[key] = t.type === 'checkbox' ? t.checked : t.value;
        this.persist();
        this.renderer.setQuality(s.quality);
        this.updateJoystick();
      };
    };
    bind('#quality', 'quality');
    bind('#joystickSetting', 'joystick');
    bind('#autoSetting', 'auto');
    bind('#sfxSetting', 'sfx');
    bind('#bgmSetting', 'bgm');
    bind('#bgmVolume', 'bgmVolume');
    bind('#volume', 'volume');
    $btn('#resetSave').onclick = () => {
      if (
        confirm('确定要重置全部本地存档吗？此操作无法撤销。') &&
        confirm('再次确认：永久金币、解锁和记录都将清除。')
      ) {
        this.saveManager.resetToInitial();
        this.selected = 'warrior';
        this.renderHome();
        this.toast('存档已重置');
      }
    };
  }

  private startGame(): void {
    this.game = createGame(this.selected, this.save);
    this.game.mapId = 'urban';
    this.phase = 'playing';
    this.lastKills = 0;
    this.lastHp = this.game.hp;
    this.requestLandscapeDisplay();
    this.renderer.setMenuMode(false);
    this.renderer.setMap('urban');
    $('#home').classList.add('hidden');
    $('#hud').classList.remove('hidden');
    this.closeModal();
    this.resize();
    this.updateJoystick();
    this.updateHUD();
  }

  /** 开局 urban；满 300 秒或危险等级 ≥8 进入工业区，≥15 进入污染区。 */
  private shiftMap(game: GameState): void {
    let next: MapId = 'urban';
    if (game.difficulty >= 15) next = 'toxic';
    else if (game.t >= 300 || game.difficulty >= 8) next = 'industrial';
    if (game.mapId === next) return;
    game.mapId = next;
    this.renderer.setMap(next);
    this.toast('进入' + maps[next].name);
  }

  private updateJoystick(): void {
    const touch = matchMedia('(pointer:coarse)').matches;
    $('#joystick').classList.toggle('hidden', !(touch && this.save.settings.joystick && this.phase !== 'home'));
  }

  private showUpgrade(): void {
    const game = this.game;
    if (!game || game.dead) return;
    this.phase = 'upgrade';
    this.joy.x = 0;
    this.joy.y = 0;
    $('#stick').style.transform = '';
    this.options = game.upgradeOptions ?? [];
    this.autoLeft = game.autoLeft ?? 45;

    this.modal(
      '选择一项强化',
      '普通 · 稀有 · 史诗 · 传说。幸运越高，越容易遇见高品质强化。',
      '<div class="cards">' +
        this.options
          .map((o, i) => {
            const def =
              o.type === 'weapon' || o.type === 'evolve'
                ? weapons[o.id as WeaponId]
                : o.type === 'passive'
                  ? passives[o.id as keyof typeof passives]
                  : o.type === 'contract'
                    ? contracts.find((c) => c.id === o.id)!
                    : { name: '喘息', icon: '♥', desc: '回复 35 生命', evo: '' };
            const name =
              o.type === 'evolve' && 'evo' in def ? (def as { evo: string }).evo : def.name;
            let desc: string;
            if (o.type === 'weapon') {
              const owned = game.weapons[o.id as WeaponId];
              desc = owned
                ? '提升至 ' +
                  (owned.level + 1) +
                  ' 级，' +
                  (o.id === 'axe' ? '回旋斧数量 +1，并增强伤害与范围。' : '增强伤害与范围。')
                : def.desc +
                  (Object.keys(game.weapons).length >= 6 ? ' 武器已满，选择将替换一把现有武器。' : '');
            } else if (o.type === 'evolve') {
              desc =
                o.id === 'axe'
                  ? '进化后回旋斧数量 +4，并大幅增强威力。'
                  : '进化武器：改变攻击形态并大幅增强威力。';
            } else if (o.type === 'passive') {
              desc = passiveDescription(o.id, o.rarity);
            } else if (o.type === 'heal') {
              desc = '回复 ' + (o.rarity === '史诗' ? 70 : 35) + ' 生命';
            } else desc = def.desc;
            const cardClass =
              o.type === 'contract'
                ? 'contract'
                : o.rarity === '传说'
                  ? 'legendary'
                  : o.rarity === '史诗'
                    ? 'epic'
                    : o.rarity === '稀有'
                      ? 'rare'
                      : '';
            const symbolMarkup =
              o.type === 'weapon' || o.type === 'evolve'
                ? '<span class="symbol weapon-thumb" data-weapon="' + o.id + '" aria-hidden="true"></span>'
                : '<span class="symbol">' + def.icon + '</span>';
            return (
              '<button class="card ' +
              cardClass +
              '" data-choice="' +
              i +
              '">' +
              symbolMarkup +
              '<span class="rarity">' +
              (o.type === 'contract' ? '契约 · ' : '') +
              o.rarity +
              '</span><h3>' +
              name +
              '</h3><p>' +
              desc +
              '</p></button>'
            );
          })
          .join('') +
        '</div><p id="autoCounter" class="build">' +
        (this.save.settings.auto ? '45 秒后自动选择' : '自动选择已关闭') +
        '</p>',
      false,
    );
    document.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((b) => {
      b.onclick = () => this.applyChoice(this.options[+b.dataset.choice!]);
    });
  }

  private applyChoice(choice: UpgradeChoice): void {
    const game = this.game;
    if (!game || this.phase !== 'upgrade') return;
    const result = applyUpgradeChoice(game, choice, this.save);
    if (result.needsReplace) {
      this.modal(
        '替换武器',
        '选择一把已有武器丢弃，或放弃这次奖励。',
        '<div class="modal-grid">' +
          Object.keys(game.weapons)
            .map(
              (id) =>
                '<button class="item" data-replace="' +
                id +
                '"><span>' +
                weapons[id as WeaponId].icon +
                '</span><div><b>' +
                weapons[id as WeaponId].name +
                '</b><small>替换为 ' +
                weapons[choice.id as WeaponId].name +
                '</small></div></button>',
            )
            .join('') +
          '</div><div class="actions"><button class="secondary" id="skipWeapon">放弃奖励</button></div>',
        false,
      );
      document.querySelectorAll<HTMLButtonElement>('[data-replace]').forEach((b) => {
        b.onclick = () => {
          applyUpgradeChoice(
            game,
            { ...choice, replace: b.dataset.replace as WeaponId },
            this.save,
          );
          this.finishUpgradeFlow();
        };
      });
      $btn('#skipWeapon').onclick = () => {
        finishUpgrade(game, this.save);
        this.finishUpgradeFlow();
      };
      return;
    }
    if (result.applied) {
      if (game.dead) {
        this.onDeath();
        return;
      }
      this.finishUpgradeFlow();
    }
  }

  private finishUpgradeFlow(): void {
    sound(750, 0.15, 'sine', this.save);
    this.closeModal();
    const game = this.game;
    if (!game) return;
    if (game.dead) {
      this.onDeath();
      return;
    }
    if (game.phase === 'upgrade') {
      this.phase = 'upgrade';
      this.showUpgrade();
      return;
    }
    this.phase = 'playing';
    this.updateHUD();
  }

  private onDeath(): void {
    const game = this.game;
    if (!game || this.phase === 'dead') return;
    this.phase = 'dead';
    this.persist();
    this.playCombatSounds(game);
    const ws = Object.entries(game.weapons)
      .map(
        ([id, v]) =>
          weapons[id as WeaponId].icon +
          ' ' +
          (v!.evolved ? weapons[id as WeaponId].evo : weapons[id as WeaponId].name) +
          ' Lv.' +
          v!.level,
      )
      .join('　');
    const cs = game.contracts.map((id) => contracts.find((c) => c.id === id)!.name).join('、') || '无';
    const ps =
      Object.entries(game.passives)
        .map(([id, n]) => passives[id as keyof typeof passives].name + ' ×' + n)
        .join('、') || '无';
    const hints: string[] = [];
    if (game.weapons.axe && game.passives.area) hints.push('广域让环绕利斧覆盖更多空间');
    if (game.weapons.missile && game.passives.cool) hints.push('迅捷与追踪飞弹形成远程压制');
    if (game.leech > 0 && game.weapons.aura) hints.push('持续伤害与嗜血相辅相成');

    this.modal(
      '旅程结束',
      '你在荒野中留下了属于自己的痕迹。',
      '<div class="summary-stats"><div><small>存活时间</small><strong>' +
        fmt(game.t) +
        '</strong></div><div><small>总击杀</small><strong>' +
        game.kills +
        '</strong></div><div><small>最高危险等级</small><strong>' +
        game.difficulty +
        '</strong></div><div><small>获得永久金币</small><strong>✦ ' +
        game.coins +
        '</strong></div></div><div class="build"><b>本局武器</b><br>' +
        ws +
        '<br><b>契约</b>　' +
        cs +
        '<br><b>高品质强化</b>　' +
        (game.notable.join('、') || '无') +
        (hints.length ? '<br><b>构筑线索</b>　' + hints.join('；') : '') +
        '<details><summary>查看普通强化</summary>' +
        ps +
        '</details></div><div class="actions"><button class="primary" id="again">再来一局 →</button><button class="secondary" id="homeBtn">返回首页</button></div>',
      false,
    );
    $btn('#again').onclick = () => this.startGame();
    $btn('#homeBtn').onclick = () => this.renderHome();
  }

  private updateHUD(): void {
    const g = this.game;
    if (!g) return;
    $('#level').textContent = 'LV. ' + g.level;
    $('#difficulty').textContent = '危险等级 ' + g.difficulty;
    $('#healthFill').style.width = Math.max(0, Math.min(100, (g.hp / g.maxHp) * 100)) + '%';
    $('#healthText').textContent = Math.ceil(g.hp) + ' / ' + Math.ceil(g.maxHp);
    $('#timer').textContent = fmt(g.t);
    $('#waveText').textContent = '怪物持续涌入';
    $('#runCoins').textContent = String(g.coins);
    $('#xpText').textContent = Math.floor(g.xp) + ' / ' + g.next;
    $('#xpFill').style.width = Math.min(100, (g.xp / g.next) * 100) + '%';
    $('#weaponHud').innerHTML = Object.entries(g.weapons)
      .map(
        ([id, v]) =>
          '<span class="weapon-icon" title="' +
          weapons[id as WeaponId].name +
          '">' +
          weapons[id as WeaponId].icon +
          '<small>' +
          (v!.evolved ? '★' : v!.level) +
          '</small></span>',
      )
      .join('');
    this.updateTargetBar(g);
    this.drawMinimap();
  }

  private ensureTargetBar(): HTMLDivElement {
    if (this.targetBar) return this.targetBar;
    const hud = $('#hud');
    const bar = document.createElement('div');
    bar.id = 'targetBar';
    bar.setAttribute(
      'style',
      [
        'position:absolute',
        'top:8px',
        'left:50%',
        'transform:translateX(-50%)',
        'min-width:200px',
        'max-width:min(360px,52vw)',
        'padding:6px 12px 8px',
        'border-radius:6px',
        'background:rgba(23,26,25,0.82)',
        'border:1px solid rgba(231,124,53,0.35)',
        'z-index:3',
        'pointer-events:none',
        'display:none',
        'flex-direction:column',
        'gap:4px',
        'box-shadow:0 4px 18px rgba(0,0,0,0.35)',
      ].join(';'),
    );
    bar.innerHTML =
      '<div id="targetName" style="font-size:11px;letter-spacing:0.06em;color:#e8dfd0;text-align:center"></div>' +
      '<div style="height:6px;border-radius:3px;background:rgba(0,0,0,0.45);overflow:hidden">' +
      '<div id="targetFill" style="height:100%;width:100%;background:linear-gradient(90deg,#b8a08a,#E77C35);transition:width 0.12s linear"></div>' +
      '</div>';
    hud.appendChild(bar);
    this.targetBar = bar;
    return bar;
  }

  private nearestEliteOrBoss(g: GameState) {
    let best: (typeof g.enemies)[number] | null = null;
    let bestD = Infinity;
    for (const enemy of g.enemies) {
      if (enemy.dead || (enemy.type !== 'elite' && enemy.type !== 'boss')) continue;
      const d = (enemy.x - g.x) ** 2 + (enemy.y - g.y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = enemy;
      }
    }
    return best;
  }

  private updateTargetBar(g: GameState): void {
    const bar = this.ensureTargetBar();
    const target = this.nearestEliteOrBoss(g);
    if (!target) {
      bar.style.display = 'none';
      return;
    }
    const meta = CODEX_MONSTERS[target.type];
    const name = meta?.[0] ?? target.type;
    const phase = (target as SimulationEnemy).phase;
    const phaseLabel =
      target.type === 'boss' && phase && phase > 1 ? ' · 阶段 ' + phase : '';
    const nameEl = document.querySelector<HTMLElement>('#targetName');
    const fillEl = document.querySelector<HTMLElement>('#targetFill');
    if (nameEl) nameEl.textContent = name + phaseLabel;
    if (fillEl) {
      const pct = Math.max(0, Math.min(100, (target.hp / Math.max(1, target.maxHp)) * 100));
      fillEl.style.width = pct + '%';
      fillEl.style.background =
        target.type === 'boss'
          ? 'linear-gradient(90deg,#c45a28,#E77C35)'
          : 'linear-gradient(90deg,#8a7764,#b8a08a)';
    }
    bar.style.display = 'flex';
  }

  /** 2D 小地图：玩家居中，仅标精英 / Boss（非 3D 画面冒充） */
  private drawMinimap(): void {
    const canvas = document.querySelector<HTMLCanvasElement>('#minimap');
    if (!canvas) return;
    const g = this.game;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = 120;
    ctx.clearRect(0, 0, size, size);
    if (!g || this.phase === 'home') return;

    const scale = 0.065;
    const halfRange = size / (2 * scale);
    const cx = size / 2;
    const cy = size / 2;

    ctx.fillStyle = 'rgba(23, 26, 25, 0.88)';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(231, 124, 53, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, size - 1, size - 1);

    ctx.strokeStyle = 'rgba(231, 124, 53, 0.12)';
    ctx.beginPath();
    ctx.arc(cx, cy, 28, 0, Math.PI * 2);
    ctx.stroke();

    for (const enemy of g.enemies) {
      if (enemy.dead || (enemy.type !== 'elite' && enemy.type !== 'boss')) continue;
      const dx = enemy.x - g.x;
      const dy = enemy.y - g.y;
      if (Math.abs(dx) > halfRange || Math.abs(dy) > halfRange) continue;
      const px = cx + dx * scale;
      const py = cy + dy * scale;
      ctx.fillStyle = enemy.type === 'boss' ? '#E77C35' : '#b8a08a';
      const r = enemy.type === 'boss' ? 4.5 : 3;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#d1ef7a';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#E77C35';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  private eliteBossKillBursts(game: GameState, tracked: Array<{ ref: Enemy; x: number; y: number; kind: 'elite' | 'boss' }>): KillBurstEvent[] {
    const bursts: KillBurstEvent[] = [];
    for (const snap of tracked) {
      if (snap.ref.dead || !game.enemies.includes(snap.ref)) {
        bursts.push({ x: snap.x, y: snap.y, kind: snap.kind });
      }
    }
    return bursts;
  }

  private trackEliteBoss(game: GameState): Array<{ ref: Enemy; x: number; y: number; kind: 'elite' | 'boss' }> {
    const tracked: Array<{ ref: Enemy; x: number; y: number; kind: 'elite' | 'boss' }> = [];
    for (const enemy of game.enemies) {
      if (enemy.dead || (enemy.type !== 'elite' && enemy.type !== 'boss')) continue;
      tracked.push({ ref: enemy, x: enemy.x, y: enemy.y, kind: enemy.type });
    }
    return tracked;
  }

  private playCombatSounds(game: GameState): void {
    if (game.kills > this.lastKills) {
      sound(180 + Math.random() * 100, 0.025, 'sine', this.save);
      this.lastKills = game.kills;
    }
    if (game.hp < this.lastHp && !game.dead) {
      sound(120, 0.1, 'sawtooth', this.save);
    }
    this.lastHp = game.hp;
  }

  private viewport(): Viewport {
    return { w: this.w, h: this.h };
  }

  resize(): void {
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    const mobile = matchMedia('(pointer:coarse)').matches;
    const viewportHeight = innerHeight;
    const rotated = mobile && viewportHeight > innerWidth && this.phase !== 'home';
    this.w = rotated ? viewportHeight : innerWidth;
    this.h = rotated ? innerWidth : viewportHeight;
    this.renderer.resize(this.w, this.h, this.dpr);
    const small = !mobile && (innerWidth < 600 || viewportHeight < 380);
    document.body.classList.toggle('rotate-fallback', rotated);
    document.body.classList.remove('handheld-portrait');
    $('#orientation').classList.add('hidden');
    $('#smallWindow').classList.toggle('hidden', !small);
    this.blocked = small;
    this.updateJoystick();
  }

  private moveJoy(e: PointerEvent): void {
    const joystick = $('#joystick');
    const r = joystick.getBoundingClientRect();
    let x = e.clientX - (r.left + r.width / 2);
    let y = e.clientY - (r.top + r.height / 2);
    if (document.body.classList.contains('rotate-fallback')) {
      const physicalX = x;
      x = y;
      y = -physicalX;
    }
    const m = Math.hypot(x, y);
    const limit = 33;
    if (m > limit) {
      x = (x / m) * limit;
      y = (y / m) * limit;
    }
    this.joy.x = x / limit;
    this.joy.y = y / limit;
    $('#stick').style.transform = 'translate(' + x + 'px,' + y + 'px)';
  }

  private frame(now: number): void {
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;

    if (this.toastTime > 0) {
      this.toastTime -= dt;
      if (this.toastTime <= 0) $('#toast').classList.add('hidden');
    }

    if (!document.hidden && !this.blocked) {
      const game = this.game;
      if (this.phase === 'playing' && game) {
        const prevPhase = game.phase;
        const eliteSnap = this.trackEliteBoss(game);
        step(
          game,
          dt,
          { keys: this.keys, joy: { x: this.joy.x, y: this.joy.y } },
          this.viewport(),
          this.save,
        );
        const killBursts = this.eliteBossKillBursts(game, eliteSnap);
        if (!game.dead) this.shiftMap(game);
        musicBeat(game, this.save);
        this.playCombatSounds(game);
        this.updateHUD();
        this.renderer.sync(game, this.selected, killBursts);

        if (game.dead) {
          this.onDeath();
        } else if (game.phase === 'upgrade' && (prevPhase !== 'upgrade' || this.modalType !== '选择一项强化')) {
          if (prevPhase !== 'upgrade') sound(640, 0.16, 'sine', this.save);
          this.showUpgrade();
        }
      } else if (this.phase === 'upgrade' && this.save.settings.auto && this.modalType === '选择一项强化') {
        this.autoLeft -= dt;
        const counter = $('#autoCounter');
        if (counter) counter.textContent = Math.ceil(this.autoLeft) + ' 秒后自动选择';
        if (this.autoLeft <= 0 && this.options.length) {
          this.toast('已自动选择');
          this.applyChoice(this.options[Math.floor(Math.random() * this.options.length)]);
        }
        if (game) this.renderer.sync(game, this.selected);
      } else if (game && this.phase !== 'home') {
        this.renderer.sync(game, this.selected);
      }
    }

    this.renderer.render(dt, now);
    this.fpsOverlay.tick(
      dt,
      this.phase === 'playing' && this.game ? this.game : null,
    );

    requestAnimationFrame(this.frameBound);
  }
}