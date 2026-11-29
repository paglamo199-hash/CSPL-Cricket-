import type {
  DeliveryEvent,
  InningsState,
  MatchConfig,
  MatchHistoryEntry,
  MatchSnapshot,
  MatchViewModel,
} from './types.ts';

const HISTORY_STORAGE_KEY = 'cspl_cricket_score_history_v1';
const MAX_UNDO_STEPS = 60;

type ChangeListener = (view: MatchViewModel) => void;
type DeliveryListener = (delivery: DeliveryEvent, matchFinished: boolean) => void;

export class MatchEngine {
  private config: MatchConfig = {
    teamA: 'CSPL Team A',
    teamB: 'CSPL Team B',
    oversLimit: 10,
    tossBattingIndex: 0,
  };

  private started = false;
  private inningsNumber: 1 | 2 = 1;
  private battingTeamIndex: 0 | 1 = 0;
  private firstInningsScore: number | null = null;
  private inningsState: InningsState = this.createFreshInnings();
  private statusMessage = 'প্রথমে ম্যাচ সেটআপ করুন';
  private undoStack: MatchSnapshot[] = [];
  private history: MatchHistoryEntry[] = [];

  private changeListeners = new Set<ChangeListener>();
  private deliveryListeners = new Set<DeliveryListener>();

  constructor() {
    this.history = this.loadHistory();
  }

  private createFreshInnings(
    strikerName = 'Batsman 1',
    nonStrikerName = 'Batsman 2',
    bowlerName = 'Bowler 1'
  ): InningsState {
    return {
      runs: 0,
      wickets: 0,
      balls: 0,
      extras: 0,
      batters: [
        {name: strikerName, runs: 0, balls: 0},
        {name: nonStrikerName, runs: 0, balls: 0},
      ],
      bowlerName,
      bowlerRuns: 0,
      bowlerWickets: 0,
      currentOverBalls: [],
      done: false,
    };
  }

  onChange(listener: ChangeListener): () => void {
    this.changeListeners.add(listener);
    listener(this.getViewModel());
    return () => this.changeListeners.delete(listener);
  }

  onDelivery(listener: DeliveryListener): () => void {
    this.deliveryListeners.add(listener);
    return () => this.deliveryListeners.delete(listener);
  }

  private emitChange(): void {
    const view = this.getViewModel();
    for (const listener of this.changeListeners) {
      listener(view);
    }
  }

  private emitDelivery(delivery: DeliveryEvent, matchFinished: boolean): void {
    for (const listener of this.deliveryListeners) {
      listener(delivery, matchFinished);
    }
  }

  private maxBalls(): number {
    return Math.max(1, Math.min(50, Math.round(this.config.oversLimit))) * 6;
  }

  private getTeamName(index: 0 | 1): string {
    const raw = index === 0 ? this.config.teamA : this.config.teamB;
    const trimmed = raw.trim();
    return trimmed || (index === 0 ? 'CSPL Team A' : 'CSPL Team B');
  }

  private getBattingTeam(): string {
    return this.getTeamName(this.battingTeamIndex);
  }

  private getBowlingTeam(): string {
    return this.getTeamName(this.battingTeamIndex === 0 ? 1 : 0);
  }

  private pushSnapshot(): void {
    const snapshot: MatchSnapshot = {
      inningsState: {
        ...this.inningsState,
        batters: [
          {...this.inningsState.batters[0]},
          {...this.inningsState.batters[1]},
        ],
        currentOverBalls: [...this.inningsState.currentOverBalls],
      },
      inningsNumber: this.inningsNumber,
      firstInningsScore: this.firstInningsScore,
      battingTeamIndex: this.battingTeamIndex,
      statusMessage: this.statusMessage,
    };
    this.undoStack.push(snapshot);
    if (this.undoStack.length > MAX_UNDO_STEPS) {
      this.undoStack.shift();
    }
  }

