export interface PlayerProfile {
  name: string;
  role: 'bat' | 'all' | 'wk' | 'bowl';
  battingRating: number; // 0.6 - 1.3
  bowlingRating: number; // 0.6 - 1.3
}

export interface TeamRoster {
  name: string;
  shortName: string;
  batters: string[];
  bowlers: string[];
  players: PlayerProfile[];
}

export const INDIA_ROSTER: TeamRoster = {
  name: 'India',
  shortName: 'IND',
  batters: [
    'Rohit Sharma',
    'Yashasvi Jaiswal',
    'Virat Kohli',
    'Suryakumar Yadav',
    'Rishabh Pant',
    'Hardik Pandya',
    'Axar Patel',
    'Ravindra Jadeja',
    'Kuldeep Yadav',
    'Jasprit Bumrah',
    'Arshdeep Singh',
  ],
  bowlers: [
    'Jasprit Bumrah',
    'Arshdeep Singh',
    'Hardik Pandya',
    'Kuldeep Yadav',
    'Axar Patel',
  ],
  players: [
    { name: 'Rohit Sharma', role: 'bat', battingRating: 1.25, bowlingRating: 0.6 },
    { name: 'Yashasvi Jaiswal', role: 'bat', battingRating: 1.18, bowlingRating: 0.6 },
    { name: 'Virat Kohli', role: 'bat', battingRating: 1.28, bowlingRating: 0.6 },
    { name: 'Suryakumar Yadav', role: 'bat', battingRating: 1.3, bowlingRating: 0.6 },
    { name: 'Rishabh Pant', role: 'wk', battingRating: 1.12, bowlingRating: 0.6 },
    { name: 'Hardik Pandya', role: 'all', battingRating: 1.1, bowlingRating: 1.05 },
    { name: 'Axar Patel', role: 'all', battingRating: 0.92, bowlingRating: 1.08 },
    { name: 'Ravindra Jadeja', role: 'all', battingRating: 0.95, bowlingRating: 1.1 },
    { name: 'Kuldeep Yadav', role: 'bowl', battingRating: 0.68, bowlingRating: 1.2 },
    { name: 'Jasprit Bumrah', role: 'bowl', battingRating: 0.65, bowlingRating: 1.32 },
    { name: 'Arshdeep Singh', role: 'bowl', battingRating: 0.62, bowlingRating: 1.14 },
  ],
};

export const AUSTRALIA_ROSTER: TeamRoster = {
  name: 'Australia',
  shortName: 'AUS',
  batters: [
    'Travis Head',
    'David Warner',
    'Mitchell Marsh',
    'Glenn Maxwell',
    'Marcus Stoinis',
    'Tim David',
    'Matthew Wade',
    'Pat Cummins',
    'Mitchell Starc',
    'Adam Zampa',
    'Josh Hazlewood',
  ],
  bowlers: [
    'Mitchell Starc',
    'Josh Hazlewood',
    'Pat Cummins',
    'Adam Zampa',
    'Glenn Maxwell',
  ],
  players: [
    { name: 'Travis Head', role: 'bat', battingRating: 1.26, bowlingRating: 0.7 },
    { name: 'David Warner', role: 'bat', battingRating: 1.18, bowlingRating: 0.6 },
    { name: 'Mitchell Marsh', role: 'all', battingRating: 1.15, bowlingRating: 0.95 },
    { name: 'Glenn Maxwell', role: 'all', battingRating: 1.22, bowlingRating: 1.0 },
    { name: 'Marcus Stoinis', role: 'all', battingRating: 1.08, bowlingRating: 0.96 },
    { name: 'Tim David', role: 'bat', battingRating: 1.12, bowlingRating: 0.65 },
    { name: 'Matthew Wade', role: 'wk', battingRating: 0.98, bowlingRating: 0.6 },
    { name: 'Pat Cummins', role: 'bowl', battingRating: 0.8, bowlingRating: 1.2 },
    { name: 'Mitchell Starc', role: 'bowl', battingRating: 0.75, bowlingRating: 1.22 },
    { name: 'Adam Zampa', role: 'bowl', battingRating: 0.64, bowlingRating: 1.16 },
    { name: 'Josh Hazlewood', role: 'bowl', battingRating: 0.62, bowlingRating: 1.24 },
  ],
};

export function getRosterForTeam(teamName: string): TeamRoster {
  if (teamName.toLowerCase().includes('india')) return INDIA_ROSTER;
  return AUSTRALIA_ROSTER;
}

export function getPlayerProfile(teamName: string, playerName: string): PlayerProfile {
  const roster = getRosterForTeam(teamName);
  return (
    roster.players.find((p) => p.name === playerName) || {
      name: playerName,
      role: 'bat',
      battingRating: 1.0,
      bowlingRating: 1.0,
    }
  );
}
