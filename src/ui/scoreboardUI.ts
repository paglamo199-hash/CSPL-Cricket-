import * as xb from 'xrblocks';

import type {MatchEngine} from '../matchEngine.ts';
import type {CricketSoundEngine} from '../soundEngine.ts';
import type {MatchViewModel} from '../types.ts';

type SideTab = 'setup' | 'players' | 'history';

/**
 * Spatial UI suite for CSPL Cricket Score using XR Blocks built-in components.
 * Consists of three ergonomic curved-arc world-space cards flanking the 3D pitch:
 *  - Center Card: Live Scoreboard & Match Controls
 *  - Right Card:  Quick Run / Extras / Wicket / Undo Scoring Keypad
 *  - Left Card:   Tabbed Match Setup, Player Info & Match History
 * Plus a compact bottom UIOverlay with UIExitButton.
 */
export class CricketSpatialUI {
  readonly cards: xb.UICard[] = [];
  readonly overlay: xb.UIOverlay;

  private engine: MatchEngine;
  private sound: CricketSoundEngine;
  private activeTab: SideTab = 'setup';
  private newMatchConfirmPending = false;
  private confirmResetTimeout: number | null = null;
  private shareToastTimeout: number | null = null;

  // Scoreboard retained refs
  private inningsTitleText!: xb.UIText;
  private scoreText!: xb.UIText;
  private overAndRrText!: xb.UIText;
  private extrasValueText!: xb.UIText;
  private targetValueText!: xb.UIText;
  private remainingValueText!: xb.UIText;
  private thisOverText!: xb.UIText;
  private statusMessageText!: xb.UIText;
  private nextInningsButton!: xb.UIButton;
  private newMatchButton!: xb.UIButton;
  private shareButton!: xb.UIButton;

  // Scoring keypad retained refs
  private runButtons: xb.UIButton[] = [];
  private undoButton!: xb.UIButton;
  private wideButton!: xb.UIButton;
  private noBallButton!: xb.UIButton;
  private wicketButton!: xb.UIButton;
  private swapStrikeButton!: xb.UIButton;
  private muteButton!: xb.UIButton;

  // Left card tab buttons & panels
  private setupTabBtn!: xb.UIButton;
  private playersTabBtn!: xb.UIButton;
  private historyTabBtn!: xb.UIButton;
  private setupPanel!: xb.UIPanel;
  private playersPanel!: xb.UIPanel;
  private historyPanel!: xb.UIPanel;

  // Setup retained refs
  private teamAInput!: xb.UITextInput;
  private teamBInput!: xb.UITextInput;
  private oversValueText!: xb.UIText;
  private oversSlider!: xb.UISlider;
  private tossButton!: xb.UIButton;
  private startMatchButton!: xb.UIButton;

  // Player info retained refs
  private strikerInput!: xb.UITextInput;
  private nonStrikerInput!: xb.UITextInput;
  private bowlerInput!: xb.UITextInput;
  private strikerLabelText!: xb.UIText;
  private strikerStatText!: xb.UIText;
  private nonStrikerLabelText!: xb.UIText;
  private nonStrikerStatText!: xb.UIText;
  private bowlerLabelText!: xb.UIText;
  private bowlerStatText!: xb.UIText;

  // History retained refs
  private historyText!: xb.UIText;
  private clearHistoryButton!: xb.UIButton;

  private unsubscribeEngine: () => void;

  constructor(engine: MatchEngine, sound: CricketSoundEngine) {
    this.engine = engine;
    this.sound = sound;

    const leftCard = this.createLeftCard();
    const centerCard = this.createScoreboardCard();
    const rightCard = this.createScoringKeypadCard();

    // Arrange in an ergonomic wrap-around arc above & around the 3D stadium diorama
    leftCard.position.set(-0.68, 1.46, -1.16);
    leftCard.rotation.y = 0.28;

    centerCard.position.set(0, 1.56, -1.36);
    centerCard.rotation.y = 0;

    rightCard.position.set(0.66, 1.46, -1.16);
    rightCard.rotation.y = -0.28;

    this.cards.push(leftCard, centerCard, rightCard);
    this.overlay = this.createBottomOverlay();

    this.setActiveTab('setup');
    this.unsubscribeEngine = this.engine.onChange((vm) => this.syncView(vm));
  }

