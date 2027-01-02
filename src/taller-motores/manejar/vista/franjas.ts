// Taller de motores (F21) · «Manejar»: las franjas antes de cada curva (optical speed bars). Pintura blanca de lado a lado, cada vez más juntas; la que vas a cruzar más rápido de lo que se debe se ve ámbar,
// y roja si te pasas de mucho. Un solo dibujo para toda la vuelta; los espejos no las pintan.
import * as THREE from 'three';
import type { Franja } from '../orilla';
import { CAPA_SENALES } from './senales';

/** Lo ancha de lado a lado y lo larga, en metros, y cuánto flota sobre el asfalto. */
const MIDE = { medioM: 3.36, largoM: 0.45, altoM: 0.008 } as const;
const COLUMNAS = [-1, -0.5, 0, 0.5, 1] as const;

export class Franjas {
  readonly malla: THREE.Mesh;
  /** Lo que lleva el carro, en m/s. */
  private readonly voy = { value: 0 };

  constructor(cosas: readonly Franja[], sobre: (sM: number, lM: number, altoM: number) => readonly number[]) {
    const P: number[] = [];
    const D: number[] = [];
    const C: number[] = [];
    const I: number[] = [];
    for (const [k, { sM, debeMs }] of cosas.entries()) {
      const i = P.length / 3;
      // Gastadas por las llantas, unas más que otras.
      const tono = 0.84 + 0.16 * Math.abs(Math.sin(k * 7.3));
      for (const s of [sM, sM + MIDE.largoM])
        for (const l of COLUMNAS) {
          P.push(...sobre(s, l * MIDE.medioM, MIDE.altoM));
          D.push(debeMs);
          C.push(tono, tono, tono);
        }
      const n = COLUMNAS.length;
      for (let j = 0; j < n - 1; j++) I.push(i + j, i + n + j, i + j + 1, i + j + 1, i + n + j, i + n + j + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.setAttribute('debe', new THREE.Float32BufferAttribute(D, 1));
    g.setIndex(I);
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ color: '#c9c6bb', vertexColors: true, roughness: 0.62, envMapIntensity: 0.6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    m.customProgramCacheKey = () => 'franjas';
    m.onBeforeCompile = (h) => {
      h.uniforms.voy = this.voy;
      h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\nattribute float debe;\nvarying float vDebe;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDebe = debe;');
      h.fragmentShader = h.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float voy;\nvarying float vDebe;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { float pasa = voy / vDebe - 1.0; float avisa = smoothstep( 0.03, 0.1, pasa );
            vec3 tono = mix( vec3( 0.95, 0.43, 0.02 ), vec3( 0.9, 0.05, 0.02 ), smoothstep( 0.1, 0.26, pasa ) );
            diffuseColor.rgb = mix( diffuseColor.rgb, tono, avisa ); totalEmissiveRadiance += tono * 0.55 * avisa; }`);
    };
    this.malla = new THREE.Mesh(g, m);
    this.malla.receiveShadow = true;
    this.malla.layers.set(CAPA_SENALES);
  }

  /** `velMs`: lo que lleva el carro. */
  cuadro(velMs: number, se: boolean): void {
    this.malla.visible = se;
    this.voy.value = Math.max(0, velMs);
  }

  dispose(): void {
    this.malla.geometry.dispose();
    (this.malla.material as THREE.Material).dispose();
  }
}
