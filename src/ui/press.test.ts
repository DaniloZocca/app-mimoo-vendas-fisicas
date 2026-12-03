// Toque e toque longo do card (passo 1.5): o +1 só no clique completo; toque longo (~450 ms)
// cancelado por movimento > 10 px, rolagem ou pointercancel; soltar depois dele não soma.
import { describe, expect, it } from 'vitest';
import { createPress, LONG_PRESS_MS, MOVE_TOLERANCE_PX, type Schedule } from './press';

/** Relógio manual: guarda o timer para o teste disparar quando quiser. */
function manualSchedule(): {
  schedule: Schedule;
  fire: () => void;
  pending: () => boolean;
  delays: number[];
} {
  let timer: (() => void) | null = null;
  const delays: number[] = [];
  return {
    schedule: (fn, ms) => {
      timer = fn;
      delays.push(ms);
      return () => {
        timer = null;
      };
    },
    fire: () => {
      const fn = timer;
      timer = null;
      fn?.();
    },
    pending: () => timer !== null,
    delays,
  };
}

function setup() {
  const clock = manualSchedule();
  const calls: string[] = [];
  const press = createPress({
    onTap: () => calls.push('tap'),
    onLongPress: () => calls.push('long'),
    schedule: clock.schedule,
  });
  return { clock, calls, press };
}

const at = (x: number, y: number) => ({ clientX: x, clientY: y });

describe('createPress', () => {
  it('toque normal: o +1 vem só no click, nunca no pointerdown', () => {
    const { calls, press, clock } = setup();
    press.pointerDown(at(10, 10));
    expect(calls).toEqual([]);
    press.pointerUp();
    expect(calls).toEqual([]);
    expect(clock.pending()).toBe(false);
    press.click();
    expect(calls).toEqual(['tap']);
  });

  it(`toque longo dispara em ${String(LONG_PRESS_MS)} ms e o click ao soltar não soma`, () => {
    const { calls, press, clock } = setup();
    press.pointerDown(at(10, 10));
    expect(clock.delays).toEqual([LONG_PRESS_MS]);
    clock.fire();
    expect(calls).toEqual(['long']);
    press.pointerUp();
    press.click();
    expect(calls).toEqual(['long']);
    // O próximo toque volta ao normal.
    press.pointerDown(at(10, 10));
    press.pointerUp();
    press.click();
    expect(calls).toEqual(['long', 'tap']);
  });

  it(`mexer até ${String(MOVE_TOLERANCE_PX)} px não cancela; mais que isso cancela o longo e o +1`, () => {
    const { calls, press, clock } = setup();
    press.pointerDown(at(100, 100));
    press.pointerMove(at(106, 108)); // 10 px exatos
    expect(clock.pending()).toBe(true);
    press.pointerMove(at(108, 108)); // 11,3 px
    expect(clock.pending()).toBe(false);
    clock.fire();
    press.pointerUp();
    press.click();
    expect(calls).toEqual([]);
  });

  it('rolar a grade (scroll) com o dedo no card não soma nem abre o longo', () => {
    const { calls, press, clock } = setup();
    press.pointerDown(at(50, 50));
    press.scroll();
    expect(clock.pending()).toBe(false);
    press.click();
    expect(calls).toEqual([]);
  });

  it('pointercancel (o navegador assumiu a rolagem) cancela', () => {
    const { calls, press } = setup();
    press.pointerDown(at(50, 50));
    press.pointerCancel();
    press.click();
    expect(calls).toEqual([]);
  });

  it('click sem pointerdown (teclado, leitor de tela) soma +1', () => {
    const { calls, press } = setup();
    press.click();
    press.click();
    expect(calls).toEqual(['tap', 'tap']);
  });

  it('scroll e move sem toque em andamento não fazem nada', () => {
    const { calls, press } = setup();
    press.scroll();
    press.pointerMove(at(500, 500));
    press.pointerCancel();
    press.pointerUp();
    press.click();
    expect(calls).toEqual(['tap']);
  });

  it('sem onLongPress: segurar e soltar vira toque normal', () => {
    const clock = manualSchedule();
    const calls: string[] = [];
    const press = createPress({ onTap: () => calls.push('tap'), schedule: clock.schedule });
    press.pointerDown(at(0, 0));
    expect(clock.pending()).toBe(false);
    press.pointerUp();
    press.click();
    expect(calls).toEqual(['tap']);
  });

  it('dispose cancela o timer pendente', () => {
    const { press, clock } = setup();
    press.pointerDown(at(0, 0));
    press.dispose();
    expect(clock.pending()).toBe(false);
  });
});
