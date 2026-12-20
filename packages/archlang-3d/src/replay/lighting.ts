/** Optional daylight rig. Depth-based contact shading uses camera-space mm at any zoom. */
import {
  Color,
  DepthTexture,
  type DirectionalLight,
  HemisphereLight,
  LineSegments,
  Mesh,
  type MeshLambertMaterial,
  OrthographicCamera,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
  type DataTexture,
} from "three";
import type { ReplayNode } from "./payload.js";
import { floorUV, swatch } from "./finishes.js";
export interface Daylight {
  mode: "Architectural" | "Clay" | "Presentation";
  bearing: number;
  hour: number;
}

function ambientPass(renderer: WebGLRenderer, samples: number) {
  const target = new WebGLRenderTarget(1, 1, { samples, depthTexture: new DepthTexture(1, 1) });
  const plane = new PlaneGeometry(2, 2);
  const lens = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const scene = new Scene();
  const shader = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      picture: { value: target.texture },
      depthImage: { value: target.depthTexture },
      clip: { value: new Vector3() },
      sky: { value: 0 },
    },
    vertexShader: `varying vec2 vUv;
   void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader: `
   uniform sampler2D picture,depthImage;
   uniform vec3 clip;
   uniform float sky;
   varying vec2 vUv;
   float depthAt(vec2 uv){
     float d=texture2D(depthImage,uv).r;
     return clip.x*clip.y/(clip.y-d*(clip.y-clip.x));
   }
   void main(){
     float z=depthAt(vUv);
     vec3 rgb=texture2D(picture,vUv).rgb;
     float occ=0.;
     if(z < clip.y*.99999){
       vec2 size=vec2(textureSize(picture,0));
       float scale=clip.z*size.y/max(z,1.);
       // Opposite taps cancel the slope of a continuous surface. Limit the
       // depth difference to avoid dark halos from distant silhouettes.
       for(int i=0;i<7;i++){
         float k=float(i);
         float radius=clamp(scale*(24.+k*30.),1.5,54.);
         vec2 off=vec2(cos(k*2.4),sin(k*2.4))*radius/size;
         float a=z-depthAt(vUv+off);
         float b=z-depthAt(vUv-off);
         vec2 gap=vec2(a,b);
         vec2 bend=gap/sqrt(gap*gap+vec2(pow(radius/scale,2.)));
         bend*=1.-smoothstep(vec2(110.),vec2(460.),abs(gap));
         occ+=max(0.,bend.x+bend.y-.045);
       }
       rgb*=1.-min(.42,occ*.064);
     }else if(sky>0.){
       rgb=mix(vec3(.99,.93,.83),vec3(.54,.74,.93),smoothstep(.28,1.,vUv.y));
     }
     gl_FragColor=vec4(rgb,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
   }`,
  });
  scene.add(new Mesh(plane, shader));
  return {
    draw(world: Scene, camera: PerspectiveCamera, day: boolean) {
      const { width, height } = renderer.domElement;
      target.setSize(width, height);
      shader.uniforms.clip!.value.set(camera.near, camera.far, 0.5 * camera.projectionMatrix.elements[5]!);
      shader.uniforms.sky!.value = Number(day);
      renderer.setRenderTarget(target);
      try {
        renderer.render(world, camera);
      } finally {
        renderer.setRenderTarget(null);
      }
      renderer.render(scene, lens);
    },
    dispose() {
      target.dispose();
      plane.dispose();
      shader.dispose();
    },
  };
}

export function lighting(
  renderer: WebGLRenderer,
  scene: Scene,
  key: DirectionalLight,
  fill: DirectionalLight,
  solids: Mesh[],
  nodes: ReplayNode[],
  mid: Vector3,
  radius: number,
  ground?: Mesh,
) {
  const hemi = scene.children.find((c) => c instanceof HemisphereLight)! as HemisphereLight;
  const originals = [key, fill, hemi].map((l) => ({
    light: l,
    intensity: l.intensity,
    color: l.color.clone(),
    position: l.position.clone(),
  }));
  const surfaces = [...solids, ...(ground ? [ground] : [])].map((mesh) => ({
    mesh,
    mat: mesh.material as MeshLambertMaterial,
  }));
  const finishes = new Map(nodes.map((n) => [n.key, n.finish]));
  const lines: LineSegments[] = [];
  scene.traverse((obj) => {
    if (obj instanceof LineSegments) lines.push(obj);
  });
  const maps = new Map<string, DataTexture>();
  let mode: Daylight["mode"] = "Architectural";
  let pass: ReturnType<typeof ambientPass> | undefined;
  let samples = 0;
  const glass = new Map<Mesh, MeshLambertMaterial>();
  const colors = new Map<Mesh, Color>();
  for (const { mesh, mat } of surfaces) colors.set(mesh, mat.color.clone());
  function materials(next: Daylight["mode"]) {
    const day = next === "Presentation";
    for (const line of lines) if (!Array.isArray(line.material)) line.material.visible = next === "Architectural";
    for (const { mesh, mat } of surfaces) {
      mesh.material = mat;
      const pane = mat.transparent && mat.opacity > 0 && mesh !== ground;
      mesh.castShadow = mesh !== ground && !pane && next !== "Architectural";
      mesh.receiveShadow = next !== "Architectural";
      mat.color.copy(colors.get(mesh)!);
      mat.map = null;
      if (next === "Clay" && !pane) mat.color.setHex(mesh === ground ? 0xe1ded6 : 0xf6f3ea);
      const finish = finishes.get(mesh.parent?.name ?? "");
      if (day && finish && ["tile", "timber", "stone", "deck", "paving"].includes(finish)) {
        floorUV(mesh);
        if (!maps.has(finish)) maps.set(finish, swatch(finish));
        mat.map = maps.get(finish)!;
      }
      if (day && pane) {
        if (!glass.has(mesh)) {
          const sheen = mat.clone();
          sheen.opacity = 0.32;
          sheen.depthWrite = false;
          // Fresnel reflection of a soft sky/ground horizon on the glass.
          sheen.onBeforeCompile = (program) => {
            program.fragmentShader = program.fragmentShader.replace(
              "#include <opaque_fragment>",
              `
           vec3 eye=normalize(vViewPosition);
           vec3 mirrored=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
           float rim=pow(1.-abs(dot(normal,eye)),4.);
           vec3 reflection=mix(vec3(.45,.37,.29),vec3(.66,.87,1.),smoothstep(-.05,.24,mirrored.y));
           outgoingLight=mix(outgoingLight,reflection,.55+.4*rim);
           diffuseColor.a+=.46*rim;
           #include <opaque_fragment>`,
            );
          };
          glass.set(mesh, sheen);
        }
        mesh.material = glass.get(mesh)!;
      }
      mat.needsUpdate = true;
    }
  }
  let exposure = 1;
  function configure({ mode: next, bearing, hour }: Daylight) {
    if (next !== mode) materials(next);
    mode = next;
    const enhanced = mode !== "Architectural";
    key.castShadow = renderer.shadowMap.enabled = enhanced;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = enhanced;
    if (!enhanced) {
      for (const { light, color, intensity, position } of originals) {
        light.color.copy(color);
        light.intensity = intensity;
        light.position.copy(position);
      }
      exposure = renderer.toneMappingExposure = 1;
      key.target.position.setScalar(0);
      key.target.removeFromParent();
      key.target.updateMatrixWorld();
      pass?.dispose();
      pass = undefined;
      return;
    }
    const day = mode === "Presentation";
    const altitude = 0.13 + 0.97 * Math.sin((Math.PI * (hour - 6)) / 12);
    const azimuth = (bearing * Math.PI) / 180 + ((hour - 12) * Math.PI) / 14;
    const c = Math.cos(altitude);
    key.target.position.copy(mid);
    scene.add(key.target);
    key.position
      .set(Math.sin(azimuth) * c, Math.sin(altitude), -Math.cos(azimuth) * c)
      .multiplyScalar(2 * radius)
      .add(mid);
    key.color.setHex(day ? 0xffc18c : 0xfff9ee).lerp(new Color(0xfffaf4), Math.sin(altitude));
    key.intensity = (day ? 2.95 : 2.35) * (0.58 + 0.42 * Math.sin(altitude));
    fill.intensity = 0.62;
    hemi.intensity = day ? 2.03 : 2.35;
    const shadow = key.shadow;
    shadow.mapSize.setScalar(Math.min(renderer.capabilities.maxTextureSize, 2048));
    shadow.radius = day ? 2.35 : 3.6;
    shadow.bias = -0.00012;
    shadow.normalBias = Math.max(2, radius / 3400);
    Object.assign(shadow.camera, {
      left: -radius,
      right: radius,
      bottom: -radius,
      top: radius,
      near: 1,
      far: 4 * radius,
    });
    shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.type = PCFShadowMap;
  }
  return {
    configure,
    animate(indoor: boolean, dt: number) {
      const target = mode === "Presentation" && indoor ? 1.22 : 1;
      exposure += (target - exposure) * (1 - Math.exp(-dt / 125));
      if (Math.abs(target - exposure) < 0.002) exposure = target;
      renderer.toneMappingExposure = exposure;
      return exposure !== target;
    },
    draw(camera: OrthographicCamera | PerspectiveCamera, movingCamera = false) {
      if (mode === "Architectural" || !(camera instanceof PerspectiveCamera)) return renderer.render(scene, camera);
      const { width, height } = renderer.domElement;
      const count = movingCamera || width * height > 3_000_000 ? 0 : Math.min(4, renderer.capabilities.maxSamples);
      if (!pass || samples !== count) {
        pass?.dispose();
        samples = count;
        pass = ambientPass(renderer, count);
      }
      pass.draw(scene, camera, mode === "Presentation");
    },
    dispose() {
      pass?.dispose();
      key.shadow.dispose();
      for (const map of maps.values()) map.dispose();
      for (const mat of glass.values()) mat.dispose();
    },
  };
}
