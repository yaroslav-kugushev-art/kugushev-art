import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createBeadsModel, disposeBeadsScene } from '../engine/beads';
import type { Artwork } from '../types';

/** Separate, on-demand viewer uses the very same sculpture as the gallery. */
export function BeadsViewer({ artwork }: { artwork: Artwork }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const [mode, setMode] = useState<'model' | 'photo'>('model');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (mode !== 'model' || failed) return;
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#252725');
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = new RoomEnvironment();
    const envRT = pmrem.fromScene(env, .04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = .72;
    env.dispose(); pmrem.dispose();
    const model = createBeadsModel();
    scene.add(model, new THREE.HemisphereLight('#fff8e9', '#8e8477', 1.7));
    const light = new THREE.DirectionalLight('#fff0dd', 3.1);
    light.position.set(-1.3, 2.4, 1.7); scene.add(light);
    const fill = new THREE.DirectionalLight('#c9def4', 1.35);
    fill.position.set(1.7, 1.4, -.7); scene.add(fill);
    const camera = new THREE.PerspectiveCamera(42, 1, .02, 12);
    camera.position.set(.13, 1.29, 1.05);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, .02, -.04);
    controls.enablePan = false;
    controls.minDistance = .38;
    controls.maxDistance = 3.4;
    controls.update();
    controls.saveState();
    controlsRef.current = controls;
    const render = () => renderer.render(scene, camera);
    const resize = () => {
      const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix(); renderer.setSize(w, h, false); render();
    };
    renderer.domElement.setAttribute('aria-label', 'Приближённая объёмная модель бус');
    host.appendChild(renderer.domElement);
    controls.addEventListener('change', render);
    const observer = new ResizeObserver(resize);
    observer.observe(host); resize();
    return () => {
      observer.disconnect();
      controls.removeEventListener('change', render);
      controls.dispose(); controlsRef.current = null;
      disposeBeadsScene(model);
      envRT.dispose(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    };
  }, [mode, failed]);

  return (
    <div className="gu-object-viewer" data-no-close>
      <div className="gu-object-viewer__tools" role="group" aria-label="Вид экспоната">
        <button type="button" className="gu-chip" aria-pressed={mode === 'model' && !failed} disabled={failed} onClick={() => setMode('model')}>3D-модель</button>
        <button type="button" className="gu-chip" aria-pressed={mode === 'photo' || failed} onClick={() => setMode('photo')}>Оригинал</button>
        {mode === 'model' && !failed && <button type="button" className="gu-chip" onClick={() => controlsRef.current?.reset()}>Сбросить вид</button>}
      </div>
      {mode === 'model' && !failed ? <div ref={hostRef} className="gu-object-viewer__canvas" /> :
        <div className="gu-object-viewer__photo"><img src={artwork.image} alt={artwork.alt} /></div>}
      <p className="gu-object-viewer__hint">
        {failed ? '3D-просмотр недоступен. Показан кадр из видео автора.' :
          mode === 'model' ? 'Поворачивайте мышью или пальцем · колесо или щипок для приближения' : 'Кадр из видео автора'}
      </p>
    </div>
  );
}
