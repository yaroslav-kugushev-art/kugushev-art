import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { assetUrl } from '../data/artworks';
import type { Artwork, HallId } from '../types';
import type { GalleryView } from '../ui/types';
import {
  A_NORTH_WALL_Z,
  ART_PLACEMENTS,
  B_END_WALL_Z,
  B_SOUTH_WALL_Z,
  BENCHES,
  CENTRAL_BLOCK,
  COLLIDERS,
  D_NORTH_WALL_Z,
  D_SOUTH_WALL_Z,
  EYE_HEIGHT,
  HALL_START,
  P1,
  P2,
  PLAYER_RADIUS,
  PLACEMENTS_BY_ID,
  PORTAL_A_D,
  PORTAL_D_B,
  ROOMS,
  SKYLIGHT,
  START,
  getViewpoint,
  hallAt,
  isColliding,
  type ArtPlacement,
} from './layout';
import * as TX from './textures';
import { BEADS_CASE, BEADS_ID, createBeadsModel } from './beads';

export interface PlayerPosition {
  x: number;
  z: number;
  /** Курс по часовой стрелке от севера, радианы. */
  yaw: number;
}

export interface GalleryEngineCallbacks {
  onProgress: (progress: number) => void;
  onReady: () => void;
  onFocusChange: (artworkId: string | null) => void;
  onPointerLockChange: (locked: boolean) => void;
  onInteract: (artworkId: string | null) => void;
  onHallChange: (hall: HallId) => void;
  onPlayerChange: (player: PlayerPosition) => void;
  onFootstep: (surface: 'wood' | 'stone') => void;
  onError?: (error: Error) => void;
}

const TAU = Math.PI * 2;
const WALK_SPEED = 2.05;
const RUN_SPEED = 3.75;
const TOUCH_SPEED = 2.1;
const MOUSE_SENSITIVITY = 0.0021;
const TOUCH_LOOK_SENSITIVITY = 0.0042;
const FOCUS_DISTANCE = 5.6;
const FOCUS_INTERVAL = 0.075;

const REAL_SPOTS = new Set([
  // Тёмный зал
  'vihr',
  'siren',
  'floksy',
  'yashma',
  'magma',
  'haos',
  // Синий зал
  'kristally',
  'ulybka',
  'parusnik',
  'listy',
  'list-a4',
  'grid',
]);

function clamp(v: number, a: number, b: number): number {
  return Math.min(b, Math.max(a, v));
}

function wrapAngle(a: number): number {
  const r = a % TAU;
  return r < 0 ? r + TAU : r;
}

function headingFromYaw(yaw: number): number {
  // Three.js: положительный yaw поворачивает влево (на запад), а курс растёт по часовой стрелке.
  return wrapAngle(-yaw);
}

export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const noHover = window.matchMedia?.('(hover: none)').matches ?? false;
  const touchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0;
  return (coarse && touchPoints > 0) || (coarse && noHover);
}

interface TouchState {
  moveId: number | null;
  lookId: number | null;
  originX: number;
  originY: number;
  moveX: number;
  moveY: number;
  lookX: number;
  lookY: number;
}

interface DragState {
  active: boolean;
  pointerId: number | null;
  lastX: number;
  lastY: number;
  downX: number;
  downY: number;
  downTime: number;
  moved: number;
}

interface FixtureSpec {
  x: number;
  z: number;
  target: THREE.Vector3;
  real: boolean;
  key: string;
}

export class GalleryEngine {
  private readonly container: HTMLElement;
  private readonly artworks: Artwork[];
  private readonly callbacks: GalleryEngineCallbacks;
  private readonly artworkById = new Map<string, Artwork>();
  private readonly artworkOrder = new Map<string, number>();
  readonly isTouch: boolean;
  private readonly lowPower: boolean;
  private readonly reduceMotion: boolean;

  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera!: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private raycaster = new THREE.Raycaster();
  private centreNdc = new THREE.Vector2(0, 0);
  private projected = new THREE.Vector3();

  private view: GalleryView = 'loading';
  private disposed = false;
  private raf = 0;
  private frameCount = 0;
  private elapsed = 0;
  private introTime = 0;
  private lastPlayerEmit = 0;
  private nextFocusAt = 0;
  private resizeObserver: ResizeObserver | null = null;

  private player = { x: START.x, z: START.z, yaw: START.yaw };
  private pitch = 0;
  private readonly velocity = new THREE.Vector2();
  private readonly keys = new Set<string>();
  private bobPhase = 0;
  private stepPhase = 0;
  private lastStepFloor = 0;
  private hall: HallId = hallAt(START.x, START.z);
  private focusedId: string | null = null;
  private inputEnabled = false;

  // Указатель / тач
  private pointerLocked = false;
  private hadPointerLock = false;
  private drag: DragState = {
    active: false,
    pointerId: null,
    lastX: 0,
    lastY: 0,
    downX: 0,
    downY: 0,
    downTime: 0,
    moved: 0,
  };
  private touch: TouchState = {
    moveId: null,
    lookId: null,
    originX: 0,
    originY: 0,
    moveX: 0,
    moveY: 0,
    lookX: 0,
    lookY: 0,
  };
  private joystickBase: HTMLDivElement | null = null;
  private joystickKnob: HTMLDivElement | null = null;

  // Ресурсы
  private textures = new Set<THREE.Texture>();
  private interactables: THREE.Mesh[] = [];
  private occluders: THREE.Mesh[] = [];
  private envRT: THREE.WebGLRenderTarget | null = null;
  private artTextures = new Map<string, THREE.Texture>();
  private glowTexture: THREE.CanvasTexture | null = null;
  private woodBase: TX.WoodTextures | null = null;
  private concreteBase: THREE.CanvasTexture | null = null;
  private plasterBase: THREE.CanvasTexture | null = null;
  private skyBase: THREE.CanvasTexture | null = null;
  private anisotropy = 8;

  private mats: {
    wallAtrium: THREE.MeshStandardMaterial;
    wallDark: THREE.MeshStandardMaterial;
    wallBlue: THREE.MeshStandardMaterial;
    portraitBlock: THREE.MeshStandardMaterial;
    partition: THREE.MeshStandardMaterial;
    ceilingAtrium: THREE.MeshStandardMaterial;
    ceilingDark: THREE.MeshStandardMaterial;
    ceilingBlue: THREE.MeshStandardMaterial;
    skyWell: THREE.MeshStandardMaterial;
    metalDark: THREE.MeshStandardMaterial;
    metalBronze: THREE.MeshStandardMaterial;
    frameBlack: THREE.MeshStandardMaterial;
    frameBronze: THREE.MeshStandardMaterial;
    backing: THREE.MeshStandardMaterial;
    benchWood: THREE.MeshStandardMaterial;
    benchLeg: THREE.MeshStandardMaterial;
    doorGlass: THREE.MeshStandardMaterial;
    brass: THREE.MeshStandardMaterial;
    baseboard: THREE.MeshStandardMaterial;
    floorAtrium: THREE.MeshStandardMaterial;
    floorDark: THREE.MeshStandardMaterial;
    floorBlue: THREE.MeshStandardMaterial;
  } | null = null;

  private sun: THREE.DirectionalLight | null = null;
  private hemi: THREE.HemisphereLight | null = null;

  // Bound handlers
  private onKeyDown = (event: KeyboardEvent) => this.handleKeyDown(event);
  private onKeyUp = (event: KeyboardEvent) => this.handleKeyUp(event);
  private onPointerLockChange = () => this.handlePointerLockChange();
  private onPointerLockError = () => this.handlePointerLockError();
  private onMouseMove = (event: MouseEvent) => this.handleMouseMove(event);
  private onCanvasPointerDown = (event: PointerEvent) => this.handleCanvasPointerDown(event);
  private onCanvasPointerMove = (event: PointerEvent) => this.handleCanvasPointerMove(event);
  private onCanvasPointerUp = (event: PointerEvent) => this.handleCanvasPointerUp(event);
  private onWindowResize = () => this.resize();
  private onBlur = () => this.releaseAllInput();
  private onVisibility = () => {
    if (document.hidden) this.releaseAllInput();
  };
  private onContextMenu = (event: Event) => {
    if (this.inputEnabled) event.preventDefault();
  };

  constructor(container: HTMLElement, artworks: Artwork[], callbacks: GalleryEngineCallbacks) {
    this.container = container;
    this.artworks = artworks;
    this.callbacks = callbacks;
    artworks.forEach((art, index) => {
      this.artworkById.set(art.id, art);
      this.artworkOrder.set(art.id, index);
    });
    this.isTouch = isTouchDevice();
    this.lowPower = this.isTouch || (typeof window !== 'undefined' && window.innerWidth < 900);
    this.reduceMotion =
      typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  }

  public get viewState(): GalleryView {
    return this.view;
  }

  public get currentHall(): HallId {
    return this.hall;
  }

  public get playerPosition(): PlayerPosition {
    return { x: this.player.x, z: this.player.z, yaw: headingFromYaw(this.player.yaw) };
  }

