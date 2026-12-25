import type { BallRecord, FullScorecard, InningsScorecard, MatchRecord } from '../types.js';
import { buildFullScorecard } from '../engine/scoring.js';
import { callGemini } from './gemini.js';

export interface AskMatchResult {
  answer: string;
  grounded: boolean;
  refused: boolean;
  provider: 'gemini' | 'grounded-stats';
  dataUsed: Record<string, unknown>;
}

const UNSUPPORTED_PATTERNS = [
  /\bweather\b/i,
  /\brain\b/i,
  /\btemperature\b/i,
  /\bforecast\b/i,
  /\bpitch report\b/i,
  /\binjur(y|ed|ies)\b/i,
  /\bdressing room\b/i,
  /\bcoach\b/i,
  /\bumpire\b/i,
  /\bcrowd\b/i,
  /\battendance\b/i,
  /\bticket\b/i,
  /\bsalary\b/i,
  /\bipl\b/i,
  /\bworld cup\b/i,
  /\bhead[- ]to[- ]head\b/i,
  /\bhistor(y|ical)\b/i,
  /\bcareer\b/i,
  /\bwho will win\b/i,
  /\bpredict\b/i,
  /\bfuture\b/i,
  /\bnext ball\b/i,
  /\bstock\b/i,
  /\bpresident\b/i,
  /\bprime minister\b/i,
  /\brecipe\b/i,
  /\bcapital of\b/i,
];

function extractVerifiedFacts(match: MatchRecord, balls: BallRecord[], scorecard: FullScorecard) {
  const allBatters = scorecard.innings.flatMap((inn) =>
    inn.batting.map((b) => ({ team: inn.battingTeam, innings: inn.innings, ...b })),
  );
  const allBowlers = scorecard.innings.flatMap((inn) =>
    inn.bowling.map((b) => ({ team: inn.bowlingTeam, innings: inn.innings, ...b })),
  );

  const topScorer = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0] ?? null;
  const topWicketTaker = [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0] ?? null;
  const mostSixes = [...allBatters].sort((a, b) => b.sixes - a.sixes || b.runs - a.runs)[0] ?? null;
  const mostFours = [...allBatters].sort((a, b) => b.fours - a.fours || b.runs - a.runs)[0] ?? null;
  const lastBall = balls.length > 0 ? balls[balls.length - 1] : null;
  const totalExtras = scorecard.innings.reduce((sum, inn) => sum + inn.extras.total, 0);
  const totalBoundaries = scorecard.innings.reduce(
    (sum, inn) => sum + inn.batting.reduce((s, b) => s + b.fours + b.sixes, 0),
    0,
  );
  const totalFours = scorecard.innings.reduce(
    (sum, inn) => sum + inn.batting.reduce((s, b) => s + b.fours, 0),
    0,
  );
  const totalSixes = scorecard.innings.reduce(
    (sum, inn) => sum + inn.batting.reduce((s, b) => s + b.sixes, 0),
    0,
  );

  const summarizeInnings = (inn: InningsScorecard) => ({
    innings: inn.innings,
    team: inn.battingTeam,
    score: `${inn.runs}/${inn.wickets}`,
    overs: inn.overs,
    runRate: inn.runRate,
    extras: inn.extras,
    topBatters: [...inn.batting]
      .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
      .slice(0, 5)
      .map((b) => ({ name: b.name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes, sr: b.strikeRate, out: b.isOut })),
    topBowlers: [...inn.bowling]
      .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
      .slice(0, 5)
      .map((b) => ({ name: b.name, overs: b.overs, runs: b.runs, wickets: b.wickets, econ: b.economy })),
    fallOfWickets: inn.fallOfWickets,
  });

  return {
    matchTitle: match.title,
    venue: match.venue,
    status: scorecard.status,
    toss: `${match.tossWinner} won the toss and chose to ${match.tossDecision}`,
    ballsBowled: balls.length,
    live: {
      innings: scorecard.live.innings,
      battingTeam: scorecard.live.battingTeam,
      bowlingTeam: scorecard.live.bowlingTeam,
      score: `${scorecard.live.runs}/${scorecard.live.wickets}`,
      overs: scorecard.live.overs,
      runRate: scorecard.live.runRate,
      target: scorecard.live.target,
      requiredRuns: scorecard.live.requiredRuns,
      requiredRunRate: scorecard.live.requiredRunRate,
      ballsRemaining: scorecard.live.ballsRemaining,
      striker: scorecard.live.striker,
      nonStriker: scorecard.live.nonStriker,
      bowler: scorecard.live.bowler,
      winProbability: scorecard.live.winProbability,
      resultText: scorecard.live.resultText,
    },
    leaders: {
      topScorer: topScorer ? { name: topScorer.name, team: topScorer.team, runs: topScorer.runs, balls: topScorer.balls, fours: topScorer.fours, sixes: topScorer.sixes, sr: topScorer.strikeRate } : null,
      topWicketTaker: topWicketTaker && topWicketTaker.wickets > 0 ? { name: topWicketTaker.name, team: topWicketTaker.team, wickets: topWicketTaker.wickets, runs: topWicketTaker.runs, overs: topWicketTaker.overs } : null,
      mostSixes: mostSixes && mostSixes.sixes > 0 ? { name: mostSixes.name, sixes: mostSixes.sixes, team: mostSixes.team } : null,
      mostFours: mostFours && mostFours.fours > 0 ? { name: mostFours.name, fours: mostFours.fours, team: mostFours.team } : null,
    },
    totals: { totalExtras, totalBoundaries, totalFours, totalSixes },
    lastBall: lastBall
      ? {
          seq: lastBall.seq,
          over: `${lastBall.over}.${lastBall.ballInOver}`,
          batsman: lastBall.batsman,
          bowler: lastBall.bowler,
          event: lastBall.eventLabel,
          totalRuns: lastBall.totalRuns,
          isWicket: lastBall.isWicket,
          commentary: lastBall.commentary,
        }
      : null,
    inningsBreakdown: scorecard.innings.map(summarizeInnings),
  };
}

