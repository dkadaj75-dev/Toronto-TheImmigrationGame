// highlight.ts — the soft outline and name of the thing under the pointer or behind the open menu.

import * as THREE from 'three';

const VERTEX = `
#include <common>
#include <skinning_pars_vertex>
uniform float width;
uniform vec2 view;
void main() {
  #include <skinbase_vertex>
  #include <beginnormal_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  vec2 away = (projectionMatrix * vec4(normalMatrix * objectNormal, 0.0)).xy;
  gl_Position.xy += normalize(away + 1e-6) * width * 2.0 / view * gl_Position.w;
}`;
const FRAGMENT = `
uniform vec3 color;
void main() {
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}`;

/** Draws the back of every mesh a few pixels larger behind it: a line around the whole thing. */
export class Outline {
  private readonly material: THREE.ShaderMaterial;
  private shells: THREE.Mesh[] = [];
  target: THREE.Object3D | null = null;

  constructor(color: THREE.ColorRepresentation, widthPx = 2.5) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.BackSide,
      uniforms: { color: { value: new THREE.Color(color) }, width: { value: widthPx }, view: { value: new THREE.Vector2(1, 1) } },
    });
  }

  show(target: THREE.Object3D | null): void {
    if (target === this.target) return;
    for (const shell of this.shells) shell.removeFromParent();
    this.shells = [];
    this.target = target;
    if (!target) return;
    this.material.uniforms.view.value.set(window.innerWidth, window.innerHeight);
    const meshes: THREE.Mesh[] = [];
    target.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (mesh.isMesh && mesh.visible && node.name !== 'floor-shade' && mesh.geometry.attributes.normal && !isPicture(mesh)) meshes.push(mesh);
    });
    for (const mesh of meshes) {
      const shell = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? this.skinnedShell(mesh as THREE.SkinnedMesh) : new THREE.Mesh(mesh.geometry, this.material);
      shell.userData.outline = true;
      shell.raycast = () => {};
      mesh.add(shell);
      this.shells.push(shell);
    }
  }

  private skinnedShell(mesh: THREE.SkinnedMesh): THREE.Mesh {
    const shell = new THREE.SkinnedMesh(mesh.geometry, this.material);
    shell.bind(mesh.skeleton, mesh.bindMatrix);
    shell.frustumCulled = false;
    return shell;
  }
}

/** Fire, puddles and other flat pictures have no outline worth drawing. */
function isPicture(mesh: THREE.Mesh): boolean {
  const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
  return material.transparent && mesh.geometry.type === 'PlaneGeometry';
}

/** A small label that follows the mouse. */
export class HoverName {
  private readonly label = document.createElement('div');

  constructor(parent: HTMLElement = document.body) {
    this.label.className = 'hover-name';
    this.label.hidden = true;
    this.label.setAttribute('aria-hidden', 'true');
    parent.appendChild(this.label);
  }

  show(text: string | null, x = 0, y = 0): void {
    this.label.hidden = !text;
    if (!text) return;
    if (this.label.textContent !== text) this.label.textContent = text;
    const right = x + 18 + this.label.offsetWidth > window.innerWidth;
    this.label.style.transform = `translate(${Math.round(right ? x - 12 - this.label.offsetWidth : x + 18)}px, ${Math.round(y + 14)}px)`;
  }
}
