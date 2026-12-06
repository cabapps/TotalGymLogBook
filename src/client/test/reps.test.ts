import { describe, expect, it, vi } from 'vitest';

import {
  MAX_REPS,
  MAX_SPOKEN_JUMP,
  MIN_REP_MS,
  RepCounter,
  type RepEvent,
} from '../src/reps/counter.js';
import { highestSpokenNumber, parseSpokenNumbers } from '../src/reps/numerals.js';

const increment = (at: number): RepEvent => ({
  kind: 'increment',
  sourceId: 'motion',
  at,
  confidence: 1,
});

const spoken = (count: number, at = 0): RepEvent => ({
  kind: 'count',
  sourceId: 'voice',
  at,
  count,
  confidence: 1,
});

describe('RepCounter — increments', () => {
  it('counts one rep per event', () => {
    const counter = new RepCounter();
    counter.accept(increment(0));
    counter.accept(increment(2000));
    counter.accept(increment(4000));
    expect(counter.count).toBe(3);
  });

  it('rejects reps faster than a Total Gym rep can be', () => {
    const counter = new RepCounter();
    counter.accept(increment(0));
    counter.accept(increment(MIN_REP_MS - 1));
    expect(counter.count).toBe(1);
  });

  it('coalesces two sources reporting the same rep', () => {
    const counter = new RepCounter();
    counter.accept({ kind: 'increment', sourceId: 'motion', at: 1000, confidence: 1 });
    counter.accept({ kind: 'increment', sourceId: 'stats', at: 1120, confidence: 1 });
    expect(counter.count).toBe(1);
  });

  it('notifies on change', () => {
    const onChange = vi.fn();
    const counter = new RepCounter(onChange);
    counter.accept(increment(0));
    counter.accept(increment(10)); // rejected, so no second call
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(1);
  });
});

describe('RepCounter — spoken counts', () => {
  it('takes the number spoken', () => {
    const counter = new RepCounter();
    counter.accept(spoken(1));
    counter.accept(spoken(2));
    counter.accept(spoken(3));
    expect(counter.count).toBe(3);
  });

  it('self-heals over dropped words', () => {
    // "one, two, three, four, five" with the middle three misheard as nothing. The count still
    // lands correctly, which is the entire reason voice reports totals rather than events.
    const counter = new RepCounter();
    counter.accept(spoken(1));
    counter.accept(spoken(4));
    expect(counter.count).toBe(4);
  });

  it('never goes backwards', () => {
    // Counted up to five legitimately -- a cold counter cannot jump straight to five, which
    // the "will not start mid-air" case below pins down separately.
    const counter = new RepCounter();
    for (const n of [1, 2, 3, 4, 5]) counter.accept(spoken(n));
    expect(counter.count).toBe(5);

    counter.accept(spoken(2));
    expect(counter.count).toBe(5);
  });

  it('rejects a wild jump, which is what a misheard number looks like', () => {
    // "four" heard as "forty" is the classic. Bounded, so it does nothing.
    const counter = new RepCounter();
    counter.accept(spoken(3));
    counter.accept(spoken(40));
    expect(counter.count).toBe(3);
  });

  it('accepts a jump right up to the limit', () => {
    const counter = new RepCounter();
    counter.accept(spoken(MAX_SPOKEN_JUMP));
    expect(counter.count).toBe(MAX_SPOKEN_JUMP);
  });

  it('will not start mid-air', () => {
    // Counting starts at one. A first utterance of "twelve" is a misrecognition, not a rep.
    const counter = new RepCounter();
    counter.accept(spoken(12));
    expect(counter.count).toBe(0);
  });

  it('follows a manual correction', () => {
    // Rule 3: manual stays live. Tap to 5, say six, get six.
    const counter = new RepCounter();
    counter.setCount(5);
    counter.accept(spoken(6));
    expect(counter.count).toBe(6);
  });

  it('caps at a plausible number of reps', () => {
    const counter = new RepCounter();
    counter.setCount(MAX_REPS);
    counter.accept(spoken(MAX_REPS + 1));
    expect(counter.count).toBe(MAX_REPS);
  });

  it('counts rejections so a noisy source is visible', () => {
    const counter = new RepCounter();
    counter.accept(spoken(1));
    counter.accept(spoken(90));
    counter.accept(spoken(91));
    expect(counter.stats).toEqual({ accepted: 1, rejected: 2 });
  });
});

describe('parseSpokenNumbers', () => {
  it('reads digits', () => {
    expect(parseSpokenNumbers('1 2 3')).toEqual([1, 2, 3]);
  });

  it('reads words', () => {
    expect(parseSpokenNumbers('one two three')).toEqual([1, 2, 3]);
  });

  it('reads compounds', () => {
    expect(parseSpokenNumbers('twenty one')).toEqual([21]);
    expect(parseSpokenNumbers('twenty-one')).toEqual([21]);
  });

  it('reads a bare tens word', () => {
    expect(parseSpokenNumbers('thirty and then')).toEqual([30]);
  });

  it('survives what counting under load actually sounds like', () => {
    expect(highestSpokenNumber('won too free')).toBe(3);
    expect(highestSpokenNumber('for')).toBe(4);
    expect(highestSpokenNumber('ate')).toBe(8);
  });

  it('ignores speech with no numbers in it', () => {
    expect(highestSpokenNumber('come on, keep going')).toBeUndefined();
  });

  it('takes the highest, not the last, because interim results get revised', () => {
    expect(highestSpokenNumber('seven six')).toBe(7);
  });
});
