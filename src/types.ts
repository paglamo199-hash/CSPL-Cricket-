export type DeliveryKind =
  | 'dot'
  | 'run'
  | 'four'
  | 'six'
  | 'wide'
  | 'noball'
  | 'wicket';

export interface DeliveryEvent {
  kind: DeliveryKind;
  runs: number;
  label: string;
  battingTeam: string;
}

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
}

export interface InningsState {
  runs: number;
  wickets: number;
  balls: number;
  extras: number;
  batters: [BatterStats, BatterStats];
  bowlerName: string;
  bowlerRuns: number;
  bowlerWickets: number;
  currentOverBalls: string[];
  done: boolean;
}

export interface MatchSnapshot {
  inningsState: InningsState;
  inningsNumber: 1 | 2;
  firstInningsScore: number | null;
  battingTeamIndex: 0 | 1;
  statusMessage: string;
}

export interface MatchHistoryEntry {
  id: string;
  summary: string;
  scoreLine: string;
  timestamp: number;
}

export interface MatchConfig {
  teamA: string;
  teamB: string;
  oversLimit: number;
  tossBattingIndex: 0 | 1;
}

export interface MatchViewModel {
  config: MatchConfig;
  started: boolean;
  inningsNumber: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  balls: number;
  oversText: string;
  crrText: string;
  rrrText: string;
  extras: number;
  target: number | null;
  remainingRuns: number | null;
  remainingBalls: number;
  striker: BatterStats;
  nonStriker: BatterStats;
  bowlerName: string;
  bowlerRuns: number;
  bowlerWickets: number;
  currentOverBalls: string[];
  done: boolean;
  canUndo: boolean;
  statusMessage: string;
  history: MatchHistoryEntry[];
}
