// `src/render/escena/` · lo que se marca sobre las piezas: diagnóstico, avisos, capa de esfuerzo, daño y lo suelto.
import { BackSide, BufferGeometry, CanvasTexture, RingGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, Points, PointsMaterial, SRGBColorSpace, MeshBasicMaterial, MeshToonMaterial, PerspectiveCamera, Sprite, SpriteMaterial, Vector3, Box3, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Uid } from '../../contratos/comunes';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { type BuscarDef, cajaVehiculo } from '../../vehiculo/geometria';
import { materialRayado, type PinturaCapa } from '../capa-esfuerzo-material';
import { ESCALA_CONTORNO_MARCADO, firmaDeMarcas, marcasDeDiagnostico, type MarcaPieza } from '../marcas-diagnostico';
import type { Diagnostico } from '../../contratos/diagnostico';
import { type Marcada, marcarMaterial } from '../estudio/materiales';
import { token, type Marcas, type FilaInsigniaDano } from './comun';
import { pintada } from './formas';
import { EscenaMundo } from './mundo';

/**
 * BL-VR-19: las filas de la hoja «Daño de la prueba» abierta (`.bl-hoja-dano`, de `src/ui/resumen-dano.ts`), con el número que muestra cada una. Vacío si la
 * hoja no está o está cerrada: las insignias solo salen con «Ver» (DA2).
 */
export function filasDeHojaDano(raiz: ParentNode | null = typeof document === 'undefined' ? null : document): FilaInsigniaDano[] {
  const hoja = raiz?.querySelector<HTMLElement>('.bl-hoja-dano');
  if (!hoja || hoja.hidden || !hoja.isConnected) return [];
  const filas: FilaInsigniaDano[] = [];
  hoja.querySelectorAll<HTMLElement>('.bl-dano-fila[data-pieza]').forEach((li, i) => {
    const n = Number(li.querySelector('.bl-dano-n')?.textContent ?? '') || i + 1;
    filas.push({ pieza: li.dataset.pieza!, n });
  });
  return filas;
}

/** El lado de la insignia «!», en m, y su parte de la medida del medio de la pieza: 0,34 m en un bloque de 0,5 m o en algo mayor, y menos en una pieza chica (BL-VR-30). */
const LADO_INSIGNIA_M = 0.34;

const INSIGNIA_DE_LA_PIEZA = 0.68;

/** El lado del disco de una unión rota entre dos piezas grandes, en m. */
export const LADO_UNION_ROTA_M = 0.22;

/** El lado del número de una fila de la hoja del daño, en m. */
const LADO_NUMERO_M = 0.3;

/** Lo menos y lo más que ocupa del alto de la pantalla. */
const MINIMO_INSIGNIA = 0.022;

const TOPE_INSIGNIA = 0.07;

/** El lado de la placa de una pieza suelta, en px. */
const LADO_PLACA_SUELTA_PX = 26;

export abstract class EscenaMarcas extends EscenaMundo {
  /** Las piezas de un motor armado que se soltaron: van en el color de «no se puede» y marcadas. Una lista vacía las devuelve a su color. */
  marcarSueltasDelMotor(uids: readonly Uid[]): void {
    const antes = this.sueltasMotor;
    this.sueltasMotor = new Set(uids);
    for (const uid of new Set([...antes, ...uids])) this.repintar(uid);
  }

