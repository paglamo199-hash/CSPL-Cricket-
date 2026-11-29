import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import * as xb from 'xrblocks';

import {MatchEngine} from './matchEngine.ts';
import {CricketSoundEngine} from './soundEngine.ts';
import {CricketStadiumDiorama} from './stadiumDiorama.ts';
import {CricketSpatialUI} from './ui/scoreboardUI.ts';

/**
 * Root XR Blocks script for CSPL Cricket Score (চাঁদপুর সর্বমঙ্গলা প্রিমিয়ার লিগ).
 * Coordinates the 3D miniature stadium diorama, spatial scoring UI cards,
 * match engine, and procedural stadium audio.
 */
class CSPLCricketScene extends xb.Script {
  private engine = new MatchEngine();
  private sound = new CricketSoundEngine();
  private stadium = new CricketStadiumDiorama();
  private spatialUI: CricketSpatialUI | null = null;
  private unsubscribeDelivery: (() => void) | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;

  init(): void {
    this.setupLightingAndEnvironment();

    this.add(this.stadium);

    this.spatialUI = new CricketSpatialUI(this.engine, this.sound);
    for (const card of this.spatialUI.cards) {
      this.add(card);
    }
    this.add(this.spatialUI.overlay);

    this.unsubscribeDelivery = this.engine.onDelivery(
      (delivery, matchFinished) => {
        this.sound.playDelivery(delivery.kind);
        if (matchFinished) {
          this.sound.playMatchWin();
        }
        this.stadium.triggerDelivery(delivery, matchFinished);
      }
    );
  }

  private setupLightingAndEnvironment(): void {
    // Cool sky / warm turf hemisphere fill
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e3a2f, 2.2);
    this.add(hemi);

    // Warm golden stadium key light
    const key = new THREE.DirectionalLight(0xfff4d6, 2.4);
    key.position.set(2.4, 4.5, 2.0);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    this.add(key);

    // Cool stadium floodlight rim backlight
    const rim = new THREE.DirectionalLight(0x93c5fd, 1.1);
    rim.position.set(-2.2, 2.8, -2.5);
    this.add(rim);

    // Procedural studio environment reflections for brushed steel & glossy leather ball
    try {
      const renderer = xb.core.renderer;
      const scene = xb.core.scene;
      if (renderer instanceof THREE.WebGLRenderer && scene) {
        const pmrem = new THREE.PMREMGenerator(renderer);
        this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
        scene.environment = this.envRT.texture;
        pmrem.dispose();
      }
    } catch {
      // Non-WebGL or simulated fallback continues smoothly with direct lights
    }
  }

  dispose(): void {
    this.unsubscribeDelivery?.();
    this.unsubscribeDelivery = null;
    this.spatialUI?.dispose();
    this.spatialUI = null;
    this.sound.dispose();
    this.envRT?.dispose();
    this.envRT = null;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const options = new xb.Options();
  options.setAppTitle('CSPL Cricket Score');
  options.setAppDescription(
    'চাঁদপুর সর্বমঙ্গলা প্রিমিয়ার লিগ — Spatial 3D Live Cricket Scoring Studio.'
  );

  xb.add(new CSPLCricketScene());
  void xb.init(options);
});