  /* ─────────────────────────── инициализация ─────────────────────────── */

  async init(): Promise<void> {
    this.createRenderer();
    this.setupSceneBasics();

    // Ждём шрифты, чтобы подписи и таблички были отрисованы правильными гарнитурами.
    try {
      await Promise.race([
        (document as Document & { fonts: FontFaceSet }).fonts.ready,
        new Promise<void>((resolve) => setTimeout(resolve, 1600)),
      ]);
      const fonts = (document as Document & { fonts: FontFaceSet }).fonts;
      await Promise.race([
        Promise.all([
          fonts.load('600 64px "Cormorant Garamond"', 'КУГУШЕВ ОВАЛЫ'),
          fonts.load('500 40px "Manrope"', 'Живопись 2025'),
        ]),
        new Promise<void>((resolve) => setTimeout(resolve, 900)),
      ]);
    } catch {
      /* шрифты не критичны */
    }
    if (this.disposed) return;

    this.callbacks.onProgress(0.04);
    await this.loadArtworkTextures();
    if (this.disposed) return;

    this.callbacks.onProgress(0.86);
    this.createProceduralResources();
    this.buildRooms();
    if (this.disposed) return;
    this.buildArtworks();
    this.buildBeadsCase();
    this.buildCeilingsAndTracks();
    this.buildSigns();
    this.buildAtriumDoor();
    this.buildBenches();
    this.callbacks.onProgress(0.97);
    this.bindEvents();
    this.resize();
    this.applyInitialCamera();

    this.clock.start();
    this.loop();
    this.callbacks.onProgress(1);
    this.callbacks.onReady();
  }

  private createRenderer(): void {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-label', 'Трёхмерное пространство виртуальной галереи');
    canvas.setAttribute('role', 'img');
    canvas.tabIndex = 0;
    this.container.appendChild(canvas);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.lowPower,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.lowPower ? 1.5 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.lowPower ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x050607, 1);
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'default';