  /**
   * BL-VR-19 (`Dano.md` DA2): pone sobre cada pieza la insignia con el número de su fila en la hoja «Daño de la prueba» (`hud-bg` con el número en `hud-ink`).
   * `filas` null o vacío las quita. Una pieza que ya no tiene daño en el grafo (reparada) no lleva insignia. Sin `filas`, las lee de la hoja abierta.
   */
  ponerInsigniasDano(filas?: readonly FilaInsigniaDano[] | null): void {
    if (filas !== undefined) this.filasDano = filas;
    const lista = filas === undefined && this.filasDano === null ? filasDeHojaDano() : (this.filasDano ?? []);
    this.vaciar(this.insigniasDano);
    // Va dentro del vehículo del taller: se esconde con él en la prueba.
    if (this.insigniasDano.parent !== this.grupoTaller) this.grupoTaller.add(this.insigniasDano);
    const g = this.ultimoGrafo?.grafo;
    if (!g || lista.length === 0) return;
    const conDano = new Set(g.piezas.filter((p) => p.dano !== undefined).map((p) => p.uid));
    for (const u of g.uniones) if (u.rota === true) (conDano.add(u.a.pieza), conDano.add(u.b.pieza));
    const vistas = new Set<Uid>();
    for (const f of lista) {
      const m = this.mallas.get(f.pieza);
      if (!m || !m.visible || !conDano.has(f.pieza) || vistas.has(f.pieza)) continue;
      vistas.add(f.pieza);
      const caja = new Box3().setFromObject(m);
      const s = new Sprite(new SpriteMaterial({ map: this.texturaNumero(f.n), depthTest: false, transparent: true }));
      // El lado y lo que flota sobre la pieza, a su medida: en una chica, 30 cm taparían el motor.
      const lado = Math.min(LADO_NUMERO_M, this.ladoDeInsignia(m.geometry));
      s.position.set((caja.min.x + caja.max.x) / 2, caja.max.y + 0.73 * lado, (caja.min.z + caja.max.z) / 2);
      this.aLaMedida(s, lado);
      s.renderOrder = 21;
      s.name = 'bl-insignia-dano';
      s.userData.pieza = f.pieza;
      s.userData.n = f.n;
      this.insigniasDano.add(s);
    }
  }

  /** BL-VR-19: cuántas insignias numeradas del daño hay en la escena ahora (para las pruebas). */
  get insigniasDanoDibujadas(): number {
    return this.insigniasDano.children.length;
  }

  protected texturaNumero(n: number): CanvasTexture {
    const hecha = this.texturasNumero.get(n);
    if (hecha) return hecha;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    if (x) {
      x.fillStyle = token('--hud-bg', '#1a2026');
      x.beginPath();
      x.arc(32, 32, 29, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = token('--hud-ink', '#ffffff');
      x.font = '700 34px system-ui, sans-serif';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(String(n), 32, 34);
    }
    const t = new CanvasTexture(c);
    this.texturasNumero.set(n, t);
    return t;
  }

  /** El disco de la unión rota (`Dano.md`): `--diag-pasado` con borde `world-outline` y ✕ en `surface-raised`. Una textura para todas. */
  protected texturaUnionRota(): CanvasTexture {
    if (this.texturaRota) return this.texturaRota;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    if (x) {
      x.fillStyle = `#${this.colores.diagPasado!.getHexString()}`;
      x.strokeStyle = token('--world-outline', '#1a2026');
      x.lineWidth = 4;
      x.beginPath();
      x.arc(32, 32, 28, 0, Math.PI * 2);
      x.fill();
      x.stroke();
      x.strokeStyle = token('--surface-raised', '#ffffff');
      x.lineWidth = 7;
      x.lineCap = 'round';
      x.beginPath();
      x.moveTo(21, 21);
      x.lineTo(43, 43);
      x.moveTo(43, 21);
      x.lineTo(21, 43);
      x.stroke();
    }
    this.texturaRota = new CanvasTexture(c);
    return this.texturaRota;
  }

  /** El anillo doble de cada grupo suelto (blanco por dentro y `--world-outline` por fuera) y su placa: dos dibujos para todos. */
  protected marcarSueltas(grafo: GrafoVehiculo, def: BuscarDef, marcas: Marcas): void {
    this.anillosDibujados = 0;
    const cajas = (marcas.sueltas ?? []).flatMap((uids) => {
      const caja = cajaVehiculo({ ...grafo, piezas: grafo.piezas.filter((p) => uids.includes(p.uid)) }, def);
      return caja.isEmpty() ? [] : [caja];
    });
    if (!cajas.length) return;
    this.anillosDibujados = cajas.length;
    const anillos = this.mallaDeAnillos(cajas, marcas.sueloM ?? 0);
    anillos.name = 'bl-anillos-sueltas';
    const lugares = cajas.flatMap((c) => [(c.min.x + c.max.x) / 2, c.max.y + 0.06 + 0.12 * Math.min(1, c.max.y - c.min.y), (c.min.z + c.max.z) / 2]);
    const placas = new Points(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(lugares, 3)), new PointsMaterial({ map: this.texturaDeSuelta(), size: LADO_PLACA_SUELTA_PX, sizeAttenuation: false, transparent: true, depthTest: false }));
    placas.name = 'bl-placas-sueltas';
    placas.renderOrder = 12;
    this.grupoTaller.add(anillos, placas);
  }

