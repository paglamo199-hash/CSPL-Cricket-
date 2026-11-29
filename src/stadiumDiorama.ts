import * as THREE from 'three';
import * as xb from 'xrblocks';

import type {DeliveryEvent} from './types.ts';

interface FlyingPart {
  mesh: THREE.Mesh;
  homePos: THREE.Vector3;
  homeRot: THREE.Euler;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  active: boolean;
}

interface ConfettiParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
}

const CONFETTI_COUNT = 72;
const FIELD_RADIUS = 0.34;
const PITCH_LENGTH = 0.22;
const PITCH_WIDTH = 0.048;

const _dummy = new THREE.Object3D();
const _tmpVec = new THREE.Vector3();

/**
 * Procedural 3D CSPL Miniature Cricket Stadium Diorama.
 * Reacts live to every scored delivery with ball trajectories, flying stumps/bails,
 * floodlight celebration sweeps, boundary shockwaves, and confetti bursts.
 */
export class CricketStadiumDiorama extends xb.Script {
  private stadiumRoot = new THREE.Group();
  private disposableGeometries: THREE.BufferGeometry[] = [];
  private disposableMaterials: THREE.Material[] = [];
  private disposableTextures: THREE.Texture[] = [];

  private cricketBall!: THREE.Mesh;
  private ballTrailMesh!: THREE.Mesh;
  private shockwaveRing!: THREE.Mesh;
  private floodlightPanels: THREE.MeshStandardMaterial[] = [];
  private battingEndParts: FlyingPart[] = [];

  private confettiMesh!: THREE.InstancedMesh;
  private confetti: ConfettiParticle[] = [];

  // Callout floating semantic card
  private calloutCard!: xb.UICard;
  private calloutText!: xb.UIText;
  private calloutTimer = 0;

  // Ball delivery animation state
  private ballAnimating = false;
  private ballElapsed = 0;
  private ballDuration = 1.1;
  private ballStart = new THREE.Vector3();
  private ballMid = new THREE.Vector3();
  private ballEnd = new THREE.Vector3();
  private ballPeakY = 0.12;
  private ballPhase2Active = false;
  private ballPhase2Start = new THREE.Vector3();
  private ballPhase2End = new THREE.Vector3();
  private ballPhase2PeakY = 0.14;
  private ballPhase2Duration = 0.85;
  private pendingWicketScatter = false;

  // Wicket scatter & reset timers
  private wicketScattered = false;
  private wicketTimer = 0;

  // Floodlight celebration pulse
  private lightPulseTimer = 0;
  private lightPulseColor = new THREE.Color(0x18c98d);

  // Shockwave animation
  private shockwaveTimer = 0;
  private shockwaveMax = 0.75;

  private idleTime = 0;

  constructor() {
    super();
    this.name = 'CSPL Cricket Stadium Diorama';
  }

  init(): void {
    this.stadiumRoot.name = 'CSPL Stadium Pedestal';
    this.stadiumRoot.position.set(0, 0.88, -1.16);
    this.stadiumRoot.xb = {manipulation: true};
    this.add(this.stadiumRoot);

    this.buildPedestalAndBowl();
    this.buildOutfieldAndPitch();
    this.buildWickets();
    this.buildFloodlights();
    this.buildCricketBall();
    this.buildShockwave();
    this.buildConfetti();
    this.buildCalloutCard();
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.disposableGeometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.disposableMaterials.push(m);
    return m;
  }

  private trackTex<T extends THREE.Texture>(t: T): T {
    this.disposableTextures.push(t);
    return t;
  }

  private createTurfTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d')!;
    const cx = 512;
    const cy = 512;

    // Base rich emerald grass
    ctx.fillStyle = '#1b6e3c';
    ctx.fillRect(0, 0, 1024, 1024);

