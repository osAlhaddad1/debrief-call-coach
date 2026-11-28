import { BOOKS } from './books';
import { fmtTime, transcriptForPrompt } from './format';
import { chat, extractJSON } from './openrouter';
import type { AnalysisResult, BookRef, CallContext, Recording, Segment, Speaker } from './types';

export const SALES_SKILLS = [
  'Opening & rapport',
  'Agenda & call control',
  'Discovery questions',
  'Active listening',
  'Uncovering pain & impact',
  'Value articulation',
  'Objection handling',
  'Closing & next steps',
];

export const COMMUNICATION_SKILLS = [
  'Clarity & structure',
  'Conciseness',
  'Talk / listen balance',
  'Empathy & tone',
  'Confidence & certainty',
  'Pacing & fillers',
];

const SYSTEM = `You are an elite sales and communication coach. You review real call transcripts and give feedback that is precise, honest and actionable.

WHO YOU ARE COACHING
A high-standards professional who is a perfectionist and tends to overthink. Therefore:
- Be specific and evidence-based. Every strength and mistake must point to a moment in the transcript, quoted EXACTLY (copy the words, do not paraphrase) with its [mm:ss] timestamp. Never invent quotes.
- Prioritise ruthlessly. Make crystal clear which 1–3 changes matter most. Do not bury the important behind the trivial.
- Calibrate. Do not inflate or deflate. Use the rubric below and be consistent.
- Explicitly tell them what is NOT worth worrying about ("letGo"), so they don't over-correct.
- Give real, specific praise for things done well — not generic compliments.
- Frame each mistake as a concrete behaviour with an exact alternative line they could say next time.
- Ignore transcription artefacts (missing punctuation, misheard words, missing filler words, wrong speaker labels on single lines). Never criticise something that may just be a transcription error.
- If the transcript doesn't give enough evidence for something, say so in "notAssessable" and use null scores rather than guessing.
- Tone: calm, direct, respectful. Like a trusted coach, not a critic and not a cheerleader.

SCORING RUBRIC (overallScore 0-100, alignmentScore 0-100)
90-100 exceptional, textbook execution · 75-89 strong, only refinements · 60-74 solid & competent with clear gaps · 45-59 mixed, several important misses · below 45 significant problems.
Skill scores are 1-10 on the same scale (9-10 exceptional, 7-8 strong, 6 solid, 4-5 mixed, 1-3 weak) or null if not assessable.
A competent, ordinary call should land around 60-70. Reserve 85+ for genuinely excellent calls.

SEVERITY
critical = likely cost the deal/goal or damaged trust · important = clearly limited the outcome · minor = polish; fine to ignore for now.

OUTPUT
Return ONLY one valid JSON object, no markdown, no commentary.`;

function schema(lang: string, books: BookRef[]) {
  return `Write all human-readable text in ${lang}. Keep quotes in the original language of the call.
JSON shape (all keys required):
{
  "summary": "2-3 sentences: what happened in this call",
  "callType": "cold call | discovery | demo | negotiation | closing | follow-up | support | other",
  "outcome": "what was achieved / which next step was secured (or not)",
  "overallScore": number|null,
  "scoreRationale": "1-2 sentences explaining the score",
  "confidence": "high|medium|low",
  "confidenceNote": "how reliable this assessment is given transcript quality/length",
  "topPriorities": [ {"title": "", "why": "", "howToFix": "", "trySaying": "exact words to use next time", "evidence": {"quote": "", "time": "mm:ss"}} ],   // exactly 1-3, most important first
  "strengths": [ {"title": "", "detail": "", "principle": "book principle it reflects", "evidence": {"quote": "", "time": "mm:ss"}} ],   // 2-6
  "mistakes": [ {"title": "", "severity": "critical|important|minor", "detail": "", "betterAlternative": "exact alternative line or action", "principle": "book principle", "evidence": {"quote": "", "time": "mm:ss"}} ],   // 0-8, most severe first
  "salesSkills": [ {"skill": "", "score": number|null, "comment": "one sentence"} ],   // exactly these skills in this order: ${SALES_SKILLS.join(', ')}
  "communicationSkills": [ {"skill": "", "score": number|null, "comment": "one sentence"} ],   // exactly: ${COMMUNICATION_SKILLS.join(', ')}
  "books": [ {"bookId": "", "title": "", "alignmentScore": number|null, "appliedWell": [""], "missed": [""], "keyLesson": "the single most useful lesson from this book for the next call"} ],   // one entry per book: ${books.map((b) => b.id).join(', ')}
  "moments": [ {"time": "mm:ss", "label": "", "type": "positive|negative|turning"} ],   // 3-8 key moments in chronological order
  "letGo": [""],   // 2-4 things that are fine / not worth worrying about
  "notAssessable": [""],   // things this call gives no evidence for
  "deepAnalysis": ""   // see below
}

"deepAnalysis" is the most important field: a thorough, flowing written analysis of the whole call, like a senior coach's detailed debrief letter. 800-1500 words. Use "## " headings for each phase of the call (e.g. ## Opening, ## Discovery, ## Presenting the offer, ## Objections, ## Closing, ## Overall communication, ## What to practise), with paragraphs underneath. Walk through the call chronologically, explain WHY each moment worked or didn't (the psychology behind it), connect it to the chosen books' principles by name, quote exact lines with [mm:ss] timestamps, and say what you would have done instead. It must add depth beyond the lists above, not repeat them. Use "\\n" for line breaks inside the JSON string. Plain text only (no markdown other than "## " headings, "- " bullets and **bold**).`;
}