  protected mallaDeAnillos(cajas: readonly Box3[], sueloM: number): Mesh {
    const partes = cajas.flatMap((c) => {
      const t = c.getSize(new Vector3());
      const radio = Math.hypot(t.x, t.z) / 2;
      const ancho = Math.min(0.05, 0.09 * radio);
      return [[radio + ancho, '#ffffff'] as const, [radio + 2.6 * ancho, token('--world-outline', '#1a2026')] as const].map(([r, color]) => {
        const g = new RingGeometry(r, r + ancho, 48).rotateX(-Math.PI / 2).translate((c.min.x + c.max.x) / 2, sueloM + 0.006, (c.min.z + c.max.z) / 2);
        return pintada(g, new Color(color));
      });
    });
    const malla = new Mesh(mergeGeometries(partes)!, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    for (const p of partes) p.dispose();
    malla.renderOrder = 2;
    return malla;
  }

  /** La placa cuadrada con la cadena abierta: por la forma no se confunde con el disco ✕ del daño, tampoco en gris. */
  protected texturaDeSuelta(): CanvasTexture {
    if (this.texturaSuelta) return this.texturaSuelta;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    if (x) {
      x.fillStyle = token('--surface-raised', '#ffffff');
      x.strokeStyle = token('--world-outline', '#1a2026');
      x.lineWidth = 4;
      x.beginPath();
      x.roundRect(4, 4, 56, 56, 10);
      x.fill();
      x.stroke();
      // Dos eslabones separados, en diagonal.
      x.strokeStyle = token('--ink', '#1a2026');
      x.lineWidth = 5;
      x.lineCap = 'round';
      x.translate(32, 32);
      x.rotate(-Math.PI / 4);
      for (const lado of [-1, 1]) {
        x.beginPath();
        x.moveTo(lado * 5, -7);
        x.lineTo(lado * 13, -7);
        x.arc(lado * 13, 0, 7, -Math.PI / 2, Math.PI / 2, lado < 0);
        x.lineTo(lado * 5, 7);
        x.stroke();
      }
    }
    this.texturaSuelta = new CanvasTexture(c);
    this.texturaSuelta.colorSpace = SRGBColorSpace;
    return this.texturaSuelta;
  }

  /**
   * Resalta piezas en la prueba (avisos de mecanismo, D-35): amarillo desde que el mecanismo usa lo que puede, rojo si no llega. Cada llamada reemplaza
   * a la anterior; una lista vacía apaga todo. El color base de cada pieza se guarda al armarla.
   */
  resaltarManejo(piezas: { uid: Uid; nivel: 'amarillo' | 'rojo' }[]): void {
    const nuevo = new Map(piezas.map((p) => [p.uid, p.nivel] as const));
    const antes = this.resaltadas;
    this.resaltadas = nuevo;
    for (const uid of new Set([...antes.keys(), ...nuevo.keys()])) {
      if (antes.get(uid) === nuevo.get(uid)) continue;
      this.repintar(uid);
    }
  }

  /**
   * Marca en la escena lo que dice un diagnóstico (D-35, D-45): amarillo desde el 80 %, rojo al pasar, y el causante con la insignia «!» además.
   * `null` quita todas las marcas. Sirve igual al taller (estimado) y a la prueba (en vivo): busca cada pieza por su `uid`, esté en el cuerpo que esté.
   * Solo repinta cuando algo cambia, así que se puede llamar en cada cuadro.
   */
  marcarPiezas(d: Diagnostico | null): void {
    const nuevo = marcasDeDiagnostico(d);
    const firma = firmaDeMarcas(nuevo);
    if (firma === this.firmaDiag) return;
    const antes = this.marcasDiag;
    this.marcasDiag = nuevo;
    this.firmaDiag = firma;
    for (const uid of new Set([...antes.keys(), ...nuevo.keys()])) this.repintar(uid);
  }

  /**
   * F6 (D-35, `PanelMotor.md` 6): los motores que detonan se pintan en amarillo (leve) o en rojo con la insignia «!» (fuerte), en el taller y en la prueba.
   * Una marca del diagnóstico en la misma pieza manda sobre esta. Solo repinta lo que cambia.
   */
  marcarDetonacion(motores: ReadonlyMap<Uid, 'leve' | 'fuerte'>): void {
    const firma = [...motores].map(([u, n]) => `${u}:${n}`).sort().join(',');
    if (firma === this.firmaDetonan) return;
    const antes = this.detonan;
    this.detonan = new Map(motores);
    this.firmaDetonan = firma;
    for (const uid of new Set([...antes.keys(), ...motores.keys()])) this.repintar(uid);
  }

  /** Los motores marcados por detonación (pruebas). */
  get motoresQueDetonan(): ReadonlyMap<Uid, 'leve' | 'fuerte'> {
    return this.detonan;
  }

  /** Las marcas puestas ahora, por uid (para las pruebas y la depuración). */
  get marcasDeDiagnostico(): ReadonlyMap<Uid, MarcaPieza> {
    return this.marcasDiag;
  }

  /** La insignia «!» del causante: un círculo del color del contorno con el signo en blanco, a la medida de su pieza. Una sola textura para todas. */
  protected insignia(geometria: BufferGeometry): Sprite {
    if (!this.texturaInsignia && typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      if (g) {
        g.fillStyle = `#${this.colores.lente!.getHexString()}`;
        g.beginPath();
        g.arc(32, 32, 30, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#ffffff';
        g.font = '700 40px system-ui, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('!', 32, 35);
      }
      this.texturaInsignia = new CanvasTexture(c);
    }
    const s = new Sprite(new SpriteMaterial({ map: this.texturaInsignia, depthTest: false, transparent: true }));
    s.renderOrder = 20;
    s.userData.insignia = true;
    this.aLaMedida(s, Math.min(LADO_INSIGNIA_M, this.ladoDeInsignia(geometria)));
    return s;
  }

  /** Lo que puede medir una insignia sobre esa pieza sin taparla, en m: una parte de su medida del medio. */
  protected ladoDeInsignia(geometria: BufferGeometry): number {
    if (!geometria.boundingBox) geometria.computeBoundingBox();
    return INSIGNIA_DE_LA_PIEZA * geometria.boundingBox!.getSize(this.vInsignia).toArray().sort((a, b) => a - b)[1]!;
  }

  /** Le da ese lado (m) a una marca que mira a la cámara, entre `MINIMO_INSIGNIA` y `TOPE_INSIGNIA` del alto de la pantalla. */
  protected aLaMedida(s: Sprite, lado: number): void {
    s.scale.setScalar(lado);
    // F17: de cerca (la cámara «Motor») no crece más que un tope de la pantalla, para no tapar la pieza que marca; de lejos se sigue viendo. El paso siguiente de matrices parte otra vez de `scale`.
    s.onBeforeRender = (_r, _e, camara) => {
      if (!(camara instanceof PerspectiveCamera)) return;
      const lejos = this.vInsignia.setFromMatrixPosition(s.matrixWorld).distanceTo(camara.position);
      const alto = 2 * lejos * Math.tan((camara.fov * Math.PI) / 360);
      const visto = Math.min(TOPE_INSIGNIA * alto, Math.max(MINIMO_INSIGNIA * alto, lado));
      if (visto !== lado) s.matrixWorld.scale(this.vInsignia.setScalar(visto / lado));
    };
  }

  /**
   * Pinta una pieza con lo que le toca ahora, en este orden: su marca de diagnóstico (color del token, contorno grueso, insignia si es causante), luego el resalte
   * de un aviso de mecanismo (solo en la prueba), y si no, su color de siempre. Funciona en el taller y en la prueba.
   */
  protected repintar(uid: Uid): void {
    this.pintar(uid);
    if (this.modo === 'taller') this.vestirPieza(uid);
  }

  private pintar(uid: Uid): void {
    const malla = this.modo === 'manejo' ? this.piezasManejo.get(uid)?.malla : this.mallas.get(uid);
    if (!malla) return;
    const base = malla.userData.colorBase as Color | undefined;
    if (!base) return;
    // F7: la capa de esfuerzo manda mientras está encendida; «sin dato» cambia el material por el rayado y lo devuelve al apagarla.
    // F15 (D-131): la repetición no muestra capas, marcas del diagnóstico ni avisos: cada pieza va con su color.
    const limpia = this.repeticion !== null;
    const capa = limpia ? undefined : this.pinturaCapa.get(uid);
    if (capa?.rayado && !malla.userData.matBase) {
      malla.userData.matBase = malla.material;
      malla.material = materialRayado(malla.material as MeshToonMaterial, this.colores.lente!);
    } else if (!capa?.rayado && malla.userData.matBase) {
      (malla.material as Material).dispose();
      malla.material = malla.userData.matBase as Material;
      delete malla.userData.matBase;
    }
    const mat = malla.material as MeshToonMaterial;
    const det = this.detonan.get(uid);
    const marca = (limpia ? undefined : this.marcasDiag.get(uid)) ?? (det ? { uid, nivel: det === 'fuerte' ? ('rojo' as const) : ('amarillo' as const), uso: null, causante: det === 'fuerte' } : undefined);
    const aviso = this.modo === 'manejo' && !limpia ? this.resaltadas.get(uid) : undefined;
    const suelta = this.modo === 'manejo' && !limpia && this.sueltasMotor.has(uid);
    if (capa) mat.color.copy(capa.color);
    else if (suelta) mat.color.copy(this.colores.invalido!);
    else if (marca) mat.color.copy(marca.nivel === 'rojo' ? this.colores.diagPasado! : this.colores.diagCerca!);
    else if (aviso) mat.color.copy(base).lerp(aviso === 'rojo' ? this.colores.invalido! : this.colores.seleccion!, 0.75);
    else mat.color.copy(base);
    // Sobre un acabado de estudio la marca va mate: en un metal, el color se perdería en los reflejos.
    marcarMaterial(mat, capa || suelta || marca || aviso ? 'mate' : ((mat.userData.estudio?.marcada ?? null) as Marcada));
    // Contorno más grueso (casco invertido a 1,10) e insignia: la señal no depende solo del color.
    const quitar = malla.children.filter((h) => h.userData.diagnostico || h.userData.insignia);
    for (const h of quitar) {
      malla.remove(h);
      const m = h as Mesh;
      (m.material as Material | undefined)?.dispose();
    }
    const grueso = capa ? capa.grueso : suelta || !!marca;
    if (!grueso) return;
    const casco = new Mesh(malla.geometry, new MeshBasicMaterial({ color: this.colores.lente!, side: BackSide }));
    casco.scale.setScalar(ESCALA_CONTORNO_MARCADO);
    casco.userData.diagnostico = true;
    malla.add(casco);
    if (capa ? capa.insignia : suelta || marca?.causante) malla.add(this.insignia(malla.geometry));
  }

  /**
   * F7 (BL-T7-CAPAS): pinta las piezas con la capa de esfuerzo (color del tramo, contorno grueso desde 80 %, insignia del causante, rayado sin dato).
   * `null` o un mapa vacío devuelve cada pieza a lo que le toque (diagnóstico, aviso o su color). Solo repinta lo que cambió: se puede llamar cada 100 ms.
   * No toca el grafo: solo el material de las mallas.
   */
  pintarCapa(pintura: ReadonlyMap<Uid, PinturaCapa> | null): void {
    const nuevo = new Map(pintura ?? []);
    const firma = [...nuevo].map(([u, p]) => `${u}:${p.color.getHexString()}:${p.grueso ? 1 : 0}${p.insignia ? 1 : 0}${p.rayado ? 1 : 0}`).sort().join(',');
    if (firma === this.firmaCapa) return;
    const antes = this.pinturaCapa;
    this.pinturaCapa = nuevo;
    this.firmaCapa = firma;
    for (const uid of new Set([...antes.keys(), ...nuevo.keys()])) this.repintar(uid);
  }

  /** Las piezas pintadas por la capa de esfuerzo ahora (pruebas y depuración). */
  get piezasPintadasPorCapa(): ReadonlyMap<Uid, PinturaCapa> {
    return this.pinturaCapa;
  }

  /** Vuelve a pintar las piezas con marca, aviso o capa: al abrir la repetición se quitan y al cerrarla vuelven. */
  protected repintarMarcadas(): void {
    for (const uid of new Set([...this.marcasDiag.keys(), ...this.resaltadas.keys(), ...this.pinturaCapa.keys(), ...this.sueltasMotor])) this.repintar(uid);
  }
}
