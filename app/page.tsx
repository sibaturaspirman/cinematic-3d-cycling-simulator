'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

export default function Home() {
  const mountRef = useRef<HTMLDivElement>(null);
  const distanceRef = useRef<HTMLSpanElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);
  const cadenceRef = useRef<HTMLSpanElement>(null);
  const [serialConnected, setSerialConnected] = useState(false);
  const webSerialSpeedRef = useRef<number | null>(null);

  const connectSerial = async () => {
    if (!('serial' in navigator)) {
      alert("WebSerial API not supported in this browser. Please use Chrome/Edge.");
      return;
    }
    try {
      const port = await (navigator as any).serial.requestPort();
      await port.open({ baudRate: 115200 });
      setSerialConnected(true);

      const decoder = new TextDecoderStream();
      port.readable.pipeTo(decoder.writable);
      const reader = decoder.readable.getReader();

      let buffer = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          const t = line.trim();
          if (t.startsWith('{')) {
            try {
              const data = JSON.parse(t);
              if (data.speed_kmh !== undefined) {
                 webSerialSpeedRef.current = data.speed_kmh;
              }
              if (data.rpm !== undefined && cadenceRef.current) {
                 cadenceRef.current.innerText = Math.round(data.rpm).toString();
              }
            } catch (e) {}
          }
        }
      }
    } catch (e) {
      console.error(e);
      setSerialConnected(false);
    }
  };

  useEffect(() => {
    const mountNode = mountRef.current;
    if (!mountNode) return;

    // --- GAME STATE ---
    let speed = 0;
    const maxSpeed = 0.8;
    const turnSpeed = 0.15;
    let playerZ = 0;
    let steerOffset = 0;
    
    const keys = { arrowleft: false, arrowright: false };

    const handleKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === ' ') {
        e.preventDefault();
        speed += 0.06;
        if (speed > maxSpeed) speed = maxSpeed;
      }
      if (k === 'arrowleft' || k === 'a') keys.arrowleft = true;
      if (k === 'arrowright' || k === 'd') keys.arrowright = true;
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'arrowleft' || k === 'a') keys.arrowleft = false;
      if (k === 'arrowright' || k === 'd') keys.arrowright = false;
    };

    window.addEventListener('keydown', handleKeyDown, { passive: false });
    window.addEventListener('keyup', handleKeyUp);

    // --- THREE.JS SETUP ---
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x60a5fa); // Sky-400
    scene.fog = new THREE.FogExp2(0x60a5fa, 0.015);

    const aspect = window.innerWidth / window.innerHeight;
    const camera = new THREE.PerspectiveCamera(60, aspect, 0.1, 250);
    
    // Set up renderer with shadow support
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // Limit pixel ratio for perf
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    
    mountNode.appendChild(renderer.domElement);

    // Resize handler
    const onWindowResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onWindowResize);

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xfffff0, 1.3);
    dirLight.position.set(30, 80, 20);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024; // Less resolution for perf, it's low poly
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.camera.near = 0.5;
    dirLight.shadow.camera.far = 150;
    const d = 40;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    dirLight.shadow.bias = -0.001; // Reduce shadow acne
    scene.add(dirLight);
    scene.add(dirLight.target);

    // --- PLAYER (RIDER + BIKE) ---
    const playerGroup = new THREE.Group();
    scene.add(playerGroup);

    // Bike Frame
    const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.1, 16);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.9, metalness: 0.1 });
    
    const frontWheel = new THREE.Mesh(wheelGeo, wheelMat);
    frontWheel.position.set(0, 0.35, -0.6);
    frontWheel.castShadow = true;
    const backWheel = new THREE.Mesh(wheelGeo, wheelMat);
    backWheel.position.set(0, 0.35, 0.6);
    backWheel.castShadow = true;
    playerGroup.add(frontWheel, backWheel);

    const frameGeo = new THREE.BoxGeometry(0.12, 0.7, 1.1);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xd946ef, roughness: 0.5 }); // fuchsia-500
    const frame = new THREE.Mesh(frameGeo, frameMat);
    frame.position.set(0, 0.7, 0);
    frame.castShadow = true;
    playerGroup.add(frame);
    
    // Handlebars
    const barGeo = new THREE.BoxGeometry(0.6, 0.05, 0.05);
    const handleBar = new THREE.Mesh(barGeo, new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.8 }));
    handleBar.position.set(0, 1.05, -0.5);
    handleBar.castShadow = true;
    playerGroup.add(handleBar);

    // Rider
    const bodyGeo = new THREE.BoxGeometry(0.45, 0.7, 0.35);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.8 }); // sky-500 shirt
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.set(0, 1.35, -0.05);
    body.rotation.x = 0.25; // Lean forward
    body.castShadow = true;
    playerGroup.add(body);

    const headGeo = new THREE.BoxGeometry(0.35, 0.35, 0.35);
    const headMat = new THREE.MeshStandardMaterial({ color: 0xfed7aa, roughness: 0.6 }); // skin tone
    const head = new THREE.Mesh(headGeo, headMat);
    head.position.set(0, 1.85, -0.2);
    head.castShadow = true;
    
    // Hair
    const hairGeo = new THREE.BoxGeometry(0.4, 0.15, 0.4);
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.9 });
    const hair = new THREE.Mesh(hairGeo, hairMat);
    hair.position.y = 0.2;
    head.add(hair);
    playerGroup.add(head);

    // Legs
    const legGeo = new THREE.BoxGeometry(0.18, 0.65, 0.18);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.9 }); // dark blue pants
    const leftLeg = new THREE.Mesh(legGeo, legMat);
    leftLeg.castShadow = true;
    const rightLeg = new THREE.Mesh(legGeo, legMat);
    rightLeg.castShadow = true;
    playerGroup.add(leftLeg, rightLeg);

    // --- ENVIRONMENT ---
    // Materials
    const groundMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 1.0 }); // green-400
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.9 }); // gray-400
    
    // Tree templates
    const trunkGeo = new THREE.CylinderGeometry(0.3, 0.4, 2, 8);
    const trunkMat = new THREE.MeshStandardMaterial({color: 0x78350f, roughness: 1.0});
    const leavesGeo = new THREE.DodecahedronGeometry(1.5, 0); // low poly sphere
    const leavesMat = new THREE.MeshStandardMaterial({color: 0x16a34a, roughness: 0.9, flatShading: true }); // green-600
    
    function getTreeMesh() {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 1;
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      const leaves = new THREE.Mesh(leavesGeo, leavesMat);
      leaves.position.y = 2.5;
      leaves.rotation.y = Math.random() * Math.PI;
      leaves.castShadow = true;
      leaves.receiveShadow = true;
      tree.add(trunk, leaves);
      
      // Random scaling
      const s = 0.8 + Math.random() * 0.6;
      tree.scale.set(s, s, s);
      
      return tree;
    }

    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = new THREE.MeshStandardMaterial({color: 0x6b7280, roughness: 1.0, flatShading: true});

    function getRoadOffset(z: number) {
      // Create a winding path using multiple sine waves
      return Math.sin(z * 0.02) * 15 + Math.sin(z * 0.005) * 25;
    }

    // Chunk generation
    const chunks: any[] = [];
    const chunkSize = 25;
    const totalChunks = 12; // 300 units visible
    
    const rOriginalGeo = new THREE.PlaneGeometry(12, chunkSize, 8, 8);
    rOriginalGeo.rotateX(-Math.PI / 2);
    const originalPositions = rOriginalGeo.attributes.position.array.slice();

    function createChunk(zOffset: number) {
      const chunkGroup = new THREE.Group();
      
      // Ground plane
      const gGeo = new THREE.PlaneGeometry(240, chunkSize);
      gGeo.rotateX(-Math.PI / 2);
      const ground = new THREE.Mesh(gGeo, groundMat);
      ground.receiveShadow = true;
      chunkGroup.add(ground);

      // Road
      const rGeo = new THREE.PlaneGeometry(12, chunkSize, 8, 8);
      rGeo.rotateX(-Math.PI / 2);
      const road = new THREE.Mesh(rGeo, roadMat);
      road.position.y = 0.05; // Slightly above ground
      road.receiveShadow = true;
      chunkGroup.add(road);

      // Props (Trees/Rocks)
      const propsGroup = new THREE.Group();
      chunkGroup.add(propsGroup);
      
      const props: { mesh: THREE.Object3D, type: string }[] = [];
      for(let i=0; i<10; i++) {
        if (Math.random() > 0.7) {
          const rock = new THREE.Mesh(rockGeo, rockMat);
          rock.scale.set(1 + Math.random(), 0.5 + Math.random(), 1 + Math.random());
          rock.rotation.y = Math.random() * Math.PI;
          rock.castShadow = true;
          rock.receiveShadow = true;
          propsGroup.add(rock);
          props.push({ mesh: rock, type: 'rock' });
        } else {
          const tree = getTreeMesh();
          propsGroup.add(tree);
          props.push({ mesh: tree, type: 'tree' });
        }
      }

      const updateGeometry = (newZOff: number) => {
        chunkGroup.position.z = newZOff;
        
        // Bend the road along the Z axis based on our math function
        const positions = rGeo.attributes.position.array;
        for(let i=0; i < positions.length; i+=3) {
          const origX = originalPositions[i];
          const localZ = originalPositions[i+2];
          const globalZ = newZOff + localZ;
          positions[i] = origX + getRoadOffset(globalZ);
        }
        rGeo.attributes.position.needsUpdate = true;
        rGeo.computeVertexNormals();
        
        // Reposition props around the road
        for (let i = 0; i < props.length; i++) {
          const prop = props[i];
          const tz = (Math.random() - 0.5) * chunkSize;
          const globalZForProp = newZOff + tz;
          const rX = getRoadOffset(globalZForProp);
          
          // Place randomly on either left or right of the road
          const side = Math.random() > 0.5 ? 1 : -1;
          // Distance from road center (road width is 12, so start at 8)
          const tx = rX + side * (8 + Math.random() * 30);
          
          prop.mesh.position.set(tx, prop.type === 'tree' ? 0 : Math.random() * 0.2, tz);
        }
      };

      updateGeometry(zOffset);
      scene.add(chunkGroup);
      return { chunkGroup, updateGeometry };
    }

    // Initialize chunks
    for(let i = 0; i < totalChunks; i++) {
      const zOff = -i * chunkSize;
      chunks.push(createChunk(zOff));
    }

    // Clouds
    const cloudGeo = new THREE.SphereGeometry(3, 7, 7);
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const cloudGroup = new THREE.Group();
    scene.add(cloudGroup);
    
    for (let c = 0; c < 15; c++) {
      const cloud = new THREE.Group();
      for (let p = 0; p < 4; p++) {
        const puff = new THREE.Mesh(cloudGeo, cloudMat);
        puff.position.set(
          (Math.random() - 0.5) * 4,
          (Math.random() - 0.5) * 2,
          (Math.random() - 0.5) * 4
        );
        const scale = 0.5 + Math.random() * 0.8;
        puff.scale.set(scale, scale, scale);
        cloud.add(puff);
      }
      cloud.position.set(
        (Math.random() - 0.5) * 200,
        30 + Math.random() * 20,
        (Math.random() - 1.0) * 200
      );
      cloudGroup.add(cloud);
    }

    // --- ANIMATION LOOP ---
    const clock = new THREE.Clock();
    let animationId: number;

    const animate = () => {
      animationId = requestAnimationFrame(animate);
      const delta = clock.getDelta();

      if (document.hidden) return;

      // Update speed (friction or webserial)
      if (webSerialSpeedRef.current !== null) {
        // webSerialSpeedRef.current is km/h, max speed is ~ 0.8 in game units
        // mapping 60 kmh to 0.8
        const targetSpeed = Math.min(maxSpeed, webSerialSpeedRef.current / 75);
        speed += (targetSpeed - speed) * 0.1;
      } else {
        if (speed > 0) speed = Math.max(0, speed - 0.002 - (speed * speed * 0.02)); // added nonlinear drag
      }
      
      // Update position
      playerZ -= speed;
      
      // Update UI SECURELY without React renders
      if (distanceRef.current) distanceRef.current.innerText = (Math.max(0, -playerZ / 5000)).toFixed(2);
      if (speedRef.current) speedRef.current.innerText = (speed * 120).toFixed(1);

      // Steering
      if (keys.arrowleft) { steerOffset -= turnSpeed; }
      if (keys.arrowright) { steerOffset += turnSpeed; }
      
      // Keep bike on the road (road width is 12, so -5 to 5 is safe)
      steerOffset = Math.max(-5, Math.min(5, steerOffset));

      // Map player to the curved road coordinates
      const roadX = getRoadOffset(playerZ);
      playerGroup.position.x = roadX + steerOffset;
      playerGroup.position.z = playerZ;

      // Bike tilt and rotation
      const targetTilt = keys.arrowleft ? 0.35 : (keys.arrowright ? -0.35 : 0);
      playerGroup.rotation.z += (targetTilt - playerGroup.rotation.z) * 0.1;
      
      // Bike follows road angle
      const nextRoadX = getRoadOffset(playerZ - 2);
      const roadAngle = Math.atan2(roadX - nextRoadX, 2);
      playerGroup.rotation.y = roadAngle;

      // Animations
      frontWheel.rotation.x -= speed * 2;
      backWheel.rotation.x -= speed * 2;

      // Pedaling legs animation
      const pedalPhase = playerZ * 3;
      // When moving fast, legs pedal faster. 
      // y=1.0 is hip, drops down to 0.6
      leftLeg.position.set(-0.25, 1.0 + Math.sin(pedalPhase) * 0.25, Math.cos(pedalPhase) * 0.25);
      rightLeg.position.set(0.25, 1.0 + Math.sin(pedalPhase + Math.PI) * 0.25, Math.cos(pedalPhase + Math.PI) * 0.25);

      // Move light to follow player
      dirLight.position.z = playerZ + 20;
      dirLight.position.x = playerGroup.position.x + 30;
      dirLight.target.position.copy(playerGroup.position);
      dirLight.target.updateMatrixWorld();

      // Camera cinematic follow
      // Add subtle bobbing based on speed
      const cameraBobX = Math.sin(playerZ * 1.5) * 0.15 * (speed / maxSpeed);
      const cameraBobY = Math.cos(playerZ * 3.0) * 0.15 * (speed / maxSpeed);

      const cameraIdealZ = playerZ + 8;
      const cameraIdealY = 3.5 + cameraBobY;
      // Have the camera lag slightly behind the player's lateral movement over the road
      const cameraIdealX = roadX + steerOffset * 0.6 + cameraBobX;
      
      camera.position.lerp(new THREE.Vector3(cameraIdealX, cameraIdealY, cameraIdealZ), 0.1);
      
      // Camera looking ahead
      const lookAtTarget = new THREE.Vector3();
      lookAtTarget.copy(playerGroup.position);
      lookAtTarget.y += 1.2;
      
      const roadAheadX = getRoadOffset(playerZ - 15);
      // Peek into the turn
      lookAtTarget.x += (roadAheadX - lookAtTarget.x) * 0.6; 
      
      camera.lookAt(lookAtTarget);

      // Move clouds slowly
      cloudGroup.position.z = playerZ * 0.8; // Parallax
      cloudGroup.position.x = Math.sin(Date.now() * 0.0001) * 20;

      // Manage Infinite terrain chunks
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        if (chunk.chunkGroup.position.z > playerZ + chunkSize * 1.5) {
          // move to front
          const furthestZ = Math.min(...chunks.map(c => c.chunkGroup.position.z));
          const newZOff = furthestZ - chunkSize;
          chunk.updateGeometry(newZOff);
        }
      }

      renderer.render(scene, camera);
    };

    animate();

    // Cleanup
    return () => {
      cancelAnimationFrame(animationId);
      window.removeEventListener('resize', onWindowResize);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      if (mountNode) {
        mountNode.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, []);

  return (
    <div className="relative w-screen h-screen bg-neutral-950 text-white font-sans overflow-hidden select-none">
      <div ref={mountRef} className="absolute inset-0 cursor-none z-0" />
      
      {/* Cinematic Atmosphere Overlays */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/80 pointer-events-none z-0"></div>
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 blur-3xl w-96 h-48 bg-orange-500/10 rounded-full pointer-events-none z-0"></div>

      {/* Top Bar / HUD */}
      <div className="absolute top-0 w-full p-6 flex justify-between items-start pointer-events-none z-10">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 bg-red-600 text-[10px] font-bold tracking-widest uppercase rounded-sm italic text-white text-center">Live</span>
            <h1 className="text-xl font-bold tracking-tight uppercase italic text-white text-center">Stelvio Pass <span className="text-neutral-400 font-light italic">/ Italy</span></h1>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono text-neutral-400">
            <span>ELAPSED: 00:42:15</span>
            <span className="w-px h-3 bg-neutral-700"></span>
            <span>REMAINING: 12.4 KM</span>
          </div>
        </div>
        
        <div className="flex gap-4">
          <div className="bg-black/40 backdrop-blur-md border border-white/10 p-3 rounded-xl flex items-center gap-4">
            <div className="flex flex-col items-end">
              <span className="text-[10px] text-neutral-400 uppercase tracking-tighter font-bold">Heart Rate</span>
              <span className="text-xl font-mono font-bold text-red-500">164 <span className="text-xs">BPM</span></span>
            </div>
            <div className="w-10 h-10 rounded-full border-2 border-red-500/30 flex items-center justify-center">
              <div className="w-6 h-6 bg-red-500 rounded-full motion-safe:animate-pulse"></div>
            </div>
          </div>
        </div>
      </div>

      {/* Leaderboard */}
      <div className="absolute left-6 top-1/3 w-56 flex flex-col gap-2 pointer-events-none z-10">
        <div className="text-[10px] uppercase tracking-widest font-bold text-neutral-500 mb-2">Nearby Riders</div>
        <div className="bg-black/30 backdrop-blur-sm border-l-4 border-neutral-600 p-3 flex justify-between items-center transition-all opacity-60">
          <span className="text-xs text-white text-center">01. M. van der Poel</span>
          <span className="text-[10px] font-mono text-blue-400 text-center">+0.0s</span>
        </div>
        <div className="bg-white/10 backdrop-blur-md border-l-4 border-orange-500 p-3 flex justify-between items-center shadow-lg">
          <span className="text-xs font-bold text-white text-center">02. YOU (User)</span>
          <span className="text-[10px] font-mono text-white text-center">---</span>
        </div>
        <div className="bg-black/30 backdrop-blur-sm border-l-4 border-neutral-600 p-3 flex justify-between items-center opacity-60">
          <span className="text-xs text-white text-center">03. W. Van Aert</span>
          <span className="text-[10px] font-mono text-red-400 text-center">+1.2s</span>
        </div>
      </div>

      {/* Elevation Profile */}
      <div className="absolute right-6 bottom-48 w-64 h-32 bg-black/40 backdrop-blur-md rounded-2xl border border-white/10 overflow-hidden pointer-events-none z-10">
        <div className="absolute top-2 left-3 text-[10px] uppercase font-bold text-neutral-500 text-center">Course Profile</div>
        <svg className="w-full h-full pt-8" viewBox="0 0 256 128" preserveAspectRatio="none">
          <path d="M0 128 L0 100 Q40 90 80 110 T160 60 T256 20 L256 128 Z" fill="url(#grad)" />
          <defs>
            <linearGradient id="grad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" style={{stopColor:'rgb(249,115,22)', stopOpacity:0.4}} />
              <stop offset="100%" style={{stopColor:'rgb(249,115,22)', stopOpacity:0}} />
            </linearGradient>
          </defs>
          <circle cx="140" cy="70" r="4" fill="#fff" className="motion-safe:animate-pulse" />
        </svg>
      </div>

      {/* Main Telemetry */}
      <div className="absolute bottom-0 w-full h-40 bg-gradient-to-t from-black to-transparent flex justify-center items-end pb-8 gap-8 pointer-events-none z-10">
        <div className="flex flex-col items-center">
          <div className="text-[11px] uppercase tracking-[0.2em] font-bold text-neutral-500 mb-1">Distance</div>
          <div className="flex items-baseline gap-1">
            <span ref={distanceRef} className="text-6xl font-mono font-black tracking-tighter text-white">0.00</span>
            <span className="text-lg font-bold text-neutral-400 italic">KM</span>
          </div>
        </div>
        
        <div className="h-12 w-px bg-white/20 mb-3"></div>

        <div className="flex flex-col items-center">
          <div className="text-[11px] uppercase tracking-[0.2em] font-bold text-neutral-500 mb-1">Cadence</div>
          <div className="flex items-baseline gap-1">
            <span ref={cadenceRef} className="text-6xl font-mono font-black tracking-tighter text-white">0</span>
            <span className="text-lg font-bold text-neutral-400 italic">RPM</span>
          </div>
        </div>

        <div className="h-12 w-px bg-white/20 mb-3"></div>

        <div className="flex flex-col items-center">
          <div className="text-[11px] uppercase tracking-[0.2em] font-bold text-neutral-500 mb-1">Current Velocity</div>
          <div className="flex items-baseline gap-1">
            <span ref={speedRef} className="text-6xl font-mono font-black tracking-tighter text-white">0.0</span>
            <span className="text-lg font-bold text-neutral-400 italic">KM/H</span>
          </div>
        </div>
      </div>

      {/* Keyboard Hint */}
      <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center z-10 pt-48 opacity-60">
        <div className="bg-black/60 backdrop-blur-xl px-8 py-4 rounded-full border border-white/20 flex flex-col items-center gap-2">
          <div className="flex gap-2 items-center">
            <div className="px-2 py-1 bg-white text-black rounded font-mono font-bold text-xs uppercase">SPACE</div>
            <span className="text-sm font-medium uppercase tracking-widest text-white">to Pedal</span>
          </div>
          <div className="flex gap-4 items-center">
            <div className="flex gap-1">
              <div className="px-2 py-1 border border-white/40 text-white rounded font-mono font-bold text-xs">A</div>
              <div className="px-2 py-1 border border-white/40 text-white rounded font-mono font-bold text-xs flex items-center">D</div>
            </div>
            <span className="text-[10px] font-medium uppercase tracking-widest text-neutral-400">Steer</span>
          </div>
        </div>
        
        {/* WEBSERIAL BUTTON */}
        <button 
          onClick={connectSerial}
          className="mt-6 pointer-events-auto px-6 py-3 bg-sky-600/80 hover:bg-sky-500 backdrop-blur-md border border-white/20 text-white rounded-full font-bold tracking-widest text-xs uppercase transition-colors"
        >
          {serialConnected ? "Bike Connected" : "Connect Bike (WebSerial)"}
        </button>
      </div>

      {/* Footer */}
      <div className="absolute bottom-4 left-6 text-[9px] uppercase tracking-[0.3em] font-bold text-neutral-600 pointer-events-none z-10">
        Engine v0.8.2-alpha // Physics: True // Frame: 60fps
      </div>
    </div>
  );
}
