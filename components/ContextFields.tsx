'use client';
import type { CallContext } from '@/lib/types';

export const CALL_TYPES = ['Cold call', 'Discovery', 'Demo / presentation', 'Negotiation', 'Closing', 'Follow-up', 'Account management', 'Other conversation'];

export default function ContextFields({
  value,
  onChange,
  showCallSpecific = true,
}: {
  value: CallContext;
  onChange: (v: CallContext) => void;
  showCallSpecific?: boolean;
}) {
  const set = (k: keyof CallContext) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    onChange({ ...value, [k]: e.target.value });
  return (
    <div className="grid grid-2">
      <label className="field">
        <span>Your role</span>
        <input className="input" value={value.role || ''} onChange={set('role')} placeholder="e.g. Account executive, founder" />
      </label>
      <label className="field">
        <span>What you sell / offer</span>
        <input className="input" value={value.product || ''} onChange={set('product')} placeholder="e.g. HR software for SMEs" />
      </label>
      {showCallSpecific && (
        <>
          <label className="field">
            <span>Who you talked to</span>
            <input className="input" value={value.otherParty || ''} onChange={set('otherParty')} placeholder="e.g. Head of Operations at a logistics firm" />
          </label>
          <label className="field">
            <span>Type of call</span>
            <select className="input" value={value.callType || ''} onChange={set('callType')}>
              <option value="">Let the AI decide</option>
              {CALL_TYPES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="field" style={{ gridColumn: '1 / -1' }}>
            <span>Your goal for this call</span>
            <input className="input" value={value.goal || ''} onChange={set('goal')} placeholder="e.g. Book a demo with the decision maker" />
            <small>The single most useful thing to fill in — the AI judges the call against it.</small>
          </label>
        </>
      )}
      <label className="field" style={{ gridColumn: '1 / -1' }}>
        <span>Anything else the coach should know</span>
        <textarea className="input" rows={2} value={value.notes || ''} onChange={set('notes')} placeholder="e.g. Second call with this client; they had a bad experience with a competitor." />
      </label>
    </div>
  );
}
