import type { BallRecord } from '../types.js';
import { formatOvers } from '../engine/scoring.js';
import { callGemini } from './gemini.js';

export interface CommentaryResult {
  text: string;
  by: 'gemini' | 'facts';
}

function buildFactCommentary(ball: BallRecord): string {
  const ov = `${ball.over}.${ball.isLegal ? ball.ballInOver : Math.max(0, ball.ballInOver - 1)}`;
  const score = `${ball.battingTeam} ${ball.scoreAfter}/${ball.wicketsAfter} (${formatOvers(ball.legalBalls)})`;

  if (ball.isWicket) {
    const how = ball.wicketType || 'out';
    const outName = ball.dismissed || ball.batsman;
    return `${ov} WICKET! ${outName} is ${how} against ${ball.bowler} — ${score}.`;
  }
  if (ball.extraType === 'wide') {
    return `${ov} ${ball.bowler} sends down a wide worth ${ball.runsExtra} extra run${ball.runsExtra > 1 ? 's' : ''} — ${score}.`;
  }
  if (ball.extraType === 'no_ball') {
    return `${ov} No-ball from ${ball.bowler}! ${ball.batsman} collects ${ball.runsBat} off the bat (${ball.totalRuns} total) — ${score}.`;
  }
  if (ball.extraType === 'bye') {
    return `${ov} ${ball.runsExtra} bye${ball.runsExtra > 1 ? 's' : ''} taken off ${ball.bowler} — ${score}.`;
  }
  if (ball.extraType === 'leg_bye') {
    return `${ov} ${ball.runsExtra} leg-bye${ball.runsExtra > 1 ? 's' : ''} off ${ball.bowler} to ${ball.batsman} — ${score}.`;
  }
  if (ball.runsBat === 6) {
    return `${ov} SIX! ${ball.batsman} launches ${ball.bowler} over the ropes — ${score}.`;
  }
  if (ball.runsBat === 4) {
    return `${ov} FOUR! ${ball.batsman} finds the boundary off ${ball.bowler} — ${score}.`;
  }
  if (ball.runsBat === 0) {
    return `${ov} Dot ball from ${ball.bowler} to ${ball.batsman}, pressure builds — ${score}.`;
  }
  return `${ov} ${ball.batsman} works ${ball.bowler} for ${ball.runsBat} run${ball.runsBat > 1 ? 's' : ''} — ${score}.`;
}

/**
 * Generates exactly one sentence of commentary strictly from the committed ball JSON.
 * Always called asynchronously AFTER the ball event is committed and broadcast.
 */
export async function generateBallCommentary(ball: BallRecord): Promise<CommentaryResult> {
  const factPayload = {
    over: `${ball.over}.${ball.ballInOver}`,
    innings: ball.innings,
    battingTeam: ball.battingTeam,
    bowlingTeam: ball.bowlingTeam,
    batsman: ball.batsman,
    bowler: ball.bowler,
    runsBat: ball.runsBat,
    runsExtra: ball.runsExtra,
    totalRuns: ball.totalRuns,
    extraType: ball.extraType,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissed: ball.dismissed,
    scoreAfter: `${ball.scoreAfter}/${ball.wicketsAfter}`,
    oversAfter: formatOvers(ball.legalBalls),
  };

  const aiText = await callGemini({
    systemPrompt:
      'You are a crisp T20 cricket commentator. Write EXACTLY ONE lively sentence describing ONLY the delivery data provided. Never invent fielding positions, speeds, crowd reactions, or statistics not present in the JSON. Keep it under 24 words.',
    userPrompt: `Ball data:\n${JSON.stringify(factPayload)}`,
    temperature: 0.4,
    maxOutputTokens: 60,
    timeoutMs: 4500,
  });

  if (aiText) {
    const oneLine = aiText.replace(/\s+/g, ' ').trim();
    return { text: oneLine, by: 'gemini' };
  }

  return { text: buildFactCommentary(ball), by: 'facts' };
}
