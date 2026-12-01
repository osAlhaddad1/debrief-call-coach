import { BOOKS, bookPlaybook } from './books';
import { fmtTime, transcriptForPrompt } from './format';
import { chat, extractJSON, type ChatMessage } from './openrouter';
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
- QUOTE RULES (strict):
  1. Quote only the telling part: one sentence or phrase, at most 20 words. Never paste a whole monologue; pick the words that prove the point (e.g. for a price given too early, quote just the price sentence).
  2. Evidence for something the coached person did (strengths, mistakes, techniques, priorities) must be a line spoken by YOU, not by THEM. Quote THEM only when the point is about how the other person reacted, and then say so in the text.
  3. The timestamp must be the [mm:ss] of the line the quote comes from.
- Be precise about facts you can check: durations, counts and who said what. Use the transcript's timestamps (e.g. a monologue from [00:13] to [01:02] is 49 seconds, not two minutes).
- Prioritise ruthlessly. Make crystal clear which 1–3 changes matter most. Do not bury the important behind the trivial.
- Calibrate. Do not inflate or deflate. Use the rubric below and be consistent.
- Explicitly tell them what is NOT worth worrying about ("letGo"), so they don't over-correct.
- Give real, specific praise for things done well — not generic compliments.
- Frame each mistake as a concrete behaviour with an exact alternative line they could say next time.
- Ignore transcription artefacts (missing punctuation, misheard words, missing filler words, wrong speaker labels on single lines). Never criticise something that may just be a transcription error.
- If the transcript doesn't give enough evidence to score a skill, use a null score rather than guessing.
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
  "strengths": [ {"title": "", "detail": "", "principle": "Book title — exact technique name", "evidence": {"quote": "", "time": "mm:ss"}} ],   // 2-6
  "mistakes": [ {"title": "", "severity": "critical|important|minor", "detail": "", "betterAlternative": "exact alternative line or action", "principle": "Book title — exact technique name", "evidence": {"quote": "", "time": "mm:ss"}} ],   // 0-8, most severe first
  "salesSkills": [ {"skill": "", "score": number|null, "comment": "one sentence"} ],   // exactly these skills in this order: ${SALES_SKILLS.join(', ')}
  "communicationSkills": [ {"skill": "", "score": number|null, "comment": "one sentence"} ],   // exactly: ${COMMUNICATION_SKILLS.join(', ')}
  "books": [ {
      "bookId": "",
      "title": "",
      "alignmentScore": number|null,
      "verdict": "3-4 sentences: how an expert on this book would judge the call, using the book's core argument and vocabulary (e.g. for SPIN: Implied vs Explicit Needs, Advance vs Continuation)",
      "techniques": [ {"name": "exact technique name from the playbook", "verdict": "applied|partly|missed|n/a", "comment": "1-2 sentences: what happened, judged against what the book teaches", "evidence": {"quote": "", "time": "mm:ss"} | null, "tryInstead": "for partly/missed: the exact line the book would have you say at that moment, in the language of the call; empty for applied/n-a"} ],   // one entry for EVERY technique listed for this book, in the same order
      "keyLesson": "the single most useful lesson from this book for the next call"
  } ],   // one entry per book: ${books.map((b) => b.id).join(', ')}
  "moments": [ {"time": "mm:ss", "label": "", "type": "positive|negative|turning"} ],   // 3-8 key moments in chronological order
  "letGo": [""],   // 2-4 things that are fine / not worth worrying about
  "deepAnalysis": ""   // see below
}

"deepAnalysis" is the most important field: a thorough, flowing written analysis of the whole call, like a senior coach's detailed debrief letter. 800-1500 words. Use "## " headings for each phase of the call (e.g. ## Opening, ## Discovery, ## Presenting the offer, ## Objections, ## Closing, ## Overall communication, ## What to practise), with paragraphs underneath. Walk through the call chronologically, explain WHY each moment worked or didn't (the psychology behind it), name the specific book techniques at play at each moment (e.g. "this was a Continuation, not an Advance, in SPIN terms", "a label in Voss's sense would have been…"), and where two books disagree on a moment, say so, quote exact lines with [mm:ss] timestamps, and say what you would have done instead. It must add depth beyond the lists above, not repeat them. Use "\\n" for line breaks inside the JSON string. Plain text only (no markdown other than "## " headings, "- " bullets and **bold**).`;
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
      if (lib) return bookPlaybook(lib);
      return `### ${b.title}${b.author ? ` by ${b.author}` : ''} — bookId: ${b.id}
