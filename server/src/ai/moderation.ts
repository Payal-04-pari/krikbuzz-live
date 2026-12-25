import { callGemini } from './gemini.js';

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
  provider: 'rules' | 'gemini';
}

const ABUSIVE_PATTERNS: RegExp[] = [
  /\b(fuck|fucking|fucker|shithead|bullshit|asshole|bastard|bitch|cunt|dickhead|motherfucker|slut|whore|retard)\b/i,
  /\b(kill yourself|kys|i will kill you|die idiot|burn in hell|rape)\b/i,
  /\b(nigger|nigga|faggot|chink|kike|spic|paki)\b/i,
  /\b(idiot|moron|stupid bastard|scumbag|loser trash|trash human)\b/i,
  /\b(hate\s+(indians|australians|muslims|hindus|christians|jews|blacks|whites))\b/i,
  /\b(buy\s+crypto|free\s+money|click\s+here\s+http|telegram\s+@)\b/i,
];

function checkRuleModeration(text: string): string | null {
  const normalized = text.replace(/[@$!*_.0-9]/g, (ch) => {
    if (ch === '@') return 'a';
    if (ch === '$') return 's';
    if (ch === '!') return 'i';
    if (ch === '0') return 'o';
    if (ch === '1') return 'i';
    return '';
  });

  for (const re of ABUSIVE_PATTERNS) {
    if (re.test(text) || re.test(normalized)) {
      return 'Message blocked by moderation: abusive, hateful, threatening, or spam content is not allowed.';
    }
  }
  return null;
}

/**
 * Moderates fan chat BEFORE persistence and broadcast.
 * Uses fast deterministic abuse guardrails plus Gemini classification when configured.
 */
export async function moderateChatMessage(text: string): Promise<ModerationResult> {
  const trimmed = text.trim();
  if (!trimmed) {
    return { allowed: false, reason: 'Message cannot be empty.', provider: 'rules' };
  }

  const ruleReason = checkRuleModeration(trimmed);
  if (ruleReason) {
    return { allowed: false, reason: ruleReason, provider: 'rules' };
  }

  const aiResp = await callGemini({
    systemPrompt: [
      'You are a strict live sports chat moderator.',
      'Classify whether the message is safe for a family-friendly cricket match chat.',
      'Block harassment, slurs, profanity, threats, hate speech, sexual content, doxxing, or spam.',
      'Allow normal cricket banter, cheering, criticism of shots/tactics, and mild sports frustration.',
      'Reply strictly with JSON: {"allowed": true} or {"allowed": false, "reason": "short reason"}.',
    ].join('\n'),
    userPrompt: `Message: ${JSON.stringify(trimmed)}`,
    temperature: 0,
    maxOutputTokens: 60,
    timeoutMs: 3500,
  });

  if (aiResp) {
    try {
      const cleaned = aiResp.replace(/```json|```/g, '').trim();
      const parsed = JSON.parse(cleaned) as { allowed?: boolean; reason?: string };
      if (parsed.allowed === false) {
        return {
          allowed: false,
          reason: parsed.reason || 'Message flagged as inappropriate by AI moderation.',
          provider: 'gemini',
        };
      }
      return { allowed: true, provider: 'gemini' };
    } catch {
      // Fail open only after deterministic abuse check already passed
      return { allowed: true, provider: 'rules' };
    }
  }

  return { allowed: true, provider: 'rules' };
}
