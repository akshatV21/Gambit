import { Chess } from 'chess.js';
import type {
  BotMoveResult,
  BotProfile,
  PieceSymbol,
  Square,
  TimeControlPreset,
} from './types';

export const BOT_ROSTER: BotProfile[] = [
  {
    id: 'martin-jr',
    name: 'Martin Jr.',
    elo: 400,
    tier: 'beginner',
    emoji: '🌱',
    accentColor: '#66a84c',
    tagline: 'Friendly beginner who plays mostly on instinct.',
    greeting: "Let's have a fun, relaxed game!",
  },
  {
    id: 'emir',
    name: 'Emir',
    elo: 700,
    tier: 'beginner',
    emoji: '🧩',
    accentColor: '#75b253',
    tagline: 'Spots obvious captures, misses deeper tactics.',
    greeting: 'Good luck — watch out for my knights!',
  },
  {
    id: 'chloe',
    name: 'Chloe',
    elo: 1000,
    tier: 'intermediate',
    emoji: '⚡',
    accentColor: '#5c9ee6',
    tagline: 'Develops pieces cleanly and punishes hanging material.',
    greeting: 'Ready to test your opening principles?',
  },
  {
    id: 'sven',
    name: 'Sven',
    elo: 1200,
    tier: 'intermediate',
    emoji: '🛡️',
    accentColor: '#4c8ed6',
    tagline: 'Solid club player who castles early and trades cleanly.',
    greeting: 'May the cleanest calculation win.',
  },
  {
    id: 'nelson',
    name: 'Nelson',
    elo: 1400,
    tier: 'advanced',
    emoji: '👑',
    accentColor: '#e59a3c',
    tagline: 'Aggressive attacker who loves early queen & bishop pressure.',
    greeting: 'Keep an eye on your f7/f2 square!',
  },
  {
    id: 'wendy',
    name: 'Wendy',
    elo: 1650,
    tier: 'advanced',
    emoji: '🎯',
    accentColor: '#d9842b',
    tagline: 'Sharp tactical eye with strong middlegame calculation.',
    greeting: "Don't leave any loose pieces on the board.",
  },
  {
    id: 'antonio',
    name: 'Antonio',
    elo: 1900,
    tier: 'master',
    emoji: '🏛️',
    accentColor: '#b06cd9',
    tagline: 'Positional tactician comfortable in sharp & quiet endgames.',
    greeting: 'A serious classical battle awaits.',
  },
  {
    id: 'wally',
    name: 'Wally',
    elo: 2150,
    tier: 'master',
    emoji: '🔥',
    accentColor: '#9955cc',
    tagline: 'Candidate-master strength who converts tiny positional edges.',
    greeting: "Let's see how accurate your endgame is.",
  },
  {
    id: 'magnus-bot',
    name: 'Magnus Bot',
    elo: 2650,
    tier: 'master',
    emoji: '🏆',
    accentColor: '#e04f44',
    tagline: 'Super-GM precision that grinds down even equal endgames.',
    greeting: 'No easy draws today.',
  },
  {
    id: 'stockfish-max',
    name: 'Stockfish Max',
    elo: 3200,
    tier: 'maximum',
    emoji: '🤖',
    accentColor: '#26c2a3',
    tagline: 'Unrestricted Stockfish engine at full local strength.',
    greeting: 'Full engine strength engaged. Good luck.',
  },
];

export const TIME_CONTROLS: TimeControlPreset[] = [
  { id: 'unlimited', label: 'Unlimited', category: 'unlimited', initialSeconds: 0, incrementSeconds: 0 },
  { id: '1+0', label: '1 min', category: 'bullet', initialSeconds: 60, incrementSeconds: 0 },
  { id: '2+1', label: '2 | 1', category: 'bullet', initialSeconds: 120, incrementSeconds: 1 },
  { id: '3+0', label: '3 min', category: 'blitz', initialSeconds: 180, incrementSeconds: 0 },
  { id: '3+2', label: '3 | 2', category: 'blitz', initialSeconds: 180, incrementSeconds: 2 },
  { id: '5+0', label: '5 min', category: 'blitz', initialSeconds: 300, incrementSeconds: 0 },
  { id: '10+0', label: '10 min', category: 'rapid', initialSeconds: 600, incrementSeconds: 0 },
  { id: '15+10', label: '15 | 10', category: 'rapid', initialSeconds: 900, incrementSeconds: 10 },
  { id: '30+0', label: '30 min', category: 'rapid', initialSeconds: 1800, incrementSeconds: 0 },
];

export const BOT_DELAY_PRESETS = [
  { id: 'instant', label: 'Instant', ms: 150 },
  { id: 'fast', label: 'Fast', ms: 500 },
  { id: 'natural', label: 'Natural', ms: 900 },
  { id: 'human', label: 'Human', ms: 1500 },
  { id: 'slow', label: 'Slow', ms: 2200 },
] as const;

/**
 * Compute remaining wait time before showing a bot move so the bot feels
 * natural rather than snapping back instantly, accounting for engine think time.
 */
export function computeBotWaitMs(
  configuredDelayMs: number,
  elapsedMs: number,
  randomUnit = Math.random()
): number {
  const clamped = Math.max(0, Math.min(5000, configuredDelayMs));
  const target =
    clamped <= 200
      ? clamped
      : Math.round(clamped * (0.85 + Math.max(0, Math.min(1, randomUnit)) * 0.3));
  return Math.max(0, target - Math.max(0, elapsedMs));
}

export function formatClockMs(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped < 20_000) {
    const totalTenths = Math.ceil(clamped / 100);
    const secs = Math.floor(totalTenths / 10);
    const tenths = totalTenths % 10;
    return `0:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  const totalSeconds = Math.ceil(clamped / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const PIECE_VAL: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

/**
 * Lightweight fallback move generator when running in browser preview without Stockfish.
 */
export function computeFallbackBotMove(
  fen: string,
  targetElo: number
): BotMoveResult | null {
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });
  if (legal.length === 0) return null;

  const scored = legal.map((m) => {
    let score = 0;
    if (m.captured) {
      score += PIECE_VAL[m.captured as PieceSymbol] - PIECE_VAL[m.piece as PieceSymbol] * 0.25;
    }
    if (m.promotion) score += 800;
    if (m.san.includes('#')) score += 10000;
    else if (m.san.includes('+')) score += 65;
    if (m.flags.includes('k') || m.flags.includes('q')) score += 75;
    // Slight central preference
    if (['d4', 'e4', 'd5', 'e5', 'c4', 'f4', 'c5', 'f5'].includes(m.to)) {
      score += 22;
    }
    return { move: m, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const poolSize = targetElo <= 700 ? Math.min(5, scored.length) : targetElo <= 1200 ? Math.min(3, scored.length) : 1;
  const pick = scored[Math.floor(Math.random() * poolSize)].move;

  return {
    uci: `${pick.from}${pick.to}${pick.promotion ?? ''}`,
    san: pick.san,
    from: pick.from as Square,
    to: pick.to as Square,
    promotion: (pick.promotion as PieceSymbol | undefined) ?? null,
    evalCp: null,
  };
}
