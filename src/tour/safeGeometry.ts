import * as THREE from "three";

/** Expand packed attributes before baking transforms; integer positions overflow. */
export function floatGeometry(source: THREE.BufferGeometry) {
  const geometry = source.index ? source.toNonIndexed() : source.clone();
  for (const key of Object.keys(geometry.attributes)) {
    const attribute = geometry.getAttribute(key);
    if (attribute.array instanceof Float32Array && !("isInterleavedBufferAttribute" in attribute)) continue;
    const values = new Float32Array(attribute.count * attribute.itemSize);
    for (let i = 0; i < attribute.count; i++) {
      for (let c = 0; c < attribute.itemSize; c++) values[i * attribute.itemSize + c] = attribute.getComponent(i, c);
    }
    geometry.setAttribute(key, new THREE.Float32BufferAttribute(values, attribute.itemSize));
  }
  return geometry;
}