function contextBlock(ctx: CallContext) {
  const rows = [
    ['My role', ctx.role],
    ['What I sell / offer', ctx.product],
    ['Who I was talking to', ctx.otherParty],
    ['Type of call', ctx.callType],
    ['My goal for this call', ctx.goal],
    ['Other notes', ctx.notes],
  ].filter(([, v]) => v && String(v).trim());
  return rows.length ? rows.map(([k, v]) => `- ${k}: ${v}`).join('\n') : '- (no context given — infer it from the transcript)';
}

function booksBlock(books: BookRef[]) {
  return books
    .map((b) => {
      const lib = BOOKS.find((x) => x.id === b.id);
      if (lib)
        return `### ${lib.title} — ${lib.author} (bookId: ${lib.id})\n${lib.principles.map((p) => `- ${p}`).join('\n')}`;
      return `### ${b.title} — ${b.author} (bookId: ${b.id})\n- Use your own knowledge of this book's core principles. If you don't know the book well, say so in keyLesson and set alignmentScore to null.`;
    })
    .join('\n\n');
}

export async function runAnalysis(opts: {
  rec: Recording;
  books: BookRef[];
  focus?: string;
  language: string;
  models: string[];
}): Promise<{ result: AnalysisResult; model: string }> {
  const { rec, books, focus, language, models } = opts;
  const labeled = rec.segments.some((s) => s.speaker === 'you');
  const user = `## Context about the call
${contextBlock(rec.context)}
${focus ? `\n## Specific focus requested\n${focus}\n` : ''}
## Books / frameworks to evaluate against
${booksBlock(books)}

Ground your feedback in these books' principles (cite them in "principle"), but also give general sales and communication feedback.

## Transcript
${labeled ? 'Speaker labels: YOU = the person being coached, THEM = the other party. Labels were auto-generated and may occasionally be wrong.' : 'Speakers are not labelled. Infer from content which lines belong to the person being coached (the one in the role described above).'}
Duration: ${fmtTime(rec.duration || rec.segments[rec.segments.length - 1]?.end || 0)}

${transcriptForPrompt(rec.segments)}

## Instructions
${schema(language, books)}`;

  const messages = [
    { role: 'system' as const, content: SYSTEM },
    { role: 'user' as const, content: user },
  ];
  let { content, model } = await chat({ messages, models, maxTokens: 14000 });
  let parsed = extractJSON<AnalysisResult>(content);

  if (!parsed) {
    // One repair attempt.
    const repair = await chat({
      models,
      maxTokens: 14000,
      messages: [
        ...messages,
        { role: 'assistant', content: content.slice(0, 30000) },
        { role: 'user', content: 'That was not valid JSON. Return the same analysis again as ONE valid JSON object only, nothing else.' },
      ],
    });
    parsed = extractJSON<AnalysisResult>(repair.content);
    model = repair.model;
  }
  if (!parsed) throw new Error('The AI returned an unreadable answer. Please retry (free models are occasionally flaky) or choose another model in Settings.');

  return { result: normalize(parsed, books, rec.segments), model };
}

/* ------------------------------------------------------------------ */
/*  Make the model's output safe to render and verify its quotes       */
/* ------------------------------------------------------------------ */

const arr = <T,>(x: any): T[] => (Array.isArray(x) ? x : []);
const str = (x: any) => (x == null ? '' : String(x));
const num = (x: any, max: number) => {
  const n = typeof x === 'number' ? x : parseFloat(x);
  return isFinite(n) ? Math.max(0, Math.min(max, Math.round(n))) : null;
};

function normWords(t: string) {
  return t
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function makeVerifier(segments: Segment[]) {
  const words = normWords(segments.map((s) => s.text).join(' '));
  const joined = ' ' + words.join(' ') + ' ';
  const bigrams = new Set<string>();
  for (let i = 0; i < words.length - 1; i++) bigrams.add(words[i] + ' ' + words[i + 1]);
  return (quote?: string) => {
    const q = normWords(quote || '');
    if (!q.length) return undefined;
    if (joined.includes(' ' + q.join(' ') + ' ')) return true;
    if (q.length < 3) return false;
    let hit = 0;
    for (let i = 0; i < q.length - 1; i++) if (bigrams.has(q[i] + ' ' + q[i + 1])) hit++;
    return hit / (q.length - 1) >= 0.75;
  };
}

function normalize(r: any, books: BookRef[], segments: Segment[]): AnalysisResult {
  const verify = makeVerifier(segments);
  const ev = (e: any) =>
    e && (e.quote || e.time) ? { quote: str(e.quote), time: str(e.time), verified: verify(e.quote) } : undefined;
  const skills = (list: any, names: string[]) => {
    const got = arr<any>(list);
    return names.map((name, i) => {
      const m = got.find((g) => str(g.skill).toLowerCase() === name.toLowerCase()) || got[i] || {};
      return { skill: name, score: num(m.score, 10), comment: str(m.comment) };
    });
  };
  const sev = (s: any) => (['critical', 'important', 'minor'].includes(s) ? s : 'important');
  const order = { critical: 0, important: 1, minor: 2 } as const;

  return {
    summary: str(r.summary),
    callType: str(r.callType),
    outcome: str(r.outcome),
    overallScore: num(r.overallScore, 100),
    scoreRationale: str(r.scoreRationale),
    confidence: ['high', 'medium', 'low'].includes(r.confidence) ? r.confidence : 'medium',
    confidenceNote: str(r.confidenceNote),
    topPriorities: arr<any>(r.topPriorities)
      .slice(0, 3)
      .map((p) => ({ title: str(p.title), why: str(p.why), howToFix: str(p.howToFix), trySaying: str(p.trySaying), evidence: ev(p.evidence) })),
    strengths: arr<any>(r.strengths).map((s) => ({ title: str(s.title), detail: str(s.detail), principle: str(s.principle), evidence: ev(s.evidence) })),
    mistakes: arr<any>(r.mistakes)
      .map((m) => ({
        title: str(m.title),
        severity: sev(m.severity),
        detail: str(m.detail),
        betterAlternative: str(m.betterAlternative),
        principle: str(m.principle),
        evidence: ev(m.evidence),
      }))
      .sort((a, b) => order[a.severity] - order[b.severity]),
    salesSkills: skills(r.salesSkills, SALES_SKILLS),
    communicationSkills: skills(r.communicationSkills, COMMUNICATION_SKILLS),
    books: books.map((b, i) => {
      const got = arr<any>(r.books);
      const m = got.find((g) => g.bookId === b.id) || got[i] || {};
      return {
        bookId: b.id,
        title: b.title,
        alignmentScore: num(m.alignmentScore, 100),
        appliedWell: arr<any>(m.appliedWell).map(str).filter(Boolean),
        missed: arr<any>(m.missed).map(str).filter(Boolean),
        keyLesson: str(m.keyLesson),
      };
    }),
    moments: arr<any>(r.moments).map((m) => ({
      time: str(m.time),
      label: str(m.label),
      type: ['positive', 'negative', 'turning'].includes(m.type) ? m.type : 'turning',
    })),
    letGo: arr<any>(r.letGo).map(str).filter(Boolean),
    notAssessable: arr<any>(r.notAssessable).map(str).filter(Boolean),
    deepAnalysis: str(r.deepAnalysis).replace(/\\n/g, '\n').trim(),
  };
}

/* ------------------------------------------------------------------ */
/*  Speaker labelling                                                  */
/* ------------------------------------------------------------------ */

export async function labelSpeakers(segments: Segment[], ctx: CallContext, models: string[]): Promise<Speaker[]> {
  const out: Speaker[] = [];
  const CHUNK = 250;
  for (let i = 0; i < segments.length; i += CHUNK) {
    const part = segments.slice(i, i + CHUNK);
    const prev = out.slice(-6).map((s, j) => `${s === 'you' ? 'Y' : 'T'}: ${segments[i - 6 + j]?.text}`).join('\n');
    const prompt = `A call was transcribed into numbered segments without speaker names. Label each segment as "Y" (the person being coached — ${ctx.role || 'the salesperson / the one who initiated or leads the call'}${ctx.product ? `, who offers: ${ctx.product}` : ''}) or "T" (the other party${ctx.otherParty ? `: ${ctx.otherParty}` : ''}).
Use conversational logic: questions are usually followed by answers from the other speaker; the seller describes the offer; the buyer describes their situation.
${prev ? `Previous segments (for continuity):\n${prev}\n` : ''}
Segments:
${part.map((s, j) => `[${j}] ${s.text}`).join('\n')}

Return ONLY JSON: {"labels": ["Y" or "T", ...]} with exactly ${part.length} labels, in order.`;
    const { content } = await chat({ models, maxTokens: 4000, messages: [{ role: 'user', content: prompt }] });
    const labels = arr<string>(extractJSON<any>(content)?.labels);
    part.forEach((_, j) => {
      const l = String(labels[j] || '').toUpperCase();
      out.push(l.startsWith('Y') ? 'you' : l.startsWith('T') ? 'them' : '?');
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  Mock mode (MOCK_AI=1) — lets you try the app without any API keys  */
/* ------------------------------------------------------------------ */

export function mockResult(books: BookRef[], segments: Segment[]): AnalysisResult {
  const q = (i: number) => {
    const s = segments[Math.min(i, segments.length - 1)];
    return s ? { quote: s.text.split(' ').slice(0, 10).join(' '), time: fmtTime(s.start) } : undefined;
  };
  return normalize(
    {
      summary: 'Demo report (MOCK_AI is on). A discovery call where you built rapport quickly and explained the offer clearly, but moved to the pitch before fully understanding the prospect’s problem.',
      callType: 'discovery',
      outcome: 'Prospect agreed to “think about it”; no concrete next meeting was booked.',
      overallScore: 64,
      scoreRationale: 'Solid rapport and clarity, but discovery was shallow and the close lacked a committed next step.',
      confidence: 'medium',
      confidenceNote: 'Demo data — this is not a real assessment.',
      topPriorities: [
        { title: 'Ask two more “impact” questions before pitching', why: 'You presented the solution before the prospect described the cost of the problem.', howToFix: 'After the first pain is mentioned, ask what it costs them and who else is affected.', trySaying: 'What happens if this stays the way it is for another six months?', evidence: q(3) },
        { title: 'Close for a specific next step', why: '“Think about it” left the deal without momentum.', howToFix: 'Propose two concrete time slots before hanging up.', trySaying: 'Does Tuesday at 10 or Thursday at 2 work better to walk your team through it?', evidence: q(segments.length - 2) },
      ],
      strengths: [
        { title: 'Warm, natural opening', detail: 'You set a relaxed tone and used the prospect’s name.', principle: 'Carnegie — use their name', evidence: q(0) },
        { title: 'Clear explanation of the offer', detail: 'Short sentences, no jargon.', principle: 'Clarity', evidence: q(5) },
      ],
      mistakes: [
        { title: 'Pitched before the need was explicit', severity: 'important', detail: 'The solution came after one surface-level problem.', betterAlternative: '“Before I tell you how we help — how is that affecting your team day to day?”', principle: 'SPIN — no solutions before explicit needs', evidence: q(4) },
        { title: 'Accepted “I’ll think about it”', severity: 'critical', detail: 'No next step was agreed.', betterAlternative: '“Totally fair — what specifically would you want to think through? Let’s put 15 minutes in the calendar for it.”', principle: 'Sandler — get to a clear yes or no', evidence: q(segments.length - 1) },
        { title: 'A few long explanations', severity: 'minor', detail: 'One answer ran over a minute.', betterAlternative: 'Pause after 2–3 sentences and check in.', principle: 'Conciseness', evidence: q(6) },
      ],
      salesSkills: SALES_SKILLS.map((s, i) => ({ skill: s, score: [8, 6, 5, 7, 4, 7, null, 4][i], comment: 'Demo comment.' })),
      communicationSkills: COMMUNICATION_SKILLS.map((s, i) => ({ skill: s, score: [7, 6, 6, 8, 7, 6][i], comment: 'Demo comment.' })),
      books: books.map((b) => ({ bookId: b.id, alignmentScore: 58, appliedWell: ['Built rapport early', 'Explained benefits clearly'], missed: ['Did not quantify impact', 'No committed next step'], keyLesson: 'Let the buyer say the value out loud before you do.' })),
      moments: [
        { time: q(0)?.time, label: 'Warm opening', type: 'positive' },
        { time: q(4)?.time, label: 'Pitch starts early', type: 'negative' },
        { time: q(segments.length - 1)?.time, label: '“I’ll think about it”', type: 'turning' },
      ],
      letGo: ['Small hesitations and “ums” — normal and not noticeable to the prospect.', 'Your small talk length was fine.'],
      notAssessable: ['Objection handling on price — price never came up.'],
      deepAnalysis: `## Opening
(Demo text.) You opened warmly at [00:00] and used the prospect's name straight away. That matters more than it seems: Carnegie's point that a person's name is "the sweetest sound" is really about signalling attention, and it bought you an easy, relaxed first minute. What was missing was an **up-front contract**. Sandler would have you agree the agenda, the time, and that "no" is an acceptable outcome before anything else.

## Discovery
At [00:12] you asked an open question about how reporting works today, which was a good start. The prospect gave you a real pain at [00:18]: "it takes a couple of days every month". This was the most valuable moment of the call, and it passed by too quickly. In SPIN terms you had a Problem, but you never asked the Implication question. What do those two days cost? Who waits on those reports? What decisions get delayed?

- You asked 2 discovery questions before pitching. Aim for at least 4–5 on a first call.
- The prospect never said in their own words why solving this would matter.

## Presenting the offer
At [00:24] you moved into the solution. The explanation itself was clear and jargon-free, which is a real strength. But because the need wasn't yet explicit, the pitch landed as information, not as an answer to something the prospect cared about.

## Closing
"I'll think about it" at [00:42] is the turning point. Accepting it with "Sure, sounds good" left the deal without momentum. A calm, curious response would have kept it alive, for example: "Of course. What specifically would you want to think through?"

## What to practise
Pick **one** thing for the next call: after the first pain is mentioned, ask two follow-up questions about its impact before you say anything about your product.`,
    },
    books,
    segments,
  );
}

export function mockSegments(offset: number, seconds = 60): Omit<Segment, 'speaker'>[] {
  const lines = [
    'Hi Sarah, thanks for taking the time today, how is your week going?',
    'Pretty busy honestly, we are in the middle of quarter end.',
    'I hear you. So I wanted to understand how your team handles reporting right now?',
    'Mostly spreadsheets, it takes a couple of days every month.',
    'Got it. So our platform automates that, it connects to your systems and builds the reports for you.',
    'Okay, that sounds interesting. What does it cost?',
    'It depends on the number of users, but most teams your size are around five hundred a month.',
    'Alright. Let me think about it and talk to my manager.',
    'Sure, sounds good. I will send you an email with more information.',
    'Great, thanks.',
  ];
  const step = seconds / lines.length;
  return lines.map((text, i) => ({ start: offset + i * step, end: offset + (i + 1) * step, text }));
}