  updateConfig(partial: Partial<MatchConfig>): void {
    if (partial.teamA !== undefined) this.config.teamA = partial.teamA;
    if (partial.teamB !== undefined) this.config.teamB = partial.teamB;
    if (partial.oversLimit !== undefined) {
      this.config.oversLimit = Math.max(
        1,
        Math.min(50, Math.round(partial.oversLimit))
      );
    }
    if (partial.tossBattingIndex !== undefined) {
      this.config.tossBattingIndex = partial.tossBattingIndex;
      if (!this.started) {
        this.battingTeamIndex = partial.tossBattingIndex;
      }
    }
    this.emitChange();
  }

  setStrikerName(name: string): void {
    this.inningsState.batters[0].name = name;
    this.emitChange();
  }

  setNonStrikerName(name: string): void {
    this.inningsState.batters[1].name = name;
    this.emitChange();
  }

  setBowlerName(name: string): void {
    this.inningsState.bowlerName = name;
    this.emitChange();
  }

  startMatch(): boolean {
    if (this.started) return false;
    this.inningsNumber = 1;
    this.battingTeamIndex = this.config.tossBattingIndex;
    this.firstInningsScore = null;
    this.inningsState = this.createFreshInnings(
      this.inningsState.batters[0].name || 'Batsman 1',
      this.inningsState.batters[1].name || 'Batsman 2',
      this.inningsState.bowlerName || 'Bowler 1'
    );
    this.started = true;
    this.undoStack = [];
    this.statusMessage = 'ইনিংস চলছে';
    this.emitChange();
    return true;
  }

  addRuns(runs: number): void {
    if (!this.started || this.inningsState.done) return;
    this.pushSnapshot();

    if (this.inningsState.balls > 0 && this.inningsState.balls % 6 === 0) {
      this.inningsState.currentOverBalls = [];
    }

    this.inningsState.runs += runs;
    this.inningsState.balls += 1;
    this.inningsState.batters[0].runs += runs;
    this.inningsState.batters[0].balls += 1;
    this.inningsState.bowlerRuns += runs;
    this.inningsState.currentOverBalls.push(String(runs));

    if (runs % 2 === 1) {
      this.swapBattersInternal();
    }
    if (this.inningsState.balls % 6 === 0) {
      this.swapBattersInternal();
    }

    const matchFinished = this.checkInningsCompletion();
    const kind =
      runs === 0 ? 'dot' : runs === 4 ? 'four' : runs === 6 ? 'six' : 'run';

    this.emitChange();
    this.emitDelivery(
      {
        kind,
        runs,
        label: runs === 4 ? 'FOUR! 4' : runs === 6 ? 'SIX! 6' : `${runs} RUN${runs === 1 ? '' : 'S'}`,
        battingTeam: this.getBattingTeam(),
      },
      matchFinished
    );
  }

  addExtra(type: 'wide' | 'noball'): void {
    if (!this.started || this.inningsState.done) return;
    this.pushSnapshot();

    if (this.inningsState.balls > 0 && this.inningsState.balls % 6 === 0 && this.inningsState.currentOverBalls.length >= 6) {
      this.inningsState.currentOverBalls = [];
    }

    this.inningsState.runs += 1;
    this.inningsState.extras += 1;
    this.inningsState.bowlerRuns += 1;
    this.inningsState.currentOverBalls.push(type === 'wide' ? 'Wd' : 'Nb');

    const matchFinished = this.checkInningsCompletion();
    this.emitChange();
    this.emitDelivery(
      {
        kind: type,
        runs: 1,
        label: type === 'wide' ? 'WIDE +1' : 'NO BALL +1',
        battingTeam: this.getBattingTeam(),
      },
      matchFinished
    );
  }

