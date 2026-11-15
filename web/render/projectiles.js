import * as THREE from 'three';
// The projectile buffer holds every segment in flight: it is reallocated to
// the size a frame needs whenever that frame has more segments than it holds,
// so no shot is dropped past a fixed pool.
const projGeom = new THREE.BufferGeometry();
projGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
const projMat = new THREE.LineBasicMaterial({ color: 0xfff5d6, transparent: true, opacity: 0.85 });
export const projLines = new THREE.LineSegments(projGeom, projMat);
projLines.frustumCulled = false;
projGeom.setDrawRange(0, 0);
export function setProjectiles(segs) {
  // Each segment is the x, y, z of its two ends; the buffer holds them end to end.
  const coordinates = segs.flat();
  if (projGeom.attributes.position.array.length < coordinates.length) {
    // Release the uploaded old attribute before replacing its owner.
    // Three registers the same geometry again on the next render.
    projGeom.dispose();
    projGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(coordinates.length), 3));
  }
  const position = projGeom.attributes.position;
  position.array.set(coordinates);
  position.needsUpdate = true;
  projGeom.setDrawRange(0, coordinates.length / position.itemSize);
}
