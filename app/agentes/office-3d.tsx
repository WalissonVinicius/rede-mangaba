"use client";

import { useEffect, useRef, useState } from "react";
import { Minus, MonitorPlay, Plus, RotateCcw, RotateCw } from "lucide-react";
import { AnimatePresence, motion, type MotionValue } from "motion/react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { DeskAgent } from "@/lib/github-office";
import { officeAvatarAppearance, officeBounds, officeStation } from "@/lib/office-seating";
import { useReducedMotion } from "../community-motion";
import rearAtlas from "./fluffy-atlas-rear.webp";
import { officeWalk } from "./office-playback";

const wood = [0xd5ab75, 0xdeb887, 0xcda473, 0xe8c49a];
const green = [0x849566, 0xa88b67, 0x838b8f];

type Station = DeskAgent & { slot: number };

export default function Office3D({ stations, activeId, taskId, time, video, videoElement, openVideo, onSelect, onStatus }: {
  stations: Station[]; activeId?: string; taskId?: string; time: MotionValue<number>;
  video: boolean; videoElement: HTMLVideoElement | null; openVideo: () => void; onSelect: (agent: Station) => void;
  onStatus: (status: "loading" | "ready" | "unavailable") => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const projector = useRef<() => void>(() => {});
  const connectVideo = useRef<(video: HTMLVideoElement) => (() => void) | undefined>(() => undefined);
  const cameraView = useRef({ angle: .62, zoom: 1 });
  const drag = useRef<{ pointer: number; x: number; y: number; horizontal: boolean } | null>(null);
  const active = useRef({ activeId, taskId });
  const tooltipHost = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ id: string; touch: boolean }>();
  const tipTarget = stations.find(item => item.id === tip?.id);
  const touch = useRef(false);
  const suppressFocus = useRef(false);
  const reduced = useReducedMotion();

  useEffect(() => {
    active.current = { activeId, taskId };
    projector.current();
  }, [activeId, taskId]);
  useEffect(() => {
    if (!tip) return;
    projector.current();
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Element && event.target.closest(".office-agent-target, .office-tooltip-anchor")) return;
      setTip(undefined);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (tooltipHost.current?.contains(document.activeElement)) {
        suppressFocus.current = true;
        surface.current?.querySelectorAll<HTMLButtonElement>("[data-target]").forEach(target => {
          if (target.dataset.target === tip?.id) target.focus();
        });
        suppressFocus.current = false;
      }
      setTip(undefined);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [tip]);

  useEffect(() => {
    const zone = surface.current;
    const output = canvas.current;
    if (!zone || !output) return;
    let renderer: THREE.WebGLRenderer;
    let gl: WebGL2RenderingContext | null;
    try {
      gl = output.getContext("webgl2", { antialias: true, alpha: true });
      if (!gl?.getContextAttributes()) { onStatus("unavailable"); return; }
      // A reused canvas can retain sprite upload flags that prevent Three's 3D placeholder textures.
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      renderer = new THREE.WebGLRenderer({ canvas: output, context: gl, antialias: true, alpha: true });
    } catch {
      onStatus("unavailable");
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setClearColor(0xe9eadc, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    const room = new THREE.Scene();
    const slots = stations.length ? stations.map(station => station.slot) : [0, 1, 2];
    const { depth, centerZ, rear } = officeBounds(slots);
    const light = new THREE.DirectionalLight(0xffeac5, 2.35);
    light.position.set(-5, 8, 4);
    light.castShadow = true;
    light.shadow.mapSize.set(768, 768);
    light.shadow.camera.left = -10;
    light.shadow.camera.right = 10;
    light.shadow.camera.top = depth / 2 + 3;
    light.shadow.camera.bottom = -depth / 2 - 3;
    light.shadow.normalBias = .035;
    room.add(new THREE.HemisphereLight(0xf6f9df, 0x9d7459, 2.15), light);
    const camera = new THREE.OrthographicCamera(-9, 9, 5, -5, .1, 100);
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const sphere = new THREE.IcosahedronGeometry(1, 1);
    const portrait = new THREE.PlaneGeometry(1, 1);
    portrait.translate(0, .448, 0);
    const shadowGeometry = new THREE.CircleGeometry(1, 22);
    const shadowMaterial = new THREE.MeshBasicMaterial({ color: 0x705139, transparent: true, opacity: .2, depthWrite: false });
    const materials = new Map<number, THREE.MeshStandardMaterial>();
    const assets: THREE.Object3D[] = [];
    let disposed = false;
    const lamp = new THREE.MeshStandardMaterial({ color: 0xecc776, emissive: 0xb7893e, emissiveIntensity: .5 });
    function box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, detail: THREE.BufferGeometry = geometry) {
      let material = materials.get(color);
      if (!material) {
        material = new THREE.MeshStandardMaterial({ color, roughness: .89 });
        materials.set(color, material);
      }
      const mesh = new THREE.Mesh(detail, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(w, h, d);
      mesh.receiveShadow = y < 1;
      mesh.castShadow = y > .22 && (z > rear + 1 || w < 4);
      room.add(mesh);
      return mesh;
    }
    box(0, -.32, centerZ, 11.8, .52, depth, 0x7e6248);
    const planks = Math.ceil(depth / .72);
    for (let row = 0; row < planks; row++) {
      for (let col = 0; col < 5; col++) {
        box((col - 2) * 2.345, -.062, rear + (row + .5) * depth / planks, 2.33, .13, depth / planks - .025,
          wood[(row + col * 3) % wood.length]);
      }
    }
    // Cutaway walls frame the office and leave the camera side free.
    const rearWall = box(0, 1.26, rear + .14, 11.8, 2.55, .28, 0xbdc8a6);
    const sideWall = box(-5.76, .67, centerZ, .24, 1.36, depth, 0xb5be9a);
    box(0, .16, rear + .31, 11.6, .32, .12, 0x829675);
    box(-3.5, 1.57, rear + .31, 3.6, 1.31, .15, 0xf6eccf);
    for (let pane = 0; pane < 3; pane++) {
      box(-4.66 + pane * 1.16, 1.57, rear + .41, 1.08, 1.11, .08, pane === 0 ? 0xb9d5b8 : 0xcbded0);
    }
    box(3.48, 1.11, rear + .66, 3.15, .1, .67, 0xb58456);
    for (let book = 0; book < 7; book++) {
      box(2.48 + book * .3, 1.42, rear + .61, .22, book % 2 ? .52 : .62, .36,
        [0xd39a6a, 0x879b71, 0xd9bc79, 0x9396a0][book % 4]);
    }
    box(0, 1.45, rear + .42, 2.55, 1.5, .19, 0x354334);
    const screenGeometry = new THREE.PlaneGeometry(2.32, 1.22);
    const screenMaterial = new THREE.MeshBasicMaterial({ color: video ? 0x739481 : 0x99ad90 });
    const screenSurface = new THREE.Mesh(screenGeometry, screenMaterial);
    screenSurface.position.set(0, 1.47, rear + .56);
    room.add(screenSurface);
    // The shared corridor gives the working stations a route to the project monitor.
    box(0, .018, rear + 2.27, 10.65, .037, .88, 0xb1b393);
    box(0, .04, rear + 1.48, 1.63, .039, .88, 0xb1b393);

    function plant(x: number, z: number) {
      box(x, .37, z, .65, .72, .65, 0xad704f);
      box(x, .73, z, .7, .09, .7, 0xc68a66);
      box(x, 1.08, z, .065, .65, .065, 0x626d43);
      for (let leaf = 0; leaf < 5; leaf++) {
        const angle = leaf * 2.4;
        const mesh = box(x + Math.cos(angle) * .24, 1 + leaf * .115, z + Math.sin(angle) * .25,
          .4, .12, .28, leaf % 2 ? 0x66875c : 0x879962, sphere);
        mesh.rotation.y = angle;
        mesh.rotation.z = -.45;
      }
    }
    plant(4.9, rear + 1.3);
    plant(-4.9, rear + depth - 1);

    const pads = new Map<number, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>();
    const positions = new Map<number, THREE.Vector3>();
    const paths = new Map<number, THREE.CurvePath<THREE.Vector3>>();
    const occluders = [rearWall, sideWall];
    const bodies = new Map<number, { mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
      shadow: THREE.Mesh; front?: THREE.Texture; rear?: THREE.Texture }>();
    slots.forEach(slot => {
      const { x, z } = officeStation(slot);
      const rug = box(x, .025, z, 2.9, .055, 2.52, green[slot % green.length]);
      rug.material = rug.material.clone();
      pads.set(slot, rug);
      occluders.push(box(x, .93, z - .12, 2.3, .16, 1.26, 0xf3d8ae));
      box(x, .085, z, 2.24, .04, 1.15, 0x9a7658);
      for (const side of [-1, 1]) {
        for (const end of [-1, 1]) box(x + side * .98, .48, z - .12 + end * .49, .12, .94, .12, 0x806b51);
      }
      box(x + .16, 1.11, z - .48, .09, .26, .08, 0x777561);
      occluders.push(box(x + .16, 1.36, z - .48, 1.05, .53, .095, 0x4e5b50));
      box(x + .16, 1.38, z - .42, .92, .4, .027, 0x9bbc9f);
      box(x + .16, 1.025, z + .1, .64, .035, .23, 0xe9e8d3);
      box(x - .72, 1.035, z + .21, .36, .04, .29, 0xfcf5db);
      const deskLamp = new THREE.Mesh(geometry, lamp);
      deskLamp.position.set(x - .96, 1.46, z - .54);
      deskLamp.scale.set(.27, .13, .28);
      room.add(deskLamp);
      box(x - .97, 1.21, z - .54, .04, .4, .04, 0x9f8051);
      const seat = box(x, .47, z + .91, .72, .12, .69, 0x9e7659);
      occluders.push(box(x, .75, z + 1.24, .68, .52, .1, 0x987050));
      box(x, .24, z + .91, .11, .47, .11, 0x565c4b);
      const desk = seat.position.clone().add(new THREE.Vector3(0, seat.scale.y / 2, -.04));
      positions.set(slot, desk);
      const corridorX = x < 0 ? -1.72 : 1.72;
      const side = Math.sign(corridorX - x);
      const waypoints = [desk, new THREE.Vector3(x + side * .62, .036, desk.z),
        new THREE.Vector3(corridorX, .036, desk.z), new THREE.Vector3(corridorX, .036, rear + 2.27),
        new THREE.Vector3(0, .059, rear + 2.27)];
      const route = new THREE.CurvePath<THREE.Vector3>();
      for (let index = 1; index < waypoints.length; index++) {
        route.add(new THREE.LineCurve3(waypoints[index - 1], waypoints[index]));
      }
      paths.set(slot, route);
    });
    const textures: THREE.Texture[] = [];
    stations.forEach(({ slot }) => {
      const mesh = new THREE.Mesh(portrait, new THREE.MeshBasicMaterial({ alphaTest: .2, toneMapped: false,
        side: THREE.DoubleSide, transparent: true }));
      const shadow = new THREE.Mesh(shadowGeometry, shadowMaterial);
      mesh.visible = false;
      shadow.visible = false;
      shadow.rotation.x = -Math.PI / 2;
      shadow.scale.set(.31, .235, 1);
      room.add(mesh, shadow);
      bodies.set(slot, { mesh, shadow });
    });

    function loadFaces(type: "front" | "rear", url: string) {
      new THREE.TextureLoader().load(url, atlas => {
        if (disposed) { atlas.dispose(); return; }
        atlas.colorSpace = THREE.SRGBColorSpace;
        textures.push(atlas);
        const sprites = new Map<string, THREE.Texture>();
        stations.forEach(({ id, slot }) => {
          const { row, column } = officeAvatarAppearance(id);
          const key = `${row}:${column}`;
          let texture = sprites.get(key);
          if (!texture) {
            texture = atlas.clone();
            texture.repeat.set(1 / 6, 1 / 7);
            texture.offset.set(column / 6, (6 - row) / 7);
            sprites.set(key, texture);
            textures.push(texture);
          }
          bodies.get(slot)![type] = texture;
        });
        paint();
      }, undefined, () => { if (!disposed && type === "front") onStatus("unavailable"); });
    }
    loadFaces("front", "/vitrine/escritorio/fluffy-atlas.webp");
    loadFaces("rear", rearAtlas.src);
    const loader = new GLTFLoader();
    function disposeAsset(asset: THREE.Object3D) {
      asset.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return;
        node.geometry.dispose();
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        materials.forEach(material => { if (material.map) material.map.dispose(); material.dispose(); });
      });
    }
    function addProp(source: THREE.Object3D, name: string, x: number, y: number, z: number, height: number) {
      const original = source.getObjectByName(name);
      if (!original) return;
      const model = original.clone();
      model.position.set(0, 0, 0);
      const bounds = new THREE.Box3().setFromObject(model);
      const center = bounds.getCenter(new THREE.Vector3());
      const scale = height / (bounds.max.y - bounds.min.y || 1);
      model.scale.multiplyScalar(scale);
      model.position.set(x - center.x * scale, y - bounds.min.y * scale, z - center.z * scale);
      model.traverse(node => { if (node instanceof THREE.Mesh) node.castShadow = true; });
      room.add(model);
    }
    function loadAsset(name: string, place: (asset: THREE.Object3D) => void) {
      loader.load("/vitrine/escritorio/" + name + ".glb", ({ scene }) => {
        if (disposed) { disposeAsset(scene); return; }
        assets.push(scene);
        place(scene);
        renderer.shadowMap.needsUpdate = true;
        paint();
      });
    }
    loadAsset("desk_props", asset => {
      slots.forEach(slot => {
        const { x, z } = officeStation(slot);
        addProp(asset, "mug", x + .88, 1.02, z + .32, .2);
        addProp(asset, "books_stack", x - .59, 1.02, z - .38, .26);
      });
    });
    loadAsset("plants", asset => {
      const colors: Record<string, number> = { Leaf: 0x59794a, LeafDark: 0x3a5932, Pot: 0xb17552, Soil: 0x65523b, Glaze: 0xb77950 };
      asset.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return;
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        materials.forEach(material => {
          if (material instanceof THREE.MeshStandardMaterial && Object.hasOwn(colors, material.name)) material.color.setHex(colors[material.name]);
        });
      });
      addProp(asset, "monstera", 4.73, .02, rear + 2.58, 1.32);
    });
    const projection = new THREE.Vector3();
    const stride = new THREE.Vector3();
    const head = new THREE.Vector3();
    const facing = new THREE.Vector3();
    const aim = new THREE.Vector2();
    const ray = new THREE.Raycaster();
    const monitor = new THREE.Vector3(0, 1.52, rear + .58);
    const targets = [...zone.querySelectorAll<HTMLButtonElement>("[data-target]")];
    let drawnWidth = 0;
    let drawnHeight = 0;
    let inView = true;
    let lastTravel = { stand: -1, distance: -1 };
    function paint() {
      if (!zone || !inView || disposed || gl?.isContextLost()) return;
      const width = zone.clientWidth;
      const height = zone.clientHeight;
      if (!width || !height) return;
      const { angle, zoom } = cameraView.current;
      const aspect = width / height;
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      const halfX = 5.95 * Math.abs(cosine) + depth / 2 * Math.abs(sine);
      const framing = Math.max(4.7, (halfX + .4) / aspect, (depth * Math.abs(cosine) + 12 * Math.abs(sine)) * .28 + 1.15) / zoom;
      camera.left = -framing * aspect;
      camera.right = framing * aspect;
      camera.top = framing;
      camera.bottom = -framing;
      camera.position.set(Math.sin(angle) * 16, 10.8, centerZ + Math.cos(angle) * 16);
      camera.lookAt(0, .38, centerZ);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      rearWall.visible = cosine > -.22;
      sideWall.visible = sine > -.55;
      const { activeId, taskId } = active.current;
      const elapsed = time.get();
      const travel = officeWalk(elapsed);
      lastTravel = travel;
      stations.forEach(({ id, slot }) => pads.get(slot)?.material.emissive.setHex(id === taskId ? 0xa67a3f : id === activeId ? 0x63562e : 0));
      if (drawnWidth !== width || drawnHeight !== height) {
        renderer.setSize(width, height, false);
        drawnWidth = width;
        drawnHeight = height;
      }
      function pin(element: HTMLElement, position: THREE.Vector3) {
        projection.copy(position).project(camera);
        element.style.setProperty("--office-x", (projection.x * .5 + .5) * width + "px");
        element.style.setProperty("--office-y", (-projection.y * .5 + .5) * height + "px");
      }
      stations.forEach(({ id, slot }, index) => {
        const body = bodies.get(slot)!;
        const target = targets[index];
        stride.copy(positions.get(slot)!);
        const working = id === taskId;
        const move = working && !reduced;
        const route = paths.get(slot)!;
        let front = cosine < .9;
        if (move && travel.distance > 0) {
          route.getPoint(travel.distance, stride);
          stride.y += travel.bounce;
          route.getTangent(travel.distance, facing);
          const direction = travel.returnTrip ? -1 : 1;
          front = travel.distance === 1 || direction * (facing.x * sine + facing.z * cosine) > -.38;
        }
        const texture = (front ? body.front : body.rear) ?? body.front;
        const size = move ? .86 + .15 * travel.stand : .86;
        if (texture && body.mesh.material.map !== texture) {
          body.mesh.material.map = texture;
          body.mesh.material.needsUpdate = true;
        }
        body.mesh.visible = Boolean(texture);
        body.mesh.position.copy(stride);
        body.mesh.rotation.y = angle;
        body.mesh.scale.set(size * 1.12, size * 1.12, 1);
        body.shadow.visible = body.mesh.visible && (!move || travel.distance === 0 || travel.distance === 1);
        body.shadow.position.set(stride.x, stride.y + .004, stride.z);
        if (!target) return;
        head.copy(stride);
        head.y += size * .88;
        pin(target, head);
        aim.set(projection.x, projection.y);
        ray.setFromCamera(aim, camera);
        ray.far = head.sub(ray.ray.origin).dot(ray.ray.direction) - .028;
        const visible = body.mesh.visible && Math.abs(aim.x) < .98 && Math.abs(aim.y) < .92 &&
          !ray.intersectObjects(occluders, false).some(hit => hit.object.visible);
        target.toggleAttribute("data-hittable", visible);
        target.style.zIndex = String(Math.round((1 - projection.z) * 90));
        target.tabIndex = visible ? 0 : -1;
        const label = tooltipHost.current;
        if (label?.dataset.tip === id) {
          const x = (aim.x * .5 + .5) * width;
          const inset = Math.min(148, (width - 24) / 2) + 10;
          label.style.setProperty("--office-tip-x", THREE.MathUtils.clamp(x, inset, width - inset) + "px");
          const y = (-aim.y * .5 + .5) * height;
          const below = y < Math.min(label.offsetHeight + 24, height * .55);
          label.style.setProperty("--office-tip-y", (y + (below ? 25 : -15)) + "px");
          label.toggleAttribute("data-below", below);
          label.toggleAttribute("data-positioned", visible);
        }
      });
      const screen = zone.querySelector<HTMLElement>(".office-monitor-3d");
      if (screen) {
        pin(screen, monitor);
        screen.hidden = cosine < 0 || Math.abs(projection.x) > .92 || Math.abs(projection.y) > .84;
      }
      renderer.render(room, camera);
      if (!zone.dataset.ready && [...bodies.values()].every(body => body.front)) {
        zone.dataset.ready = "true";
        onStatus("ready");
      }
    }
    projector.current = paint;
    const redraw = time.on("change", elapsed => {
      if (reduced || !active.current.taskId) return;
      const { stand, distance } = officeWalk(elapsed);
      if (stand !== lastTravel.stand || distance !== lastTravel.distance) paint();
    });
    const intersection = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView) paint();
    }, { rootMargin: "80px" });
    intersection.observe(zone);
    function contextLost(event: Event) {
      event.preventDefault();
      delete zone!.dataset.ready;
      onStatus("unavailable");
    }
    output.addEventListener("webglcontextlost", contextLost);
    output.addEventListener("webglcontextrestored", paint);
    renderer.shadowMap.needsUpdate = true;
    connectVideo.current = element => {
      const texture = new THREE.VideoTexture(element);
      texture.colorSpace = THREE.SRGBColorSpace;
      screenMaterial.map = texture;
      screenMaterial.color.setHex(0xffffff);
      screenMaterial.needsUpdate = true;
      let frame = 0;
      const drawFrame = () => {
        cancelAnimationFrame(frame);
        paint();
        if (!element.paused && !element.ended) frame = requestAnimationFrame(drawFrame);
      };
      const events = ["loadeddata", "play", "pause", "seeked", "ended"];
      events.forEach(event => element.addEventListener(event, drawFrame));
      drawFrame();
      return () => {
        cancelAnimationFrame(frame);
        events.forEach(event => element.removeEventListener(event, drawFrame));
        texture.dispose();
        screenMaterial.map = null;
        screenMaterial.color.setHex(0x739481);
        screenMaterial.needsUpdate = true;
      };
    };
    const observer = new ResizeObserver(() => paint());
    observer.observe(zone);
    paint();
    return () => {
      projector.current = () => {};
      connectVideo.current = () => undefined;
      observer.disconnect();
      disposed = true;
      output.removeEventListener("webglcontextlost", contextLost);
      output.removeEventListener("webglcontextrestored", paint);
      redraw();
      intersection.disconnect();
      textures.forEach(texture => texture.dispose());
      assets.forEach(disposeAsset);
      delete zone.dataset.ready;
      pads.forEach(pad => pad.material.dispose());
      bodies.forEach(body => body.mesh.material.dispose());
      materials.forEach(material => material.dispose());
      lamp.dispose();
      geometry.dispose();
      sphere.dispose();
      portrait.dispose();
      shadowGeometry.dispose();
      shadowMaterial.dispose();
      screenGeometry.dispose();
      screenMaterial.dispose();
      light.shadow.dispose();
      renderer.dispose();
    };
  }, [stations, time, video, reduced, onStatus]);
  useEffect(() => {
    if (videoElement) return connectVideo.current(videoElement);
    // The scene is rebuilt if the stations or availability of project media changes.
  }, [videoElement, stations, video, reduced]);

  function rotate(delta: number) {
    cameraView.current.angle += delta;
    projector.current();
  }
  function scale(delta: number) {
    cameraView.current.zoom = THREE.MathUtils.clamp(cameraView.current.zoom + delta, .8, 1.5);
    projector.current();
  }
  return <div className="office-viewport" ref={surface}>
    <canvas ref={canvas} aria-label="Escritório em três dimensões"
      onPointerDown={event => {
        if (event.button !== 0) return;
        drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, horizontal: event.pointerType === "mouse" };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        if (drag.current?.pointer !== event.pointerId) return;
        const movement = event.clientX - drag.current.x;
        if (!drag.current.horizontal) {
          if (Math.abs(movement) < 7 || Math.abs(movement) < Math.abs(event.clientY - drag.current.y)) return;
          drag.current.horizontal = true;
        }
        drag.current.x = event.clientX;
        rotate(movement * .008);
      }}
      onLostPointerCapture={() => { drag.current = null; }} />
    {video && <button className="office-monitor-3d" type="button" aria-label="Reproduzir vídeo no monitor" onClick={openVideo}><MonitorPlay size={18} /></button>}
    {stations.map(agent => <button key={agent.id} className="office-agent-target" type="button" data-target={agent.id}
      aria-label={`Ver ficha de ${agent.name}`} aria-describedby={tip?.id === agent.id && !tip.touch ? "office-agent-tooltip" : undefined}
      aria-expanded={tip?.touch ? tip.id === agent.id : undefined} data-acting={taskId === agent.id || undefined}
      onPointerDown={event => { touch.current = event.pointerType !== "mouse"; }}
      onPointerEnter={event => { if (event.pointerType === "mouse") setTip({ id: agent.id, touch: false }); }}
      onPointerLeave={() => { if (!tip?.touch && document.activeElement?.getAttribute("data-target") !== agent.id) setTip(undefined); }}
      onFocus={event => { if (!suppressFocus.current && event.currentTarget.matches(":focus-visible")) setTip({ id: agent.id, touch: false }); }}
      onBlur={() => { if (!tip?.touch) setTip(undefined); }}
      onClick={event => {
        if (touch.current && event.detail !== 0) {
          setTip(current => current?.id === agent.id && current.touch ? undefined : { id: agent.id, touch: true });
        } else {
          setTip(undefined);
          onSelect(agent);
        }
      }} />)}
    <div ref={tooltipHost} className="office-tooltip-anchor" data-tip={tip?.id}>
      <AnimatePresence initial={false}>
        {tipTarget && <motion.div key={tipTarget.id} id="office-agent-tooltip" className="office-agent-tooltip"
          role={tip?.touch ? undefined : "tooltip"} data-touch={tip?.touch || undefined}
          initial={reduced ? false : { opacity: 0, y: 15, scale: .85 }} animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0 }} transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 260, damping: 18 }}>
          <strong>{tipTarget.name}</strong><span>{tipTarget.role}</span>
          {tip?.touch && <button type="button" onClick={() => { setTip(undefined); onSelect(tipTarget); }}>Ver ficha</button>}
        </motion.div>}
      </AnimatePresence>
    </div>
    <div className="office-camera" role="group" aria-label="Câmera do escritório">
      <button type="button" aria-label="Girar para a esquerda" onClick={() => rotate(-.24)}><RotateCcw size={17} /></button>
      <button type="button" aria-label="Girar para a direita" onClick={() => rotate(.24)}><RotateCw size={17} /></button>
      <button type="button" aria-label="Diminuir zoom" onClick={() => scale(-.13)}><Minus size={17} /></button>
      <button type="button" aria-label="Aumentar zoom" onClick={() => scale(.13)}><Plus size={17} /></button>
    </div>
  </div>;
}