  addWicket(): void {
    if (!this.started || this.inningsState.done) return;
    this.pushSnapshot();

    if (this.inningsState.balls > 0 && this.inningsState.balls % 6 === 0) {
      this.inningsState.currentOverBalls = [];
    }

    this.inningsState.wickets += 1;
    this.inningsState.balls += 1;
    this.inningsState.batters[0].balls += 1;
    this.inningsState.bowlerWickets += 1;
    this.inningsState.currentOverBalls.push('W');

    // Bring in next batsman automatically if innings continues
    if (this.inningsState.wickets < 10) {
      const nextBatterNum = this.inningsState.wickets + 2;
      this.inningsState.batters[0] = {
        name: `Batsman ${nextBatterNum}`,
        runs: 0,
        balls: 0,
      };
    }

    if (this.inningsState.balls % 6 === 0) {
      this.swapBattersInternal();
    }

    const matchFinished = this.checkInningsCompletion();
    this.emitChange();
    this.emitDelivery(
      {
        kind: 'wicket',
        runs: 0,
        label: 'WICKET! OUT',
        battingTeam: this.getBattingTeam(),
      },
      matchFinished
    );
  }

  swapStrike(): void {
    if (!this.started || this.inningsState.done) return;
    this.pushSnapshot();
    this.swapBattersInternal();
    this.emitChange();
  }

  private swapBattersInternal(): void {
    const [a, b] = this.inningsState.batters;
    this.inningsState.batters = [b, a];
  }

  undo(): boolean {
    if (this.undoStack.length === 0) return false;
    const prev = this.undoStack.pop()!;
    this.inningsState = prev.inningsState;
    this.inningsNumber = prev.inningsNumber;
    this.firstInningsScore = prev.firstInningsScore;
    this.battingTeamIndex = prev.battingTeamIndex;
    this.statusMessage = prev.statusMessage;
    this.emitChange();
    return true;
  }

  nextInnings(): void {
    if (!this.started) {
      this.statusMessage = 'প্রথমে ম্যাচ শুরু করুন';
      this.emitChange();
      return;
    }

    if (this.inningsNumber === 1) {
      this.firstInningsScore = this.inningsState.runs;
      this.inningsNumber = 2;
      this.battingTeamIndex = this.battingTeamIndex === 0 ? 1 : 0;
      this.inningsState = this.createFreshInnings(
        'Batsman 1',
        'Batsman 2',
        'Bowler 1'
      );
      this.undoStack = [];
      this.statusMessage = `২য় ইনিংস চলছে · টার্গেট ${this.firstInningsScore + 1}`;
      this.emitChange();
    } else if (this.inningsState.done) {
      this.statusMessage = 'ম্যাচ সম্পন্ন হয়েছে · নতুন ম্যাচ শুরু করুন';
      this.emitChange();
    } else {
      this.statusMessage = 'ইনিংস শেষ হলে ফলাফল দেখা যাবে';
      this.emitChange();
    }
  }

  newMatch(): void {
    this.started = false;
    this.inningsNumber = 1;
    this.battingTeamIndex = this.config.tossBattingIndex;
    this.firstInningsScore = null;
    this.inningsState = this.createFreshInnings();
    this.undoStack = [];
    this.statusMessage = 'নতুন ম্যাচের জন্য প্রস্তুত';
    this.emitChange();
  }

  clearHistory(): void {
    this.history = [];
    this.saveHistory();
    this.emitChange();
  }

  getShareText(): string {
    const vm = this.getViewModel();
    const lines = [
      'CSPL Cricket Score — চাঁদপুর সর্বমঙ্গলা প্রিমিয়ার লিগ',
      `${vm.battingTeam}: ${vm.runs}/${vm.wickets} (${vm.oversText} overs · CRR ${vm.crrText})`,
    ];
    if (vm.target !== null) {
      lines.push(`Target: ${vm.target} | Remaining: ${vm.remainingRuns}`);
    }
    lines.push(
      `${vm.striker.name}*: ${vm.striker.runs}(${vm.striker.balls}) | ${vm.nonStriker.name}: ${vm.nonStriker.runs}(${vm.nonStriker.balls})`
    );
    lines.push(`Status: ${vm.statusMessage}`);
    return lines.join('\n');
  }

