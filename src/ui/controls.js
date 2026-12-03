export class DriveControls {
  constructor() {
    this.keys = new Set();
    this.touch = {
      left: false,
      right: false,
      gas: false,
      brake: false,
      handbrake: false
    };

    this.tiltEnabled = false;
    this.tiltSteer = 0;

    this.onToggle4wd = null;
    this.onToggleLights = null;
    this.onHorn = null;
    this.onRecover = null;
    this.onCamera = null;

    this.bindKeyboard();
    this.bindTouchButtons();
    this.bindGyro();
  }

  bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      const code = e.code;
      this.keys.add(code);

      if (e.repeat) return;
      if (code === 'KeyF') this.onToggle4wd?.();
      if (code === 'KeyL') this.onToggleLights?.();
      if (code === 'KeyH') this.onHorn?.();
      if (code === 'KeyR') this.onRecover?.();
      if (code === 'KeyC') this.onCamera?.();
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  bindTouchButtons() {
    const holdMap = [
      ['btn-left', 'left'],
      ['btn-right', 'right'],
      ['btn-gas', 'gas'],
      ['btn-brake', 'brake'],
      ['btn-handbrake', 'handbrake']
    ];

    for (const [id, prop] of holdMap) {
      const el = document.getElementById(id);
      if (!el) continue;

      const activePointers = new Set();

      const updateState = () => {
        this.touch[prop] = activePointers.size > 0;
        el.classList.toggle('active', activePointers.size > 0);
      };

      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        activePointers.add(e.pointerId);
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        updateState();
      });

      const release = (e) => {
        activePointers.delete(e.pointerId);
        updateState();
      };

      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('lostpointercapture', release);
    }

    const tapActions = [
      ['btn-4wd', () => this.onToggle4wd?.()],
      ['btn-lights', () => this.onToggleLights?.()],
      ['btn-horn', () => this.onHorn?.()],
      ['btn-recover', () => this.onRecover?.()],
      ['btn-cam', () => this.onCamera?.()]
    ];

    for (const [id, fn] of tapActions) {
      const el = document.getElementById(id);
      if (!el) continue;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        fn();
      });
    }
  }

  bindGyro() {
    window.addEventListener('deviceorientation', (e) => {
      if (!this.tiltEnabled) return;
      const angle = window.innerWidth > window.innerHeight ? (e.beta ?? 0) : (e.gamma ?? 0);
      const deadzone = 4;
      if (Math.abs(angle) < deadzone) {
        this.tiltSteer = 0;
      } else {
        const clamped = Math.max(-35, Math.min(35, angle));
        this.tiltSteer = -clamped / 35;
      }
    });
  }

  setTiltEnabled(enabled) {
    this.tiltEnabled = enabled;
    if (!enabled) this.tiltSteer = 0;
  }

  getInput() {
    const forward =
      this.touch.gas || this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const backward =
      this.touch.brake || this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const left =
      this.touch.left || this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const right =
      this.touch.right || this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const handbrake =
      this.touch.handbrake || this.keys.has('Space');

    let steer = 0;
    if (left) steer += 1;
    if (right) steer -= 1;
    if (steer === 0 && this.tiltEnabled) {
      steer = this.tiltSteer;
    }

    return {
      throttle: forward ? 1 : 0,
      brake: backward ? 1 : 0,
      steer,
      handbrake
    };
  }
}
