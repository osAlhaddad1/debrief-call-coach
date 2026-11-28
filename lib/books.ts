// Library of sales & communication books.
//
// Each book is a "playbook": the book's core argument plus its named techniques,
// each with what it looks like on a real call (done well and done badly) and an
// example line. These are our own summaries, written so the AI can grade a
// transcript technique by technique, using the book's own vocabulary.

export interface Technique {
  /** The book's own name for the technique. */
  name: string;
  /** What the book teaches, specifically. */
  idea: string;
  /** What it sounds like on a call when done well. */
  good: string;
  /** The typical way people get it wrong. */
  bad: string;
  /** An example line in the spirit of the book. */
  line?: string;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  year: number;
  category: 'Discovery & questioning' | 'Persuasion & influence' | 'Negotiation' | 'Communication' | 'Prospecting & closing' | 'Mindset & method';
  bestFor: string;
  oneLiner: string;
  cover: string;
  /** The book's central argument, in a few sentences. */
  core: string;
  /** Vocabulary the book uses, so feedback can speak its language. */
  terms: string[];
  techniques: Technique[];
  /** Short list for tooltips. */
  principles: string[];
}

type BookInput = Omit<Book, 'principles'>;

const RAW: BookInput[] = [
  {
    id: 'spin',
    cover: 'https://covers.openlibrary.org/b/id/13175410-L.jpg',
    title: 'SPIN Selling',
    author: 'Neil Rackham',
    year: 1988,
    category: 'Discovery & questioning',
    bestFor: 'Discovery calls, complex B2B deals',
    oneLiner: 'Research-based questioning sequence: Situation, Problem, Implication, Need-payoff.',
    core: 'Based on Huthwaite research into 35,000 sales calls. In large sales, small-sale techniques (closing pressure, objection-handling tricks, feature dumps) backfire. Successful sellers ask a sequence of questions that moves the buyer from Implied Needs (statements of problems or dissatisfaction) to Explicit Needs (clear statements of a want or desire). Only Explicit Needs predict success. Calls end in one of four outcomes: Order, Advance, Continuation or No-sale; the goal of most calls is an Advance.',
    terms: ['Situation questions', 'Problem questions', 'Implication questions', 'Need-payoff questions', 'Implied Need', 'Explicit Need', 'Features / Advantages / Benefits', 'Advance', 'Continuation', 'Preliminaries', 'Investigating', 'Demonstrating Capability', 'Obtaining Commitment'],
    techniques: [
      { name: 'Situation questions (use sparingly)', idea: 'Fact-gathering questions about the buyer\'s current setup. Necessary but they bore buyers and are negatively linked to success when overused; successful sellers ask few and do homework instead.', good: 'Few, targeted fact questions that are clearly leading somewhere; facts already researched are confirmed, not asked.', bad: 'Long run of basic questions (team size, current tool, how long) that the seller could have looked up, or that lead nowhere.', line: 'I saw you have two locations. Does the process work the same in both?' },
      { name: 'Problem questions', idea: 'Questions about difficulties, dissatisfactions and problems with the current situation. They uncover Implied Needs.', good: 'Asks what is hard, slow, risky or frustrating, then lets the buyer talk.', bad: 'Skips problems and assumes them, or hears one problem and moves on.', line: 'Where does the current process let you down?' },
      { name: 'Implication questions', idea: 'The most powerful and hardest questions: they take a problem and explore its effects and consequences (cost, time, people, knock-on effects) so it becomes big and urgent enough to justify action. The strongest predictor of success in large sales.', good: 'After a problem is stated, asks 2+ follow-ups about its consequences: cost, who is affected, what it leads to, what it means for goals.', bad: 'Acknowledges the problem ("that must be expensive") and jumps to the solution, leaving the size of the problem unexplored.', line: 'When that happens, what does it do to your costs and your targets for the year?' },
      { name: 'Need-payoff questions', idea: 'Questions about the value or usefulness of solving the problem, so the BUYER states the benefits in their own words. Turns Implied Needs into Explicit Needs and builds the buyer\'s own case for internal selling.', good: '"How would it help if…?" / "Why is it important to solve…?" questions that make the buyer describe the payoff.', bad: 'Seller states the value themselves instead of letting the buyer say it.', line: 'If that were solved, what would it be worth to you?' },
      { name: 'Benefits, not Features or Advantages', idea: 'Features are facts about the product; Advantages show how it can be used or helps (they work in small sales but not large ones); Benefits show how it meets an Explicit Need the buyer has expressed. Only Benefits are strongly linked to success.', good: 'Each capability presented is tied directly to a need the buyer stated, in the buyer\'s words.', bad: 'Feature lists, company history, awards, or Advantages offered before any explicit need exists.', line: 'You said the real issue is visibility. This is exactly what this part gives you.' },
      { name: 'Don\'t demonstrate capability too early', idea: 'Presenting solutions before needs are explicit produces objections. Objection-prevention beats objection-handling: most objections are caused by the seller.', good: 'Holds the pitch until the buyer has said what they want; objections are rare.', bad: 'Launches into the product or price after the first problem, then meets resistance like "my current tool does that too".' },
      { name: 'Obtaining Commitment: aim for an Advance', idea: 'Four call outcomes: Order, Advance (an event that moves the sale forward: a meeting with the decision-maker, a trial, a demo with a date), Continuation (the sale goes on but nothing specific was agreed, e.g. "send me some information") and No-sale. A Continuation is a failure disguised as progress. Get commitment to the highest realistic Advance.', good: 'Ends with a specific, dated next step that involves the buyer doing something (meeting with the other decision-maker, trial, reference call booked).', bad: '"I\'ll send you some documentation", "call me if you have questions": a Continuation.', line: 'Could we book 30 minutes next week with you and your partner to go through your own numbers?' },
    ],
  },
  {
    id: 'challenger',
    cover: 'https://covers.openlibrary.org/b/id/7970492-L.jpg',
    title: 'The Challenger Sale',
    author: 'Matthew Dixon & Brent Adamson',
    year: 2011,
    category: 'Persuasion & influence',
    bestFor: 'Insight-led selling, senior stakeholders',
    oneLiner: 'Win by teaching the customer something new, tailoring it, and taking control.',
    core: 'CEB research grouped sellers into five profiles: Hard Worker, Relationship Builder, Lone Wolf, Reactive Problem Solver and Challenger. In complex sales, Challengers win most and Relationship Builders do worst. Challengers Teach (bring commercial insight that reframes the customer\'s thinking), Tailor (adapt the message to each stakeholder) and Take Control (are assertive about money and next steps, comfortable with constructive tension). Customer loyalty comes from the sales experience itself: being taught something new.',
    terms: ['Teach, Tailor, Take Control', 'commercial insight', 'reframe', 'constructive tension', 'Relationship Builder', 'Challenger', 'Commercial Teaching pitch', 'Warmer, Reframe, Rational Drowning, Emotional Impact, A New Way, Your Solution', 'mobilizer'],
    techniques: [
      { name: 'Teach with a commercial insight', idea: 'Bring the customer a new perspective on their own business they hadn\'t considered, something that reframes the problem and leads back to your unique strengths. Not information about your product.', good: 'Shares a surprising, data-backed insight about the customer\'s world ("most companies think the issue is X; the data says it\'s Y").', bad: 'Only talks about features, company size, awards and clients; teaches nothing about the customer\'s business.', line: 'What we see across hundreds of companies like yours is that the problem usually isn\'t what people think it is.' },
      { name: 'The Commercial Teaching pitch', idea: 'Six steps: The Warmer (show you understand their challenges), The Reframe (a new way to see the problem), Rational Drowning (data that shows the size of the problem), Emotional Impact (make it personal: "this is you"), A New Way (what solving it would look like), Your Solution (only now, your product).', good: 'Builds from their challenge to a reframe with numbers, then to how it could work, and only then the product.', bad: 'Starts with "Your Solution": the product pitch comes first.' },
      { name: 'Tailor to the stakeholder', idea: 'Adapt the message to each person\'s role, priorities, metrics and personal win. Find and equip the "mobilizer" who will drive change internally.', good: 'Speaks to what this person is measured on; prepares arguments for the other decision-makers (e.g. a sceptical partner).', bad: 'Same generic pitch for everyone; doesn\'t help the buyer sell internally.', line: 'For your CFO, the strongest argument is probably…' },
      { name: 'Take control of money', idea: 'Challengers are comfortable discussing price and hold firm on value; they don\'t give in to price pressure or discount unprompted.', good: 'States price calmly, links it to the value already quantified, doesn\'t discount before being asked.', bad: 'Offers a discount before the buyer has seen value or asked for one.' },
      { name: 'Constructive tension and pushback', idea: 'Being willing to disagree respectfully, challenge assumptions and push the customer\'s thinking rather than agreeing to keep the relationship warm.', good: 'Calmly challenges a weak assumption, then backs it with a reason.', bad: 'Folds when challenged ("yes, maybe, I don\'t know the details") or agrees with everything to stay liked.' },
      { name: 'Take control of the process', idea: 'Drive the sale forward: propose the next step, the timeline and who should be involved, instead of letting the customer drift.', good: 'Proposes a specific next meeting with the right people, tied to the customer\'s deadline.', bad: 'Ends passively: "send me info", "call me if you have questions".' },
    ],
  },
  {
    id: 'voss',
    cover: 'https://covers.openlibrary.org/b/id/8365942-L.jpg',
    title: 'Never Split the Difference',
    author: 'Chris Voss',
    year: 2016,
    category: 'Negotiation',
    bestFor: 'Negotiation, objections, pricing talks',
    oneLiner: 'Tactical empathy from an FBI hostage negotiator.',
    core: 'People are emotional, not rational, decision-makers. Negotiation is discovery: the goal is to uncover information and make the other side feel understood and safe. Tactical empathy (understanding and voicing their feelings and perspective) creates trust; calibrated questions give them the illusion of control while steering them; never compromise for its own sake ("splitting the difference" leaves both sides worse off).',
    terms: ['tactical empathy', 'mirroring', 'labeling', 'accusation audit', 'calibrated questions', '"That\'s right"', '"No"-oriented questions', 'late-night FM DJ voice', 'Black Swan', 'Ackerman model', 'the 7-38-55 rule', 'Rule of Three'],
    techniques: [
      { name: 'Mirroring', idea: 'Repeat the last one to three critical words the other person said, with an upward inflection, then stay silent. It makes them elaborate and feel heard.', good: 'Buyer: "We lost a lot of time last year." Seller: "A lot of time?" and then silence while the buyer explains.', bad: 'Moves straight to the next point or the pitch after the buyer reveals something important.', line: '"…a dozen customers?"' },
      { name: 'Labeling', idea: 'Name the other person\'s emotion or position out loud: "It seems like…", "It sounds like…", "It looks like…". Then go silent. Labeling negatives defuses them; labeling positives reinforces them. Never say "I understand" or "I hear what you\'re saying".', good: '"It sounds like you\'re tired of every vendor promising the same thing." followed by silence.', bad: '"I understand" or "I see" (claims understanding without showing it), or a label followed straight away by a pitch.', line: 'It seems like the real fear is going through that again.' },
      { name: 'Accusation audit', idea: 'List every negative thing the other side could be thinking about you, up front, before they say it. It takes the sting out.', good: '"You\'re probably thinking this is another vendor promising miracles.""', bad: 'Ignores the obvious scepticism and keeps pitching.' },
      { name: 'Calibrated questions', idea: 'Open "How" and "What" questions that make the other side solve your problem and give them the illusion of control. Avoid "Why" (sounds accusatory) and yes/no questions. Classic examples: "How am I supposed to do that?", "What\'s the biggest challenge you face?", "How does this affect the rest of your team?"', good: '"What would need to happen for your partner to feel comfortable?" "How do you see this working?"', bad: 'Closed questions ("Do you have other questions?") or "Why" questions.' },
      { name: 'Get to "That\'s right"', idea: 'Summarise the other side\'s world so well (paraphrase + labels) that they say "That\'s right". That is real agreement. "You\'re right" is a brush-off.', good: 'Delivers a summary of the buyer\'s situation and feelings that the buyer confirms with "exactly" / "that\'s right".', bad: 'Never summarises the buyer\'s position; or gets "you\'re right" and mistakes it for agreement.' },
      { name: '"No"-oriented questions', idea: 'People feel safe and in control saying "No". Ask questions where "no" moves things forward: "Is it a bad idea to…?", "Have you given up on…?", "Would it be ridiculous to…?"', good: '"Would it be a bad idea to get your partner on a 30-minute call next week?"', bad: 'Pushy yes-questions that pressure for commitment.' },
      { name: 'Don\'t split the difference on price', idea: 'Never make concessions to be liked or out of fear. Anchor emotionally, let them go first on numbers where possible; if you concede, do it in decreasing steps (Ackerman: 65%, 85%, 95%, 100%) and ask for something in return.', good: 'Holds price and asks a calibrated question instead of discounting.', bad: 'Volunteers a discount unasked, before value is clear: negotiating against yourself.' },
      { name: 'Late-night FM DJ voice and the 7-38-55 rule', idea: 'Use a calm, slow, downward-inflecting voice to project control. Words are only part of the message; tone and body carry most of it, so watch for mismatches.', good: 'Calm, unhurried delivery; pauses; doesn\'t rush to fill silence.', bad: 'Rushing, over-talking, filling every silence.' },
      { name: 'Hunt for Black Swans', idea: 'Unknown unknowns that change everything in the negotiation. Find them by listening and asking, not pitching.', good: 'Picks up an unexpected detail (a past bad experience, a hidden decision-maker) and digs into it.', bad: 'Hears a crucial new fact and moves on.' },
    ],
  },
  {
    id: 'gap',
    cover: 'https://covers.openlibrary.org/b/id/9670355-L.jpg',
    title: 'Gap Selling',
    author: 'Keenan',
    year: 2018,
    category: 'Discovery & questioning',
    bestFor: 'Problem-centric discovery, qualification',
    oneLiner: 'Sell the gap between the customer\'s current state and their desired future state.',
    core: 'Customers don\'t buy products; they buy a way out of a problem. All selling is about the gap between the Current State (the facts of how things are, the problems, their root causes and their impact) and the Future State (where they want to be). The bigger the gap, the more value, urgency and the less price matters. Be an expert on problems, not on your product. If there\'s no gap, there\'s no sale.',
    terms: ['Current State', 'Future State', 'the gap', 'root cause', 'business impact', 'emotional impact', 'problem identification chart', 'problem-centric selling', 'facts vs assumptions'],
    techniques: [
      { name: 'Map the Current State (facts)', idea: 'Gather the physical environment and facts: how things work today, who does what, with which tools, what the numbers are.', good: 'Clear factual picture: volumes, process, roles, tools, numbers.', bad: 'Vague picture; assumptions instead of facts.' },
      { name: 'Find the problem and its root cause', idea: 'Every symptom has a cause. Keep asking until the root cause is clear: the thing that, if fixed, solves the problem.', good: '"Why don\'t they call back? What gets in the way?" until the real cause appears (workload, priorities, no visibility).', bad: 'Takes the first symptom at face value and pitches a fix.' },
      { name: 'Quantify business and emotional impact', idea: 'Every problem has a business impact (money, time, risk) and an emotional impact (how the person feels). Both must be explicit and preferably measured.', good: 'Does the maths with the buyer (e.g. 15 lost deals × 12k = 180k a year) and asks how it affects them personally.', bad: '"That must be a lot of money" without putting a number on it.' },
      { name: 'Define the Future State', idea: 'Get the customer to describe, in their words, what success looks like: outcomes, numbers, timeline.', good: '"If this were solved in six months, what would be different?"', bad: 'Seller describes the future using their product features.' },
      { name: 'Make the gap explicit and agreed', idea: 'Summarise the current state, future state and the gap between them, and get the customer to agree. That gap is the value; price is weighed against it.', good: 'A clear summary the buyer confirms before any pitch or price.', bad: 'Never summarises; pitch and price come before the gap is agreed.' },
      { name: 'Stay problem-centric, not product-centric', idea: 'The product is only relevant as the bridge across the gap. Talk about the customer\'s problem far more than the product.', good: 'Most of the seller\'s talk is questions and summaries about the buyer\'s problem.', bad: 'Opens with a product pitch; long feature monologues.' },
    ],
  },
  {
    id: 'sandler',
    cover: 'https://covers.openlibrary.org/b/id/1702120-L.jpg',
    title: 'You Can\'t Teach a Kid to Ride a Bike at a Seminar (Sandler)',
    author: 'David Sandler',
    year: 1995,
    category: 'Mindset & method',
    bestFor: 'Qualification, controlling the process',
    oneLiner: 'The Sandler system: up-front contracts, pain, budget, decision, equal stature.',
    core: 'The Sandler Selling System is a submarine with seven compartments, each sealed before moving on: Bonding & Rapport, Up-Front Contract, Pain, Budget, Decision, Fulfillment (presentation) and Post-Sell. The seller acts as an equal, qualifies hard, and is happy to hear "no". Prospects follow a "buyer system" that keeps sellers chasing; Sandler breaks it. Don\'t do unpaid consulting; don\'t present until Pain, Budget and Decision are qualified.',
    terms: ['Up-Front Contract', 'Pain Funnel', 'Budget step', 'Decision step', 'Fulfillment', 'Post-Sell', 'reversing', 'negative reverse selling', 'equal business stature', 'unpaid consultant', '"think it over"', 'submarine'],
    techniques: [
      { name: 'Up-Front Contract', idea: 'At the start, agree on time, purpose, each side\'s agenda and the possible outcomes, including that "no" is acceptable, and what happens next if it\'s a fit.', good: '"We have 20 minutes. I\'d like to ask about X, you\'ll want to know Y; at the end we decide together whether a next step makes sense. Fair?"', bad: 'No agenda; jumps into a pitch; no agreement on what happens at the end.', line: 'Is it okay if at the end of this we decide together whether it\'s worth a next step, and if it\'s not, you just tell me?' },
      { name: 'Pain Funnel', idea: 'A sequence of questions that goes from surface to personal impact: "Tell me more…", "Can you give an example?", "How long has it been a problem?", "What have you tried?", "How much has it cost you?", "How do you feel about that?", "Have you given up trying to deal with it?" People buy emotionally to remove pain.', good: 'Takes a surface issue down to cost and personal feeling.', bad: 'Stops at the surface and starts presenting.' },
      { name: 'Qualify Budget', idea: 'Openly find out whether money is available and how much they\'re willing to invest to solve the pain, before presenting.', good: 'Asks about budget and investment before quoting.', bad: 'Quotes price (or discounts) without ever asking about budget.' },
      { name: 'Qualify the Decision process', idea: 'Who decides, how, by when, and what could stop it. Involve all decision-makers before presenting.', good: 'Asks who else is involved and how they decide, then arranges to include them.', bad: 'Presents to one person, then lets them "talk it over" with the real decision-maker alone.' },
      { name: 'Don\'t present before qualifying (no unpaid consulting)', idea: 'Fulfillment (the presentation) comes after Pain, Budget and Decision. Presenting earlier gives free consulting and invites "I\'ll think it over".', good: 'Presentation is short and targeted at the qualified pain.', bad: 'Feature presentation and price in the first minutes.' },
      { name: 'Equal business stature', idea: 'Act as a peer, not a supplicant. No neediness, no begging, no over-eagerness to please.', good: 'Calm, unhurried, willing to walk away.', bad: '"No pressure!", rushing to discount, apologising, chasing.' },
      { name: 'Reversing', idea: 'Answer a question with a question to understand the real intent behind it.', good: 'Buyer: "Do you work with companies like ours?" Seller: "Sure, why does that matter to you?"', bad: 'Answers every question literally without learning the intent.' },
      { name: 'Get a clear yes or no; Post-Sell', idea: '"I\'ll think it over" is not an outcome. End with a clear decision or a precisely defined next step, then Post-Sell to prevent buyer\'s remorse or backing out.', good: 'Explicit next step with a date, or an honest "no".', bad: 'Ends with "send me information" and hope.' },
    ],
  },
  {
    id: 'tracy',
    cover: 'https://covers.openlibrary.org/b/id/13270498-L.jpg',
    title: 'The Psychology of Selling',
    author: 'Brian Tracy',
    year: 1985,
    category: 'Prospecting & closing',
    bestFor: 'Fundamentals, confidence, closing',
    oneLiner: 'Classic fundamentals: confidence, needs, benefits, objections, and asking for the sale.',
    core: 'Sales success is driven by the seller\'s self-concept and confidence. The best salespeople are consultants and friends: they ask questions, listen, find the customer\'s real needs and the key benefit (the "hot button") that will trigger the decision, present benefits not features, treat objections as requests for information, and always ask for the order. The fear of rejection is the biggest obstacle; the most common failure is never asking.',
    terms: ['self-concept', 'hot button', 'key benefit', 'friendship selling', 'consultative selling', 'objections as requests for information', 'closing techniques', 'invitational close', 'alternative close', 'fear of rejection'],
    techniques: [
      { name: 'Ask, listen, and find the hot button', idea: 'Find the single key benefit that, more than anything, will make this customer buy, then build the presentation around it.', good: 'Identifies the one thing that matters most to the buyer and keeps returning to it.', bad: 'Presents everything equally; never finds what truly matters.' },
      { name: 'Benefits, not features', idea: 'Customers buy what the product does for them. Translate every feature into "which means that…".', good: 'Each feature is linked to a specific gain for the buyer.', bad: 'Feature lists, awards, company facts.' },
      { name: 'Objections as requests for information', idea: 'Welcome objections; they show interest. Clarify, answer, confirm.', good: 'Asks what\'s behind the objection and answers it calmly.', bad: 'Gets defensive or dismisses the objection.' },
      { name: 'Confidence and self-concept', idea: 'Belief in yourself and your product shows in your voice and wording. Hesitation reduces trust.', good: 'Clear, certain statements; admits gaps confidently.', bad: 'Hedging, "euh", backing down from claims.' },
      { name: 'Ask for the order (close)', idea: 'Always ask for a decision or commitment. Use the invitational close ("Why don\'t you give it a try?") or alternative close ("Tuesday or Thursday?").', good: 'Clear request for the next commitment.', bad: 'Never asks; leaves it to the buyer.' },
    ],
  },
  {
    id: 'carnegie',
    cover: 'https://covers.openlibrary.org/b/isbn/9780671027032-L.jpg',
    title: 'How to Win Friends and Influence People',
    author: 'Dale Carnegie',
    year: 1936,
    category: 'Communication',
    bestFor: 'Rapport, likeability, any conversation',
    oneLiner: 'Timeless principles of rapport, respect and persuasion.',
    core: 'People are driven by the desire to feel important and understood. You win people by sincere interest and appreciation, never by criticism or argument. Three parts: fundamental techniques in handling people, six ways to make people like you, and twelve ways to win people to your way of thinking (plus how to change people without resentment).',
    terms: ['don\'t criticize, condemn or complain', 'honest and sincere appreciation', 'arouse an eager want', 'become genuinely interested', 'a person\'s name', 'talk in terms of the other person\'s interests', 'avoid arguments', 'admit mistakes quickly', 'get "yes, yes" responses', 'let them feel the idea is theirs', 'dramatize your ideas'],
    techniques: [
      { name: 'Become genuinely interested in other people', idea: 'Curiosity about the other person, not about your agenda.', good: 'Asks about their situation and follows up on what they say.', bad: 'Talks mostly about yourself and your company.' },
      { name: 'Remember and use their name', idea: 'A person\'s name is to them the sweetest sound in any language.', good: 'Uses the name naturally a few times.', bad: 'Never uses it, or overuses it mechanically.' },
      { name: 'Be a good listener; let them do most of the talking', idea: 'Encourage others to talk about themselves; let the other person do a great deal of the talking.', good: 'Buyer talks more than the seller.', bad: 'Long monologues.' },
      { name: 'Talk in terms of the other person\'s interests', idea: 'Arouse in the other person an eager want by framing everything around what they care about.', good: 'Frames points around the buyer\'s goals.', bad: 'Talks about product, awards, company history.' },
      { name: 'Avoid arguments; never say "you\'re wrong"', idea: 'The only way to win an argument is to avoid it. Show respect for the other person\'s opinions.', good: 'Acknowledges the other view before offering a different one.', bad: 'Contradicts or argues.' },
      { name: 'If you\'re wrong, admit it quickly and emphatically', idea: 'Admitting a mistake disarms people.', good: 'Corrects an overclaim openly and with grace.', bad: 'Backs down awkwardly or doubles down.' },
      { name: 'Get the other person saying "yes, yes"', idea: 'Start with points you agree on; build a pattern of agreement.', good: 'Builds small agreements before the ask.', bad: 'Leads with contentious points.' },
      { name: 'Let the other person feel the idea is theirs', idea: 'People support what they help create.', good: 'Asks questions so the buyer arrives at the conclusion.', bad: 'Seller announces the conclusion.' },
    ],
  },
  {
    id: 'cialdini',
    cover: 'https://covers.openlibrary.org/b/id/431011-L.jpg',
    title: 'Influence: The Psychology of Persuasion',
    author: 'Robert Cialdini',
    year: 1984,
    category: 'Persuasion & influence',
    bestFor: 'Persuasion, framing the offer',
    oneLiner: 'Seven principles of influence, used ethically.',
    core: 'Humans use mental shortcuts ("click, whirr" responses) to decide quickly. Seven principles trigger them: Reciprocity, Commitment & Consistency, Social Proof, Liking, Authority, Scarcity and Unity (added in the 2021 edition). Ethical persuaders use real versions of these; manipulators fake them. Contrast also shapes perception.',
    terms: ['reciprocity', 'reject-then-retreat', 'commitment and consistency', 'foot in the door', 'social proof', 'liking', 'authority', 'scarcity', 'unity', 'contrast principle', 'click, whirr'],
    techniques: [
      { name: 'Reciprocity', idea: 'People feel obliged to return favours. Give something of genuine value first (insight, help, a resource).', good: 'Offers a useful insight or resource before asking for anything.', bad: 'Asks for time and commitment without giving anything.' },
      { name: 'Commitment & consistency', idea: 'Small, voluntary, ideally spoken or written commitments lead to larger consistent ones.', good: 'Gets the buyer to state agreement with small points ("so visibility is the priority, right?").', bad: 'Jumps to a big ask with no small commitments.' },
      { name: 'Social proof', idea: 'People follow similar others. Most powerful when the others are similar to the buyer.', good: 'Specific similar customer and result ("a company your size in your region cut X by Y%").', bad: 'Generic numbers ("1,200 clients") or vague promises of references.' },
      { name: 'Authority', idea: 'Credible expertise persuades. Admitting a small weakness first increases credibility.', good: 'Shows expertise through insight, admits limits honestly.', bad: 'Overclaiming ("we are the only ones") that gets exposed, destroying credibility.' },
      { name: 'Liking', idea: 'We say yes to people we like: similarity, genuine compliments, cooperation towards shared goals.', good: 'Finds common ground, positions as working together.', bad: 'Scripted, impersonal.' },
      { name: 'Scarcity', idea: 'Things are more valuable when rare or running out; loss framing is stronger than gain framing. Only use real scarcity.', good: 'Honest loss framing ("every month this stays the same costs you about X").', bad: 'Fake deadline discounts ("if you sign before the end of the month").' },
      { name: 'Unity', idea: 'Shared identity: "we", being one of them.', good: 'Language of partnership and shared identity.', bad: 'Vendor vs buyer framing.' },
    ],
  },
  {
    id: 'pink',
    cover: 'https://covers.openlibrary.org/b/id/10297418-L.jpg',
    title: 'To Sell Is Human',
    author: 'Daniel H. Pink',
    year: 2012,
    category: 'Communication',
    bestFor: 'Modern, buyer-aware selling',
    oneLiner: 'Attunement, buoyancy and clarity for a world where buyers have information.',
    core: 'We are all in sales ("non-sales selling": moving others). Information asymmetry has flipped toward buyers, so "buyer beware" became "seller beware". The new ABCs are Attunement, Buoyancy and Clarity (replacing "Always Be Closing"). Then: Pitch, Improvise, Serve. Ambiverts outperform extreme extraverts.',
    terms: ['Attunement', 'Buoyancy', 'Clarity', 'ambivert', 'information parity', 'problem finding', 'the Pixar pitch', 'one-word pitch', 'question pitch', 'Improv: "Yes, and"', 'make it personal, make it purposeful', 'interrogative self-talk'],
    techniques: [
      { name: 'Attunement (perspective-taking)', idea: 'Reduce your power, take the other person\'s perspective, strategic mimicry, and be an ambivert: balance talking with listening.', good: 'Adapts to the buyer\'s pace and concerns; listens well.', bad: 'Pushes their own script regardless of the buyer\'s state.' },
      { name: 'Clarity: problem finding, not just problem solving', idea: 'When buyers have information, the value is in helping them find the right problem and frame choices (contrast, fewer options, experiences, the "blemish" of a small honest downside).', good: 'Helps the buyer see what the real problem is.', bad: 'Solves the stated problem without questioning it.' },
      { name: 'The pitch', idea: 'Short pitch forms: one-word, question pitch, rhyming, subject line, Twitter, and Pixar pitch ("Once upon a time… every day… one day… because of that… until finally…").', good: 'Concise, memorable framing.', bad: 'Long, list-like pitch.' },
      { name: 'Improvise: "Yes, and"', idea: 'Hear offers, accept them and build on them rather than blocking.', good: '"Yes, and that\'s exactly why…"', bad: '"Yes, but…" or ignoring what was said.' },
      { name: 'Serve: make it personal and purposeful', idea: 'Selling at its best improves the buyer\'s life; connect to their personal stakes and a larger purpose.', good: 'Ties the solution to what matters to the buyer personally.', bad: 'Purely transactional.' },
      { name: 'Buoyancy', idea: 'Stay afloat through rejection: interrogative self-talk before, positivity ratio during, optimistic explanatory style after.', good: 'Stays positive and steady under scepticism.', bad: 'Deflates or gets defensive when challenged.' },
    ],
  },
  {
    id: 'klaff',
    cover: 'https://covers.openlibrary.org/b/id/7304551-L.jpg',
    title: 'Pitch Anything',
    author: 'Oren Klaff',
    year: 2011,
    category: 'Persuasion & influence',
    bestFor: 'Pitching, high-stakes meetings',
    oneLiner: 'Frame control, status and tension in pitches.',
    core: 'The "croc brain" (old brain) filters every pitch first: it ignores anything boring, rejects anything complicated or threatening. The STRONG method: Setting the frame, Telling the story, Revealing the intrigue, Offering the prize, Nailing the hook point, Getting a decision. Whoever owns the frame owns the conversation. Neediness kills deals.',
    terms: ['croc brain', 'frame control', 'power frame', 'time frame', 'analyst frame', 'prize frame', 'intrigue frame', 'situational status', 'neediness', 'push-pull', 'hot cognition', 'STRONG', 'the big idea'],
    techniques: [
      { name: 'Frame control', idea: 'Every interaction is a clash of frames. Use the prize frame (you are the prize), time frame, intrigue frame and moral authority frame. Don\'t get pulled into the buyer\'s analyst frame (drowning in details) or power frame.', good: 'Sets the terms of the conversation and holds them under pressure.', bad: 'Gets pulled into the buyer\'s frame; reacts rather than leads.' },
      { name: 'Status: no neediness', idea: 'Neediness is the most damaging signal. Maintain high situational status; be willing to walk away.', good: 'Calm, unhurried, qualifies the buyer too.', bad: 'Unprompted discounts, "no pressure!", eagerness to please.' },
      { name: 'Prizing', idea: 'Reframe so the buyer is trying to win you over: you are selective about whom you work with.', good: '"We only work with teams that are serious about fixing this. Is that you?"', bad: 'Chasing the buyer.' },
      { name: 'Short pitch around a big idea', idea: 'The croc brain\'s attention lasts about 20 minutes. Introduce yourself and the big idea in minutes, explain budget and secret sauce, offer the deal, stack frames. Short and simple.', good: 'Tight, structured pitch with one big idea.', bad: 'Long monologue of features, awards and history.' },
      { name: 'Tension and intrigue (push-pull, hot cognition)', idea: 'Create curiosity and some tension, then release it. Push-pull: show some interest, then pull back slightly. Hot cognition: make them want it before they analyse it.', good: 'Teases a surprising insight, creates curiosity.', bad: 'Flat, predictable delivery with no tension.' },
      { name: 'Get a decision', idea: 'End by getting a decision or a clear next step.', good: 'Clear ask.', bad: 'Ends without one.' },
    ],
  },
  {
    id: 'blount',
    cover: 'https://covers.openlibrary.org/b/id/12685538-L.jpg',
    title: 'Fanatical Prospecting',
    author: 'Jeb Blount',
    year: 2015,
    category: 'Prospecting & closing',
    bestFor: 'Cold calls, booking meetings',
    oneLiner: 'Short, confident prospecting calls that get the meeting.',
    core: 'An empty pipeline is the root of sales failure. Prospect relentlessly across channels. The phone call follows a simple five-step framework: Get attention, Identify yourself, Give the reason for the call ("because"), a Bridge to what\'s in it for them, then Ask for what you want, and stop talking. Handle reflex objections (RBOs) with a turnaround script and ask again. Be relaxed, confident and assumptive.',
    terms: ['five-step telephone framework', '"because" statement', 'bridge', 'ask and shut up', 'reflex responses, brush-offs and objections (RBOs)', 'ledge, disrupt, ask', '30-day rule', 'law of replacement', 'assumptive ask'],
    techniques: [
      { name: 'Get attention with their name', idea: 'Open with the prospect\'s name; it gets attention instantly.', good: 'Uses the name at the start.', bad: 'No name, generic opening.' },
      { name: 'Identify yourself and give a "because"', idea: 'Say who you are and why you\'re calling, with "because". People respond to reasons.', good: '"I\'m calling because you asked for a demo…"', bad: 'Unclear reason; launches into a pitch.' },
      { name: 'Bridge to WIIFM, briefly', idea: 'One short statement of what\'s in it for them, relevant to their world. Not a pitch.', good: 'One or two sentences connecting to their likely pain.', bad: 'One-minute company and feature pitch.' },
      { name: 'Ask, then shut up', idea: 'Ask confidently and assumptively for the meeting or next step, then stay silent.', good: '"How about Thursday at 2?" then silence.', bad: 'Never makes the ask, or hedges it.' },
      { name: 'Ledge, disrupt, ask (RBOs)', idea: 'For reflex responses and brush-offs: ledge (relax them: "That\'s fine"), disrupt (a short pattern interrupt), then ask again.', good: 'Handles "send me info" with a turnaround and asks again for a meeting.', bad: 'Accepts "send me information" and ends the call.' },
      { name: 'Relaxed, confident, non-desperate', idea: 'Desperation repels. Sound relaxed and assumptive.', good: 'Calm and confident.', bad: '"No pressure!", rushing, discounting.' },
    ],
  },
  {
    id: 'gitomer',
    cover: 'https://covers.openlibrary.org/b/id/7600338-L.jpg',
    title: 'The Little Red Book of Selling',
    author: 'Jeffrey Gitomer',
    year: 2004,
    category: 'Mindset & method',
    bestFor: 'Relationship selling',
    oneLiner: 'People don\'t like to be sold, but they love to buy.',
    core: '12.5 principles of sales greatness. Customers buy from people they like, believe, trust and have confidence in. Create an atmosphere where people want to buy. Give value first, be prepared, ask smart questions that make people think, use humour, and get "personal". Never ask "what keeps you up at night" type clichés; be memorable.',
    terms: ['12.5 principles', 'people don\'t like to be sold, but they love to buy', 'give value first', 'friendship', 'personal branding', 'smart questions', 'be memorable', 'humor', 'attitude'],
    techniques: [
      { name: 'Make them want to buy, not feel sold', idea: 'Create an atmosphere where buying feels natural. Pushing creates resistance.', good: 'Buyer leans in, asks questions, feels in control.', bad: 'Pushing price and discounts.' },
      { name: 'Ask smart questions that make them think', idea: 'Questions about them and their goals that they haven\'t been asked before and that differentiate you.', good: 'A question that makes the buyer stop and think.', bad: 'Generic, cliché questions.' },
      { name: 'Give value first', idea: 'Bring value (ideas, insight) before asking for anything.', good: 'Shares something useful unprompted.', bad: 'Only takes.' },
      { name: 'Be prepared and memorable', idea: 'Know the prospect and their business; do something that sets you apart.', good: 'Shows research; stands out.', bad: 'Asks things they could have known; sounds like every vendor.' },
      { name: 'Friendship, humour and personality', idea: 'Relationships and appropriate humour make people relax and like you.', good: 'Natural warmth and lightness.', bad: 'Robotic, scripted.' },
    ],
  },
  {
    id: 'belfort',
    cover: 'https://covers.openlibrary.org/b/id/8814984-L.jpg',
    title: 'Way of the Wolf (Straight Line Persuasion)',
    author: 'Jordan Belfort',
    year: 2017,
    category: 'Prospecting & closing',
    bestFor: 'Call control, tonality, closing',
    oneLiner: 'Keep the call on a straight line toward the close (used ethically).',
    core: 'Every sale moves along a straight line from open to close. The prospect needs high certainty on the Three Tens: the product, the salesperson, and the company, plus a low action threshold and manageable pain. You get there through the first four seconds (sharp, enthusiastic, an expert), intelligence gathering, tonality and body language, and looping when objections come (most are smoke screens for low certainty). Use it ethically.',
    terms: ['Straight Line', 'Three Tens', 'certainty', 'action threshold', 'pain threshold', 'first four seconds', 'intelligence gathering', 'tonality', 'looping', 'smoke screens', 'future pacing'],
    techniques: [
      { name: 'First four seconds', idea: 'Come across as sharp as a tack, enthusiastic as hell, and an expert in your field.', good: 'Crisp, confident opening.', bad: 'Hesitant or rambling start.' },
      { name: 'Intelligence gathering', idea: 'Ask questions to learn needs, values, pain and beliefs before presenting.', good: 'Thorough questioning before the pitch.', bad: 'Pitch first.' },
      { name: 'Build certainty on the Three Tens', idea: 'Product, you, company: each must reach high certainty. Logical and emotional case.', good: 'Builds trust in product, seller and company explicitly.', bad: 'Undermines own certainty (backing down, hedging).' },
      { name: 'Tonality', idea: 'Tonality carries certainty, care, curiosity, scarcity; use it deliberately.', good: 'Steady, certain tone.', bad: 'Uncertain, apologetic tone.' },
      { name: 'Stay on the Straight Line', idea: 'Allow tangents but always steer back toward the close.', good: 'Redirects to the goal after detours.', bad: 'Drifts; loses the thread.' },
      { name: 'Looping on objections', idea: 'Most objections are smoke screens for low certainty. Deflect, loop back to build certainty, lower the action threshold, then ask again.', good: 'After an objection, rebuilds certainty and asks again.', bad: 'Accepts the first brush-off.' },
    ],
  },
  {
    id: 'crucial',
    cover: 'https://covers.openlibrary.org/b/id/1711809-L.jpg',
    title: 'Crucial Conversations',
    author: 'Patterson, Grenny, McMillan & Switzler',
    year: 2002,
    category: 'Communication',
    bestFor: 'Tense, emotional or high-stakes talks',
    oneLiner: 'How to talk when stakes are high, opinions vary, and emotions run strong.',
    core: 'A crucial conversation has high stakes, opposing opinions and strong emotions. Success depends on filling the Pool of Shared Meaning. Skills: Start with Heart, Learn to Look (spot silence or violence), Make It Safe (mutual purpose, mutual respect, apologise, contrast, CRIB), Master My Stories, STATE My Path, Explore Others\' Paths (AMPP), Move to Action.',
    terms: ['Pool of Shared Meaning', 'Start with Heart', 'silence or violence', 'Make It Safe', 'mutual purpose', 'mutual respect', 'Contrasting', 'CRIB', 'Path to Action', 'STATE', 'AMPP: Ask, Mirror, Paraphrase, Prime', 'who does what by when'],
    techniques: [
      { name: 'Start with Heart', idea: 'Know what you really want for yourself, for them, for the relationship; avoid the Sucker\'s Choice.', good: 'Stays focused on the real goal under pressure.', bad: 'Gets defensive or wants to "win".' },
      { name: 'Make It Safe (mutual purpose and respect)', idea: 'When safety is at risk, step out and restore it: establish mutual purpose, show respect; use Contrasting ("I don\'t want…, I do want…").', good: '"I don\'t want to push a tool on you; I do want to see if it solves the problem you described."', bad: 'Pushes while the other person withdraws or gets sceptical.' },
      { name: 'Learn to Look: silence or violence', idea: 'Notice when the other person moves into silence (short answers, withdrawing) or violence (attacking).', good: 'Notices short one-word answers and checks in.', bad: 'Ignores signs of withdrawal and keeps talking.' },
      { name: 'STATE my path', idea: 'Share facts, Tell your story, Ask for others\' paths, Talk tentatively, Encourage testing.', good: 'Shares facts, then interpretation tentatively, invites challenge.', bad: 'Absolute claims ("we are the only ones").' },
      { name: 'Explore others\' paths (AMPP)', idea: 'Ask, Mirror, Paraphrase, Prime to understand their view.', good: 'Paraphrases the buyer\'s view and checks it.', bad: 'Doesn\'t check understanding.' },
      { name: 'Move to Action: who does what by when', idea: 'Decide how decisions are made, then document who does what by when, and follow up.', good: 'Clear owner, action and date.', bad: 'Vague "I\'ll send something".' },
    ],
  },
  {
    id: 'jones',
    cover: 'https://covers.openlibrary.org/b/id/15276297-L.jpg',
    title: 'Exactly What to Say',
    author: 'Phil M. Jones',
    year: 2017,
    category: 'Communication',
    bestFor: 'Word choice, phrasing, objections',
    oneLiner: 'Specific "magic words" that make conversations go your way.',
    core: 'A book of short "magic words": phrases that get past the conscious mind and trigger decisions. The right words at the right time create agreement, lower resistance, and move conversations to action.',
    terms: ['magic words', '"I\'m not sure if it\'s for you, but…"', '"Open-minded"', '"What do you know about…?"', '"How would you feel if…?"', '"Just imagine…"', '"When would be a good time…?"', '"I\'m guessing you haven\'t got round to…"', '"Simple swaps"', '"Just out of curiosity"', '"What happens next is…"', '"Most people…"', '"The good news"', '"Before you make your mind up…"', '"Enough"', '"If I can, will you?"'],
    techniques: [
      { name: '"I\'m not sure if it\'s for you, but…"', idea: 'Low-pressure opener that makes people curious and lowers defences.', good: 'Introduces an idea without pressure.', bad: 'Hard pitch from the start.' },
      { name: '"How open-minded are you about…?"', idea: 'People like to see themselves as open-minded, so they say yes to considering it.', good: 'Invites consideration before presenting.', bad: 'Presents without permission.' },
      { name: '"What do you know about…?"', idea: 'Find out what they already know before explaining; avoids telling them things they already know.', good: 'Asks before explaining.', bad: 'Explains features the buyer has already read about.' },
      { name: '"Just imagine…" / "How would you feel if…?"', idea: 'Paint the future outcome so they experience it emotionally.', good: '"Just imagine Monday mornings where you can see exactly what needs attention."', bad: 'Only dry facts.' },
      { name: '"Most people…" (social proof)', idea: 'Tell them what most people in their position do.', good: '"Most teams your size start with a 30-minute session with all decision-makers."', bad: 'No guidance on the usual next step.' },
      { name: '"If I can, will you?"', idea: 'Handle a condition by trading it for commitment.', good: '"If I can find you a reference customer like you, will you join a call with them next week?"', bad: 'Agrees to the request with no commitment back ("I\'ll see what I can do").' },
      { name: '"What happens next is…" / simple choices', idea: 'Tell people what the next step is, or give a choice between two options, rather than an open question.', good: '"What happens next is we book 30 minutes with your partner. Tuesday or Thursday?"', bad: '"Do you have any other questions?" / "Call me if you need anything."' },
    ],
  },
];

export const BOOKS: Book[] = RAW.map((b) => ({ ...b, principles: b.techniques.map((t) => `${t.name}: ${t.idea}`) }));

export function getBook(id: string) {
  return BOOKS.find((b) => b.id === id);
}

/** The full playbook text for the analysis prompt. */
export function bookPlaybook(b: Book) {
  return [
    `### ${b.title} by ${b.author} (${b.year}) — bookId: ${b.id}`,
    `Core idea: ${b.core}`,
    `Book vocabulary: ${b.terms.join('; ')}`,
    `Techniques (assess EACH one):`,
    ...b.techniques.map(
      (t, i) =>
        `${i + 1}. ${t.name}\n   What the book teaches: ${t.idea}\n   Done well: ${t.good}\n   Done badly: ${t.bad}${t.line ? `\n   Example: ${t.line}` : ''}`,
    ),
  ].join('\n');
}
