import type { Segment } from './types';

/** Objective, deterministic numbers computed from the transcript (no AI involved). */
export interface CallMetrics {
  labeled: boolean;
  youTalkPct: number;
  themTalkPct: number;
  youWpm: number | null;
  youQuestions: number;
  themQuestions: number;
  longestMonologueSec: number;
  fillersPerMin: number | null;
  fillerTop: { word: string; count: number }[];
  turns: number;
}

const FILLERS = ['um', 'uh', 'erm', 'ehm', 'you know', 'i mean', 'basically', 'literally', 'kind of', 'sort of', 'like i said', 'to be honest', 'actually'];

export function computeMetrics(segments: Segment[]): CallMetrics {
  const dur = (s: Segment) => Math.max(0, s.end - s.start);
  const you = segments.filter((s) => s.speaker === 'you');
  const them = segments.filter((s) => s.speaker === 'them');
  const labeled = you.length > 0 && them.length > 0;
  const youDur = you.reduce((a, s) => a + dur(s), 0);
  const themDur = them.reduce((a, s) => a + dur(s), 0);
  const total = youDur + themDur || 1;
  const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
  const youWords = you.reduce((a, s) => a + words(s.text), 0);

  let longest = 0;
  let run = 0;
  let turns = 0;
  let prev: string | null = null;
  for (const s of segments) {
    if (s.speaker !== prev) turns++;
    if (s.speaker === 'you') run = prev === 'you' ? run + dur(s) : dur(s);
    else run = 0;
    longest = Math.max(longest, run);
    prev = s.speaker;
  }

  const youText = ' ' + you.map((s) => s.text.toLowerCase()).join(' ') + ' ';
  const fillerCounts = FILLERS.map((f) => ({
    word: f,
    count: (youText.match(new RegExp(`[\\s,.!?]${f.replace(' ', '\\s+')}[\\s,.!?]`, 'g')) || []).length,
  })).filter((f) => f.count > 0);
  const fillerTotal = fillerCounts.reduce((a, f) => a + f.count, 0);

  return {
    labeled,
    youTalkPct: Math.round((youDur / total) * 100),
    themTalkPct: Math.round((themDur / total) * 100),
    youWpm: youDur > 30 ? Math.round(youWords / (youDur / 60)) : null,
    youQuestions: you.reduce((a, s) => a + (s.text.match(/\?/g) || []).length, 0),
    themQuestions: them.reduce((a, s) => a + (s.text.match(/\?/g) || []).length, 0),
    longestMonologueSec: Math.round(longest),
    fillersPerMin: youDur > 30 ? Math.round((fillerTotal / (youDur / 60)) * 10) / 10 : null,
    fillerTop: fillerCounts.sort((a, b) => b.count - a.count).slice(0, 4),
    turns,
  };
}