  private createScoreboardCard(): xb.UICard {
    this.inningsTitleText = new xb.UIText({
      text: 'ম্যাচ শুরু করার অপেক্ষায়',
      style: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#6ee7b7',
        textAlign: 'center',
      },
    });

    this.scoreText = new xb.UIText({
      text: '0/0',
      style: {
        fontSize: 64,
        fontWeight: 'bold',
        color: '#ffffff',
        textAlign: 'center',
        lineHeight: 1.05,
      },
    });

    this.overAndRrText = new xb.UIText({
      text: 'ওভার: 0.0  |  CRR: 0.00',
      style: {
        fontSize: 19,
        color: '#cbd5e1',
        textAlign: 'center',
      },
    });

    const createStatTile = (label: string, initialValue: string) => {
      const val = new xb.UIText({
        text: initialValue,
        style: {
          fontSize: 24,
          fontWeight: 'bold',
          color: '#ffffff',
          textAlign: 'center',
        },
      });
      const tile = new xb.UIPanel({
        style: {
          flexGrow: 1,
          flexDirection: 'column',
          alignItems: 'center',
          gap: 4,
          padding: 10,
          borderRadius: 12,
          backgroundColor: 'rgba(13, 25, 43, 0.9)',
          borderColor: 'rgba(52, 70, 95, 0.7)',
          borderWidth: 1,
        },
        children: [
          new xb.UIText({
            text: label,
            style: {
              fontSize: 12,
              fontWeight: 'bold',
              color: '#94a3b8',
              textAlign: 'center',
            },
          }),
          val,
        ],
      });
      return {tile, val};
    };

    const extrasTile = createStatTile('EXTRAS', '0');
    const targetTile = createStatTile('TARGET', '—');
    const remainingTile = createStatTile('REMAINING', '—');
    this.extrasValueText = extrasTile.val;
    this.targetValueText = targetTile.val;
    this.remainingValueText = remainingTile.val;

    this.thisOverText = new xb.UIText({
      text: 'এই ওভার: —',
      style: {
        fontSize: 16,
        color: '#e2e8f0',
        textAlign: 'center',
      },
    });

