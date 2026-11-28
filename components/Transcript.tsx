'use client';
import { useEffect, useRef } from 'react';
import { fmtTime } from '@/lib/format';
import type { Segment, Speaker } from '@/lib/types';

const NEXT: Record<Speaker, Speaker> = { you: 'them', them: 'you', '?': 'you' };

export default function Transcript({
  segments,
  currentTime,
  onSeek,
  onChangeSpeaker,
}: {
  segments: Segment[];
  currentTime: number;
  onSeek?: (t: number) => void;
  onChangeSpeaker?: (index: number, s: Speaker) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const playing = segments.findIndex((s) => currentTime >= s.start && currentTime < s.end);

  useEffect(() => {
    if (playing < 0 || !box.current) return;
    const el = box.current.querySelector<HTMLElement>(`[data-i="${playing}"]`);
    if (el) {
      const top = el.offsetTop - box.current.offsetTop;
      if (top < box.current.scrollTop || top > box.current.scrollTop + box.current.clientHeight - 60)
        box.current.scrollTo({ top: top - 80, behavior: 'smooth' });
    }
  }, [playing]);

  return (
    <div className="transcript" ref={box}>
      {segments.map((s, i) => (
        <div key={i} data-i={i} className={`line ${i === playing ? 'playing' : ''}`}>
          <button className="ts" onClick={() => onSeek?.(s.start)} title="Play from here" style={{ height: 'fit-content' }}>
            {fmtTime(s.start)}
          </button>
          <button
            className={`spk ${s.speaker === 'you' ? 'you' : s.speaker === 'them' ? 'them' : 'unk'}`}
            onClick={() => onChangeSpeaker?.(i, NEXT[s.speaker])}
            title="Click to switch speaker"
          >
            {s.speaker === 'you' ? 'YOU' : s.speaker === 'them' ? 'THEM' : '?'}
          </button>
          <div className="txt">{s.text}</div>
        </div>
      ))}
    </div>
  );
}
