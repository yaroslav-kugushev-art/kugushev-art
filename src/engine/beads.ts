import * as THREE from 'three';

/** A lightweight, hand-modelled interpretation of the supplied video.
 * Dimensions and individual shell shapes are illustrative, not a scan. */
export const BEADS_ID = 'busy-rakoviny';
export const BEADS_CASE = { x: 2.65, z: -24.8, width: 1.14, depth: 1.18 };

const TAU = Math.PI * 2;
const shellColors = ['#937645', '#a38a59', '#756446', '#ab9067', '#806748', '#9d875a'];
function random(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/** A tapered, helically ribbed gastropod-inspired surface, with a large body
 * whorl, progressively smaller spire whorls and variegated shell coloration. */
function shellGeometry(seed: number): THREE.BufferGeometry {
  const rand = random(seed);
  const phase = rand() * TAU;
  const variation = rand() * 0.19;
  const base = new THREE.Color(shellColors[seed % shellColors.length]);
  const cream = new THREE.Color('#d1bd94');
  const dark = new THREE.Color('#554838');
  const pos: number[] = [], colors: number[] = [], indices: number[] = [];
  const rings = 56, sides = 36;
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    // t=0 is the round lower body; t=1 is the narrow spiral apex.
    const belly = Math.pow(Math.sin(Math.PI * Math.pow(t, .84)), .64);
    const taper = 1.28 - 0.81 * t;
    for (let i = 0; i <= sides; i++) {
      const a = i / sides * TAU;
      const spiral = (Math.pow(t, 1.45) * 3.65 - a / TAU) * TAU + phase;
      const ridge = Math.pow((1 + Math.cos(spiral)) / 2, 1.65);
      const groove = Math.pow((1 - Math.cos(spiral)) / 2, 11);
      const uneven = 1 + .055 * Math.sin(a * 3 + t * 7 + phase) + .035 * Math.cos(a * 5 - t * 12);
      const r = Math.max(.001, belly * taper * (.89 + .19 * ridge - .075 * groove) * uneven);
      const x = r * Math.cos(a) + .17 * (1 - t) * Math.sin(phase);
      const z = r * Math.sin(a) * (.93 + variation);
      pos.push(x, (t - .47) * 2.22, z);
      const patch = Math.sin(a * 5 + t * 15 + phase) + .55 * Math.cos(a * 8 - t * 19) + .28 * Math.sin(a * 14 + t * 49);
      const color = base.clone()
        .lerp(cream, THREE.MathUtils.clamp(.12 + .22 * patch + .22 * groove, 0, .66))
        .lerp(dark, THREE.MathUtils.clamp(.08 - .15 * patch + .15 * ridge, 0, .5));
      // Fine growth lines in the polished surface; no photographic texture invented.
      color.multiplyScalar(.94 + .06 * Math.sin(t * 240 + a * 2) + .05 * Math.cos(t * 63 - a * 3));
      colors.push(color.r, color.g, color.b);
      if (j < rings && i < sides) {
        const k = j * (sides + 1) + i;
        indices.push(k, k + sides + 1, k + 1, k + 1, k + sides + 1, k + sides + 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Smooth the seam at angle 0 / 2π.
  const normals = geo.getAttribute('normal');
  for (let j = 0; j <= rings; j++) {
    const l = j * (sides + 1), r = l + sides;
    const n = new THREE.Vector3().fromBufferAttribute(normals, l).add(new THREE.Vector3().fromBufferAttribute(normals, r)).normalize();
    normals.setXYZ(l, n.x, n.y, n.z); normals.setXYZ(r, n.x, n.y, n.z);
  }
  return geo;
}

function cord(points: THREE.Vector3[], material: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 92, .0028, 8, false), material);
}

export function createBeadsModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'beads-model';
  const rand = random(4429697);
  const shellMaterial = new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: .34, metalness: 0,
    clearcoat: .64, clearcoatRoughness: .25, envMapIntensity: .95,
  });
  const red = new THREE.MeshStandardMaterial({ color: '#b9251c', roughness: .73 });
  const count = 24;
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const a = .55 + i / (count - 1) * (TAU - 1.1);
    const front = (1 - Math.cos(a)) / 2;
    const x = Math.sin(a) * .30;
    const z = -Math.cos(a) * .304 + .027;
    const s = .030 + .0055 * front + (rand() - .5) * .004;
    const shell = new THREE.Mesh(shellGeometry(i + 11), shellMaterial);
    shell.scale.set(s * .92, s * 1.18, s);
    shell.position.set(x, .033 + rand() * .004, z);
    const direction = new THREE.Vector3(Math.sin(a), .15 + rand() * .15, -Math.cos(a)).normalize();
    shell.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
    shell.rotateY((rand() - .5) * 1.4);
    shell.castShadow = true; shell.receiveShadow = true;
    group.add(shell);
    points.push(new THREE.Vector3(x, .032, z));
  }
  group.add(cord(points, red));
  const first = points[0], last = points[points.length - 1];
  group.add(cord([first, new THREE.Vector3(.13,.009,-.31), new THREE.Vector3(.045,.009,-.39), new THREE.Vector3(-.2,.009,-.40), new THREE.Vector3(-.16,.009,-.33), new THREE.Vector3(.04,.009,-.43), new THREE.Vector3(.23,.009,-.44)], red));
  group.add(cord([last, new THREE.Vector3(-.09,.009,-.30), new THREE.Vector3(.04,.009,-.35), new THREE.Vector3(.18,.009,-.43), new THREE.Vector3(.13,.009,-.49), new THREE.Vector3(-.045,.009,-.46), new THREE.Vector3(-.21,.009,-.48)], red));
  return group;
}

export function disposeBeadsScene(root: THREE.Object3D) {
  const materials = new Set<THREE.Material>();
  root.traverse(obj => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
      obj.geometry.dispose();
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      list.forEach(m => materials.add(m));
    }
  });
  materials.forEach(m => m.dispose());
}