    this.statusMessageText = new xb.UIText({
      text: 'প্রথমে ম্যাচ সেটআপ করুন',
      style: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#fde68a',
        textAlign: 'center',
      },
    });

    this.nextInningsButton = new xb.UIButton({
      label: 'পরের ইনিংস',
      icon: 'skip_next',
      style: {
        flexGrow: 1,
        backgroundColor: '#15966c',
        borderColor: '#15966c',
        color: '#ffffff',
        fontSize: 16,
      },
      onClick: () => {
        this.sound.playTap();
        this.engine.nextInnings();
      },
    });

    this.newMatchButton = new xb.UIButton({
      label: 'নতুন ম্যাচ',
      icon: 'restart_alt',
      style: {
        flexGrow: 1,
        backgroundColor: '#213550',
        borderColor: '#405573',
        color: '#ffffff',
        fontSize: 16,
      },
      onClick: () => this.handleNewMatchClick(),
    });

    this.shareButton = new xb.UIButton({
      label: 'স্কোর শেয়ার করুন',
      icon: 'share',
      style: {
        width: '100%',
        backgroundColor: '#1e3a5f',
        borderColor: '#3b6496',
        color: '#ffffff',
        fontSize: 16,
      },
      onClick: () => void this.handleShareClick(),
    });

    const headerBanner = new xb.UIPanel({
      style: {
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 12,
        borderRadius: 16,
        backgroundColor: 'rgba(20, 62, 54, 0.92)',
        borderColor: '#31584d',
        borderWidth: 1.5,
        gap: 10,
      },
      children: [
        new xb.UIIcon({
          icon: 'sports_cricket',
          style: {width: 34, height: 34, color: '#34d399'},
        }),
        new xb.UIPanel({
          style: {
            flexGrow: 1,
            flexDirection: 'column',
            alignItems: 'flex-start',
            gap: 2,
          },
          children: [
            new xb.UIText({
              text: 'CSPL Cricket Score',
              style: {fontSize: 22, fontWeight: 'bold', color: '#ffffff'},
            }),
            new xb.UIText({
              text: 'চাঁদপুর সর্বমঙ্গলা প্রিমিয়ার লিগ · LIVE SCORING',
              style: {fontSize: 13, color: '#a7f3d0'},
            }),
          ],
        }),
      ],
    });

    const card = new xb.UICard({
      size: {width: 0.72, height: 'auto'},
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 12,
        padding: 18,
        backgroundColor: 'rgba(16, 26, 43, 0.92)',
        borderColor: '#293b54',
        borderWidth: 1.5,
        borderRadius: 24,
      },
      children: [
        headerBanner,
        new xb.UIPanel({
          style: {
            width: '100%',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 6,
            padding: 14,
            borderRadius: 16,
            backgroundColor: 'rgba(21, 34, 56, 0.88)',
            borderColor: '#293b54',
            borderWidth: 1,
          },
          children: [
            this.inningsTitleText,
            this.scoreText,
            this.overAndRrText,
            new xb.UIPanel({
              style: {
                width: '100%',
                flexDirection: 'row',
                gap: 8,
                marginTop: 6,
              },
              children: [extrasTile.tile, targetTile.tile, remainingTile.tile],
            }),
            new xb.UIPanel({
              style: {
                width: '100%',
                padding: 8,
                borderRadius: 10,
                backgroundColor: 'rgba(11, 20, 36, 0.75)',
                marginTop: 4,
              },
              children: [this.thisOverText],
            }),
            this.statusMessageText,
          ],
        }),
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 10},
          children: [this.nextInningsButton, this.newMatchButton],
        }),
        this.shareButton,
      ],
    });
    card.name = 'CSPL Live Scoreboard Card';
    return card;
  }

  private createScoringKeypadCard(): xb.UICard {
    const makeRunBtn = (runs: number) => {
      const isFour = runs === 4;
      const isSix = runs === 6;
      const btn = new xb.UIButton({
        label: String(runs),
        ariaLabel: `Add ${runs} runs`,
        style: {
          flexGrow: 1,
          minHeight: 58,
          fontSize: 24,
          fontWeight: 'bold',
          borderRadius: 14,
          backgroundColor: isSix
            ? '#b45309'
            : isFour
              ? '#0f766e'
              : '#213550',
          borderColor: isSix ? '#f59e0b' : isFour ? '#14b8a6' : '#405573',
          color: '#ffffff',
        },
        onClick: () => this.engine.addRuns(runs),
      });
      this.runButtons.push(btn);
      return btn;
    };

    this.undoButton = new xb.UIButton({
      label: 'Undo',
      icon: 'undo',
      style: {
        flexGrow: 1,
        minHeight: 58,
        fontSize: 16,
        fontWeight: 'bold',
        borderRadius: 14,
        backgroundColor: '#334155',
        borderColor: '#64748b',
        color: '#ffffff',
      },
      onClick: () => {
        this.sound.playTap();
        this.engine.undo();
      },
    });

    const row1 = new xb.UIPanel({
      style: {width: '100%', flexDirection: 'row', gap: 8},
      children: [makeRunBtn(0), makeRunBtn(1), makeRunBtn(2), makeRunBtn(3)],
    });

    const row2 = new xb.UIPanel({
      style: {width: '100%', flexDirection: 'row', gap: 8},
      children: [makeRunBtn(4), makeRunBtn(5), makeRunBtn(6), this.undoButton],
    });

    this.wideButton = new xb.UIButton({
      label: 'Wide +1',
      style: {
        flexGrow: 1,
        minHeight: 50,
        fontSize: 17,
        fontWeight: 'bold',
        borderRadius: 12,
        backgroundColor: '#1e3a5f',
        borderColor: '#3b82f6',
        color: '#ffffff',
      },
      onClick: () => this.engine.addExtra('wide'),
    });

    this.noBallButton = new xb.UIButton({
      label: 'No Ball +1',
      style: {
        flexGrow: 1,
        minHeight: 50,
        fontSize: 17,
        fontWeight: 'bold',
        borderRadius: 12,
        backgroundColor: '#1e3a5f',
        borderColor: '#3b82f6',
        color: '#ffffff',
      },
      onClick: () => this.engine.addExtra('noball'),
    });

    this.wicketButton = new xb.UIButton({
      label: 'উইকেট  (WICKET)',
      icon: 'bolt',
      style: {
        width: '100%',
        minHeight: 56,
        fontSize: 20,
        fontWeight: 'bold',
        borderRadius: 14,
        backgroundColor: '#a62c3b',
        borderColor: '#f43f5e',
        color: '#ffffff',
      },
      onClick: () => this.engine.addWicket(),
    });

    this.swapStrikeButton = new xb.UIButton({
      label: 'স্ট্রাইক বদল',
      icon: 'swap_horiz',
      style: {
        flexGrow: 1,
        fontSize: 15,
        backgroundColor: '#1a2d47',
        borderColor: '#334e70',
        color: '#e2e8f0',
      },
      onClick: () => {
        this.sound.playTap();
        this.engine.swapStrike();
      },
    });

    this.muteButton = new xb.UIButton({
      label: 'সাউন্ড চালু',
      icon: 'volume_up',
      style: {
        flexGrow: 1,
        fontSize: 15,
        backgroundColor: '#1a2d47',
        borderColor: '#334e70',
        color: '#e2e8f0',
      },
      onClick: () => {
        this.sound.muted = !this.sound.muted;
        this.muteButton.label = this.sound.muted ? 'সাউন্ড বন্ধ' : 'সাউন্ড চালু';
        this.muteButton.icon = this.sound.muted ? 'volume_off' : 'volume_up';
        if (!this.sound.muted) this.sound.playTap();
      },
    });

    const card = new xb.UICard({
      size: {width: 0.56, height: 'auto'},
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 12,
        padding: 18,
        backgroundColor: 'rgba(16, 26, 43, 0.92)',
        borderColor: '#293b54',
        borderWidth: 1.5,
        borderRadius: 24,
      },
      children: [
        new xb.UIPanel({
          style: {
            width: '100%',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
          },
          children: [
            new xb.UIIcon({
              icon: 'scoreboard',
              style: {width: 28, height: 28, color: '#34d399'},
            }),
            new xb.UIText({
              text: 'রান যোগ করুন',
              style: {fontSize: 22, fontWeight: 'bold', color: '#ffffff'},
            }),
          ],
        }),
        row1,
        row2,
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 10},
          children: [this.wideButton, this.noBallButton],
        }),
        this.wicketButton,
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 10},
          children: [this.swapStrikeButton, this.muteButton],
        }),
      ],
    });
    card.name = 'CSPL Scoring Keypad Card';
    return card;
  }

  private createLeftCard(): xb.UICard {
    const makeTabBtn = (tab: SideTab, label: string, icon: string) =>
      new xb.UIButton({
        label,
        icon,
        style: {
          flexGrow: 1,
          fontSize: 14,
          padding: 8,
          borderRadius: 12,
        },
        onClick: () => {
          this.sound.playTap();
          this.setActiveTab(tab);
        },
      });

    this.setupTabBtn = makeTabBtn('setup', 'সেটআপ', 'tune');
    this.playersTabBtn = makeTabBtn('players', 'প্লেয়ার', 'groups');
    this.historyTabBtn = makeTabBtn('history', 'হিস্ট্রি', 'history');

    const tabBar = new xb.UIPanel({
      style: {width: '100%', flexDirection: 'row', gap: 8},
      children: [this.setupTabBtn, this.playersTabBtn, this.historyTabBtn],
    });

    this.setupPanel = this.buildSetupPanel();
    this.playersPanel = this.buildPlayersPanel();
    this.historyPanel = this.buildHistoryPanel();

    const card = new xb.UICard({
      size: {width: 0.6, height: 'auto'},
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 14,
        padding: 18,
        backgroundColor: 'rgba(16, 26, 43, 0.92)',
        borderColor: '#293b54',
        borderWidth: 1.5,
        borderRadius: 24,
      },
      children: [tabBar, this.setupPanel, this.playersPanel, this.historyPanel],
    });
    card.name = 'CSPL Match Setup & Players Card';
    return card;
  }

  private buildSetupPanel(): xb.UIPanel {
    const inputStyle: xb.UIStyle = {
      width: '100%',
      height: 44,
      padding: 10,
      fontSize: 16,
      backgroundColor: '#0d192b',
      borderColor: '#34465f',
      borderWidth: 1,
      borderRadius: 10,
      color: '#ffffff',
    };

    this.teamAInput = new xb.UITextInput({
      ariaLabel: 'প্রথম দল',
      value: 'CSPL Team A',
      placeholder: 'প্রথম দল',
      maxLength: 28,
      style: inputStyle,
      onInput: (val) => this.engine.updateConfig({teamA: val}),
    });

    this.teamBInput = new xb.UITextInput({
      ariaLabel: 'দ্বিতীয় দল',
      value: 'CSPL Team B',
      placeholder: 'দ্বিতীয় দল',
      maxLength: 28,
      style: inputStyle,
      onInput: (val) => this.engine.updateConfig({teamB: val}),
    });

    this.oversValueText = new xb.UIText({
      text: '10 ওভার',
      style: {fontSize: 18, fontWeight: 'bold', color: '#34d399'},
    });

    this.oversSlider = new xb.UISlider({
      ariaLabel: 'ম্যাচ ওভার সীমা',
      min: 1,
      max: 50,
      step: 1,
      value: 10,
      style: {width: '100%', height: 40},
      onInput: (val) => {
        this.oversValueText.text = `${val} ওভার`;
        this.engine.updateConfig({oversLimit: val});
      },
    });

    const quickOverRow = new xb.UIPanel({
      style: {width: '100%', flexDirection: 'row', gap: 6},
      children: [6, 10, 15, 20].map(
        (ov) =>
          new xb.UIButton({
            label: `${ov} Ov`,
            style: {
              flexGrow: 1,
              fontSize: 14,
              backgroundColor: '#1a2d47',
              borderColor: '#334e70',
              color: '#cbd5e1',
            },
            onClick: () => {
              this.sound.playTap();
              this.oversSlider.value = ov;
              this.oversValueText.text = `${ov} ওভার`;
              this.engine.updateConfig({oversLimit: ov});
            },
          })
      ),
    });

    this.tossButton = new xb.UIButton({
      label: 'টস জিতে ব্যাটিং: প্রথম দল',
      icon: 'toll',
      style: {
        width: '100%',
        fontSize: 16,
        backgroundColor: '#1e3a5f',
        borderColor: '#3b6496',
        color: '#ffffff',
      },
      onClick: () => {
        this.sound.playTap();
        const current = this.engine.getViewModel().config.tossBattingIndex;
        this.engine.updateConfig({tossBattingIndex: current === 0 ? 1 : 0});
      },
    });

    this.startMatchButton = new xb.UIButton({
      label: 'ম্যাচ শুরু করুন',
      icon: 'play_arrow',
      style: {
        width: '100%',
        minHeight: 54,
        fontSize: 20,
        fontWeight: 'bold',
        backgroundColor: '#15966c',
        borderColor: '#34d399',
        color: '#ffffff',
        borderRadius: 14,
      },
      onClick: () => {
        if (this.engine.startMatch()) {
          this.sound.playDelivery('run');
          this.setActiveTab('players');
        }
      },
    });

    return new xb.UIPanel({
      style: {width: '100%', flexDirection: 'column', gap: 10},
      children: [
        new xb.UIText({
          text: 'প্রথম দল (Team A)',
          style: {fontSize: 14, color: '#94a3b8'},
        }),
        this.teamAInput,
        new xb.UIText({
          text: 'দ্বিতীয় দল (Team B)',
          style: {fontSize: 14, color: '#94a3b8'},
        }),
        this.teamBInput,
        new xb.UIPanel({
          style: {
            width: '100%',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginTop: 4,
          },
          children: [
            new xb.UIText({
              text: 'ওভার সীমা',
              style: {fontSize: 15, color: '#cbd5e1'},
            }),
            this.oversValueText,
          ],
        }),
        this.oversSlider,
        quickOverRow,
        this.tossButton,
        this.startMatchButton,
      ],
    });
  }

  private buildPlayersPanel(): xb.UIPanel {
    const inputStyle: xb.UIStyle = {
      width: '100%',
      height: 42,
      padding: 8,
      fontSize: 15,
      backgroundColor: '#0d192b',
      borderColor: '#34465f',
      borderWidth: 1,
      borderRadius: 10,
      color: '#ffffff',
    };

    this.strikerInput = new xb.UITextInput({
      ariaLabel: 'স্ট্রাইকার নাম',
      value: 'Batsman 1',
      placeholder: 'স্ট্রাইকার',
      maxLength: 24,
      style: inputStyle,
      onInput: (val) => this.engine.setStrikerName(val),
    });

    this.nonStrikerInput = new xb.UITextInput({
      ariaLabel: 'নন-স্ট্রাইকার নাম',
      value: 'Batsman 2',
      placeholder: 'নন-স্ট্রাইকার',
      maxLength: 24,
      style: inputStyle,
      onInput: (val) => this.engine.setNonStrikerName(val),
    });

    this.bowlerInput = new xb.UITextInput({
      ariaLabel: 'বোলার নাম',
      value: 'Bowler 1',
      placeholder: 'বোলার',
      maxLength: 24,
      style: inputStyle,
      onInput: (val) => this.engine.setBowlerName(val),
    });

    this.strikerLabelText = new xb.UIText({
      text: 'Batsman 1 *',
      style: {fontSize: 14, color: '#6ee7b7', textAlign: 'center'},
    });
    this.strikerStatText = new xb.UIText({
      text: '0 (0)',
      style: {
        fontSize: 22,
        fontWeight: 'bold',
        color: '#ffffff',
        textAlign: 'center',
      },
    });

    this.nonStrikerLabelText = new xb.UIText({
      text: 'Batsman 2',
      style: {fontSize: 14, color: '#94a3b8', textAlign: 'center'},
    });
    this.nonStrikerStatText = new xb.UIText({
      text: '0 (0)',
      style: {
        fontSize: 22,
        fontWeight: 'bold',
        color: '#e2e8f0',
        textAlign: 'center',
      },
    });

    this.bowlerLabelText = new xb.UIText({
      text: 'Bowler 1',
      style: {fontSize: 14, color: '#93c5fd', textAlign: 'center'},
    });
    this.bowlerStatText = new xb.UIText({
      text: '0 runs · 0 wickets · 0.0 overs',
      style: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#ffffff',
        textAlign: 'center',
      },
    });

    const statCardStyle = {
      flexGrow: 1,
      flexDirection: 'column' as const,
      alignItems: 'center' as const,
      gap: 4,
      padding: 10,
      borderRadius: 12,
      backgroundColor: '#0d192b',
      borderColor: '#293b54',
      borderWidth: 1,
    };

    return new xb.UIPanel({
      style: {width: '100%', flexDirection: 'column', gap: 9},
      children: [
        new xb.UIText({
          text: 'স্ট্রাইকার (Striker)',
          style: {fontSize: 13, color: '#94a3b8'},
        }),
        this.strikerInput,
        new xb.UIText({
          text: 'নন-স্ট্রাইকার (Non-Striker)',
          style: {fontSize: 13, color: '#94a3b8'},
        }),
        this.nonStrikerInput,
        new xb.UIText({
          text: 'বোলার (Bowler)',
          style: {fontSize: 13, color: '#94a3b8'},
        }),
        this.bowlerInput,
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 8, marginTop: 4},
          children: [
            new xb.UIPanel({
              style: statCardStyle,
              children: [this.strikerLabelText, this.strikerStatText],
            }),
            new xb.UIPanel({
              style: statCardStyle,
              children: [this.nonStrikerLabelText, this.nonStrikerStatText],
            }),
          ],
        }),
        new xb.UIPanel({
          style: {
            width: '100%',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 4,
            padding: 10,
            borderRadius: 12,
            backgroundColor: '#0d192b',
            borderColor: '#293b54',
            borderWidth: 1,
          },
          children: [this.bowlerLabelText, this.bowlerStatText],
        }),
      ],
    });
  }

  private buildHistoryPanel(): xb.UIPanel {
    this.historyText = new xb.UIText({
      text: 'এখনও কোনো ম্যাচ শেষ হয়নি',
      style: {
        width: '100%',
        fontSize: 15,
        lineHeight: 1.45,
        color: '#cbd5e1',
        whiteSpace: 'pre-line',
      },
    });

    const scrollView = new xb.UIScrollView({
      ariaLabel: 'ম্যাচ হিস্ট্রি তালিকা',
      style: {
        width: '100%',
        height: 240,
        padding: 12,
        borderRadius: 12,
        backgroundColor: '#0d192b',
        borderColor: '#293b54',
        borderWidth: 1,
      },
      children: [this.historyText],
    });

    this.clearHistoryButton = new xb.UIButton({
      label: 'হিস্ট্রি মুছুন',
      icon: 'delete_sweep',
      style: {
        width: '100%',
        fontSize: 15,
        backgroundColor: '#2a1d28',
        borderColor: '#7f1d1d',
        color: '#fecdd3',
      },
      onClick: () => {
        this.sound.playTap();
        this.engine.clearHistory();
      },
    });

    return new xb.UIPanel({
      style: {width: '100%', flexDirection: 'column', gap: 10},
      children: [
        new xb.UIText({
          text: 'সম্পন্ন ম্যাচ হিস্ট্রি',
          style: {fontSize: 17, fontWeight: 'bold', color: '#ffffff'},
        }),
        scrollView,
        this.clearHistoryButton,
      ],
    });
  }

  private createBottomOverlay(): xb.UIOverlay {
    const overlay = new xb.UIOverlay({
      style: {
        width: 580,
        position: 'absolute',
        left: '50%',
        bottom: 24,
        transform: {translateX: '-50%'},
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 12,
        borderRadius: 20,
        backgroundColor: 'rgba(11, 20, 36, 0.78)',
        borderColor: 'rgba(49, 88, 77, 0.75)',
        borderWidth: 1,
      },
      children: [
        new xb.UIExitButton(),
        new xb.UIText({
          text: 'CSPL Spatial Cricket Scorer · প্যানেল বা ৩ডি পিচ ড্র্যাগ করে সাজান',
          pointerEvents: 'none',
          style: {
            fontSize: 15,
            color: '#d1fae5',
            textAlign: 'center',
          },
        }),
      ],
    });
    overlay.name = 'CSPL Bottom Overlay';
    return overlay;
  }

  private setActiveTab(tab: SideTab): void {
    this.activeTab = tab;

    const applyPanel = (panel: xb.UIPanel, active: boolean) => {
      panel.visible = active;
      panel.style.display = active ? 'flex' : 'none';
    };
    applyPanel(this.setupPanel, tab === 'setup');
    applyPanel(this.playersPanel, tab === 'players');
    applyPanel(this.historyPanel, tab === 'history');

    const styleTab = (btn: xb.UIButton, active: boolean) => {
      btn.style.backgroundColor = active ? '#15966c' : '#1b2c44';
      btn.style.borderColor = active ? '#34d399' : '#334e70';
      btn.style.color = active ? '#ffffff' : '#cbd5e1';
    };
    styleTab(this.setupTabBtn, tab === 'setup');
    styleTab(this.playersTabBtn, tab === 'players');
    styleTab(this.historyTabBtn, tab === 'history');
  }

  private handleNewMatchClick(): void {
    const vm = this.engine.getViewModel();
    if (!vm.started) {
      this.sound.playTap();
      this.engine.newMatch();
      this.setActiveTab('setup');
      return;
    }

    if (!this.newMatchConfirmPending) {
      this.sound.playTap();
      this.newMatchConfirmPending = true;
      this.newMatchButton.label = 'নিশ্চিত করুন?';
      this.newMatchButton.style.backgroundColor = '#b91c1c';
      this.newMatchButton.style.borderColor = '#f87171';
      if (this.confirmResetTimeout !== null) {
        window.clearTimeout(this.confirmResetTimeout);
      }
      this.confirmResetTimeout = window.setTimeout(() => {
        this.clearNewMatchConfirm();
      }, 3500);
    } else {
      this.sound.playTap();
      this.clearNewMatchConfirm();
      this.engine.newMatch();
      this.setActiveTab('setup');
    }
  }

  private clearNewMatchConfirm(): void {
    this.newMatchConfirmPending = false;
    if (this.confirmResetTimeout !== null) {
      window.clearTimeout(this.confirmResetTimeout);
      this.confirmResetTimeout = null;
    }
    this.newMatchButton.label = 'নতুন ম্যাচ';
    this.newMatchButton.style.backgroundColor = '#213550';
    this.newMatchButton.style.borderColor = '#405573';
  }

  private async handleShareClick(): Promise<void> {
    this.sound.playTap();
    const text = this.engine.getShareText();
    let feedback = 'স্কোর কপি হয়েছে ✓';
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        feedback = 'শেয়ার টেক্সট প্রস্তুত';
      }
    } catch {
      feedback = 'স্কোর প্রস্তুত (কপি অনুমোদিত নয়)';
    }

    this.shareButton.label = feedback;
    this.shareButton.style.backgroundColor = '#0f766e';
    if (this.shareToastTimeout !== null) {
      window.clearTimeout(this.shareToastTimeout);
    }
    this.shareToastTimeout = window.setTimeout(() => {
      this.shareButton.label = 'স্কোর শেয়ার করুন';
      this.shareButton.style.backgroundColor = '#1e3a5f';
      this.shareToastTimeout = null;
    }, 2400);
  }

  private syncView(vm: MatchViewModel): void {
    // Scoreboard center card
    this.inningsTitleText.text = vm.started
      ? `${vm.battingTeam} ব্যাটিং (${vm.inningsNumber === 1 ? '১ম' : '২য়'} ইনিংস)`
      : 'ম্যাচ শুরু করার অপেক্ষায়';
    this.scoreText.text = `${vm.runs}/${vm.wickets}`;
    this.overAndRrText.text =
      vm.target !== null
        ? `ওভার: ${vm.oversText}/${vm.config.oversLimit}  |  CRR: ${vm.crrText}  |  RRR: ${vm.rrrText}`
        : `ওভার: ${vm.oversText}/${vm.config.oversLimit}  |  CRR: ${vm.crrText}`;
    this.extrasValueText.text = String(vm.extras);
    this.targetValueText.text = vm.target === null ? '—' : String(vm.target);
    this.remainingValueText.text =
      vm.remainingRuns === null ? '—' : `${vm.remainingRuns} (${vm.remainingBalls}b)`;
    this.thisOverText.text =
      vm.currentOverBalls.length > 0
        ? `এই ওভার:  ${vm.currentOverBalls.join(' · ')}`
        : 'এই ওভার:  —';
    this.statusMessageText.text = vm.statusMessage;

    // Keypad enabled states
    const scoringActive = vm.started && !vm.done;
    for (const btn of this.runButtons) {
      btn.disabled = !scoringActive;
    }
    this.wideButton.disabled = !scoringActive;
    this.noBallButton.disabled = !scoringActive;
    this.wicketButton.disabled = !scoringActive;
    this.swapStrikeButton.disabled = !scoringActive;
    this.undoButton.disabled = !vm.canUndo;
    this.nextInningsButton.disabled = !vm.started || vm.inningsNumber === 2;

    // Setup tab sync
    if (!this.teamAInput.focused && this.teamAInput.value !== vm.config.teamA) {
      this.teamAInput.value = vm.config.teamA;
    }
    if (!this.teamBInput.focused && this.teamBInput.value !== vm.config.teamB) {
      this.teamBInput.value = vm.config.teamB;
    }
    this.oversValueText.text = `${vm.config.oversLimit} ওভার`;
    this.tossButton.label =
      vm.config.tossBattingIndex === 0
        ? `টস জিতে ব্যাটিং: ${vm.config.teamA || 'প্রথম দল'}`
        : `টস জিতে ব্যাটিং: ${vm.config.teamB || 'দ্বিতীয় দল'}`;
    this.startMatchButton.disabled = vm.started;
    this.startMatchButton.label = vm.started ? 'ম্যাচ চলছে' : 'ম্যাচ শুরু করুন';

    // Players tab sync
    if (
      !this.strikerInput.focused &&
      this.strikerInput.value !== vm.striker.name
    ) {
      this.strikerInput.value = vm.striker.name;
    }
    if (
      !this.nonStrikerInput.focused &&
      this.nonStrikerInput.value !== vm.nonStriker.name
    ) {
      this.nonStrikerInput.value = vm.nonStriker.name;
    }
    if (
      !this.bowlerInput.focused &&
      this.bowlerInput.value !== vm.bowlerName
    ) {
      this.bowlerInput.value = vm.bowlerName;
    }

    this.strikerLabelText.text = `${vm.striker.name || 'Batsman 1'} *`;
    this.strikerStatText.text = `${vm.striker.runs} (${vm.striker.balls})`;
    this.nonStrikerLabelText.text = vm.nonStriker.name || 'Batsman 2';
    this.nonStrikerStatText.text = `${vm.nonStriker.runs} (${vm.nonStriker.balls})`;
    this.bowlerLabelText.text = vm.bowlerName || 'Bowler 1';
    this.bowlerStatText.text = `${vm.bowlerRuns} runs · ${vm.bowlerWickets} wickets · ${vm.oversText} overs`;

    // History tab sync
    if (vm.history.length === 0) {
      this.historyText.text = 'এখনও কোনো ম্যাচ শেষ হয়নি';
      this.clearHistoryButton.disabled = true;
    } else {
      this.historyText.text = vm.history
        .map((item, idx) => `${idx + 1}. 🏆 ${item.summary}\n   ${item.scoreLine}`)
        .join('\n\n');
      this.clearHistoryButton.disabled = false;
    }
  }

  dispose(): void {
    this.unsubscribeEngine();
    if (this.confirmResetTimeout !== null) {
      window.clearTimeout(this.confirmResetTimeout);
    }
    if (this.shareToastTimeout !== null) {
      window.clearTimeout(this.shareToastTimeout);
    }
  }
}
