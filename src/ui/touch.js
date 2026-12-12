// Mobile controls: a floating left stick and multi-touch action buttons, mapped to the same Input
// state as keyboard, mouse and gamepad. Modal pages and page visibility always release held input.

const el = (tag, cls, html) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (html !== undefined) node.innerHTML = html;
  return node;
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class TouchControls {
  constructor(game) {
    this.game = game;
    this.input = game.input;
    this.enabled = false;
    this.visible = false;
    this.modal = false;
    this.stickId = null;
    this.stickOrigin = { x: 0, y: 0 };
    this.buttons = {};

    this.root = el('div', 'tc-root');
    this.root.id = 'touch-controls';
    this.root.setAttribute('aria-label', '触屏飞行控制');
    this.root.setAttribute('aria-hidden', 'true');

    this.stickZone = el('div', 'tc-stick-zone');
    this.stickZone.setAttribute('aria-label', '转向与升降摇杆');
    this.stick = el('div', 'tc-stick');
    this.knob = el('div', 'tc-knob');
    this.stick.appendChild(this.knob);
    this.stickZone.appendChild(this.stick);
    this.root.appendChild(this.stickZone);

    const panel = el('div', 'tc-buttons');
    this._button({ id: 'trick', label: '剑翻', hint: '十缕剑意', kind: 'tap', code: 'KeyQ' }, panel);
    this._button({ id: 'brake', label: '缓速', hint: '双击降落', kind: 'hold', code: 'Space' }, panel);
    this._button({ id: 'boost', label: '剑气', hint: '按住', kind: 'hold', code: 'ShiftLeft' }, panel);
    this.root.appendChild(panel);

    const tools = el('div', 'tc-tools');
    this._button({ id: 'camera', label: '视角', kind: 'tap', code: 'KeyC' }, tools, true);
    this._button({ id: 'journal', label: '手札', kind: 'action', action: (g) => g.places?.journal?.toggle(true) }, tools, true);
    this._button({ id: 'mute', label: '音效', kind: 'tap', code: 'KeyM' }, tools, true);
    this.root.appendChild(tools);

    this.stickZone.addEventListener('pointerdown', (e) => this.stickDown(e));
    this.stickZone.addEventListener('pointermove', (e) => this.stickMove(e));
    this.stickZone.addEventListener('pointerup', (e) => this.stickUp(e));
    this.stickZone.addEventListener('pointercancel', (e) => this.stickUp(e));
    this.stickZone.addEventListener('lostpointercapture', (e) => this.stickUp(e));
    this.stickZone.addEventListener('contextmenu', (e) => e.preventDefault());
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.body.appendChild(this.root);

    window.addEventListener('blur', () => this.reset());
    window.addEventListener('pagehide', () => this.reset());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.reset(); });
  }

  _button(def, parent, utility = false) {
    const button = el('button', `tc-btn tc-${def.id}${utility ? ' tc-utility' : ''}`,
      `<span>${def.label}</span>${def.hint ? `<small>${def.hint}</small>` : ''}`);
    button.type = 'button';
    button.dataset.action = def.id;
    button.setAttribute('aria-label', def.hint ? `${def.label}，${def.hint}` : def.label);
    button._def = def;
    button._pid = null;
    button.addEventListener('pointerdown', (e) => this.press(e, button));
    button.addEventListener('pointerup', (e) => this.release(e, button));
    button.addEventListener('pointercancel', (e) => this.release(e, button));
    button.addEventListener('lostpointercapture', (e) => this.release(e, button));
    button.addEventListener('contextmenu', (e) => e.preventDefault());
    this.buttons[def.id] = button;
    parent.appendChild(button);
  }

  show() {
    this.visible = true;
    this.enabled = !this.modal;
    this.root.classList.add('on');
    this.root.setAttribute('aria-hidden', String(this.modal));
    this.update();
  }

  hide() {
    this.visible = false;
    this.enabled = false;
    this.root.classList.remove('on');
    this.root.setAttribute('aria-hidden', 'true');
    this.reset();
  }

  /** Hide flight input above the journal without losing the user's place or settings. */
  setModal(on) {
    this.modal = !!on;
    this.enabled = this.visible && !this.modal;
    this.root.classList.toggle('modal', this.modal);
    this.root.setAttribute('aria-hidden', String(this.modal || !this.visible));
    this.reset();
  }

  update() {
    const trick = this.game.gameplay?.trick;
    if (trick && this.buttons.trick) {
      const state = !trick.unlocked ? 'locked' : trick.active || trick.cool > 0 ? 'cool' : 'ready';
      if (this.buttons.trick.dataset.state !== state) this.buttons.trick.dataset.state = state;
      this.buttons.trick.classList.toggle('cool', state === 'cool');
      this.buttons.trick.classList.toggle('locked', state === 'locked');
    }
    if (this.buttons.mute) {
      const muted = !!this.game.sound?.muted;
      this.buttons.mute.classList.toggle('muted', muted);
      this.buttons.mute.setAttribute('aria-pressed', String(muted));
      this.buttons.mute.querySelector('span').textContent = muted ? '静音' : '音效';
    }
  }

  press(e, button) {
    if (!this.enabled || button._pid !== null) return;
    e.preventDefault(); e.stopPropagation();
    const def = button._def;
    if (def.id === 'trick' && !this.game.gameplay?.trick?.unlocked) {
      this.game.toast?.('集齐十缕剑意后可施展剑翻滚');
      return;
    }
    button._pid = e.pointerId;
    button.setPointerCapture?.(e.pointerId);
    button.classList.add('active');
    if (def.kind === 'hold') this.input.touchDown(def.code);
    else if (def.kind === 'tap') this.input.touchTap(def.code);
    else def.action?.(this.game);
  }

  release(e, button, force = false) {
    if (!force && (button._pid === null || e.pointerId !== button._pid)) return;
    e.preventDefault?.(); e.stopPropagation?.();
    const def = button._def;
    if (def.kind === 'hold') this.input.touchUp(def.code);
    button._pid = null;
    button.classList.remove('active');
  }

  stickDown(e) {
    if (!this.enabled || this.stickId !== null) return;
    e.preventDefault(); e.stopPropagation();
    this.stickId = e.pointerId;
    const zone = this.stickZone.getBoundingClientRect();
    const radius = (this.stick.offsetWidth || 126) / 2;
    const x = clamp(e.clientX, zone.left + radius + 6, zone.right - radius - 6);
    const y = clamp(e.clientY, zone.top + radius + 6, zone.bottom - radius - 6);
    this.stickOrigin = { x, y };
    this.stick.style.left = `${x - zone.left - radius}px`;
    this.stick.style.top = `${y - zone.top - radius}px`;
    this.stick.style.bottom = 'auto';
    this.stick.classList.add('engaged');
    this.stickZone.setPointerCapture?.(e.pointerId);
    this.stickMove(e);
  }

  stickMove(e) {
    if (this.stickId !== e.pointerId) return;
    e.preventDefault();
    const radius = this.stick.clientWidth / 2;
    let dx = (e.clientX - this.stickOrigin.x) / radius;
    let dy = (e.clientY - this.stickOrigin.y) / radius;
    const length = Math.hypot(dx, dy);
    if (length > 1) { dx /= length; dy /= length; }
    const dead = 0.09;
    const magnitude = clamp((Math.min(1, Math.hypot(dx, dy)) - dead) / (1 - dead), 0, 1);
    const direction = Math.hypot(dx, dy) || 1;
    const response = magnitude ** 1.12;
    this.input.setTouch(dx / direction * response, -dy / direction * response);
    this.knob.style.transform = `translate(calc(-50% + ${dx * radius * 0.58}px), calc(-50% + ${dy * radius * 0.58}px))`;
  }

  stickUp(e) {
    if (this.stickId === null || e.pointerId !== this.stickId) return;
    e.preventDefault?.();
    this.stickId = null;
    this.input.setTouch(0, 0);
    this.knob.style.transform = 'translate(-50%, -50%)';
    this.stick.classList.remove('engaged');
    this.stick.style.left = this.stick.style.top = this.stick.style.bottom = '';
  }

  reset() {
    if (this.stickId !== null) {
      this.stickId = null;
      this.input.setTouch(0, 0);
      this.knob.style.transform = 'translate(-50%, -50%)';
      this.stick.classList.remove('engaged');
      this.stick.style.left = this.stick.style.top = this.stick.style.bottom = '';
    }
    for (const button of Object.values(this.buttons)) this.release({ pointerId: button._pid }, button, true);
  }
}