No playbook is stored for this book. From your own knowledge of THIS specific book, identify its central argument and its 5-7 most important NAMED techniques or concepts (use the book's own terminology, not generic sales advice) and assess each one. If you do not genuinely know this book, do not invent techniques: return an empty "techniques" list, set alignmentScore to null and say so in "verdict".`;
    })
    .join('\n\n');
}

export async function runAnalysis(opts: {
  rec: Recording;
  books: BookRef[];
  focus?: string;
  language: string;
  models: string[];
  /** ms timestamp by which the AI must be done (keeps us inside the server time limit). */
  deadline?: number;
}): Promise<{ result: AnalysisResult; model: string; cost: number }> {
  const { rec, books, focus, language, models } = opts;
  const deadline = opts.deadline ?? Date.now() + 270_000;
  const labeled = rec.segments.some((s) => s.speaker === 'you');

  // Part 1 — the transcript. Identical for every analysis of this call, so it is cached at
  // Anthropic: a retry or a re-run with other books within 5 minutes pays ~10% for these tokens.
  const transcriptPart = `## Transcript
${labeled ? 'Speaker labels: YOU = the person being coached, THEM = the other party. Labels were auto-generated and may occasionally be wrong.' : 'Speakers are not labelled. Infer from content which lines belong to the person being coached (the one in the role described below).'}
Duration: ${fmtTime(rec.duration || rec.segments[rec.segments.length - 1]?.end || 0)}

${transcriptForPrompt(rec.segments)}`;

  // Part 2 — what changes per analysis: context, focus, books, instructions.
  const taskPart = `## Context about the call
${contextBlock(rec.context)}
${focus ? `\n## Specific focus requested\n${focus}\n` : ''}
## Books / frameworks to evaluate against
${booksBlock(books)}

How to use the books:
- Judge the call the way an expert on each book would: use the book's own vocabulary and named techniques from the playbook above, not generic sales advice.
- In "books", assess EVERY technique listed for each book. "applied" = clearly done; "partly" = attempted or done inconsistently; "missed" = there was a clear moment where the book says to do it and it didn't happen; "n/a" = the call gave no opportunity (do not mark something "missed" just because it never came up).
- Point to the exact moment (quote + time) for applied, partly and missed. For partly/missed, "tryInstead" is the concrete line the book would have you say at that moment, written in the language of the call and in the book's style.
- alignmentScore reflects how well the call follows that book's method overall (same rubric as overallScore), weighting the book's most central techniques most heavily.
- In strengths and mistakes, "principle" must name the book and the exact technique ("SPIN Selling — Implication questions"), or "General" if no book applies.
- Also give general sales and communication feedback where the books don't cover something.

## Instructions
${schema(language, books)}

Return the JSON object straight away: no preamble and no explanation outside the JSON.`;

  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM },
    {
      role: 'user',
      content: [
        { type: 'text', text: transcriptPart, cache_control: { type: 'ephemeral' } },
        { type: 'text', text: taskPart },
      ],
    },
  ];
  // Low thinking effort + room for a long JSON answer. (At the default "high" effort, Claude's
  // thinking alone filled a 16k budget on a 2¾-hour call and the answer never arrived.)
  const first = await chat({ messages, models, maxTokens: 32000, effort: 'low', deadline });
  let { content, model, cost } = first;
  let parsed = extractJSON<AnalysisResult>(content);

  if (!parsed && first.finish === 'length')
    throw new Error('The analysis was longer than the AI is allowed to write in one go, so it was cut off. Try fewer books (1–2) for a call this long.');

  if (!parsed && deadline - Date.now() > 90_000) {
    // Cheap repair: send ONLY the broken answer back (not the transcript), so this costs cents.
    const repair = await chat({
      models,
      maxTokens: 32000,
      effort: 'low',
      deadline,
      messages: [
        {
          role: 'user',
          content: `The text below was meant to be ONE valid JSON object but it does not parse. Return it as one valid JSON object with the same content. Output only the JSON.\n\n${content}`,
        },
      ],
    });
    parsed = extractJSON<AnalysisResult>(repair.content);
    cost += repair.cost;
  }
  if (!parsed) throw new Error('The AI returned an unreadable answer. Please press retry.');

  return { result: normalize(parsed, books, rec.segments), model, cost };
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

/** Which speaker said a quote: the segment sharing the most word pairs with it. */
function makeSpeakerFinder(segments: Segment[]) {
  const segBigrams = segments.map((s) => {
    const w = normWords(s.text);
    const set = new Set<string>();
    for (let i = 0; i < w.length - 1; i++) set.add(w[i] + ' ' + w[i + 1]);
    return set;
  });
  return (quote?: string): 'you' | 'them' | undefined => {
    const q = normWords(quote || '');
    if (q.length < 2) return undefined;
    let best = -1;
    let bestHits = 0;
    segBigrams.forEach((set, i) => {
      let hits = 0;
      for (let j = 0; j < q.length - 1; j++) if (set.has(q[j] + ' ' + q[j + 1])) hits++;
      if (hits > bestHits) [best, bestHits] = [i, hits];
    });
    if (best < 0 || bestHits / (q.length - 1) < 0.5) return undefined;
    const sp = segments[best].speaker;
    return sp === 'you' || sp === 'them' ? sp : undefined;
  };
}

const MAX_QUOTE_WORDS = 30;
/** Keep long quotes readable: the first sentence if it's short enough, else the first words. */
function shortenQuote(q: string): { quote: string; trimmed: boolean } {
  const words = q.trim().split(/\s+/);
  if (words.length <= MAX_QUOTE_WORDS) return { quote: q.trim(), trimmed: false };
  const firstSentence = q.trim().match(/^.+?[.!?…](?=\s|$)/)?.[0];
  if (firstSentence && firstSentence.split(/\s+/).length <= MAX_QUOTE_WORDS) return { quote: firstSentence + ' …', trimmed: true };
  return { quote: words.slice(0, 20).join(' ') + ' …', trimmed: true };
}

function normalize(r: any, books: BookRef[], segments: Segment[]): AnalysisResult {
  const verify = makeVerifier(segments);
  const speakerOf = makeSpeakerFinder(segments);
  const labeled = segments.some((s) => s.speaker === 'you') && segments.some((s) => s.speaker === 'them');
  const ev = (e: any) => {
    if (!e || (!e.quote && !e.time)) return undefined;
    const full = str(e.quote);
    // Verify and attribute the full quote, then shorten it for display.
    const verified = verify(full);
    const speaker = labeled ? speakerOf(full) : undefined;
    const { quote, trimmed } = shortenQuote(full);
    return { quote, time: str(e.time), verified, speaker, trimmed: trimmed || undefined };
  };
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
      const verdicts = ['applied', 'partly', 'missed', 'n/a'];
      const techniques = arr<any>(m.techniques)
        .filter((t) => t && t.name)
        .map((t) => {
          const v = str(t.verdict).toLowerCase().replace(/^na$|^n\/a$|^not.*/, 'n/a');
          return {
            name: str(t.name),
            verdict: (verdicts.includes(v) ? v : 'partly') as 'applied' | 'partly' | 'missed' | 'n/a',
            comment: str(t.comment),
            evidence: ev(t.evidence),
            tryInstead: str(t.tryInstead) || undefined,
          };
        });
      return {
        bookId: b.id,
        title: b.title,
        alignmentScore: num(m.alignmentScore, 100),
        verdict: str(m.verdict) || undefined,
        techniques,
        // Older shape, still filled so the summary views keep working.
        appliedWell: arr<any>(m.appliedWell).map(str).filter(Boolean).concat(techniques.filter((t) => t.verdict === 'applied').map((t) => t.name)),
        missed: arr<any>(m.missed).map(str).filter(Boolean).concat(techniques.filter((t) => t.verdict === 'missed').map((t) => t.name)),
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

/**
 * Labels segments from `from` onwards, in chunks, until `deadline` (ms timestamp) is near.
 * Returns the full label list (earlier labels taken from the segments) and where to continue,
 * so a long call takes several requests and none runs into the server time limit.
 */
export async function labelSpeakers(
  segments: Segment[],
  ctx: CallContext,
  models: string[],
  opts: { from?: number; deadline?: number; hardDeadline?: number } = {},
): Promise<{ labels: Speaker[]; next: number | null }> {
  const from = opts.from || 0;
  const out: Speaker[] = segments.slice(0, from).map((s) => s.speaker);
  const CHUNK = 250;
  for (let i = from; i < segments.length; i += CHUNK) {
    if (i > from && opts.deadline && Date.now() > opts.deadline) return { labels: out, next: i };
    const part = segments.slice(i, i + CHUNK);
    const prev = out.slice(-6).map((s, j) => `${s === 'you' ? 'Y' : 'T'}: ${segments[i - 6 + j]?.text}`).join('\n');
    const prompt = `A call was transcribed into numbered segments without speaker names. Label each segment as "Y" (the person being coached — ${ctx.role || 'the salesperson / the one who initiated or leads the call'}${ctx.product ? `, who offers: ${ctx.product}` : ''}) or "T" (the other party${ctx.otherParty ? `: ${ctx.otherParty}` : ''}).
Use conversational logic: questions are usually followed by answers from the other speaker; the seller describes the offer; the buyer describes their situation.
${prev ? `Previous segments (for continuity):\n${prev}\n` : ''}
Segments:
${part.map((s, j) => `[${j}] ${s.text}`).join('\n')}

Return ONLY JSON: {"labels": ["Y" or "T", ...]} with exactly ${part.length} labels, in order.`;
    const { content } = await chat({ models, maxTokens: 4000, effort: 'low', deadline: opts.hardDeadline, messages: [{ role: 'user', content: prompt }] });
    const labels = arr<string>(extractJSON<any>(content)?.labels);
    part.forEach((_, j) => {
      const l = String(labels[j] || '').toUpperCase();
      out.push(l.startsWith('Y') ? 'you' : l.startsWith('T') ? 'them' : '?');
    });
  }
  return { labels: out, next: null };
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
      books: books.map((b) => ({
        bookId: b.id,
        alignmentScore: 58,
        verdict: 'Demo verdict. The call found a real problem early but moved to the offer before the buyer had said, in their own words, why solving it mattered.',
        techniques: (BOOKS.find((x) => x.id === b.id)?.techniques || []).map((t, i) => ({
          name: t.name,
          verdict: ['applied', 'missed', 'partly', 'n/a'][i % 4],
          comment: 'Demo comment for this technique.',
          evidence: i % 4 === 3 ? null : q(i + 1),
          tryInstead: i % 4 === 1 || i % 4 === 2 ? 'Demo line to try instead.' : '',
        })),
        keyLesson: 'Let the buyer say the value out loud before you do.',
      })),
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

/* ------------------------------------------------------------------ */
/*  Speaker labelling from recognised voices                           */
/* ------------------------------------------------------------------ */

/**
 * When the transcript came with voices recognised (voice 0, 1, …), the AI only has to say which
 * voices belong to the person being coached. Long calls are transcribed in pieces and a voice
 * that couldn't be matched across pieces gets a new number, so there can be many voices: each is
 * classified on its own lines and its neighbours. Returns null when fewer than two voices exist,
 * so the caller falls back to labelSpeakers.
 */
export async function labelByVoice(segments: Segment[], ctx: CallContext, models: string[], deadline?: number): Promise<Speaker[] | null> {
  const withVoice = segments.filter((s) => s.voice !== undefined);
  if (withVoice.length < segments.length * 0.6) return null;
  const talk = new Map<number, number>();
  for (const s of withVoice) talk.set(s.voice!, (talk.get(s.voice!) || 0) + (s.end - s.start));
  const voices = [...talk.keys()].sort((a, b) => a - b);
  if (voices.length < 2) return null;

  const perVoice = voices.length > 40 ? 3 : voices.length > 12 ? 5 : 10;
  const opening = withVoice.slice(0, 30).map((s) => `Voice ${s.voice}: ${s.text.slice(0, 200)}`).join('\n');
  const samples = voices
    .map((v) => {
      const own = withVoice.filter((s) => s.voice === v);
      const first = segments.indexOf(own[0]);
      const before = segments.slice(Math.max(0, first - 2), first).map((s) => `  (before, voice ${s.voice ?? '?'}) ${s.text.slice(0, 160)}`);
      const lines = [...own].sort((a, b) => b.text.length - a.text.length).slice(0, perVoice).map((s) => `  - ${s.text.slice(0, 200)}`);
      return `Voice ${v} (${Math.round(talk.get(v) || 0)} s of speech, first at ${fmtTime(own[0].start)}):
${[...before, ...lines].join('\n')}`;
    })
    .join('\n\n');

  const prompt = `A call was transcribed with speaker recognition. Each line has a voice number. The call was processed in pieces, so the SAME person may appear under several voice numbers.
The person being coached: ${ctx.role || 'the salesperson / the one who leads the call and presents the offer'}${ctx.product ? `, who offers: ${ctx.product}` : ''}${ctx.otherParty ? `. The other party: ${ctx.otherParty}` : ''}.

Opening of the call:
${opening}

Each voice, with the lines just before it first speaks and its longest lines:
${samples}

For EVERY voice number, decide whether it is the person being coached ("you") or someone else ("them").
Return ONLY JSON: {"you": [voice numbers of the person being coached]}`;
  const { content } = await chat({ models, maxTokens: 3000, effort: 'low', deadline, messages: [{ role: 'user', content: prompt }] });
  const youList = (extractJSON<any>(content)?.you || []).map(Number).filter((v: number) => voices.includes(v));
  if (!youList.length || youList.length === voices.length) return null;
  const you = new Set<number>(youList);

  // Lines without a voice take the label of the line before them.
  let prev: Speaker = '?';
  return segments.map((s) => {
    if (s.voice === undefined) return prev;
    prev = you.has(s.voice) ? 'you' : 'them';
    return prev;
  });
}
