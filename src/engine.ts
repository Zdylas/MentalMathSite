import type { GameOptions, Operand, Operation, ProblemLog, RoundResult } from './types';

interface Problem {
  prettyProblem: string;
  plainProblem: string;
  answer: number;
  op: Operation;
}

interface GameHooks {
  onProblem?: (problem: Problem) => void;
  onScore?: (score: number) => void;
  onTimeLeft?: (seconds: number) => void;
  onFinish?: (result: RoundResult) => void;
}

/* ------------------------------------------------------------------
   engine.ts - the arithmetic drill itself.

   This is a faithful port of the original client logic served from
   arithmetic.zetamac.com/dist/app.js (v=2):

     * identical random number generator and operand ranges
     * identical problem generators (add / sub / mul / div)
     * identical "reverse" behaviour for subtraction and division
     * identical input validation (paste, non numeric, over-long input)
     * identical accept rule: the typed value must match the answer
       exactly, so an answer is submitted the moment it is complete
     * identical timer semantics and scoring

   The only additions are read-only bookkeeping (per problem keystroke
   counts, error counts and operation tags) used for the stats page.
   ------------------------------------------------------------------ */

function rand(n: number) {
  return Math.floor(Math.random() * n);
}

function randGen(min: number, max: number) {
  return function () {
    return min + rand(max - min + 1);
  };
}

/* longest common prefix length */
function lcp(a: string, b: string) {
  var i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/**
 * createGame(options, hooks) -> game
 *
 * options: {add, sub, mul, div, add_left_min, add_left_max,
 *            add_right_min, add_right_max, mul_left_min, mul_left_max,
 *            mul_right_min, mul_right_max, duration}
 * hooks:   {onProblem, onScore, onTimeLeft, onFinish}
 */
function createGame(options: GameOptions, hooks: GameHooks = {}) {

  const genTypes = ['add_left', 'add_right', 'mul_left', 'mul_right'] as const;
  const randGens = {} as Record<Operand, () => number>;
  genTypes.forEach(function (type) {
    randGens[type] = randGen(Number(options[`${type}_min`]), Number(options[`${type}_max`]));
  });

  function pg_add(): Problem {
    var left = randGens[genTypes[0]]();
    var right = randGens[genTypes[1]]();
    return {
      prettyProblem: left + ' + ' + right,
      plainProblem: left + ' + ' + right,
      answer: left + right,
      op: 'add',
    };
  }

  function pg_sub(): Problem {
    var first = randGens[genTypes[0]]();
    var second = randGens[genTypes[1]]();
    var left = first + second;
    var right = first;
    return {
      prettyProblem: left + ' – ' + right,
      plainProblem: left + ' - ' + right,
      answer: left - right,
      op: 'sub',
    };
  }

  function pg_mul(): Problem {
    var left = randGens[genTypes[2]]();
    var right = randGens[genTypes[3]]();
    return {
      prettyProblem: left + ' × ' + right,
      plainProblem: left + ' * ' + right,
      answer: left * right,
      op: 'mul',
    };
  }

  function pg_div(): Problem | undefined {
    var first = randGens[genTypes[2]]();
    var second = randGens[genTypes[3]]();
    if (first !== 0) {
      var left = first * second;
      var right = first;
      return {
        prettyProblem: left + ' ÷ ' + right,
        plainProblem: left + ' / ' + right,
        answer: left / right,
        op: 'div',
      };
    }
  }

  const pgs: (() => Problem | undefined)[] = [];
  if (options.add) pgs.push(pg_add);
  if (options.sub) pgs.push(pg_sub);
  if (options.mul) pgs.push(pg_mul);
  if (options.div) pgs.push(pg_div);

  if (pgs.length === 0) {
    throw new Error('At least one operation must be enabled.');
  }

  function problemGen() {
    let genned: Problem | undefined;
    var guard = 0;
    while (genned == null) {
      if (++guard > 100000) {
        throw new Error('Could not generate a problem. Check the multiplication range.');
      }
      genned = pgs[rand(pgs.length)]();
    }
    return genned;
  }

  let genned: Problem;
  let thisProblemLog: ProblemLog;
  var problemStartTime = Date.now();
  var startTime = problemStartTime;
  var correct_ct = 0;
  const problemLog: ProblemLog[] = [];
  let timer: number | null = null;
  var finished = false;
  var duration = options.duration || 120;

  function problemGeng() {
    genned = problemGen();
    thisProblemLog = {
      problem: genned.plainProblem,
      answer: genned.answer,
      entry: [],
      timeMs: -1,
      op: genned.op,
      keystrokes: 0,
      errors: 0,
      pasted: false,
    };
    if (hooks.onProblem) hooks.onProblem(genned);
  }

  /* read-only accuracy bookkeeping (not part of the original game) */
  function trackKeys(prevValue: string, value: string) {
    var p = (prevValue || '').trim();
    var c = (value || '').trim();
    var added = c.length - p.length;
    if (added <= 0) return; // backspace / deletion
    var answerStr = String(genned.answer);
    var prevLcp = lcp(p, answerStr);
    var curLcp = lcp(c, answerStr);
    var pasted = added > 1;
    thisProblemLog.keystrokes += added;
    if (pasted || curLcp <= prevLcp) {
      thisProblemLog.errors += added;
      if (pasted) thisProblemLog.pasted = true;
    }
  }

  function handleInput(value: string, prevValue: string) {
    if (finished) return;

    if (thisProblemLog.entry) {
      var lastEntry = thisProblemLog.entry[thisProblemLog.entry.length - 1] || '';
      if (
        value.length - lastEntry.length > 1 || // paste
        /[^-\d\s]/.test(value) || // non numeric
        lastEntry.length >= 2 + String(genned.answer).length // too long
      ) {
        thisProblemLog.entry = null;
      } else {
        thisProblemLog.entry.push(value);
      }
    }

    trackKeys(prevValue, value);

    if (value.trim() === String(genned.answer)) {
      var now = Date.now();
      thisProblemLog.timeMs = now - problemStartTime;
      problemLog.push(thisProblemLog);
      problemStartTime = now;
      problemGeng();
      correct_ct += 1;
      if (hooks.onScore) hooks.onScore(correct_ct);
    }
  }

  function finish() {
    if (finished) return;
    finished = true;
    if (timer) clearInterval(timer);
    timer = null;
    problemLog.push(thisProblemLog);
    if (hooks.onFinish) {
      hooks.onFinish({
        score: correct_ct,
        duration: duration,
        problemLog: problemLog.slice(),
      });
    }
  }

  function tick() {
    var d = duration - Math.floor((Date.now() - startTime) / 1000);
    if (hooks.onTimeLeft) hooks.onTimeLeft(d);
    if (d <= 0) finish();
  }

  function start() {
    problemGeng();
    if (hooks.onTimeLeft) hooks.onTimeLeft(duration);
    timer = window.setInterval(tick, 1000);
  }

  function destroy() {
    if (timer) clearInterval(timer);
    timer = null;
    finished = true;
  }

  return {
    start: start,
    destroy: destroy,
    handleInput: handleInput,
    getScore: function () {
      return correct_ct;
    },
  };
}

export const engine = { createGame: createGame, rand: rand };