function answerFromVerifiedFacts(question: string, facts: ReturnType<typeof extractVerifiedFacts>): { answer: string; refused: boolean } {
  const q = question.toLowerCase();

  if (UNSUPPORTED_PATTERNS.some((re) => re.test(question))) {
    return {
      answer: "I can only answer questions using this match's stored live data (scores, players, overs, wickets, extras, run rate, and commentary). I cannot verify or answer that from the match database.",
      refused: true,
    };
  }

  if (facts.ballsBowled === 0) {
    return {
      answer: `No deliveries have been bowled yet in ${facts.matchTitle} at ${facts.venue}. ${facts.toss}.`,
      refused: false,
    };
  }

  // Player-specific lookup
  for (const inn of facts.inningsBreakdown) {
    const matchedBat = inn.topBatters.find((b) => q.includes(b.name.toLowerCase()) || q.includes(b.name.split(' ').slice(-1)[0].toLowerCase()));
    if (matchedBat && (q.includes('how many') || q.includes('score') || q.includes('runs') || q.includes('strike rate') || q.includes('playing') || q.includes('stats'))) {
      return {
        answer: `${matchedBat.name} (${inn.team}) has scored ${matchedBat.runs} run${matchedBat.runs === 1 ? '' : 's'} off ${matchedBat.balls} ball${matchedBat.balls === 1 ? '' : 's'} (${matchedBat.fours} four${matchedBat.fours === 1 ? '' : 's'}, ${matchedBat.sixes} six${matchedBat.sixes === 1 ? '' : 'es'}, SR ${matchedBat.sr}) and is currently ${matchedBat.out ? 'out' : 'not out'}.`,
        refused: false,
      };
    }
    const matchedBowl = inn.topBowlers.find((b) => q.includes(b.name.toLowerCase()) || q.includes(b.name.split(' ').slice(-1)[0].toLowerCase()));
    if (matchedBowl && (q.includes('bowl') || q.includes('wicket') || q.includes('economy') || q.includes('figure'))) {
      return {
        answer: `${matchedBowl.name} has figures of ${matchedBowl.wickets}/${matchedBowl.runs} in ${matchedBowl.overs} overs (economy ${matchedBowl.econ}).`,
        refused: false,
      };
    }
  }

  if (/top scorer|highest scorer|most runs|leading run|best bat/.test(q)) {
    const ts = facts.leaders.topScorer;
    if (!ts) return { answer: 'There is no top scorer recorded yet in the stored match data.', refused: false };
    return {
      answer: `${ts.name} (${ts.team}) is the top scorer with ${ts.runs} run${ts.runs === 1 ? '' : 's'} off ${ts.balls} ball${ts.balls === 1 ? '' : 's'} (${ts.fours} fours, ${ts.sixes} sixes, SR ${ts.sr}).`,
      refused: false,
    };
  }

  if (/most wickets|top bowler|best bowler|leading wicket|highest wicket/.test(q)) {
    const tw = facts.leaders.topWicketTaker;
    if (!tw) return { answer: 'No wickets have fallen yet in the stored match data.', refused: false };
    return {
      answer: `${tw.name} (${tw.team}) leads the wicket-takers with ${tw.wickets} wicket${tw.wickets === 1 ? '' : 's'} for ${tw.runs} runs in ${tw.overs} overs.`,
      refused: false,
    };
  }

  if (/six(es)?/.test(q)) {
    const ms = facts.leaders.mostSixes;
    if (!ms) return { answer: `There have been 0 sixes hit so far in the match data.`, refused: false };
    return {
      answer: `Total sixes in the match: ${facts.totals.totalSixes}. Most sixes: ${ms.name} (${ms.team}) with ${ms.sixes}.`,
      refused: false,
    };
  }

  if (/four(s)?|boundar/.test(q)) {
    return {
      answer: `So far there have been ${facts.totals.totalFours} fours and ${facts.totals.totalSixes} sixes (${facts.totals.totalBoundaries} boundaries total).`,
      refused: false,
    };
  }

  if (/extra|wide|no[- ]?ball|bye/.test(q)) {
    const innExtras = facts.inningsBreakdown
      .map((i) => `${i.team}: ${i.extras.total} (wd ${i.extras.wides}, nb ${i.extras.noBalls}, b ${i.extras.byes}, lb ${i.extras.legByes})`)
      .join('; ');
    return {
      answer: `Total extras: ${facts.totals.totalExtras}. Breakdown — ${innExtras}.`,
      refused: false,
    };
  }

  if (/run rate|rrr|required/.test(q)) {
    if (facts.live.requiredRuns !== null && facts.live.requiredRunRate !== null) {
      return {
        answer: `${facts.live.battingTeam} are scoring at ${facts.live.runRate} RPO. They need ${facts.live.requiredRuns} runs from ${facts.live.ballsRemaining} balls (required run rate ${facts.live.requiredRunRate}).`,
        refused: false,
      };
    }
    return {
      answer: `${facts.live.battingTeam}'s current run rate is ${facts.live.runRate} (${facts.live.score} in ${facts.live.overs} overs).`,
      refused: false,
    };
  }

  if (/toss/.test(q)) {
    return { answer: `${facts.toss}.`, refused: false };
  }

  if (/win prob|chance|who is winning|who's winning|ahead/.test(q)) {
    const wp = facts.live.winProbability;
    return {
      answer: `Current model win probability: ${wp.teamAShort} ${wp.teamAProb}% vs ${wp.teamBShort} ${wp.teamBProb}% (${wp.basis}).`,
      refused: false,
    };
  }

  if (/last ball|previous ball|latest ball|recent/.test(q) && facts.lastBall) {
    return {
      answer: `Last delivery (${facts.lastBall.over}): ${facts.lastBall.bowler} to ${facts.lastBall.batsman} — ${facts.lastBall.event} (${facts.lastBall.totalRuns} run${facts.lastBall.totalRuns === 1 ? '' : 's'}). Score: ${facts.live.battingTeam} ${facts.live.score} (${facts.live.overs}).`,
      refused: false,
    };
  }

  if (/crease|batting now|on strike|who is batting|who is bowling/.test(q)) {
    const s = facts.live.striker;
    const ns = facts.live.nonStriker;
    const bw = facts.live.bowler;
    return {
      answer: `At the crease for ${facts.live.battingTeam}: ${s?.name}* ${s?.runs}(${s?.balls}) and ${ns?.name} ${ns?.runs}(${ns?.balls}). Current bowler: ${bw?.name} (${bw?.wickets}/${bw?.runs} in ${bw?.overs}).`,
      refused: false,
    };
  }

  if (/score|summary|status|update|wickets|overs|target/.test(q)) {
    const chaseText =
      facts.live.target !== null
        ? ` Target: ${facts.live.target} (need ${facts.live.requiredRuns} off ${facts.live.ballsRemaining} balls, RRR ${facts.live.requiredRunRate}).`
        : '';
    const result = facts.live.resultText ? ` Result: ${facts.live.resultText}.` : '';
    return {
      answer: `${facts.live.battingTeam} are ${facts.live.score} after ${facts.live.overs} overs (CRR ${facts.live.runRate}).${chaseText}${result}`,
      refused: false,
    };
  }

  // Default refusal when we can't verify the question against stored stats
  return {
    answer: `I can only answer verified stats from this match database (current score, top scorer, wickets, run rate, extras, boundaries, toss, last ball, and win probability). Current snapshot: ${facts.live.battingTeam} ${facts.live.score} (${facts.live.overs} ov, CRR ${facts.live.runRate}).`,
    refused: false,
  };
}