    // Mowed alternating stripes
    const stripeCount = 16;
    const stripeW = 1024 / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(i * stripeW, 0, stripeW, 1024);
    }

    // Subtle radial vignette towards boundary apron
    const grad = ctx.createRadialGradient(cx, cy, 120, cx, cy, 512);
    grad.addColorStop(0, 'rgba(72, 199, 116, 0.14)');
    grad.addColorStop(0.82, 'rgba(22, 101, 52, 0.08)');
    grad.addColorStop(0.92, 'rgba(13, 66, 39, 0.45)');
    grad.addColorStop(1, 'rgba(10, 42, 27, 0.7)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 1024);

    // 30-yard inner fielding circle (white dashed)
    ctx.save();
    ctx.strokeStyle = 'rgba(248, 252, 255, 0.72)';
    ctx.lineWidth = 4;
    ctx.setLineDash([16, 14]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, 245, 270, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Outer boundary white line inside rope
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 442, 0, Math.PI * 2);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return this.trackTex(tex);
  }

  private createPitchTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d')!;

    // Rolled tan clay pitch
    const grad = ctx.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0, '#bfa06e');
    grad.addColorStop(0.5, '#d6ba88');
    grad.addColorStop(1, '#bfa06e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 1024);

    // Subtle worn bowling footmarks
    ctx.fillStyle = 'rgba(110, 82, 48, 0.18)';
    for (let i = 0; i < 65; i++) {
      const x = 40 + Math.random() * 176;
      const y = 120 + Math.random() * 784;
      ctx.beginPath();
      ctx.arc(x, y, 3 + Math.random() * 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crease markings at both ends
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 7;

    const drawCrease = (bowlingY: number, poppingY: number, dir: number) => {
      // Bowling crease
      ctx.beginPath();
      ctx.moveTo(32, bowlingY);
      ctx.lineTo(224, bowlingY);
      ctx.stroke();

      // Popping crease
      ctx.beginPath();
      ctx.moveTo(14, poppingY);
      ctx.lineTo(242, poppingY);
      ctx.stroke();

      // Return creases
      ctx.beginPath();
      ctx.moveTo(36, poppingY);
      ctx.lineTo(36, bowlingY - dir * 55);
      ctx.moveTo(220, poppingY);
      ctx.lineTo(220, bowlingY - dir * 55);
      ctx.stroke();
    };

    drawCrease(96, 170, 1);
    drawCrease(928, 854, -1);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return this.trackTex(tex);
  }

  private createBallTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#a81324';
    ctx.fillRect(0, 0, 512, 256);

    // Subtle leather sheen band
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, 'rgba(255,255,255,0.14)');
    grad.addColorStop(0.5, 'rgba(0,0,0,0.0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Stitched white seam equator
    ctx.strokeStyle = '#f5f2e6';
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.moveTo(0, 121);
    ctx.lineTo(512, 121);
    ctx.moveTo(0, 135);
    ctx.lineTo(512, 135);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return this.trackTex(tex);
  }

  private buildPedestalAndBowl(): void {
    // Dark anodized stadium plinth (bottom-center grounded)
    const plinthGeo = this.trackGeo(
      new THREE.CylinderGeometry(FIELD_RADIUS + 0.055, FIELD_RADIUS + 0.075, 0.036, 48)
    );
    const plinthMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x101c2d,
        metalness: 0.72,
        roughness: 0.34,
      })
    );
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = -0.02;
    plinth.receiveShadow = true;
    this.stadiumRoot.add(plinth);

    // Metallic emerald accent trim ring around plinth
    const trimGeo = this.trackGeo(
      new THREE.TorusGeometry(FIELD_RADIUS + 0.058, 0.0045, 12, 64)
    );
    const trimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x18b981,
        emissive: 0x0e6e4d,
        emissiveIntensity: 0.6,
        metalness: 0.6,
        roughness: 0.25,
      })
    );
    const trim = new THREE.Mesh(trimGeo, trimMat);
    trim.rotation.x = Math.PI / 2;
    trim.position.y = -0.002;
    this.stadiumRoot.add(trim);

    // Tiered spectator stadium bowl rim (two stepped rings)
    const lowerStandGeo = this.trackGeo(
      new THREE.CylinderGeometry(
        FIELD_RADIUS + 0.044,
        FIELD_RADIUS + 0.018,
        0.032,
        48,
        1,
        true
      )
    );
    const lowerStandMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e324d,
        roughness: 0.62,
        metalness: 0.2,
        side: THREE.DoubleSide,
      })
    );
    const lowerStand = new THREE.Mesh(lowerStandGeo, lowerStandMat);
    lowerStand.position.y = 0.016;
    this.stadiumRoot.add(lowerStand);

    // Upper spectator canopy ring
    const canopyGeo = this.trackGeo(
      new THREE.TorusGeometry(FIELD_RADIUS + 0.042, 0.011, 10, 56)
    );
    const canopyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xdbe6f4,
        roughness: 0.32,
        metalness: 0.45,
      })
    );
    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.rotation.x = Math.PI / 2;
    canopy.position.y = 0.036;
    this.stadiumRoot.add(canopy);

    // Advertising perimeter boards (instanced colored panels around boundary)
    const boardCount = 24;
    const boardGeo = this.trackGeo(new THREE.BoxGeometry(0.064, 0.013, 0.004));
    const boardMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.4,
        metalness: 0.15,
      })
    );
    const boards = new THREE.InstancedMesh(boardGeo, boardMat, boardCount);
    const palette = [
      new THREE.Color(0x15966c),
      new THREE.Color(0x1e40af),
      new THREE.Color(0xeab308),
      new THREE.Color(0x0f766e),
    ];
    for (let i = 0; i < boardCount; i++) {
      const angle = (i / boardCount) * Math.PI * 2;
      const r = FIELD_RADIUS + 0.008;
      _dummy.position.set(Math.cos(angle) * r, 0.007, Math.sin(angle) * r);
      _dummy.rotation.set(0, -angle + Math.PI / 2, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      boards.setMatrixAt(i, _dummy.matrix);
      boards.setColorAt(i, palette[i % palette.length]);
    }
    boards.instanceMatrix.needsUpdate = true;
    if (boards.instanceColor) boards.instanceColor.needsUpdate = true;
    boards.computeBoundingSphere();
    this.stadiumRoot.add(boards);
  }

  private buildOutfieldAndPitch(): void {
    // Mowed grass oval disk
    const turfGeo = this.trackGeo(new THREE.CircleGeometry(FIELD_RADIUS, 56));
    const turfMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.createTurfTexture(),
        roughness: 0.86,
        metalness: 0.0,
      })
    );
    const turf = new THREE.Mesh(turfGeo, turfMat);
    turf.rotation.x = -Math.PI / 2;
    turf.position.y = 0.001;
    turf.receiveShadow = true;
    this.stadiumRoot.add(turf);

    // Boundary rope torus
    const ropeGeo = this.trackGeo(
      new THREE.TorusGeometry(FIELD_RADIUS * 0.87, 0.0032, 10, 64)
    );
    const ropeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.55,
        metalness: 0.05,
      })
    );
    const rope = new THREE.Mesh(ropeGeo, ropeMat);
    rope.rotation.x = Math.PI / 2;
    rope.position.y = 0.0035;
    this.stadiumRoot.add(rope);

    // Central rolled clay cricket pitch
    const pitchGeo = this.trackGeo(
      new THREE.BoxGeometry(PITCH_WIDTH, 0.004, PITCH_LENGTH)
    );
    const pitchMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.createPitchTexture(),
        roughness: 0.72,
        metalness: 0.0,
      })
    );
    const pitch = new THREE.Mesh(pitchGeo, pitchMat);
    pitch.position.y = 0.0025;
    pitch.receiveShadow = true;
    this.stadiumRoot.add(pitch);
  }

  private buildWickets(): void {
    const stumpGeo = this.trackGeo(
      new THREE.CylinderGeometry(0.0018, 0.0019, 0.032, 10)
    );
    const bailGeo = this.trackGeo(
      new THREE.CylinderGeometry(0.0012, 0.0012, 0.0072, 8)
    );
    const woodMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf1d39a,
        roughness: 0.36,
        metalness: 0.05,
      })
    );
    const bailMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffc857,
        emissive: 0x3b2400,
        emissiveIntensity: 0.25,
        roughness: 0.3,
        metalness: 0.1,
      })
    );

    const buildEnd = (zPos: number, recordFlying: boolean) => {
      const xs = [-0.0075, 0, 0.0075];
      xs.forEach((x) => {
        const stump = new THREE.Mesh(stumpGeo, woodMat);
        stump.position.set(x, 0.02, zPos);
        stump.castShadow = true;
        this.stadiumRoot.add(stump);
        if (recordFlying) {
          this.battingEndParts.push({
            mesh: stump,
            homePos: stump.position.clone(),
            homeRot: stump.rotation.clone(),
            vel: new THREE.Vector3(),
            angVel: new THREE.Vector3(),
            active: false,
          });
        }
      });

      const bailXs = [-0.0038, 0.0038];
      bailXs.forEach((x) => {
        const bail = new THREE.Mesh(bailGeo, bailMat);
        bail.position.set(x, 0.0372, zPos);
        bail.rotation.z = Math.PI / 2;
        this.stadiumRoot.add(bail);
        if (recordFlying) {
          this.battingEndParts.push({
            mesh: bail,
            homePos: bail.position.clone(),
            homeRot: bail.rotation.clone(),
            vel: new THREE.Vector3(),
            angVel: new THREE.Vector3(),
            active: false,
          });
        }
      });
    };

    // Bowling end (-Z) and Batting end (+Z, facing user)
    buildEnd(-PITCH_LENGTH * 0.42, false);
    buildEnd(PITCH_LENGTH * 0.42, true);
  }

  private buildFloodlights(): void {
    const mastGeo = this.trackGeo(
      new THREE.CylinderGeometry(0.0038, 0.007, 0.165, 10)
    );
    const headGeo = this.trackGeo(new THREE.BoxGeometry(0.044, 0.022, 0.008));
    const ledGeo = this.trackGeo(new THREE.PlaneGeometry(0.038, 0.017));

    const steelMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        metalness: 0.82,
        roughness: 0.28,
      })
    );
    const housingMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        metalness: 0.6,
        roughness: 0.4,
      })
    );

    const angles = [
      Math.PI * 0.25,
      Math.PI * 0.75,
      Math.PI * 1.25,
      Math.PI * 1.75,
    ];
    const towerRadius = FIELD_RADIUS + 0.046;

    angles.forEach((angle) => {
      const tower = new THREE.Group();
      tower.position.set(
        Math.cos(angle) * towerRadius,
        0.02,
        Math.sin(angle) * towerRadius
      );
      tower.lookAt(0, 0.02, 0);

      const mast = new THREE.Mesh(mastGeo, steelMat);
      mast.position.y = 0.082;
      mast.rotation.x = 0.07;
      tower.add(mast);

      const head = new THREE.Mesh(headGeo, housingMat);
      head.position.set(0, 0.165, 0.006);
      head.rotation.x = 0.45;
      tower.add(head);

      const ledMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: 0xf8fafc,
          emissiveIntensity: 1.35,
          roughness: 0.15,
        })
      );
      this.floodlightPanels.push(ledMat);

      const led = new THREE.Mesh(ledGeo, ledMat);
      led.position.set(0, 0.162, 0.0115);
      led.rotation.x = 0.45;
      tower.add(led);

      this.stadiumRoot.add(tower);
    });
  }

  private buildCricketBall(): void {
    const ballGeo = this.trackGeo(new THREE.SphereGeometry(0.0095, 24, 18));
    const ballMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: this.createBallTexture(),
        roughness: 0.24,
        metalness: 0.06,
        clearcoat: 0.85,
        clearcoatRoughness: 0.18,
      })
    );
    this.cricketBall = new THREE.Mesh(ballGeo, ballMat);
    this.cricketBall.position.set(0, 0.015, -PITCH_LENGTH * 0.36);
    this.cricketBall.castShadow = true;
    this.stadiumRoot.add(this.cricketBall);

    // Subtle glowing aura halo around ball during 4/6 flight
    const haloGeo = this.trackGeo(new THREE.SphereGeometry(0.016, 16, 12));
    const haloMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    this.ballTrailMesh = new THREE.Mesh(haloGeo, haloMat);
    this.cricketBall.add(this.ballTrailMesh);
  }

  private buildShockwave(): void {
    const geo = this.trackGeo(new THREE.RingGeometry(0.04, 0.056, 48));
    const mat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.shockwaveRing = new THREE.Mesh(geo, mat);
    this.shockwaveRing.rotation.x = -Math.PI / 2;
    this.shockwaveRing.position.y = 0.009;
    this.shockwaveRing.visible = false;
    this.stadiumRoot.add(this.shockwaveRing);
  }

  private buildConfetti(): void {
    const geo = this.trackGeo(new THREE.BoxGeometry(0.012, 0.003, 0.018));
    const mat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.3,
        metalness: 0.4,
      })
    );
    this.confettiMesh = new THREE.InstancedMesh(geo, mat, CONFETTI_COUNT);
    this.confettiMesh.frustumCulled = false;
    this.confettiMesh.visible = false;

    const colors = [
      new THREE.Color(0x18c98d),
      new THREE.Color(0xfacc15),
      new THREE.Color(0x38bdf8),
      new THREE.Color(0xf43f5e),
      new THREE.Color(0xffffff),
    ];

    for (let i = 0; i < CONFETTI_COUNT; i++) {
      this.confetti.push({
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        angVel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        scale: 0,
      });
      this.confettiMesh.setColorAt(i, colors[i % colors.length]);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.confettiMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.confettiMesh.instanceMatrix.needsUpdate = true;
    if (this.confettiMesh.instanceColor) {
      this.confettiMesh.instanceColor.needsUpdate = true;
    }
    this.stadiumRoot.add(this.confettiMesh);
  }

  private buildCalloutCard(): void {
    this.calloutText = new xb.UIText({
      text: 'CSPL LIVE',
      pointerEvents: 'none',
      style: {
        fontSize: 30,
        fontWeight: 'bold',
        color: '#ffffff',
        textAlign: 'center',
      },
    });
    this.calloutCard = new xb.UICard({
      size: {width: 0.32, height: 'auto'},
      pointerEvents: 'none',
      style: {
        padding: 12,
        borderRadius: 20,
        backgroundColor: 'rgba(15, 118, 110, 0.92)',
        borderColor: '#34d399',
        borderWidth: 2,
      },
      children: [this.calloutText],
    });
    this.calloutCard.position.set(0, 0.23, 0);
    this.calloutCard.visible = false;
    this.calloutCard.add(new xb.FaceCamera({mode: 'spherical', smoothing: 1}));
    this.stadiumRoot.add(this.calloutCard);
  }

  /**
   * Triggers a live 3D delivery animation on the miniature cricket pitch.
   */
  triggerDelivery(delivery: DeliveryEvent, matchFinished: boolean): void {
    this.resetWicketsNow();

    this.ballAnimating = true;
    this.ballElapsed = 0;
    this.ballPhase2Active = false;
    this.pendingWicketScatter = delivery.kind === 'wicket';

    // Phase 1: Bowler delivery from bowling end to batting crease
    this.ballStart.set(0, 0.048, -PITCH_LENGTH * 0.4);
    this.ballMid.set(
      delivery.kind === 'wide' ? 0.038 : (Math.random() - 0.5) * 0.01,
      0.012,
      PITCH_LENGTH * 0.14
    );
    this.ballEnd.set(
      delivery.kind === 'wide' ? 0.046 : 0,
      delivery.kind === 'noball' ? 0.055 : 0.025,
      PITCH_LENGTH * 0.4
    );
    this.ballDuration = 0.42;
    this.ballPeakY = delivery.kind === 'noball' ? 0.095 : 0.058;

    // Phase 2: Shot trajectory after bat contact
    const shotAngle = (Math.random() * 1.7 - 0.85) + Math.PI; // Outfield sweep
    const haloMat = this.ballTrailMesh.material as THREE.MeshBasicMaterial;
    haloMat.opacity = 0;

    if (delivery.kind === 'six') {
      this.ballPhase2Start.copy(this.ballEnd);
      this.ballPhase2End.set(
        Math.sin(shotAngle) * (FIELD_RADIUS + 0.06),
        0.045,
        Math.cos(shotAngle) * (FIELD_RADIUS + 0.06)
      );
      this.ballPhase2PeakY = 0.28;
      this.ballPhase2Duration = 0.95;
      haloMat.color.setHex(0xfacc15);
      haloMat.opacity = 0.55;
      this.triggerLightPulse(0xfacc15, 2.2);
      this.triggerShockwave(0xfacc15);
      this.spawnConfetti(0.18, 1.0);
      this.showCallout('SIX! 6 🔥', 'rgba(180, 83, 9, 0.94)', '#fde047');
    } else if (delivery.kind === 'four') {
      this.ballPhase2Start.copy(this.ballEnd);
      this.ballPhase2End.set(
        Math.sin(shotAngle) * (FIELD_RADIUS * 0.88),
        0.012,
        Math.cos(shotAngle) * (FIELD_RADIUS * 0.88)
      );
      this.ballPhase2PeakY = 0.045;
      this.ballPhase2Duration = 0.72;
      haloMat.color.setHex(0x22c55e);
      haloMat.opacity = 0.42;
      this.triggerLightPulse(0x22c55e, 1.7);
      this.triggerShockwave(0x22c55e);
      this.spawnConfetti(0.12, 0.65);
      this.showCallout('FOUR! 4 🏏', 'rgba(6, 95, 70, 0.94)', '#34d399');
    } else if (delivery.kind === 'run') {
      this.ballPhase2Start.copy(this.ballEnd);
      const dist = FIELD_RADIUS * (0.35 + delivery.runs * 0.14);
      this.ballPhase2End.set(
        Math.sin(shotAngle) * dist,
        0.012,
        Math.cos(shotAngle) * dist
      );
      this.ballPhase2PeakY = 0.04;
      this.ballPhase2Duration = 0.58;
      this.showCallout(
        `${delivery.runs} RUN${delivery.runs > 1 ? 'S' : ''}`,
        'rgba(15, 55, 92, 0.9)',
        '#38bdf8'
      );
    } else if (delivery.kind === 'wicket') {
      this.ballPhase2Start.copy(this.ballEnd);
      this.ballPhase2End.set(0.01, 0.014, PITCH_LENGTH * 0.62);
      this.ballPhase2PeakY = 0.04;
      this.ballPhase2Duration = 0.35;
      this.triggerLightPulse(0xf43f5e, 2.0);
      this.triggerShockwave(0xf43f5e);
      this.showCallout('OUT! WICKET ⚡', 'rgba(159, 18, 57, 0.95)', '#fda4af');
    } else if (delivery.kind === 'wide' || delivery.kind === 'noball') {
      this.ballPhase2Start.copy(this.ballEnd);
      this.ballPhase2End.set(
        delivery.kind === 'wide' ? 0.07 : 0.01,
        0.014,
        PITCH_LENGTH * 0.56
      );
      this.ballPhase2PeakY = 0.032;
      this.ballPhase2Duration = 0.35;
      this.triggerLightPulse(0xf59e0b, 1.1);
      this.showCallout(
        delivery.kind === 'wide' ? 'WIDE +1' : 'NO BALL +1',
        'rgba(146, 64, 14, 0.92)',
        '#fbbf24'
      );
    } else {
      // Dot ball
      this.ballPhase2Start.copy(this.ballEnd);
      this.ballPhase2End.set(0.015, 0.011, PITCH_LENGTH * 0.25);
      this.ballPhase2PeakY = 0.025;
      this.ballPhase2Duration = 0.35;
    }

    if (matchFinished) {
      this.triggerLightPulse(0xfacc15, 3.2);
      this.spawnConfetti(0.22, 1.25);
      this.showCallout('🏆 MATCH COMPLETE', 'rgba(6, 95, 70, 0.96)', '#fde047');
    }
  }

  private showCallout(text: string, bg: string, border: string): void {
    this.calloutText.text = text;
    this.calloutCard.style.backgroundColor = bg;
    this.calloutCard.style.borderColor = border;
    this.calloutCard.visible = true;
    this.calloutTimer = 2.1;
  }

  private triggerLightPulse(hex: number, duration: number): void {
    this.lightPulseColor.setHex(hex);
    this.lightPulseTimer = duration;
  }

  private triggerShockwave(hex: number): void {
    const mat = this.shockwaveRing.material as THREE.MeshBasicMaterial;
    mat.color.setHex(hex);
    mat.opacity = 0.85;
    this.shockwaveRing.scale.setScalar(0.5);
    this.shockwaveRing.visible = true;
    this.shockwaveTimer = this.shockwaveMax;
  }

  private scatterWickets(): void {
    this.wicketScattered = true;
    this.wicketTimer = 2.4;
    this.battingEndParts.forEach((part, idx) => {
      part.active = true;
      const spread = (idx - 2) * 0.28;
      part.vel.set(
        spread + (Math.random() - 0.5) * 0.24,
        0.52 + Math.random() * 0.35,
        0.48 + Math.random() * 0.38
      );
      part.angVel.set(
        (Math.random() - 0.5) * 16,
        (Math.random() - 0.5) * 16,
        (Math.random() - 0.5) * 16
      );
    });
  }

  private resetWicketsNow(): void {
    this.wicketScattered = false;
    this.wicketTimer = 0;
    for (const part of this.battingEndParts) {
      part.active = false;
      part.mesh.position.copy(part.homePos);
      part.mesh.rotation.copy(part.homeRot);
    }
  }

  private spawnConfetti(originY: number, boost: number): void {
    this.confettiMesh.visible = true;
    for (let i = 0; i < CONFETTI_COUNT; i++) {
      const p = this.confetti[i];
      const angle = Math.random() * Math.PI * 2;
      const speed = (0.16 + Math.random() * 0.34) * boost;
      p.pos.set(
        (Math.random() - 0.5) * 0.08,
        originY,
        (Math.random() - 0.5) * 0.08
      );
      p.vel.set(
        Math.cos(angle) * speed,
        (0.32 + Math.random() * 0.42) * boost,
        Math.sin(angle) * speed
      );
      p.rot.set(
        Math.random() * Math.PI,
        Math.random() * Math.PI,
        Math.random() * Math.PI
      );
      p.angVel.set(
        (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 10
      );
      p.maxLife = 1.2 + Math.random() * 0.9;
      p.life = p.maxLife;
      p.scale = 0.7 + Math.random() * 0.65;
    }
  }

  update(): void {
    const dt = Math.min(xb.getDeltaTime(), 0.05);
    this.idleTime += dt;

    // 1. Cricket ball trajectory
    if (this.ballAnimating) {
      this.ballElapsed += dt;
      if (!this.ballPhase2Active) {
        const t = Math.min(this.ballElapsed / this.ballDuration, 1);
        if (t < 0.65) {
          const u = t / 0.65;
          _tmpVec.lerpVectors(this.ballStart, this.ballMid, u);
          _tmpVec.y += Math.sin(u * Math.PI) * (this.ballPeakY * 0.35);
        } else {
          const u = (t - 0.65) / 0.35;
          _tmpVec.lerpVectors(this.ballMid, this.ballEnd, u);
          _tmpVec.y += Math.sin(u * Math.PI) * 0.015;
        }
        this.cricketBall.position.copy(_tmpVec);
        this.cricketBall.rotation.x += dt * 18;

        if (t >= 1) {
          if (this.pendingWicketScatter) {
            this.pendingWicketScatter = false;
            this.scatterWickets();
          }
          this.ballPhase2Active = true;
          this.ballElapsed = 0;
        }
      } else {
        const t = Math.min(this.ballElapsed / this.ballPhase2Duration, 1);
        _tmpVec.lerpVectors(this.ballPhase2Start, this.ballPhase2End, t);
        _tmpVec.y += Math.sin(t * Math.PI) * this.ballPhase2PeakY;
        this.cricketBall.position.copy(_tmpVec);
        this.cricketBall.rotation.x -= dt * 22;
        this.cricketBall.rotation.z += dt * 10;

        if (t >= 1) {
          this.ballAnimating = false;
          const haloMat = this.ballTrailMesh.material as THREE.MeshBasicMaterial;
          haloMat.opacity = 0;
        }
      }
    } else {
      // Gentle idle seam spin on pitch
      this.cricketBall.rotation.y += dt * 0.9;
    }

    // 2. Flying wicket stumps & bails physics
    if (this.wicketScattered) {
      this.wicketTimer -= dt;
      for (const part of this.battingEndParts) {
        if (!part.active) continue;
        part.vel.y -= 2.4 * dt;
        part.mesh.position.addScaledVector(part.vel, dt);
        part.mesh.rotation.x += part.angVel.x * dt;
        part.mesh.rotation.y += part.angVel.y * dt;
        part.mesh.rotation.z += part.angVel.z * dt;
        if (part.mesh.position.y < 0.008) {
          part.mesh.position.y = 0.008;
          part.vel.y *= -0.35;
          part.vel.x *= 0.72;
          part.vel.z *= 0.72;
          part.angVel.multiplyScalar(0.75);
        }
      }
      if (this.wicketTimer <= 0) {
        this.resetWicketsNow();
      }
    }

    // 3. Floodlight celebration pulses
    if (this.lightPulseTimer > 0) {
      this.lightPulseTimer = Math.max(0, this.lightPulseTimer - dt);
      const wave = 0.5 + 0.5 * Math.sin(this.idleTime * 14);
      for (const mat of this.floodlightPanels) {
        mat.emissive.copy(this.lightPulseColor);
        mat.emissiveIntensity = 1.6 + wave * 1.8;
      }
      if (this.lightPulseTimer === 0) {
        for (const mat of this.floodlightPanels) {
          mat.emissive.setHex(0xf8fafc);
          mat.emissiveIntensity = 1.35;
        }
      }
    }

    // 4. Boundary shockwave ring
    if (this.shockwaveTimer > 0) {
      this.shockwaveTimer = Math.max(0, this.shockwaveTimer - dt);
      const progress = 1 - this.shockwaveTimer / this.shockwaveMax;
      const scale = 0.5 + progress * 5.8;
      this.shockwaveRing.scale.setScalar(scale);
      const mat = this.shockwaveRing.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - progress) * 0.75;
      if (this.shockwaveTimer === 0) {
        this.shockwaveRing.visible = false;
      }
    }

    // 5. Confetti burst particles
    if (this.confettiMesh.visible) {
      let anyAlive = false;
      for (let i = 0; i < CONFETTI_COUNT; i++) {
        const p = this.confetti[i];
        if (p.life <= 0) {
          _dummy.scale.setScalar(0);
          _dummy.updateMatrix();
          this.confettiMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        anyAlive = true;
        p.life -= dt;
        p.vel.y -= 0.75 * dt;
        p.vel.multiplyScalar(0.985);
        p.pos.addScaledVector(p.vel, dt);
        p.rot.x += p.angVel.x * dt;
        p.rot.y += p.angVel.y * dt;
        p.rot.z += p.angVel.z * dt;
        const fade = Math.max(0, p.life / p.maxLife);
        _dummy.position.copy(p.pos);
        _dummy.rotation.copy(p.rot);
        _dummy.scale.setScalar(p.scale * fade);
        _dummy.updateMatrix();
        this.confettiMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.confettiMesh.instanceMatrix.needsUpdate = true;
      if (!anyAlive) {
        this.confettiMesh.visible = false;
      }
    }

    // 6. Floating callout badge timer
    if (this.calloutTimer > 0) {
      this.calloutTimer = Math.max(0, this.calloutTimer - dt);
      this.calloutCard.position.y =
        0.22 + Math.sin(this.idleTime * 5) * 0.008;
      if (this.calloutTimer === 0) {
        this.calloutCard.visible = false;
      }
    }
  }

  dispose(): void {
    for (const g of this.disposableGeometries) g.dispose();
    for (const m of this.disposableMaterials) m.dispose();
    for (const t of this.disposableTextures) t.dispose();
    this.disposableGeometries = [];
    this.disposableMaterials = [];
    this.disposableTextures = [];
  }
}
