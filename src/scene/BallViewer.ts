import {
  EquirectangularReflectionMapping, Euler, HemisphereLight, MathUtils, Mesh, NeutralToneMapping, PerspectiveCamera,
  Quaternion, Scene, Spherical, WebGLRenderer, type BufferGeometry, type DataTexture,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ZONE_IDS, type BallConfig, type Surface, type ZoneId } from '../config';
import { PrintTexture } from '../print/PrintTexture';
import { BallMaterial } from './ballMaterial';
import { createContactShadow } from './contactShadow';
import { createDimpledBall } from './createDimpledBall';
import { createDimpleLayout } from './dimpleLayout';
import { createDimpleTextures, type DimpleTextures } from './dimpleShader';
import { ZONE_FRAMES } from './zones';

export interface BallViewerOptions {
  loadEnvironment(): Promise<DataTexture>;
  /** Enables the "model" surface. */
  loadModel?(): Promise<BufferGeometry>;
  /** When false, a plain scroll over the ball scrolls the page; pinch still zooms. */
  wheelZoom?: boolean;
}

const DISTANCE = { min: 5.6, initial: 8.1, max: 11 };
const VIEW_ELEVATION = MathUtils.degToRad(8);
/** Puts the softbox at the upper left and the dark part of the studio on the right. */
const ENVIRONMENT_TILT = new Euler(MathUtils.degToRad(80), Math.PI, 0);
const TURN_MS = 900;

interface BallShape {
  geometry: BufferGeometry;
  dimples: DimpleTextures | null;
}

const createShape = async (surface: Surface, loadModel: BallViewerOptions['loadModel']): Promise<BallShape> => {
  if (surface === 'model') {
    if (!loadModel) throw new Error('No model loader was provided');
    return { geometry: await loadModel(), dimples: null };
  }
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

  private readonly resizeObserver: ResizeObserver;

  constructor(canvas: HTMLCanvasElement, private readonly options: BallViewerOptions) {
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
    if (options.wheelZoom === false) {
      // Registered before OrbitControls, so it sees the event first. Pinch arrives as ctrl + wheel.
      canvas.addEventListener('wheel', (event) => event.ctrlKey || event.stopImmediatePropagation());
    }
    this.controls = new OrbitControls(this.orbit, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.minDistance = DISTANCE.min;
    this.controls.maxDistance = DISTANCE.max;
    this.controls.rotateSpeed = 0.7;
    this.controls.addEventListener('change', this.requestRender);
    // Only grabbing the ball stops a turn; a stray scroll must not leave it halfway.
    canvas.addEventListener('pointerdown', () => (this.turn = null));

    this.resizeObserver = new ResizeObserver(this.resize);
    this.resizeObserver.observe(canvas.parentElement!);
    this.resize();
  }

  async load(): Promise<void> {
    const environment = await this.options.loadEnvironment();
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
    const number = { text: next.playNumber, color: next.playNumberColor };
    const numberChanged = number.text !== previous?.playNumber || number.color !== previous.playNumberColor;
    const surfaceJob = next.surface === previous?.surface ? null : this.setSurface(next.surface);
    const jobs = ZONE_IDS.filter(
      (id) =>
        next.zones[id] !== previous?.zones[id] ||
        (numberChanged && id === 'nameplate'),
    ).map((id) => this.prints[id].paint(next.zones[id], number).then(this.requestRender));
    return Promise.all([surfaceJob, ...jobs]).then(() => undefined);
  }

  private async setSurface(surface: Surface): Promise<void> {
    this.surface = surface;
    let shape = this.shapes.get(surface);
    if (!shape) {
      shape = await createShape(surface, this.options.loadModel);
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
    const { normal, up } = ZONE_FRAMES[id];
    const to = new Spherical().setFromVector3(normal);
    // Straight above or below, the azimuth decides which way is up on screen.
    if (Math.abs(normal.y) > 0.999) to.theta = Math.atan2(-normal.y * up.x, -normal.y * up.z);
    to.radius = DISTANCE.initial;
    // Take the short way around.
    to.theta = from.theta + MathUtils.euclideanModulo(to.theta - from.theta + Math.PI, 2 * Math.PI) - Math.PI;
    to.makeSafe();
    const start = this.reducedMotion.matches ? -Infinity : performance.now();
    this.turn = { from, to, start };
    this.requestRender();
  }

  /** Square picture of the ball at a three-quarter angle; the current view is kept. */
  snapshot(size: number): string {
    this.resize();
    const position = this.orbit.position.clone();
    const quaternion = this.orbit.quaternion.clone();
    this.orbit.position.setFromSphericalCoords(DISTANCE.initial, 1.15, 0.45);
    this.orbit.lookAt(0, 0, 0);
    this.draw();
    const source = this.renderer.domElement;
    const side = Math.min(source.width, source.height);
    const target = document.createElement('canvas');
    target.width = target.height = size;
    target
      .getContext('2d')!
      .drawImage(source, (source.width - side) / 2, (source.height - side) / 2, side, side, 0, 0, size, size);
    this.orbit.position.copy(position);
    this.orbit.quaternion.copy(quaternion);
    this.draw();
    return target.toDataURL('image/png');
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private readonly requestRender = (): void => {
    if (!this.frame) this.frame = requestAnimationFrame(this.render);
  };

  private readonly render = (now: number): void => {
    this.frame = 0;
    if (this.turn) this.advanceTurn(this.turn, now);
    // With damping, update() emits "change" and schedules the next frame itself.
    this.controls.update();
    this.draw();
  };

  private draw(): void {
    this.placeCamera();
    this.spin.copy(this.orbit.quaternion).invert();
    this.ball.quaternion.copy(this.camera.quaternion).multiply(this.spin);
    this.renderer.render(this.scene, this.camera);
  }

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
    const ratio = Math.min(devicePixelRatio, 2);
    const { width, height } = this.renderer.domElement;
    // Resizing clears the canvas, so skip it when nothing changed.
    if (width === Math.floor(clientWidth * ratio) && height === Math.floor(clientHeight * ratio)) return;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.camera.aspect = clientWidth / clientHeight;
    // Lifts the ball a little, which leaves room for the shadow as in the reference.
    this.camera.setViewOffset(clientWidth, clientHeight, 0, clientHeight * 0.03, clientWidth, clientHeight);
    this.requestRender();
  };
}