/**
 * Answers fan questions strictly using verified database statistics.
 * Never invents numbers and refuses questions outside the stored match data.
 */
export async function askTheMatch(
  match: MatchRecord,
  balls: BallRecord[],
  question: string,
): Promise<AskMatchResult> {
  const cleanQuestion = question.trim();
  const scorecard = buildFullScorecard(match, balls);
  const facts = extractVerifiedFacts(match, balls, scorecard);

  // Immediately refuse unsupported off-field / predictive questions before hitting LLM
  if (UNSUPPORTED_PATTERNS.some((re) => re.test(cleanQuestion))) {
    return {
      answer: "I can only answer questions backed by this match's stored ball-by-ball database (scores, players, wickets, overs, extras, and run rates). I don't have data to answer that question.",
      grounded: true,
      refused: true,
      provider: 'grounded-stats',
      dataUsed: { ballsBowled: facts.ballsBowled, status: facts.status },
    };
  }

  const aiAnswer = await callGemini({
    systemPrompt: [
      'You are Krikbuzz Match Analyst.',
      'Answer the user question ONLY using the verified JSON statistics provided below.',
      'Rules:',
      '1. NEVER invent, estimate, or extrapolate any number, stat, player fact, weather, injury, or historical record not explicitly in the JSON.',
      '2. If the JSON does not contain enough information to answer the question, explicitly refuse with: "I cannot answer that from the stored match data."',
      '3. Be concise (1-3 sentences) and cite exact numbers from the JSON.',
    ].join('\n'),
    userPrompt: `VERIFIED_MATCH_DATA:\n${JSON.stringify(facts)}\n\nQUESTION: ${cleanQuestion}`,
    temperature: 0.1,
    maxOutputTokens: 160,
    timeoutMs: 6500,
  });

  if (aiAnswer) {
    const refused = /cannot answer|don't have (that |enough )?data|not available in the stored/i.test(aiAnswer);
    return {
      answer: aiAnswer,
      grounded: true,
      refused,
      provider: 'gemini',
      dataUsed: { ballsBowled: facts.ballsBowled, liveScore: facts.live.score, overs: facts.live.overs },
    };
  }

  const fallback = answerFromVerifiedFacts(cleanQuestion, facts);
  return {
    answer: fallback.answer,
    grounded: true,
    refused: fallback.refused,
    provider: 'grounded-stats',
    dataUsed: { ballsBowled: facts.ballsBowled, liveScore: facts.live.score, overs: facts.live.overs },
  };
}
