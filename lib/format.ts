import type { Segment, Speaker } from './types';

export function fmtTime(sec: number) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const s = Math.floor(sec % 60);
  const m = Math.floor((sec / 60) % 60);
  const h = Math.floor(sec / 3600);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function parseTime(t?: string): number | null {
  if (!t) return null;
  const m = String(t).match(/(\d+):(\d{1,2})(?::(\d{1,2}))?/);
  if (!m) return null;
  const parts = m.slice(1).filter((x) => x !== undefined).map(Number);
  return parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
}

export function fmtDuration(sec: number) {
  if (!sec) return '—';
  const m = Math.round(sec / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function fmtDate(ts: number) {
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export const speakerName = (s: Speaker) => (s === 'you' ? 'YOU' : s === 'them' ? 'THEM' : 'SPEAKER');

/** Merge consecutive segments of the same speaker into turns. */
export function toTurns(segments: Segment[]) {
  const turns: { start: number; end: number; speaker: Speaker; text: string }[] = [];
  for (const s of segments) {
    const last = turns[turns.length - 1];
    if (last && last.speaker === s.speaker && s.speaker !== '?') {
      last.text += ' ' + s.text;
      last.end = s.end;
    } else turns.push({ ...s });
  }
  return turns;
}

export function transcriptForPrompt(segments: Segment[]) {
  return toTurns(segments)
    .map((t) => `[${fmtTime(t.start)}] ${speakerName(t.speaker)}: ${t.text.trim()}`)
    .join('\n');
}

export function scoreLabel(score: number | null | undefined) {
  if (score == null) return 'Not scored';
  if (score >= 90) return 'Exceptional';
  if (score >= 75) return 'Strong';
  if (score >= 60) return 'Solid';
  if (score >= 45) return 'Mixed';
  return 'Needs work';
}

export function scoreTone(score: number | null | undefined) {
  if (score == null) return 'muted';
  if (score >= 75) return 'good';
  if (score >= 60) return 'ok';
  if (score >= 45) return 'warn';
  return 'bad';
}