  private checkInningsCompletion(): boolean {
    const s = this.inningsState;
    const chasedTarget =
      this.inningsNumber === 2 &&
      this.firstInningsScore !== null &&
      s.runs > this.firstInningsScore;

    if (s.wickets >= 10 || s.balls >= this.maxBalls() || chasedTarget) {
      s.done = true;
      if (this.inningsNumber === 2 && this.firstInningsScore !== null) {
        const result =
          s.runs > this.firstInningsScore
            ? `${this.getBattingTeam()} জয়ী`
            : s.runs === this.firstInningsScore
              ? 'ম্যাচ টাই'
              : `${this.getBowlingTeam()} জয়ী`;
        this.statusMessage = `🏆 ${result}`;
        this.recordHistory(
          result,
          `${this.getBattingTeam()} ${s.runs}/${s.wickets} (${this.formatOvers(s.balls)}) vs ${this.getBowlingTeam()} ${this.firstInningsScore}`
        );
        return true;
      } else {
        this.statusMessage = `প্রথম ইনিংস শেষ (${s.runs}/${s.wickets}) · পরের ইনিংস চাপুন`;
        return false;
      }
    }

    this.statusMessage =
      this.inningsNumber === 2 && this.firstInningsScore !== null
        ? `টার্গেট ${this.firstInningsScore + 1} · প্রয়োজন ${Math.max(0, this.firstInningsScore + 1 - s.runs)} রান`
        : 'ইনিংস চলছে';
    return false;
  }

  private recordHistory(summary: string, scoreLine: string): void {
    this.history.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      summary,
      scoreLine,
      timestamp: Date.now(),
    });
    if (this.history.length > 25) {
      this.history.length = 25;
    }
    this.saveHistory();
  }

  private loadHistory(): MatchHistoryEntry[] {
    try {
      const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private saveHistory(): void {
    try {
      window.localStorage.setItem(
        HISTORY_STORAGE_KEY,
        JSON.stringify(this.history)
      );
    } catch {
      // Ignore storage quota errors in sandboxed frames
    }
  }

  private formatOvers(balls: number): string {
    return `${Math.floor(balls / 6)}.${balls % 6}`;
  }

  getViewModel(): MatchViewModel {
    const s = this.inningsState;
    const totalMaxBalls = this.maxBalls();
    const oversText = this.formatOvers(s.balls);
    const crr = s.balls > 0 ? s.runs / (s.balls / 6) : 0;
    const target =
      this.firstInningsScore === null ? null : this.firstInningsScore + 1;
    const remainingRuns =
      target === null ? null : Math.max(0, target - s.runs);
    const remainingBalls = Math.max(0, totalMaxBalls - s.balls);
    const rrr =
      remainingRuns !== null && remainingBalls > 0
        ? remainingRuns / (remainingBalls / 6)
        : null;

    return {
      config: {...this.config},
      started: this.started,
      inningsNumber: this.inningsNumber,
      battingTeam: this.getBattingTeam(),
      bowlingTeam: this.getBowlingTeam(),
      runs: s.runs,
      wickets: s.wickets,
      balls: s.balls,
      oversText,
      crrText: crr.toFixed(2),
      rrrText: rrr === null ? '—' : rrr.toFixed(2),
      extras: s.extras,
      target,
      remainingRuns,
      remainingBalls,
      striker: {...s.batters[0]},
      nonStriker: {...s.batters[1]},
      bowlerName: s.bowlerName || 'Bowler 1',
      bowlerRuns: s.bowlerRuns,
      bowlerWickets: s.bowlerWickets,
      currentOverBalls: [...s.currentOverBalls],
      done: s.done,
      canUndo: this.undoStack.length > 0,
      statusMessage: this.statusMessage,
      history: [...this.history],
    };
  }
}