    this.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new RoomEnvironment();
    this.envRT = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.32;
    pmrem.dispose();
    (envScene as unknown as { dispose?: () => void }).dispose?.();
  }

  private setupSceneBasics(): void {
    this.scene.fog = new THREE.FogExp2(0x07090c, 0.0105);
    this.camera = new THREE.PerspectiveCamera(68, 1, 0.05, 95);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Базовый заполняющий свет, чтобы тёмные залы читались, но оставались тёмными.
    this.hemi = new THREE.HemisphereLight(0xa3b9da, 0x281f16, 0.5);
    this.scene.add(this.hemi);

    // Мягкий рассеянный свет из-под зенитного фонаря атриума: подсвечивает
    // серые стены и пол, не превращая помещение в студийную коробку.
    const atriumFill = new THREE.PointLight(0xdde8ff, 65, 22, 2);
    atriumFill.position.set(0, 4.65, 8.2);
    atriumFill.name = 'atrium-fill';
    this.scene.add(atriumFill);

    const sun = new THREE.DirectionalLight(0xfff1dd, 1.05);
    sun.position.set(6, 23, 11);
    sun.target.position.set(0, 0, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(this.lowPower ? 1024 : 2048, this.lowPower ? 1024 : 2048);
    sun.shadow.camera.left = -30;
    sun.shadow.camera.right = 30;
    sun.shadow.camera.top = 38;
    sun.shadow.camera.bottom = -38;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 70;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.035;
    sun.shadow.radius = 2.5;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sun = sun;
  }

  private createProceduralResources(): void {
    const a = this.anisotropy;
    this.plasterBase = this.track(TX.createPlasterTexture(a));
    this.concreteBase = this.track(TX.createConcreteTexture(a));
    const wood = TX.createWoodTextures(a);
    this.woodBase = {
      map: this.track(wood.map),
      bump: this.track(wood.bump),
    };
    this.skyBase = this.track(TX.createSkyTexture(a));
    this.glowTexture = this.track(TX.createGlowTexture());

    const plaster = this.plasterBase;
    const wall = (color: number, emissive = 0x000000, emissiveIntensity = 0) =>
      new THREE.MeshStandardMaterial({
        color,
        map: plaster,
        roughness: 0.93,
        metalness: 0,
        emissive,
        emissiveIntensity,
      });

    const woodMapDark = this.track(
      TX.repeatTexture(this.woodBase.map, 22 / 1.6, 13.5 / 3.4),
    );
    const woodBumpDark = this.track(
      TX.repeatTexture(this.woodBase.bump, 22 / 1.6, 13.5 / 3.4),
    );
    const woodMapBlue = this.track(
      TX.repeatTexture(this.woodBase.map, 15 / 1.6, 22 / 3.4),
    );
    const woodBumpBlue = this.track(
      TX.repeatTexture(this.woodBase.bump, 15 / 1.6, 22 / 3.4),
    );
    const concrete = this.track(TX.repeatTexture(this.concreteBase, 15 / 4, 13 / 4));
    concrete.colorSpace = THREE.SRGBColorSpace;
    concrete.needsUpdate = true;

    this.mats = {
      // Небольшая собственная подсветка (emissive) имитирует рассеянный свет
      // и не даёт тёмным залам проваливаться в чистый чёрный.
      wallAtrium: wall(0x77797e, 0x202126, 0.95),
      wallDark: wall(0x272a31, 0x0f1115, 0.9),
      wallBlue: wall(0x2c4066, 0x0f1a2d, 0.9),
      portraitBlock: wall(0x64666b, 0x1c1d21, 0.9),
      partition: wall(0x1f2228, 0x0a0c10, 0.85),
      ceilingAtrium: new THREE.MeshStandardMaterial({ color: 0x26272b, roughness: 0.95, metalness: 0 }),
      ceilingDark: new THREE.MeshStandardMaterial({ color: 0x080a0c, roughness: 0.93, metalness: 0.05 }),
      ceilingBlue: new THREE.MeshStandardMaterial({ color: 0x07090b, roughness: 0.93, metalness: 0.05 }),
      skyWell: new THREE.MeshStandardMaterial({
        color: 0x8f9297,
        roughness: 0.9,
        metalness: 0,
        emissive: 0x1a1c20,
        emissiveIntensity: 0.4,
      }),
      metalDark: new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.42, metalness: 0.7 }),
      metalBronze: new THREE.MeshStandardMaterial({ color: 0x27211b, roughness: 0.38, metalness: 0.72 }),
      frameBlack: new THREE.MeshStandardMaterial({ color: 0x090a0b, roughness: 0.42, metalness: 0.45 }),
      frameBronze: new THREE.MeshStandardMaterial({ color: 0x261f18, roughness: 0.36, metalness: 0.55 }),
      backing: new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.8, metalness: 0.1 }),
      benchWood: new THREE.MeshStandardMaterial({ color: 0x7b5637, roughness: 0.55, metalness: 0.02 }),
      benchLeg: new THREE.MeshStandardMaterial({ color: 0x161311, roughness: 0.5, metalness: 0.45 }),
      doorGlass: new THREE.MeshStandardMaterial({
        color: 0x122033,
        roughness: 0.08,
        metalness: 0.55,
        transparent: true,
        opacity: 0.9,
        envMapIntensity: 1.3,
      }),
      brass: new THREE.MeshStandardMaterial({ color: 0x8b6a3f, roughness: 0.3, metalness: 0.85 }),
      baseboard: new THREE.MeshStandardMaterial({ color: 0x131417, roughness: 0.75, metalness: 0.08 }),
      floorAtrium: new THREE.MeshStandardMaterial({
        map: concrete,
        roughness: 0.29,
        metalness: 0.13,
        envMapIntensity: 0.95,
      }),
      floorDark: new THREE.MeshStandardMaterial({
        map: woodMapDark,
        bumpMap: woodBumpDark,
        bumpScale: 0.018,
        roughness: 0.4,
        metalness: 0.06,
        envMapIntensity: 0.4,
      }),
      floorBlue: new THREE.MeshStandardMaterial({
        map: woodMapBlue,
        bumpMap: woodBumpBlue,
        bumpScale: 0.012,
        color: 0xcfc1b2,
        roughness: 0.29,
        metalness: 0.08,
        envMapIntensity: 0.72,
      }),
    };
  }

  private track<T extends THREE.Texture>(texture: T): T {
    this.textures.add(texture);
    return texture;
  }

  private async loadArtworkTextures(): Promise<void> {
    const loader = new THREE.TextureLoader();
    const total = this.artworks.length;
    let done = 0;

    const loadOne = async (art: Artwork): Promise<THREE.Texture> => {
      const candidates = art.kind === 'object' ? [art.image] : [assetUrl(`/artworks/tex/${art.id}.jpg`), art.image];
      for (const url of candidates) {
        try {
          const texture = await loader.loadAsync(url);
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = this.anisotropy;
          texture.generateMipmaps = true;
          texture.minFilter = THREE.LinearMipmapLinearFilter;
          texture.magFilter = THREE.LinearFilter;
          texture.name = `art-${art.id}`;
          texture.needsUpdate = true;
          return texture;
        } catch {
          // пробуем следующий вариант
        }
      }
      return TX.createPlaceholderTexture(art.title, this.anisotropy);
    };

    await Promise.all(
      this.artworks.map(async (art) => {
        const texture = await loadOne(art);
        if (this.disposed) {
          texture.dispose();
          return;
        }
        this.artTextures.set(art.id, this.track(texture));
        done++;
        this.callbacks.onProgress(0.04 + 0.8 * (done / total));
      }),
    );
  }

  /* ─────────────────────────── геометрия залов ─────────────────────────── */

  private addMesh(
    geometry: THREE.BufferGeometry,
    material: THREE.Material | THREE.Material[],
    options: {
      cast?: boolean;
      receive?: boolean;
      occluder?: boolean;
      name?: string;
      position?: [number, number, number];
      rotation?: [number, number, number];
    } = {},
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    if (options.position) mesh.position.set(...options.position);
    if (options.rotation) mesh.rotation.set(...options.rotation);
    mesh.castShadow = options.cast ?? false;
    mesh.receiveShadow = options.receive ?? true;
    if (options.name) mesh.name = options.name;
    if (options.occluder) this.occluders.push(mesh);
    this.scene.add(mesh);
    return mesh;
  }

  private addBox(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
    options: { cast?: boolean; receive?: boolean; occluder?: boolean; name?: string } = {},
  ): THREE.Mesh {
    return this.addMesh(new THREE.BoxGeometry(w, h, d), material, {
      ...options,
      position: [x, y, z],
      occluder: options.occluder,
    });
  }

  private addFloor(w: number, d: number, z: number, material: THREE.Material, name: string): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, 0, z);
    mesh.receiveShadow = true;
    mesh.name = name;
    this.scene.add(mesh);
    return mesh;
  }

  private buildRooms(): void {
    const m = this.mats!;
    const a = ROOMS.atrium;
    const d = ROOMS.dark;
    const b = ROOMS.blue;

    /* ── полы ── */
    this.addFloor(a.maxX - a.minX, a.maxZ - a.minZ, (a.minZ + a.maxZ) / 2, m.floorAtrium, 'floor-atrium');
    this.addFloor(d.maxX - d.minX, d.maxZ - d.minZ, (d.minZ + d.maxZ) / 2, m.floorDark, 'floor-dark');
    this.addFloor(b.maxX - b.minX, b.maxZ - b.minZ, (b.minZ + b.maxZ) / 2, m.floorBlue, 'floor-blue');

    /* ── Атриум ── */
    this.addBox(0.3, a.height, 13.45, -7.65, a.height / 2, 8.075, m.wallAtrium, {
      occluder: true,
      name: 'atrium-west-wall',
    });
    this.addBox(0.3, a.height, 13.45, 7.65, a.height / 2, 8.075, m.wallAtrium, {
      occluder: true,
      name: 'atrium-east-wall',
    });
    this.addBox(15.6, a.height, 0.3, 0, a.height / 2, 14.65, m.wallAtrium, {
      occluder: true,
      name: 'atrium-south-wall',
    });
    // Северная стена атриума (лицевая сторона — в атриум), с проёмом.
    this.addBox(4.9, a.height, 0.15, -5.05, a.height / 2, 1.575, m.wallAtrium, {
      occluder: true,
      name: 'atrium-north-left',
    });
    this.addBox(4.9, a.height, 0.15, 5.05, a.height / 2, 1.575, m.wallAtrium, {
      occluder: true,
      name: 'atrium-north-right',
    });
    this.addBox(
      PORTAL_A_D.x2 - PORTAL_A_D.x1,
      a.height - PORTAL_A_D.height,
      0.15,
      0,
      (a.height + PORTAL_A_D.height) / 2,
      1.575,
      m.wallAtrium,
      { occluder: true, name: 'atrium-north-header' },
    );

    // Потолок атриума — рама вокруг зенитного фонаря.
    const ceilY = a.height + 0.11;
    this.addBox(2.4, 0.22, 13.45, -6.6, ceilY, 8.075, m.ceilingAtrium, { cast: true, receive: false });
    this.addBox(2.4, 0.22, 13.45, 6.6, ceilY, 8.075, m.ceilingAtrium, { cast: true, receive: false });
    this.addBox(10.8, 0.22, 1.65, 0, ceilY, 2.175, m.ceilingAtrium, { cast: true, receive: false });
    this.addBox(10.8, 0.22, 1.8, 0, ceilY, 13.9, m.ceilingAtrium, { cast: true, receive: false });

    // Световой колодец.
    const wellH = 0.86;
    const wellY = a.height + wellH / 2;
    this.addBox(11.04, wellH, 0.12, 0, wellY, SKYLIGHT.minZ - 0.06, m.skyWell, { receive: true });
    this.addBox(11.04, wellH, 0.12, 0, wellY, SKYLIGHT.maxZ + 0.06, m.skyWell, { receive: true });
    this.addBox(0.12, wellH, SKYLIGHT.maxZ - SKYLIGHT.minZ + 0.12, SKYLIGHT.minX - 0.06, wellY, 8, m.skyWell, {
      receive: true,
    });
    this.addBox(0.12, wellH, SKYLIGHT.maxZ - SKYLIGHT.minZ + 0.12, SKYLIGHT.maxX + 0.06, wellY, 8, m.skyWell, {
      receive: true,
    });

    this.addMesh(new THREE.PlaneGeometry(11.7, 10.9), new THREE.MeshBasicMaterial({
      map: this.skyBase!,
      toneMapped: false,
      fog: false,
      side: THREE.DoubleSide,
    }), {
      position: [0, a.height + wellH + 0.04, 8],
      rotation: [Math.PI / 2, 0, 0],
      receive: false,
      name: 'sky',
    });

    // Центральная стена с портретом.
    this.addBox(4.6, CENTRAL_BLOCK.height, 0.45, 0, CENTRAL_BLOCK.height / 2, 6.025, m.portraitBlock, {
      occluder: true,
      cast: true,
      name: 'portrait-wall',
    });

    /* ── Тёмный зал ── */
    // Южная стена со стороны тёмного зала.
    this.addBox(8.4, d.height, 0.15, -6.8, d.height / 2, 1.425, m.wallDark, {
      occluder: true,
      name: 'dark-south-left',
    });
    this.addBox(8.4, d.height, 0.15, 6.8, d.height / 2, 1.425, m.wallDark, {
      occluder: true,
      name: 'dark-south-right',
    });
    this.addBox(
      PORTAL_A_D.x2 - PORTAL_A_D.x1,
      d.height - PORTAL_A_D.height,
      0.15,
      0,
      (d.height + PORTAL_A_D.height) / 2,
      1.425,
      m.wallDark,
      { occluder: true, name: 'dark-south-header' },
    );
    // Северная стена со стороны тёмного зала (проём в синий зал).
    this.addBox(9.1, d.height, 0.15, -6.45, d.height / 2, -11.925, m.wallDark, {
      occluder: true,
      name: 'dark-north-left',
    });
    this.addBox(9.1, d.height, 0.15, 6.45, d.height / 2, -11.925, m.wallDark, {
      occluder: true,
      name: 'dark-north-right',
    });
    this.addBox(
      PORTAL_D_B.x2 - PORTAL_D_B.x1,
      d.height - PORTAL_D_B.height,
      0.15,
      0,
      (d.height + PORTAL_D_B.height) / 2,
      -11.925,
      m.wallDark,
      { occluder: true, name: 'dark-north-header' },
    );
    // Боковые стены.
    this.addBox(0.3, d.height, 13.8, -11.15, d.height / 2, -5.25, m.wallDark, {
      occluder: true,
      name: 'dark-west-wall',
    });
    this.addBox(0.3, d.height, 13.8, 11.15, d.height / 2, -5.25, m.wallDark, {
      occluder: true,
      name: 'dark-east-wall',
    });
    // Потолок.
    this.addBox(22.6, 0.18, 13.8, 0, d.height + 0.09, -5.25, m.ceilingDark, {
      cast: true,
      receive: false,
      name: 'dark-ceiling',
    });
    // Перегородки.
    this.addBox(
      P1.maxX - P1.minX,
      P1.height,
      P1.maxZ - P1.minZ,
      (P1.minX + P1.maxX) / 2,
      P1.height / 2,
      (P1.minZ + P1.maxZ) / 2,
      m.partition,
      { occluder: true, receive: true, name: 'partition-1' },
    );
    this.addBox(
      P2.maxX - P2.minX,
      P2.height,
      P2.maxZ - P2.minZ,
      (P2.minX + P2.maxX) / 2,
      P2.height / 2,
      (P2.minZ + P2.maxZ) / 2,
      m.partition,
      { occluder: true, receive: true, name: 'partition-2' },
    );

    /* ── Синий зал ── */
    // Южная стена со стороны синего зала.
    this.addBox(5.6, b.height, 0.15, -4.7, b.height / 2, -12.075, m.wallBlue, {
      occluder: true,
      name: 'blue-south-left',
    });
    this.addBox(5.6, b.height, 0.15, 4.7, b.height / 2, -12.075, m.wallBlue, {
      occluder: true,
      name: 'blue-south-right',
    });
    this.addBox(
      PORTAL_D_B.x2 - PORTAL_D_B.x1,
      b.height - PORTAL_D_B.height,
      0.15,
      0,
      (b.height + PORTAL_D_B.height) / 2,
      -12.075,
      m.wallBlue,
      { occluder: true, name: 'blue-south-header' },
    );
    // Боковые и торцевая стены.
    this.addBox(0.3, b.height, 22.3, -7.65, b.height / 2, -23.15, m.wallBlue, {
      occluder: true,
      name: 'blue-west-wall',
    });
    this.addBox(0.3, b.height, 22.3, 7.65, b.height / 2, -23.15, m.wallBlue, {
      occluder: true,
      name: 'blue-east-wall',
    });
    this.addBox(15.6, b.height, 0.3, 0, b.height / 2, -34.15, m.wallBlue, {
      occluder: true,
      name: 'blue-end-wall',
    });
    this.addBox(15.6, 0.18, 22.3, 0, b.height + 0.09, -23.15, m.ceilingBlue, {
      cast: true,
      receive: false,
      name: 'blue-ceiling',
    });

    this.addBaseboards();
    this.addBeams();
    this.addPortalDetails();
  }

  private addBaseboards(): void {
    const m = this.mats!;
    const h = 0.12;
    const t = 0.035;
    const y = h / 2;
    // Атриум
    this.addBox(t, h, 12.85, -7.5 + t / 2, y, 8.075, m.baseboard, { receive: true });
    this.addBox(t, h, 12.85, 7.5 - t / 2, y, 8.075, m.baseboard, { receive: true });
    this.addBox(4.9, h, t, -5.05, y, A_NORTH_WALL_Z + t / 2, m.baseboard, { receive: true });
    this.addBox(4.9, h, t, 5.05, y, A_NORTH_WALL_Z + t / 2, m.baseboard, { receive: true });
    this.addBox(6.2, h, t, -4.2, y, 14.5 - t / 2, m.baseboard, { receive: true });
    this.addBox(6.2, h, t, 4.2, y, 14.5 - t / 2, m.baseboard, { receive: true });
    // Тёмный зал
    for (const side of [-1, 1]) {
      this.addBox(t, h, 13.2, side * (11 - t / 2), y, -5.25, m.baseboard, { receive: true });
      this.addBox(8.4, h, t, side * 6.8, y, D_SOUTH_WALL_Z - t / 2, m.baseboard, { receive: true });
      this.addBox(9.1, h, t, side * 6.45, y, D_NORTH_WALL_Z + t / 2, m.baseboard, { receive: true });
    }
    this.addBox(P1.maxX - P1.minX + 0.03, h, P1.maxZ - P1.minZ, (P1.minX + P1.maxX) / 2, y, (P1.minZ + P1.maxZ) / 2, m.baseboard, {
      receive: true,
    });
    this.addBox(P2.maxX - P2.minX, h, P2.maxZ - P2.minZ + 0.03, (P2.minX + P2.maxX) / 2, y, (P2.minZ + P2.maxZ) / 2, m.baseboard, {
      receive: true,
    });
    // Синий зал
    for (const side of [-1, 1]) {
      this.addBox(t, h, 22.0, side * (7.5 - t / 2), y, -23.05, m.baseboard, { receive: true });
      this.addBox(5.6, h, t, side * 4.7, y, B_SOUTH_WALL_Z - t / 2, m.baseboard, { receive: true });
    }
    this.addBox(15, h, t, 0, y, B_END_WALL_Z + t / 2, m.baseboard, { receive: true });
  }

  private addBeams(): void {
    const m = this.mats!;
    // Тёмный зал: открытые балки и коммуникации под потолком.
    for (const z of [0.65, -2.75, -6.15, -9.55]) {
      this.addBox(22.2, 0.22, 0.16, 0, 4.33, z, m.metalDark, { receive: false });
    }
    for (const x of [-8.3, -4.15, 0, 4.15, 8.3]) {
      this.addBox(0.14, 0.16, 13.5, x, 4.38, -5.25, m.metalDark, { receive: false });
    }
    // Синий зал: более разреженный тёмный потолок.
    for (const z of [-15.5, -19.5, -23.5, -27.5, -31.5]) {
      this.addBox(15.4, 0.16, 0.14, 0, 4.21, z, m.metalDark, { receive: false });
    }
    for (const x of [-3.8, 0, 3.8]) {
      this.addBox(0.12, 0.14, 22.1, x, 4.25, -23.15, m.metalDark, { receive: false });
    }
  }

  private addPortalDetails(): void {
    const m = this.mats!;

    // Оформление проёма атриум → тёмный зал.
    this.addPortalFrame(PORTAL_A_D.x1, PORTAL_A_D.x2, PORTAL_A_D.height, A_NORTH_WALL_Z, 1);
    this.addPortalFrame(PORTAL_A_D.x1, PORTAL_A_D.x2, PORTAL_A_D.height, D_SOUTH_WALL_Z, -1);
    // Проём тёмный → синий зал.
    this.addPortalFrame(PORTAL_D_B.x1, PORTAL_D_B.x2, PORTAL_D_B.height, D_NORTH_WALL_Z, 1);
    this.addPortalFrame(PORTAL_D_B.x1, PORTAL_D_B.x2, PORTAL_D_B.height, B_SOUTH_WALL_Z, -1);

    // Таблички над проёмами.
    const toDark = this.track(
      TX.createPortalSignTexture({
        title: 'Живопись',
        subtitle: 'Тёмный зал',
        color: '#e8e1d3',
        anisotropy: this.anisotropy,
      }),
    );
    this.addSignPlane(toDark, 2.6, 0.5, 0, 4.32, A_NORTH_WALL_Z + 0.012, 0);
    const toBlue = this.track(
      TX.createPortalSignTexture({
        title: 'Цвет и форма',
        subtitle: 'Синий зал',
        color: '#e8e1d3',
        anisotropy: this.anisotropy,
      }),
    );
    this.addSignPlane(toBlue, 2.7, 0.52, 0, 3.95, D_NORTH_WALL_Z + 0.012, 0);

    // Тонкая латунная линия на пороге.
    this.addBox(5.2, 0.012, 0.04, 0, 0.006, 1.5, m.metalBronze, { receive: false });
    this.addBox(3.8, 0.012, 0.04, 0, 0.006, -12, m.metalBronze, { receive: false });
  }

  private addPortalFrame(x1: number, x2: number, height: number, z: number, direction: 1 | -1): void {
    const m = this.mats!;
    const thickness = 0.07;
    const depth = 0.09;
    const zz = z + direction * (depth / 2 - 0.01);
    this.addBox(0.075, height, depth, x1 + thickness / 2, height / 2, zz, m.metalDark, { receive: true });
    this.addBox(0.075, height, depth, x2 - thickness / 2, height / 2, zz, m.metalDark, { receive: true });
    this.addBox(x2 - x1, 0.075, depth, (x1 + x2) / 2, height - thickness / 2, zz, m.metalDark, { receive: true });
  }

  private addSignPlane(
    texture: THREE.Texture,
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
  ): THREE.Mesh {
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      opacity: 0.96,
    });
    return this.addMesh(new THREE.PlaneGeometry(w, h), material, {
      position: [x, y, z],
      rotation: [0, yaw, 0],
      receive: false,
    });
  }

  private buildAtriumDoor(): void {
    const m = this.mats!;
    const doorH = 3.0;
    const doorW = 2.2;
    const z = 14.49;

    // Стекло двери.
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(doorW - 0.08, doorH - 0.04), m.doorGlass);
    glass.position.set(0, doorH / 2, z - 0.02);
    glass.rotation.y = Math.PI;
    this.scene.add(glass);

    // Переплёт.
    this.addBox(0.075, doorH + 0.06, 0.11, -doorW / 2, doorH / 2 + 0.03, z, m.metalDark, { receive: true });
    this.addBox(0.075, doorH + 0.06, 0.11, doorW / 2, doorH / 2 + 0.03, z, m.metalDark, { receive: true });
    this.addBox(doorW + 0.08, 0.075, 0.11, 0, doorH + 0.04, z, m.metalDark, { receive: true });
    this.addBox(0.04, doorH, 0.07, 0, doorH / 2, z - 0.01, m.metalDark, { receive: true });
    this.addBox(doorW, 0.08, 0.09, 0, 0.04, z, m.metalDark, { receive: true });

    // Ручки.
    for (const sx of [-0.16, 0.16]) {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.6, 10), m.brass);
      handle.position.set(sx, 1.22, z - 0.09);
      handle.castShadow = true;
      this.scene.add(handle);
    }

    // Надпись на стене над входом.
    const signTex = this.track(TX.createAtriumSignTexture(this.anisotropy));
    this.addSignPlane(signTex, 5.3, 1.325, 0, 4.3, 14.47, Math.PI);
  }

  private buildBenches(): void {
    const m = this.mats!;
    BENCHES.forEach((bench, index) => {
      const cx = (bench.minX + bench.maxX) / 2;
      const cz = (bench.minZ + bench.maxZ) / 2;
      const width = bench.maxX - bench.minX;
      const depth = bench.maxZ - bench.minZ;
      const top = this.addBox(width, 0.11, depth, cx, 0.46, cz, m.benchWood, {
        cast: true,
        receive: true,
        name: `bench-top-${index}`,
      });
      top.material = m.benchWood;
      for (const offset of [-width * 0.32, width * 0.32]) {
        this.addBox(0.09, 0.41, depth * 0.78, cx + offset, 0.205, cz, m.benchLeg, {
          cast: true,
          receive: true,
        });
      }
    });
  }

  /* ─────────────────────────── картины ─────────────────────────── */

  private buildArtworks(): void {
    const glow = this.glowTexture!;
    const realSpots: FixtureSpec[] = [];
    const trackRails: { axis: 'x' | 'z'; coord: number; from: number; to: number; hall: HallId }[] = [];

    // Служебные линии треков (светильники встанут именно на них).
    for (const side of [-1, 1]) {
      trackRails.push({ axis: 'z', coord: side * 9.35, from: -11.2, to: 0.9, hall: 'dark' });
    }
    trackRails.push({ axis: 'x', coord: -10.2, from: -10.4, to: 10.4, hall: 'dark' });
    trackRails.push({ axis: 'x', coord: -0.3, from: -10.4, to: 10.4, hall: 'dark' });
    trackRails.push({ axis: 'z', coord: -2.1, from: -8.9, to: -2.1, hall: 'dark' });
    trackRails.push({ axis: 'z', coord: -5.9, from: -8.9, to: -2.1, hall: 'dark' });
    trackRails.push({ axis: 'x', coord: -3.65, from: 2.1, to: 7.9, hall: 'dark' });
    trackRails.push({ axis: 'x', coord: -7.45, from: 2.1, to: 7.9, hall: 'dark' });
    for (const side of [-1, 1]) {
      trackRails.push({ axis: 'z', coord: side * 5.85, from: -32.1, to: -13.6, hall: 'blue' });
    }
    trackRails.push({ axis: 'x', coord: -32.35, from: -2.2, to: 2.2, hall: 'blue' });

    for (const placement of ART_PLACEMENTS) {
      const art = this.artworkById.get(placement.id);
      if (!art) continue;
      this.buildArtwork(placement, art, glow);

      if (!placement.label) continue; // «Овалы» получают свет и свечение отдельной группой
      if (placement.hall === 'atrium') continue; // в атриуме дневной свет, трековые светильники не нужны

      const target = new THREE.Vector3(placement.x, placement.y, placement.z);
      const nx = Math.sin(placement.yaw);
      const nz = Math.cos(placement.yaw);
      const offset = 1.65;
      const fixtureX = placement.x + nx * offset;
      const fixtureZ = placement.z + nz * offset;
      const isReal = REAL_SPOTS.has(placement.id);
      realSpots.push({ x: fixtureX, z: fixtureZ, target, real: isReal, key: placement.id });
    }

    // Светильники над группой «Овалы» (три плафона, один реальный источник).
    for (const x of [-0.78, 0, 0.78]) {
      realSpots.push({
        x,
        z: -34 + 1.65,
        target: new THREE.Vector3(x, 2.14, -34),
        real: x === 0,
        key: x === 0 ? 'grid' : `grid-visual-${x}`,
      });
    }
    // Тёплое пятно на полу перед «Овалами».
    this.addFloorGlow(0, -33.1, 3.4, 2.0, this.glowTexture!, '#ffcf96', 0.11, 0);

    for (const rail of trackRails) {
      this.addTrackRail(rail.axis, rail.coord, rail.from, rail.to, rail.hall);
    }

    for (const spot of realSpots) {
      const hall: HallId = spot.key.startsWith('grid') ? 'blue' : placementHall(spot.key);
      const railY = hall === 'dark' ? 4.24 : 4.04;
      this.addFixture(spot.x, spot.z, spot.target, railY, spot.real, hall, spot.key);
    }
  }

  /** Standalone museum object: walk around it or open its detail viewer. */
  private buildBeadsCase(): void {
    const art = this.artworkById.get(BEADS_ID);
    if (!art) return;
    const { x, z, width, depth } = BEADS_CASE;
    const group = new THREE.Group();
    group.name = 'exhibit-beads-case';
    group.position.set(x, 0, z);

    const graphite = new THREE.MeshStandardMaterial({ color: '#383b3c', roughness: .82 });
    const rim = new THREE.MeshStandardMaterial({ color: '#575b5c', roughness: .48, metalness: .28 });
    const textile = new THREE.MeshStandardMaterial({ color: '#a5a09a', roughness: 1 });
    const box = (w: number, h: number, d: number, y: number, material: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.y = y;
      mesh.castShadow = true; mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    const pedestal = box(width - .07, 1.01, depth - .07, .505, graphite);
    pedestal.userData.artworkId = BEADS_ID;
    this.interactables.push(pedestal);
    box(width, .045, depth, .025, rim);
    box(width, .06, depth, 1.035, rim);

    // Slightly inclined neutral support is visible from standing eye level.
    const display = new THREE.Group();
    display.position.set(0, 1.23, .015);
    display.rotation.x = .33;
    const pad = new THREE.Mesh(new THREE.BoxGeometry(.92, .045, 1.03), textile);
    pad.position.y = -.023;
    pad.castShadow = true; pad.receiveShadow = true;
    display.add(pad, createBeadsModel());
    group.add(display);

    const glassHeight = .66;
    const glassShape = new THREE.BoxGeometry(width - .018, glassHeight, depth - .018);
    const glass = new THREE.Mesh(glassShape, new THREE.MeshPhysicalMaterial({
      color: '#c4e1e4', transparent: true, opacity: .065, roughness: .18,
      metalness: .03, depthWrite: false, side: THREE.DoubleSide,
    }));
    glass.position.y = 1.065 + glassHeight / 2;
    glass.userData.artworkId = BEADS_ID;
    group.add(glass);
    this.interactables.push(glass);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(glassShape),
      new THREE.LineBasicMaterial({ color: '#b3c9ce', transparent: true, opacity: .43, depthWrite: false }));
    edges.position.copy(glass.position);
    group.add(edges);

    const labelMap = this.track(TX.createLabelTexture({
      title: art.title, year: null, index: (this.artworkOrder.get(art.id) ?? 0) + 1,
    }, this.anisotropy));
    const label = new THREE.Mesh(new THREE.PlaneGeometry(.38, .237),
      new THREE.MeshBasicMaterial({ map: labelMap, toneMapped: false }));
    label.position.set(0, .86, (depth - .07) / 2 + .002);
    group.add(label);

    const light = new THREE.SpotLight(0xffeed9, 15, 5, Math.PI / 5, .76, 2);
    light.position.set(-.3, 3.2, .75);
    light.target.position.set(0, 1.23, 0);
    // Keep an extra shadow map off on mobile; the original gallery's lighting stays intact.
    group.add(light, light.target);
    this.scene.add(group);
  }

  private buildArtwork(placement: ArtPlacement, art: Artwork, glowTexture: THREE.CanvasTexture): void {
    const m = this.mats!;
    const frameWidth = placement.frame === 'none' ? 0 : placement.frame === 'black' ? 0.032 : 0.042;
    const group = new THREE.Group();
    group.position.set(placement.x, placement.y, placement.z);
    group.rotation.y = placement.yaw;
    group.name = `artwork-${art.id}`;

    // Подложка.
    const backingW = placement.width + frameWidth * 2;
    const backingH = placement.height + frameWidth * 2;
    const backing = new THREE.Mesh(new THREE.BoxGeometry(backingW, backingH, 0.03), m.backing);
    backing.position.z = 0.015;
    backing.castShadow = false;
    backing.receiveShadow = false;
    group.add(backing);

    // Фанера/рама.
    if (placement.frame !== 'none') {
      const frameMat = placement.frame === 'black' ? m.frameBlack : m.frameBronze;
      const depth = 0.07;
      const z = 0.035;
      const top = new THREE.Mesh(
        new THREE.BoxGeometry(placement.width + frameWidth * 2, frameWidth, depth),
        frameMat,
      );
      top.position.set(0, placement.height / 2 + frameWidth / 2, z);
      const bottom = top.clone();
      bottom.position.y = -placement.height / 2 - frameWidth / 2;
      const left = new THREE.Mesh(new THREE.BoxGeometry(frameWidth, placement.height, depth), frameMat);
      left.position.set(-placement.width / 2 - frameWidth / 2, 0, z);
      const right = left.clone();
      right.position.x = placement.width / 2 + frameWidth / 2;
      for (const bar of [top, bottom, left, right]) {
        bar.castShadow = false;
        bar.receiveShadow = true;
        group.add(bar);
      }
    }

    // Само изображение. Материал без тональной компрессии, чтобы цвета работ оставались живыми.
    const texture = this.artTextures.get(art.id) ?? TX.createPlaceholderTexture(art.title, this.anisotropy);
    if (!this.artTextures.has(art.id)) this.track(texture);
    const artMaterial = new THREE.MeshBasicMaterial({
      map: texture,
      toneMapped: false,
      fog: true,
    });
    const artMesh = new THREE.Mesh(new THREE.PlaneGeometry(placement.width, placement.height), artMaterial);
    artMesh.position.z = placement.frame === 'none' ? 0.033 : 0.036;
    artMesh.name = `art-plane-${art.id}`;
    artMesh.userData.artworkId = art.id;
    group.add(artMesh);
    this.interactables.push(artMesh);

    // Мягкий тёплый ореол на стене вокруг работы (имитация светового пятна).
    if (placement.label) {
      const haloOpacity = placement.hall === 'dark' ? 0.18 : placement.hall === 'blue' ? 0.12 : 0.035;
      const haloMaterial = new THREE.MeshBasicMaterial({
        map: glowTexture,
        color: new THREE.Color('#ffc78f'),
        transparent: true,
        opacity: haloOpacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      });
      const halo = new THREE.Mesh(
        new THREE.PlaneGeometry(placement.width + 1.55, placement.height + 1.55),
        haloMaterial,
      );
      halo.position.z = 0.005;
      halo.renderOrder = 1;
      group.add(halo);
    }

    // Музейная табличка.
    if (placement.label) {
      const labelTexture = this.track(
        TX.createLabelTexture(
          {
            title: art.title,
            year: art.year,
            index: (this.artworkOrder.get(art.id) ?? 0) + 1,
          },
          this.anisotropy,
        ),
      );
      const labelW = 0.255;
      const labelH = 0.159;
      const labelMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(labelW, labelH),
        new THREE.MeshBasicMaterial({ map: labelTexture, toneMapped: false }),
      );
      labelMesh.position.set(
        placement.width / 2 + frameWidth + 0.15 + labelW / 2,
        -placement.height / 2 + 0.1,
        0.013,
      );
      labelMesh.name = `label-${art.id}`;
      group.add(labelMesh);
    }

    this.scene.add(group);

    // Тёплый световой ореол на полу + цветной отсвет работы.
    if (placement.label) {
      const nx = Math.sin(placement.yaw);
      const nz = Math.cos(placement.yaw);
      const hall = placement.hall;
      const warmOpacity = hall === 'dark' ? 0.13 : hall === 'blue' ? 0.12 : 0.035;
      const accentOpacity = hall === 'dark' ? 0.05 : hall === 'blue' ? 0.07 : 0.02;
      const gx = placement.x + nx * 0.78;
      const gz = placement.z + nz * 0.78;
      const crossScale = Math.max(1.6, placement.width * 1.85);
      const alongScale = hall === 'atrium' ? 1.6 : 2.25;
      if (Math.abs(nz) > 0.5) {
        this.addFloorGlow(gx, gz, crossScale, alongScale, glowTexture, '#ffc78c', warmOpacity, 0);
        this.addFloorGlow(placement.x + nx * 0.36, placement.z + nz * 0.36, placement.width * 1.15, 1.35, glowTexture, art.accent, accentOpacity, 1);
      } else {
        this.addFloorGlow(gx, gz, alongScale, crossScale, glowTexture, '#ffc78c', warmOpacity, 0);
        this.addFloorGlow(placement.x + nx * 0.36, placement.z + nz * 0.36, 1.35, placement.width * 1.15, glowTexture, art.accent, accentOpacity, 1);
      }
    } else {
      // Небольшая подсветка по краям группы «Овалы».
      this.addFloorGlow(placement.x, placement.z + Math.cos(placement.yaw) * 0.55, placement.width * 1.1, 1.0, glowTexture, '#ffc78c', 0.055, 0);
    }
  }

  private addFloorGlow(
    x: number,
    z: number,
    sizeX: number,
    sizeZ: number,
    glowTexture: THREE.Texture,
    color: string,
    opacity: number,
    order: number,
  ): void {
    if (opacity <= 0) return;
    const material = new THREE.MeshBasicMaterial({
      map: glowTexture,
      transparent: true,
      opacity,
      color: new THREE.Color(color),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(sizeX, sizeZ), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.012 + order * 0.0015, z);
    mesh.renderOrder = 2 + order;
    mesh.name = 'floor-glow';
    this.scene.add(mesh);
  }

  private addTrackRail(axis: 'x' | 'z', coord: number, from: number, to: number, hall: HallId): void {
    const m = this.mats!;
    const length = Math.abs(to - from);
    const center = (from + to) / 2;
    const railY = hall === 'dark' ? 4.24 : 4.04;
    if (axis === 'x') {
      this.addBox(length, 0.065, 0.055, center, railY, coord, m.metalDark, { receive: false });
    } else {
      this.addBox(0.055, 0.065, length, coord, railY, center, m.metalDark, { receive: false });
    }
  }

  private addFixture(
    x: number,
    z: number,
    target: THREE.Vector3,
    railY: number,
    real: boolean,
    hall: HallId,
    key: string,
  ): void {
    const m = this.mats!;
    const base = new THREE.Vector3(x, railY - 0.1, z);
    const direction = target.clone().sub(base);
    const length = direction.length();
    if (length < 0.01) return;
    direction.normalize();

    // Стойка от трека.
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.1, 8), m.metalDark);
    stem.position.set(x, railY - 0.055, z);
    this.scene.add(stem);

    // Корпус плафона.
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.038, 0.23, 14), m.metalDark);
    body.position.copy(base).addScaledVector(direction, 0.115);
    body.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
    this.scene.add(body);

    // Светящаяся линза.
    const lensMaterial = new THREE.MeshBasicMaterial({ color: 0xffdfb0, toneMapped: false });
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.031, 14, 10), lensMaterial);
    lens.position.copy(base).addScaledVector(direction, 0.238);
    this.scene.add(lens);

    if (real) {
      const color = hall === 'dark' ? 0xffc78d : 0xffddc0;
      const light = new THREE.SpotLight(color, hall === 'dark' ? 96 : 84, 15, 0.46, 0.82, 1.7);
      light.position.copy(lens.position);
      light.target.position.copy(target);
      this.scene.add(light);
      this.scene.add(light.target);
      light.name = `spot-${key}`;
    }
  }

  /* ─────────────────────────── потолок и светильники ─────────────────────────── */

  private buildCeilingsAndTracks(): void {
    // Треки и светильники строятся в buildArtworks; здесь только дополнительные детали потолка.
  }

  private buildSigns(): void {
    const ovalSign = this.track(TX.createOvalSeriesSignTexture(this.anisotropy));
    this.addSignPlane(ovalSign, 2.6, 0.65, 0, 4.04, -33.99, 0);
  }

  /* ─────────────────────────── камера и ввод ─────────────────────────── */

  private applyInitialCamera(): void {
    this.player.x = START.x;
    this.player.z = START.z;
    this.player.yaw = START.yaw;
    this.pitch = 0.02;
    this.introTime = 0;
    this.updateCameraForCurrentView(0);
  }

  private bindEvents(): void {
    const canvas = this.renderer.domElement;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('pointerlockerror', this.onPointerLockError);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('resize', this.onWindowResize);
    canvas.addEventListener('pointerdown', this.onCanvasPointerDown);
    canvas.addEventListener('pointermove', this.onCanvasPointerMove);
    canvas.addEventListener('pointerup', this.onCanvasPointerUp);
    canvas.addEventListener('pointercancel', this.onCanvasPointerUp);
    canvas.addEventListener('lostpointercapture', this.onCanvasPointerUp);
    canvas.addEventListener('contextmenu', this.onContextMenu);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
    }

    if (this.isTouch) {
      this.createJoystick();
    }
  }

  private createJoystick(): void {
    const base = document.createElement('div');
    base.setAttribute('aria-hidden', 'true');
    base.style.cssText = [
      'position:absolute',
      'width:108px',
      'height:108px',
      'border-radius:50%',
      'border:1px solid rgba(243,239,230,0.34)',
      'background:rgba(8,9,11,0.24)',
      'box-shadow:inset 0 0 30px rgba(0,0,0,0.25), 0 0 0 1px rgba(0,0,0,0.2)',
      'backdrop-filter:blur(4px)',
      '-webkit-backdrop-filter:blur(4px)',
      'pointer-events:none',
      'display:none',
      'z-index:3',
      'transform:translate(-50%,-50%)',
    ].join(';');
    const knob = document.createElement('div');
    knob.style.cssText = [
      'position:absolute',
      'left:50%',
      'top:50%',
      'width:42px',
      'height:42px',
      'border-radius:50%',
      'background:rgba(243,239,230,0.42)',
      'box-shadow:0 2px 12px rgba(0,0,0,0.35)',
      'transform:translate(-50%,-50%)',
      'transition:background 150ms ease',
    ].join(';');
    base.appendChild(knob);
    this.container.appendChild(base);
    this.joystickBase = base;
    this.joystickKnob = knob;
  }

  private showJoystick(originX: number, originY: number, dx = 0, dy = 0): void {
    const base = this.joystickBase;
    const knob = this.joystickKnob;
    if (!base || !knob) return;
    base.style.display = 'block';
    base.style.left = `${originX}px`;
    base.style.top = `${originY}px`;
    this.moveJoystickKnob(dx, dy);
  }

  private moveJoystickKnob(dx: number, dy: number): void {
    const knob = this.joystickKnob;
    if (!knob) return;
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  }

  private hideJoystick(): void {
    if (this.joystickBase) this.joystickBase.style.display = 'none';
    if (this.joystickKnob) this.joystickKnob.style.transform = 'translate(-50%, -50%)';
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (!this.inputEnabled || this.view !== 'exploring') return;
    const code = event.code;
    const movementKeys = new Set([
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'ShiftLeft',
      'ShiftRight',
    ]);
    if (movementKeys.has(code)) {
      if (code.startsWith('Arrow')) event.preventDefault();
      this.keys.add(code);
      return;
    }
    if ((code === 'KeyE' || code === 'Enter') && this.focusedId) {
      event.preventDefault();
      this.callbacks.onInteract(this.focusedId);
    }
  }

  private handleKeyUp(event: KeyboardEvent): void {
    this.keys.delete(event.code);
  }

  private handleMouseMove(event: MouseEvent): void {
    if (!this.pointerLocked || !this.inputEnabled || this.view !== 'exploring') return;
    this.player.yaw -= event.movementX * MOUSE_SENSITIVITY;
    this.pitch -= event.movementY * MOUSE_SENSITIVITY;
    this.pitch = clamp(this.pitch, -1.15, 1.15);
  }

  private handleCanvasPointerDown(event: PointerEvent): void {
    if (!this.inputEnabled || this.view !== 'exploring') return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    if (event.pointerType === 'touch') {
      event.preventDefault();
      const moveZone = event.clientX < window.innerWidth * 0.46 && this.touch.moveId === null;
      if (moveZone) {
        this.touch.moveId = event.pointerId;
        this.touch.originX = event.clientX;
        this.touch.originY = event.clientY;
        this.touch.moveX = 0;
        this.touch.moveY = 0;
        this.showJoystick(event.clientX, event.clientY, 0, 0);
      } else if (this.touch.lookId === null) {
        this.touch.lookId = event.pointerId;
        this.touch.lookX = event.clientX;
        this.touch.lookY = event.clientY;
      }
      try {
        this.renderer.domElement.setPointerCapture(event.pointerId);
      } catch {
        /* не критично */
      }
      return;
    }

    // Мышь без захвата указателя — режим «потянуть, чтобы осмотреться».
    if (this.pointerLocked) {
      if (event.button === 0 && this.focusedId) this.callbacks.onInteract(this.focusedId);
      return;
    }
    if (!this.drag.active) {
      this.drag.active = true;
      this.drag.pointerId = event.pointerId;
      this.drag.lastX = event.clientX;
      this.drag.lastY = event.clientY;
      this.drag.downX = event.clientX;
      this.drag.downY = event.clientY;
      this.drag.downTime = performance.now();
      this.drag.moved = 0;
      this.renderer.domElement.style.cursor = 'grabbing';
      try {
        this.renderer.domElement.setPointerCapture(event.pointerId);
      } catch {
        /* не критично */
      }
    }
  }

  private handleCanvasPointerMove(event: PointerEvent): void {
    if (!this.inputEnabled || this.view !== 'exploring') return;

    if (event.pointerType === 'touch') {
      if (event.pointerId === this.touch.moveId) {
        event.preventDefault();
        let dx = event.clientX - this.touch.originX;
        let dy = event.clientY - this.touch.originY;
        const max = 46;
        const dist = Math.hypot(dx, dy);
        if (dist > max) {
          dx = (dx / dist) * max;
          dy = (dy / dist) * max;
        }
        this.moveJoystickKnob(dx, dy);
        this.touch.moveX = dx / max;
        this.touch.moveY = dy / max;
        return;
      }
      if (event.pointerId === this.touch.lookId) {
        event.preventDefault();
        const dx = event.clientX - this.touch.lookX;
        const dy = event.clientY - this.touch.lookY;
        this.touch.lookX = event.clientX;
        this.touch.lookY = event.clientY;
        this.player.yaw -= dx * TOUCH_LOOK_SENSITIVITY;
        this.pitch -= dy * TOUCH_LOOK_SENSITIVITY;
        this.pitch = clamp(this.pitch, -1.1, 1.1);
      }
      return;
    }

    if (this.pointerLocked) return;
    if (this.drag.active && event.pointerId === this.drag.pointerId) {
      const dx = event.clientX - this.drag.lastX;
      const dy = event.clientY - this.drag.lastY;
      this.drag.lastX = event.clientX;
      this.drag.lastY = event.clientY;
      this.drag.moved += Math.abs(dx) + Math.abs(dy);
      this.player.yaw -= dx * 0.0032;
      this.pitch -= dy * 0.0032;
      this.pitch = clamp(this.pitch, -1.15, 1.15);
    }
  }

  private handleCanvasPointerUp(event: PointerEvent): void {
    if (event.pointerType === 'touch') {
      if (event.pointerId === this.touch.moveId) {
        this.touch.moveId = null;
        this.touch.moveX = 0;
        this.touch.moveY = 0;
        this.hideJoystick();
      }
      if (event.pointerId === this.touch.lookId) {
        this.touch.lookId = null;
      }
      return;
    }
    if (this.drag.active && (event.pointerId === this.drag.pointerId || event.type === 'lostpointercapture')) {
      const wasClick = this.drag.moved < 6 && performance.now() - this.drag.downTime < 420;
      this.drag.active = false;
      this.drag.pointerId = null;
      this.renderer.domElement.style.cursor = this.inputEnabled ? 'grab' : 'default';
      if (wasClick && this.inputEnabled && this.view === 'exploring' && this.focusedId) {
        this.callbacks.onInteract(this.focusedId);
      }
    }
  }

  private handlePointerLockChange(): void {
    const canvas = this.renderer.domElement;
    const locked = document.pointerLockElement === canvas;
    if (locked) {
      this.pointerLocked = true;
      this.hadPointerLock = true;
      this.callbacks.onPointerLockChange(true);
      return;
    }
    this.pointerLocked = false;
    this.keys.clear();
    this.renderer.domElement.style.cursor = this.inputEnabled ? 'grab' : 'default';
    if (this.hadPointerLock) {
      this.hadPointerLock = false;
      this.callbacks.onPointerLockChange(false);
    }
  }

  private handlePointerLockError(): void {
    // Захват не удался — остаёмся в режиме осмотра с зажатой кнопкой мыши.
    this.pointerLocked = false;
    if (this.inputEnabled) this.renderer.domElement.style.cursor = 'grab';
  }

  public requestPointerLock(): void {
    if (this.isTouch || this.view !== 'exploring' || !this.inputEnabled) return;
    const canvas = this.renderer.domElement;
    try {
      const result = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (result && typeof result.catch === 'function') {
        result.catch(() => {
          this.pointerLocked = false;
        });
      }
    } catch {
      /* остаёмся в режиме перетаскивания */
    }
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement === this.renderer.domElement) {
      try {
        document.exitPointerLock();
      } catch {
        /* игнорируем */
      }
    }
  }

  private releaseAllInput(): void {
    this.keys.clear();
    this.velocity.set(0, 0);
    this.drag.active = false;
    this.drag.pointerId = null;
    this.touch.moveId = null;
    this.touch.lookId = null;
    this.touch.moveX = 0;
    this.touch.moveY = 0;
    this.hideJoystick();
  }

  /* ─────────────────────────── публичное управление ─────────────────────────── */

  public setView(view: GalleryView): void {
    if (this.view === view) {
      this.inputEnabled = view === 'exploring';
      return;
    }
    this.view = view;
    this.inputEnabled = view === 'exploring';
    if (!this.inputEnabled) {
      this.releaseAllInput();
      this.setFocus(null);
      this.exitPointerLock();
    }
    if (view === 'intro') {
      this.introTime = 0;
    }
    if (view === 'exploring') {
      this.drag.active = false;
      this.renderer.domElement.style.cursor = this.isTouch ? 'default' : 'grab';
    } else {
      this.renderer.domElement.style.cursor = 'default';
    }
    this.updateCameraForCurrentView(0);
  }

  public resetView(): void {
    this.player.x = START.x;
    this.player.z = START.z;
    this.player.yaw = START.yaw;
    this.pitch = 0.02;
    this.velocity.set(0, 0);
    this.bobPhase = 0;
    this.stepPhase = 0;
    this.lastStepFloor = 0;
    this.updateHall(true);
    this.emitPlayer(true);
    this.setFocus(null);
    this.updateCameraForCurrentView(0);
  }

  public teleportToArtwork(id: string): void {
    const placement = PLACEMENTS_BY_ID.get(id);
    if (!placement) return;
    const view = getViewpoint(placement);
    const safe = this.findSafeSpot(view.x, view.z);
    this.player.x = safe.x;
    this.player.z = safe.z;
    this.player.yaw = view.yaw;
    this.pitch = view.pitch;
    this.velocity.set(0, 0);
    this.bobPhase = 0;
    this.stepPhase = 0;
    this.lastStepFloor = 0;
    this.updateHall(true);
    this.emitPlayer(true);
    this.setFocus(null);
    this.updateCameraForCurrentView(0);
  }

  private findSafeSpot(x: number, z: number): { x: number; z: number } {
    if (!isColliding(x, z)) return { x, z };
    for (const radius of [0.3, 0.6, 0.9, 1.2, 1.5, 1.8]) {
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * TAU;
        const cx = x + Math.cos(angle) * radius;
        const cz = z + Math.sin(angle) * radius;
        if (!isColliding(cx, cz)) return { x: cx, z: cz };
      }
    }
    return { x, z };
  }

  public resize(): void {
    if (this.disposed || !this.renderer) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.8 ? 76 : aspect < 1.15 ? 72 : 68;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.lowPower ? 1.5 : 2));
    this.renderer.setSize(width, height, false);
  }

  /* ─────────────────────────── игровой цикл ─────────────────────────── */

  private loop = (): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;

    if (this.view === 'exploring' && this.inputEnabled) {
      this.updateMovement(dt);
    } else {
      // Плавно гасим скорость, если ввод выключен.
      this.velocity.multiplyScalar(Math.exp(-dt * 12));
    }

    if (this.view === 'intro') {
      this.introTime += dt;
    }

    this.updateCameraForCurrentView(dt);
    this.updateFocus();
    this.updateHall(false);
    this.emitPlayer(false);

    this.renderer.render(this.scene, this.camera);
    this.frameCount++;
    if (this.frameCount === 6) {
      // Сцена и свет статичны — перестаём пересчитывать карту теней каждый кадр.
      this.renderer.shadowMap.autoUpdate = false;
    }
  };

  private updateMovement(dt: number): void {
    let strafe = 0;
    let forward = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) strafe += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) strafe -= 1;

    if (this.touch.moveId !== null) {
      const dz = clamp(-this.touch.moveY, -1, 1);
      const dx = clamp(this.touch.moveX, -1, 1);
      // Небольшая мёртвая зона в центре джойстика.
      if (Math.hypot(dx, dz) > 0.12) {
        forward += dz;
        strafe += dx;
      }
    }

    const inputLength = Math.hypot(strafe, forward);
    if (inputLength > 1) {
      strafe /= inputLength;
      forward /= inputLength;
    }

    const running = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const maxSpeed = this.touch.moveId !== null ? TOUCH_SPEED : running ? RUN_SPEED : WALK_SPEED;
    const sin = Math.sin(this.player.yaw);
    const cos = Math.cos(this.player.yaw);
    // Вперёд = (−sin, −cos), вправо = (cos, −sin)
    const targetX = (-sin * forward + cos * strafe) * maxSpeed;
    const targetZ = (-cos * forward - sin * strafe) * maxSpeed;

    const response = 1 - Math.exp(-dt * (inputLength > 0.01 ? 11 : 9));
    this.velocity.x += (targetX - this.velocity.x) * response;
    this.velocity.y += (targetZ - this.velocity.y) * response;

    if (Math.abs(this.velocity.x) < 0.002) this.velocity.x = 0;
    if (Math.abs(this.velocity.y) < 0.002) this.velocity.y = 0;

    const stepX = this.velocity.x * dt;
    const stepZ = this.velocity.y * dt;

    if (stepX !== 0) {
      const nextX = this.player.x + stepX;
      if (!isColliding(nextX, this.player.z, PLAYER_RADIUS)) {
        this.player.x = nextX;
      } else {
        this.velocity.x = 0;
      }
    }
    if (stepZ !== 0) {
      const nextZ = this.player.z + stepZ;
      if (!isColliding(this.player.x, nextZ, PLAYER_RADIUS)) {
        this.player.z = nextZ;
      } else {
        this.velocity.y = 0;
      }
    }

    const speed = Math.hypot(this.velocity.x, this.velocity.y);
    if (speed > 0.22) {
      // Шаги: примерно один шаг на 0.74 м.
      this.stepPhase += (speed * dt) / (running ? 0.86 : 0.74);
      const floor = Math.floor(this.stepPhase);
      if (floor > this.lastStepFloor) {
        this.lastStepFloor = floor;
        this.callbacks.onFootstep(this.hall === 'atrium' ? 'stone' : 'wood');
      }
      this.bobPhase += dt * (running ? 9.4 : 7.4);
    } else {
      this.bobPhase += dt * 1.1;
    }
  }

  private updateCameraForCurrentView(_dt: number): void {
    const camera = this.camera;
    if (!camera) return;
    if (this.view === 'intro' || this.view === 'loading') {
      const t = this.reduceMotion ? 0 : this.introTime;
      const baseYaw = START.yaw;
      camera.position.set(
        START.x + Math.sin(t * 0.13) * 0.16,
        EYE_HEIGHT + Math.sin(t * 0.09) * 0.015,
        START.z + Math.sin(t * 0.07) * 0.08,
      );
      camera.rotation.y = baseYaw + Math.sin(t * 0.11) * 0.02;
      camera.rotation.x = 0.035 + Math.sin(t * 0.08) * 0.006;
      camera.rotation.z = 0;
      return;
    }

    const speed = Math.hypot(this.velocity.x, this.velocity.y);
    const amplitude = this.inputEnabled && !this.reduceMotion ? clamp(speed / WALK_SPEED, 0, 1.4) : 0;
    const bobY = Math.sin(this.bobPhase * 2) * 0.011 * amplitude;
    const sway = Math.cos(this.bobPhase) * 0.008 * amplitude;
    camera.position.set(this.player.x, EYE_HEIGHT + bobY, this.player.z);
    camera.rotation.y = this.player.yaw;
    camera.rotation.x = this.pitch;
    camera.rotation.z = sway * 0.12;
  }

  private updateFocus(): void {
    if (this.view !== 'exploring' || !this.inputEnabled) {
      this.setFocus(null);
      return;
    }
    const now = performance.now();
    if (now < this.nextFocusAt) return;
    this.nextFocusAt = now + FOCUS_INTERVAL * 1000;

    this.raycaster.setFromCamera(this.centreNdc, this.camera);
    this.raycaster.far = FOCUS_DISTANCE + 0.5;
    const candidates = [...this.interactables, ...this.occluders];
    const hits = this.raycaster.intersectObjects(candidates, false);
    let id: string | null = null;
    if (hits.length > 0) {
      const first = hits[0];
      const artId = first.object.userData.artworkId as string | undefined;
      if (artId && first.distance <= FOCUS_DISTANCE) id = artId;
    }
    this.setFocus(id);
  }

  private setFocus(id: string | null): void {
    if (this.focusedId === id) return;
    this.focusedId = id;
    this.callbacks.onFocusChange(id);
  }

  private updateHall(force: boolean): void {
    const next = hallAt(this.player.x, this.player.z);
    if (next !== this.hall || force) {
      this.hall = next;
      this.callbacks.onHallChange(next);
    }
  }

  private emitPlayer(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastPlayerEmit < 100) return;
    this.lastPlayerEmit = now;
    this.callbacks.onPlayerChange({
      x: this.player.x,
      z: this.player.z,
      yaw: headingFromYaw(this.player.yaw),
    });
  }

  /* ─────────────────────────── освобождение ─────────────────────────── */

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.exitPointerLock();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('pointerlockerror', this.onPointerLockError);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('resize', this.onWindowResize);
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    const canvas = this.renderer?.domElement;
    if (canvas) {
      canvas.removeEventListener('pointerdown', this.onCanvasPointerDown);
      canvas.removeEventListener('pointermove', this.onCanvasPointerMove);
      canvas.removeEventListener('pointerup', this.onCanvasPointerUp);
      canvas.removeEventListener('pointercancel', this.onCanvasPointerUp);
      canvas.removeEventListener('lostpointercapture', this.onCanvasPointerUp);
      canvas.removeEventListener('contextmenu', this.onContextMenu);
    }
    this.joystickBase?.remove();
    this.joystickBase = null;
    this.joystickKnob = null;

    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = (mesh as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) material.forEach((mat) => mat.dispose());
      else material?.dispose();
    });
    this.textures.forEach((texture) => texture.dispose());
    this.textures.clear();
    this.artTextures.clear();
    this.envRT?.dispose();
    this.envRT = null;
    this.renderer?.dispose();
    if (canvas && canvas.parentElement === this.container) canvas.remove();
    this.interactables = [];
    this.occluders = [];
    this.callbacks.onFocusChange(null);
  }
}

function placementHall(id: string): HallId {
  if (id.startsWith('grid')) return 'blue';
  return PLACEMENTS_BY_ID.get(id)?.hall ?? 'dark';
}
