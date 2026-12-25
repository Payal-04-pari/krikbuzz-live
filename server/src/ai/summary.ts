import type { InningsScorecard, MatchRecord } from '../types.js';
import { callGemini } from './gemini.js';

export interface InningsSummaryDraft {
  summary: string;
  highlights: string[];
  provider: 'gemini' | 'stats';
}

function buildStatsHighlights(match: MatchRecord, card: InningsScorecard): InningsSummaryDraft {
  const topBat = [...card.batting].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const topBowl = [...card.bowling].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  const bestOver = [...card.oversBreakdown].sort((a, b) => b.runs - a.runs)[0];

  const highlights: string[] = [];
  if (topBat) {
    highlights.push(
      `${topBat.name} top-scored with ${topBat.runs} (${topBat.balls}b, ${topBat.fours}x4, ${topBat.sixes}x6, SR ${topBat.strikeRate}).`,
    );
  }
  if (topBowl) {
    highlights.push(
      `${topBowl.name} led the ${card.bowlingTeam} attack with ${topBowl.wickets}/${topBowl.runs} in ${topBowl.overs} overs (Econ ${topBowl.economy}).`,
    );
  }
  if (bestOver) {
    highlights.push(
      `Biggest over: Over ${bestOver.over} yielded ${bestOver.runs} run${bestOver.runs === 1 ? '' : 's'} against ${bestOver.bowler}.`,
    );
  }
  while (highlights.length < 3) {
    highlights.push(`${card.battingTeam} extras contributed ${card.extras.total} runs (${card.extras.wides} wd, ${card.extras.noBalls} nb).`);
  }

  return {
    summary: `${card.battingTeam} finished Innings ${card.innings} at ${card.runs}/${card.wickets} in ${card.overs} overs (run rate ${card.runRate}) against ${card.bowlingTeam} in ${match.title}.`,
    highlights: highlights.slice(0, 3),
    provider: 'stats',
  };
}

/**
 * Generates an innings summary with exactly 3 highlights when an innings concludes (G2).
 */
export async function generateInningsSummary(
  match: MatchRecord,
  card: InningsScorecard,
): Promise<InningsSummaryDraft> {
  const payload = {
    matchTitle: match.title,
    innings: card.innings,
    battingTeam: card.battingTeam,
    bowlingTeam: card.bowlingTeam,
    score: `${card.runs}/${card.wickets}`,
    overs: card.overs,
    runRate: card.runRate,
    extras: card.extras,
    topBatters: [...card.batting]
      .sort((a, b) => b.runs - a.runs)
      .slice(0, 4)
      .map((b) => ({ name: b.name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes, sr: b.strikeRate })),
    topBowlers: [...card.bowling]
      .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
      .slice(0, 4)
      .map((b) => ({ name: b.name, wickets: b.wickets, runs: b.runs, overs: b.overs, econ: b.economy })),
    biggestOver: [...card.oversBreakdown].sort((a, b) => b.runs - a.runs)[0] ?? null,
  };

  const aiResp = await callGemini({
    systemPrompt:
      'Summarize the completed cricket innings using ONLY the JSON data provided. Never invent stats. Return valid JSON: {"summary": "one crisp sentence", "highlights": ["point 1", "point 2", "point 3"]}.',
    userPrompt: JSON.stringify(payload),
    temperature: 0.25,
    maxOutputTokens: 220,
    timeoutMs: 6000,
  });

  if (aiResp) {
    try {
      const parsed = JSON.parse(aiResp.replace(/```json|```/g, '').trim()) as {
        summary?: string;
        highlights?: string[];
      };
      if (parsed.summary && Array.isArray(parsed.highlights) && parsed.highlights.length >= 3) {
        return {
          summary: parsed.summary,
          highlights: parsed.highlights.slice(0, 3),
          provider: 'gemini',
        };
      }
    } catch {
      // Fall back to deterministic summary
    }
  }

  return buildStatsHighlights(match, card);
}
