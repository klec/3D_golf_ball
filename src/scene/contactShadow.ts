import { Mesh, PlaneGeometry, ShaderMaterial } from 'three';

/**
 * Analytic soft shadow: the ball is a sphere that never moves, so its occlusion
 * on the floor is radially symmetric and needs no shadow map.
 */
export function createContactShadow(): Mesh {
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vPos;
      void main() {
        vPos = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vPos;
      void main() {
        float r = length(vPos);
        float soft = 0.42 * (1.0 - smoothstep(0.15, 1.05, r));
        float contact = 0.4 * exp(-r * r * 7.0);
        gl_FragColor = vec4(vec3(0.0), soft + contact);
      }`,
  });
  const shadow = new Mesh(new PlaneGeometry(2.8, 2.8), material);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -1.0;
  return shadow;
}
