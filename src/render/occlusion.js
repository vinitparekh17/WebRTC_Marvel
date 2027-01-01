// Is the car the caption names really visible? Scenery (posts, boards, trees, fences) has no cheap CPU model, so the finished depth buffer is asked:
// ten points on the named cars are compared with what was drawn there, in a 10x1 pass read back asynchronously (no stall), a few times a second.
import * as THREE from 'three';
const PTS = [[0, 0.55, 2.1], [0, 0.6, -2.1], [0.85, 0.5, 0.2], [-0.85, 0.5, 0.2], [0, 0.85, -0.4]], N = PTS.length * 2;
export function createOcclusion({ renderer }) {
  const pts = Array.from({ length: N }, () => new THREE.Vector4()), rt = new THREE.WebGLRenderTarget(N, 1, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), out = new Uint8Array(N * 4), v = new THREE.Vector3();
  const mat = new THREE.ShaderMaterial({ uniforms: { tG: { value: null }, pts: { value: pts } }, depthTest: false, depthWrite: false, toneMapped: false, fog: false, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `precision highp float; uniform sampler2D tG; uniform vec4 pts[${N}]; void main(){ vec4 p=pts[int(gl_FragCoord.x)]; float z=textureLod(tG,p.xy,0.).w; gl_FragColor=vec4(p.w,p.w*step(z,p.z-3.4),0.,1.); }` }); // blocked = something at least 3.4 m nearer than the point
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), m = new THREE.Mesh(tri, mat); m.frustumCulled = false; scene.add(m); let busy = false, n = 0;
  const load = (camera, cars) => { let any = false; for (let i = 0; i < N; i++) { const c = cars[i < PTS.length ? 0 : 1], p = PTS[i % PTS.length], q = pts[i]; q.set(0, 0, 0, 0); if (!c) continue; v.set(...p).applyQuaternion(c.renderQuat).add(c.renderPos).applyMatrix4(camera.matrixWorldInverse); const z = -v.z; if (z < 1) continue; v.applyMatrix4(camera.projectionMatrix); if (Math.abs(v.x) > 0.95 || Math.abs(v.y) > 0.95) continue; q.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, z, 1); any = true; } return any; };
  const sum = () => { let worst = 0; for (let k = 0; k < 2; k++) { let a = 0, b = 0; for (let i = 0; i < PTS.length; i++) { a += out[(k * PTS.length + i) * 4]; b += out[(k * PTS.length + i) * 4 + 1]; } if (a) worst = Math.max(worst, b / a); } return worst; };
  const draw = (tex) => { mat.uniforms.tG.value = tex; const old = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(old); renderer.autoClear = ac; };
  return {
    /** Ask about the frame just drawn; the answer reaches the film a frame or two later. */
    ask(view, tex) { const st = view.film?.state; if (!st || busy || ++n % 5 || st.kind === 'crane' || st.kind === 'board' || st.kind === 'rear') return; if (!load(view.camera, [st.car, st.rival])) return; const shotN = st.n; draw(tex); busy = true; renderer.readRenderTargetPixelsAsync(rt, 0, 0, N, 1, out).then(() => { busy = false; if (st.n === shotN) view.film.occluded(sum()); }, () => { busy = false; }); },
    /** Blocking version for tools. */
    now(camera, cars, tex) { if (!load(camera, cars)) return 1; draw(tex); renderer.readRenderTargetPixels(rt, 0, 0, N, 1, out); return sum(); },
  };
}
