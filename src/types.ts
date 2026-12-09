export type Operation = 'add' | 'sub' | 'mul' | 'div';
export type Operations = Record<Operation, boolean>;
export type Operand = 'add_left' | 'add_right' | 'mul_left' | 'mul_right';
export type RangeKey = `${Operand}_${'min' | 'max'}`;
export type Ranges = Record<RangeKey, number>;
export type GameOptions = Operations & Ranges & { duration: number };

export interface ProblemLog {
  problem: string;
  answer: number;
  timeMs: number;
  entry: string[] | null;
  op: Operation;
  keystrokes: number;
  errors: number;
  pasted: boolean;
}

export interface RoundResult {
  score: number;
  duration: number;
  problemLog: ProblemLog[];
}

export interface TestRecord {
  id: string;
  ts: number;
  duration: number;
  score: number;
  solved: number;
  ops: Operations;
  ranges: Partial<Ranges>;
  keystrokes: number | null;
  errors: number | null;
  accuracy: number | null;
  qpm: number;
  totalTimeMs: number | null;
  avgMs: number | null;
  consistency: number | null;
  problems: (ProblemLog & { solved: boolean })[];
  imported?: boolean;
}

export type Metric = 'score' | 'qpm' | 'accuracy' | 'avgMs';
export type ColorSlot = 'accent' | 'trend' | 'avg' | 'dot';
