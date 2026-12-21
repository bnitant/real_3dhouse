import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import * as T from 'three';

const bundle = await build({
  entryPoints: ["src/tour/visibility.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const { makeAntiportals, fullyHidden, ViewCuller } = await import(
  "data:text/javascript;base64," +
    Buffer.from(bundle.outputFiles[0].contents).toString("base64")
);
const eye = [0, 1.65, 5];
const wall = (min, max) => ({ min, max, color: [1, 1, 1] });
test('occlusion applies to the viewer, not the reflection camera',()=>{
  const root=new T.Group(),prop=new T.Mesh(new T.BoxGeometry(.4,.6,.4));
  prop.position.set(0,1,-2);prop.userData.staticBounds=true;root.add(prop);
  const culler=new ViewCuller(root,[wall([-2,0,-.2],[2,3,0])]);
  const eye=new T.PerspectiveCamera(60,1,.1,100);eye.position.set(0,1,5);eye.lookAt(prop.position);culler.update(eye);
  const frustum=(c)=>new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse));
  assert.equal(prop.intersectsFrustum(frustum(eye)),false);
  const mirror=eye.clone();mirror.position.set(2,1,-4);mirror.lookAt(prop.position);mirror.updateMatrixWorld();
  assert.equal(prop.intersectsFrustum(frustum(mirror)),true);
});
test("a complete opaque wall blocks a prop, but not a prop in front", () => {
  const portal = makeAntiportals([wall([-2, 0, -0.2], [2, 3, 0])], eye);
  assert.equal(fullyHidden([-0.4, 0.5, -3], [0.4, 2, -2], eye, portal), true);
  assert.equal(fullyHidden([-0.4, 0.5, 1], [0.4, 2, 2], eye, portal), false);
});
test("doorways, windows, silhouettes and the stair opening remain visible", () => {
  const portal = makeAntiportals(
    [
      wall([-3, 0, -0.2], [-0.6, 3, 0]),
      wall([0.6, 0, -0.2], [3, 3, 0]),
      wall([-0.6, 2.45, -0.2], [0.6, 3, 0]),
    ],
    eye,
  );
  assert.equal(fullyHidden([-0.2, 1, -1], [0.2, 2, -0.5], eye, portal), false);
  assert.equal(fullyHidden([0.55, 1, -1], [1.2, 2, -0.5], eye, portal), false);
  assert.equal(fullyHidden([1.2, 1, -1], [1.6, 1.9, -0.5], eye, portal), true);
  const rooftop = [0, 6, 0],
    slabs = makeAntiportals(
      [wall([-4, 2.8, -5], [-1, 3, 5]), wall([1, 2.8, -5], [4, 3, 5])],
      rooftop,
    );
  assert.equal(
    fullyHidden([-0.2, 0, -0.2], [0.2, 1, 0.2], rooftop, slabs),
    false,
  );
});
test("teleporting behind the wall immediately restores the prop", () => {
  const eye = [0, 1, -4],
    portals = makeAntiportals([wall([-2, 0, -0.2], [2, 3, 0])], eye);
  assert.equal(fullyHidden([-0.4, 0.5, -3], [0.4, 2, -2], eye, portals), false);
});
