import * as T from "three";

type Record = {
  object: T.Mesh;
  previous: T.Matrix4;
  material: T.Material | T.Material[];
  stableAfter: number;
  cached: boolean;
  version: number;
  visible: boolean;
};

/** Reuse opaque color AND depth for a stationary view. Live water, weather,
 * traffic and doors still render normally and depth-test against the house. */
export class StillViewCache {
  private readonly target = new T.WebGLRenderTarget(1, 1, {
    depthBuffer: true,
    type: T.UnsignedByteType,
  });
  private readonly screen = new T.Scene();
  private readonly lens = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly records: Record[] = [];
  private readonly known = new WeakSet<T.Object3D>();
  private readonly view = new T.Matrix4();
  private readonly combined = new T.Matrix4();
  private readonly size = new T.Vector2();
  private valid = false;
  private lastMove = 0;
  private scanAt = 0;
  private signature = "";
  active = false;

  constructor(private scene: T.Scene) {
    this.target.depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType);
    const mat = new T.ShaderMaterial({
      uniforms: {
        image: { value: this.target.texture },
        depthTex: { value: this.target.depthTexture },
      },
      vertexShader:
        "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}",
      fragmentShader: `uniform sampler2D image,depthTex;varying vec2 vUv;
        // The cached render is already tone-mapped / output-encoded. Applying
        // those chunks a second time darkens it and can create 1-pixel seams.
        void main(){gl_FragColor=texture2D(image,vUv);gl_FragDepth=texture2D(depthTex,vUv).r;}`, 
      depthTest: true,
      depthWrite: true,
      depthFunc: T.AlwaysDepth,
      toneMapped: false,
    });
    this.screen.add(new T.Mesh(new T.PlaneGeometry(2, 2), mat));
  }
  invalidate() {
    this.valid = false;
    this.lastMove = performance.now();
    this.active = false;
  }
  private scan(now: number) {
    this.scene.traverse((o) => {
      if (this.known.has(o)) return;
      this.known.add(o);
      // Camera layer zero remains untouched for ordinary renders and photos.
      o.layers.enable(1);
      o.layers.enable(2);
      const m = o as T.Mesh;
      if (!m.isMesh) {
        if (
          (o as T.Points).isPoints ||
          (o as T.Sprite).isSprite ||
          (o as T.Line).isLine
        )
          o.layers.disable(1);
        return;
      }
      const mat = m.material as T.MeshStandardMaterial;
      if (
        Array.isArray(mat) ||
        !mat ||
        mat.transparent ||
        !mat.depthWrite ||
        m.type === "Reflector" ||
        (mat as unknown as T.ShaderMaterial).isShaderMaterial ||
        m.morphTargetInfluences ||
        mat.userData.sign
      ) {
        m.layers.disable(1);
        return;
      }
      // The transforms of doors, swing seats and actors are monitored even
      // when they are stationary; movement invalidates their previous depth.
      this.records.push({
        object: m,
        previous: m.matrixWorld.clone(),
        material: m.material,
        stableAfter: now + 500,
        cached: false,
        version: -1,
        visible: m.visible,
      });
      m.layers.disable(1);
      this.valid = false;
    });
    this.scanAt = now + 2000;
  }
  draw(r: T.WebGLRenderer, camera: T.PerspectiveCamera, key: string) {
    const now = performance.now();
    this.active = false;
    camera.updateMatrixWorld();
    this.combined.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    r.getDrawingBufferSize(this.size);
    if (
      !this.view.equals(this.combined) ||
      key !== this.signature ||
      this.target.width !== this.size.x ||
      this.target.height !== this.size.y
    ) {
      this.invalidate();
      this.view.copy(this.combined);
      this.signature = key;
      if (
        this.target.width !== this.size.x ||
        this.target.height !== this.size.y
      )
        this.target.setSize(this.size.x, this.size.y);
    }
    if (now - this.lastMove < 420) {
      r.render(this.scene, camera);
      return;
    }
    this.scene.updateMatrixWorld();
    if (now >= this.scanAt) this.scan(now);
    for (const rec of this.records) {
      const m = rec.object,
        material = m.material as T.MeshStandardMaterial;
      const version =
        material.version +
        (material.map?.version ?? 0) +
        ((m as T.InstancedMesh).instanceMatrix?.version ?? 0) +
        ((m.geometry.attributes.bakedTransport as T.BufferAttribute | undefined)
          ?.version ?? 0);
      if (
        !rec.previous.equals(m.matrixWorld) ||
        rec.material !== m.material ||
        rec.visible !== m.visible ||
        rec.version !== version
      ) {
        if (rec.cached) this.valid = false;
        rec.previous.copy(m.matrixWorld);
        rec.material = m.material;
        rec.visible = m.visible;
        rec.version = version;
        rec.stableAfter = now + 750;
      }
      const cacheable = now >= rec.stableAfter;
      if (cacheable !== rec.cached) {
        this.valid = false;
        rec.cached = cacheable;
        if (cacheable) {
          m.layers.enable(1);
          m.layers.disable(2);
        } else {
          m.layers.disable(1);
          m.layers.enable(2);
        }
      }
    }
    const mask = camera.layers.mask,
      clear = r.autoClear;
    try {
      if (!this.valid) {
        camera.layers.set(1);
        r.setRenderTarget(this.target);
        r.autoClear = true;
        r.render(this.scene, camera);
        r.setRenderTarget(null);
        this.valid = true;
      }
      r.autoClear = true;
      r.render(this.screen, this.lens);
      camera.layers.set(2);
      r.autoClear = false;
      r.render(this.scene, camera);
      this.active = true;
    } finally {
      r.setRenderTarget(null);
      r.autoClear = clear;
      camera.layers.mask = mask;
    }
  }
  dispose() {
    this.target.dispose();
    this.target.depthTexture?.dispose();
    const m = this.screen.children[0] as T.Mesh<T.BufferGeometry, T.Material>;
    m.geometry.dispose();
    m.material.dispose();
  }
}
