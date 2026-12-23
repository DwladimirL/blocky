// Ayuda de las pruebas de «Dibujar» (F16 · BL-T16-DIBUJAR): el control de verdad (`Dibujar`) sobre un modelo y una selección de verdad, con una cámara de Three en
// Node. La «escena» solo proyecta y lanza el rayo contra las mallas de las piezas: lo mismo que hace `Escena`, sin dibujar.
import { PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import { cargarCatalogo } from '../../../src/catalogo';
import { caraTocada, formaDePartida, puntoDeCara } from '../../../src/catalogo/malla/rasgos';
import type { Uid, Vec3 } from '../../../src/contratos/comunes';
import type { PuntoCara } from '../../../src/contratos/rasgos';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { grafoVacio } from '../../../src/contratos/vehiculo';
import { Dibujar } from '../../../src/editor/dibujo/controlador';
import { caraBajoRayo, enVehiculoM, rayoEnPieza } from '../../../src/editor/dibujo/marco';
import { EditorSeleccion } from '../../../src/editor/seleccion';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';

export const def = cargarCatalogo().obtener;
export const ANCHO = 1000;
export const ALTO = 800;

export const pieza = (uid: string, tipo = 'bloque', posicion: Vec3 = [0, 0.25, 0], mas: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: true, ...mas });
export const grafoDe = (...piezas: PiezaColocada[]): GrafoVehiculo => ({ ...grafoVacio('Prueba'), piezas });

export function montar(g: GrafoVehiculo, camara: Vec3 = [1.2, 1.1, 1.6], mira: Vec3 = [0, 0.25, 0]) {
  const cam = new PerspectiveCamera(50, ANCHO / ALTO, 0.01, 100);
  const mirar = (de: Vec3, a: Vec3 = mira) => {
    cam.position.set(...de);
    cam.lookAt(...a);
    cam.updateMatrixWorld(true);
  };
  mirar(camara);
  const modelo = new ModeloVehiculo();
  modelo.reemplazar(g);
  const pasosAntes = modelo.historial.indice;
  const ray = new Raycaster();
  const rayoPantalla = (x: number, y: number) => {
    ray.setFromCamera(new Vector2((x / ANCHO) * 2 - 1, 1 - (y / ALTO) * 2), cam);
    return { origen: ray.ray.origin.toArray() as Vec3, dir: ray.ray.direction.toArray() as Vec3 };
  };
  const mallaDe = (p: PiezaColocada) => {
    if (p.malla) return p.malla;
    const f = formaDePartida(p, def(p.tipo));
    return f.ok ? f.base : null;
  };
  const escena = {
    rayoPantalla,
    aPantalla: (q: Vec3 | Vector3) => {
      const v = (Array.isArray(q) ? new Vector3(...q) : q.clone()).project(cam);
      return { x: ((v.x + 1) / 2) * ANCHO, y: ((1 - v.y) / 2) * ALTO };
    },
    raycastPiezas: (x: number, y: number) => {
      let mejor: { pieza: Uid; d: number } | null = null;
      for (const p of modelo.vista.piezas as PiezaColocada[]) {
        const m = mallaDe(p);
        const t = m && caraBajoRayo(m, rayoEnPieza(p, rayoPantalla(x, y)));
        if (t && (!mejor || t.distanciaMm < mejor.d)) mejor = { pieza: p.uid, d: t.distanciaMm };
      }
      return mejor && { pieza: mejor.pieza, punto: new Vector3(), normal: new Vector3() };
    },
    asaBajo: () => null,
    lienzo: null as unknown as HTMLCanvasElement,
  };
  const sel = new EditorSeleccion(modelo, def);
  const avisos: string[] = [];
  const d: Dibujar = new Dibujar({
    sel,
    def,
    modelo,
    escena: escena as unknown as ConstructorParameters<typeof Dibujar>[0]['escena'],
    get manosLibres() {
      return sel.herramienta === null;
    },
    esperandoChoque: false,
    sincronizarPanel: () => void d.sincronizar(),
    aviso: (t) => avisos.push(t),
    abrirModelar: () => sel.abrirHerramienta('modelar'),
    aplicar: (g2, _piezas, nombre) => modelo.aplicarConNombre(g2, nombre),
  });
  const p = (uid: string) => (modelo.vista as GrafoVehiculo).piezas.find((x) => x.uid === uid) as PiezaColocada;
  const ev = (q: { x: number; y: number }, id = 1) => ({ ...q, id, principal: id === 1, dedo: true });
  /** El punto de la pantalla donde está un punto (mm) de la pieza. */
  const px = (uid: string, mm: Vec3) => escena.aPantalla(enVehiculoM(p(uid), mm));
  /** Un arrastre por puntos de la pantalla. */
  const arrastrar = (...qs: { x: number; y: number }[]) => {
    d.puntero('bajar', ev(qs[0]!));
    let de = qs[0]!;
    for (const a of qs.slice(1)) {
      const n = Math.max(2, Math.ceil(Math.hypot(a.x - de.x, a.y - de.y) / 5));
      for (let i = 1; i <= n; i++) d.puntero('mover', ev({ x: de.x + ((a.x - de.x) * i) / n, y: de.y + ((a.y - de.y) * i) / n }));
      de = a;
    }
    d.puntero('subir', ev(de));
  };
  const tocar = (q: { x: number; y: number }) => (d.puntero('bajar', ev(q)), d.puntero('subir', ev(q)));
  const abrir = (uid: string) => {
    sel.elegir({ tipo: 'pieza', pieza: uid });
    return d.abrir();
  };
  /** La cara de esa normal local, y dónde caen sus mm en la pantalla. */
  const cara = (uid: string, normal: Vec3) => {
    const m = mallaDe(p(uid))!;
    for (const c of m.caras) {
      const r = caraTocada(m, c.id);
      if (r.ok && r.cara.plano.normal.every((x, i) => Math.abs(x - normal[i]!) < 1e-3)) {
        const plano = r.cara.plano;
        return { plano, px: (uv: PuntoCara, h = 0) => px(uid, puntoDeCara(plano, uv, h)) };
      }
    }
    throw new Error(`sin cara ${normal}`);
  };
  /** Jala el asa del hondo de `de` a `a` mm (hacia adentro positivo), como el dedo. */
  const jalar = (asa: Parameters<Dibujar['empezarAsa']>[0], desde: { x: number; y: number }, hasta: { x: number; y: number }) => {
    d.empezarAsa(asa, desde.x, desde.y);
    for (let i = 1; i <= 8; i++) d.moverAsa(desde.x + ((hasta.x - desde.x) * i) / 8, desde.y + ((hasta.y - desde.y) * i) / 8);
  };
  return { pasos: () => modelo.historial.indice - pasosAntes, d, sel, modelo, avisos, p, px, ev, arrastrar, tocar, abrir, cara, jalar, mirar, escena };
}
