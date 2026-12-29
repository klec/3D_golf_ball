import {
  EquirectangularReflectionMapping, Euler, HemisphereLight, MathUtils, Mesh, NeutralToneMapping, PerspectiveCamera,
  Quaternion, Scene, Spherical, WebGLRenderer, type BufferGeometry,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { ZONE_IDS, type BallConfig, type Surface, type ZoneId } from '../config';
import { PrintTexture } from '../print/PrintTexture';
import { BallMaterial } from './ballMaterial';
import { createContactShadow } from './contactShadow';
import { createDimpledBall } from './createDimpledBall';
import { createDimpleLayout } from './dimpleLayout';
import { createDimpleTextures, type DimpleTextures } from './dimpleShader';
import { loadBallGeometry } from './loadBallGeometry';
import { ZONE_FRAMES } from './zones';

const MODEL_URL = `${import.meta.env.BASE_URL}models/golf-ball.glb`;
const HDR_URL = `${import.meta.env.BASE_URL}hdri/studio_small_09_1k.hdr`;
const DISTANCE = { min: 5.6, initial: 8.4, max: 11 };
const VIEW_ELEVATION = MathUtils.degToRad(8);
/** Puts the softbox at the upper left and the dark part of the studio on the right. */
const ENVIRONMENT_TILT = new Euler(MathUtils.degToRad(80), Math.PI, 0);
const TURN_MS = 900;

interface BallShape {
  geometry: BufferGeometry;
  dimples: DimpleTextures | null;
}

const createShape = async (surface: Surface): Promise<BallShape> => {
  if (surface === 'model') return { geometry: await loadBallGeometry(MODEL_URL), dimples: null };
  const layout = createDimpleLayout();
  return { geometry: createDimpledBall(layout), dimples: createDimpleTextures(layout) };
};

/**
 * OrbitControls drives an invisible orbit camera. Its rotation is applied to the
 * ball in reverse while the real camera only zooms, so light and shadow stay put
 * as in a studio shot, and the south pole can be seen without going under the floor.
 */
export class BallViewer {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(16, 1, 0.1, 50);
  private readonly orbit = new PerspectiveCamera();
  private readonly controls: OrbitControls;
  private readonly ball = new Mesh<Mesh['geometry'], BallMaterial>();
  private readonly prints: Record<ZoneId, PrintTexture>;
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly spin = new Quaternion();
  private readonly shapes = new Map<Surface, BallShape>();
  private surface: Surface | null = null;
  private turn: { from: Spherical; to: Spherical; start: number } | null = null;
  private frame = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = NeutralToneMapping;

    const anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.prints = Object.fromEntries(
      ZONE_IDS.map((id) => [id, new PrintTexture(id, anisotropy)]),
    ) as Record<ZoneId, PrintTexture>;
    this.ball.material = new BallMaterial({
      standard: this.prints.standard.texture,
      nameplate: this.prints.nameplate.texture,
      northPole: this.prints.northPole.texture,
      southPole: this.prints.southPole.texture,
    });

    this.orbit.position.set(0, 0, DISTANCE.initial);
    this.controls = new OrbitControls(this.orbit, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.minDistance = DISTANCE.min;
    this.controls.maxDistance = DISTANCE.max;
    this.controls.rotateSpeed = 0.7;
    this.controls.addEventListener('change', this.requestRender);
    // Only grabbing the ball stops a turn; a stray scroll must not leave it halfway.
    canvas.addEventListener('pointerdown', () => (this.turn = null));

    new ResizeObserver(this.resize).observe(canvas.parentElement!);
    this.resize();
  }

  async load(): Promise<void> {
    const environment = await new HDRLoader().loadAsync(HDR_URL);
    environment.mapping = EquirectangularReflectionMapping;
    this.scene.environment = environment;
    this.scene.environmentRotation = ENVIRONMENT_TILT;
    this.scene.environmentIntensity = 0.8;
    // Brightens the upper left without adding point highlights to every dimple.
    const sky = new HemisphereLight(0xffffff, 0x3a4030, 1.1);
    sky.position.set(-0.6, 1, 0.4);
    this.scene.add(sky, this.ball, createContactShadow());
    this.requestRender();
  }

  /** Repaints only what differs from the previous configuration. */
  apply(next: BallConfig, previous?: BallConfig): Promise<void> {
    if (next.ballColor !== previous?.ballColor) {
      this.ball.material.setLook(next.ballColor);
      this.requestRender();
    }
    const numberChanged = next.playNumber !== previous?.playNumber;
    const surfaceJob = next.surface === previous?.surface ? null : this.setSurface(next.surface);
    const jobs = ZONE_IDS.filter(
      (id) =>
        next.zones[id] !== previous?.zones[id] ||
        (numberChanged && (id === 'northPole' || id === 'southPole')),
    ).map((id) => this.prints[id].paint(next.zones[id], next.playNumber).then(this.requestRender));
    return Promise.all([surfaceJob, ...jobs]).then(() => undefined);
  }

  private async setSurface(surface: Surface): Promise<void> {
    this.surface = surface;
    let shape = this.shapes.get(surface);
    if (!shape) {
      shape = await createShape(surface);
      this.shapes.set(surface, shape);
    }
    // The user may have switched back while the model was loading.
    if (this.surface !== surface) return;
    this.ball.geometry = shape.geometry;
    this.ball.material.setDimples(shape.dimples);
    this.requestRender();
  }

  /** Smoothly turns the ball so that the zone faces the viewer. */
  focusZone(id: ZoneId): void {
    const from = new Spherical().setFromVector3(this.orbit.position);
    const to = new Spherical().setFromVector3(ZONE_FRAMES[id].normal);
    to.radius = DISTANCE.initial;
    // Take the short way around; poles keep azimuth 0 so that the print is upright.
    to.theta = from.theta + MathUtils.euclideanModulo(to.theta - from.theta + Math.PI, 2 * Math.PI) - Math.PI;
    to.makeSafe();
    const start = this.reducedMotion.matches ? -Infinity : performance.now();
    this.turn = { from, to, start };
    this.requestRender();
  }

  private readonly requestRender = (): void => {
    if (!this.frame) this.frame = requestAnimationFrame(this.render);
  };

  private readonly render = (now: number): void => {
    this.frame = 0;
    if (this.turn) this.advanceTurn(this.turn, now);
    // With damping, update() emits "change" and schedules the next frame itself.
    this.controls.update();

    this.placeCamera();
    this.spin.copy(this.orbit.quaternion).invert();
    this.ball.quaternion.copy(this.camera.quaternion).multiply(this.spin);
    this.renderer.render(this.scene, this.camera);
  };

  private advanceTurn({ from, to, start }: NonNullable<BallViewer['turn']>, now: number): void {
    const t = MathUtils.clamp((now - start) / TURN_MS, 0, 1);
    const k = MathUtils.smootherstep(t, 0, 1);
    this.orbit.position.setFromSpherical(
      new Spherical(
        MathUtils.lerp(from.radius, to.radius, k),
        MathUtils.lerp(from.phi, to.phi, k),
        MathUtils.lerp(from.theta, to.theta, k),
      ),
    );
    if (t === 1) this.turn = null;
    else this.requestRender();
  }

  private placeCamera(): void {
    // Keep the ball fully visible when the stage is narrower than it is tall.
    const distance = this.orbit.position.length() / Math.min(1, this.camera.aspect);
    this.camera.position.setFromSphericalCoords(distance, Math.PI / 2 - VIEW_ELEVATION, 0);
    this.camera.lookAt(0, 0, 0);
  }

  private readonly resize = (): void => {
    const { clientWidth, clientHeight } = this.renderer.domElement.parentElement!;
    if (!clientWidth || !clientHeight) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  };
}
