// `src/render/escena/` · cómo se dibuja una pieza: color, malla, contorno, dientes, agujeros y objetivo.
import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, EdgesGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Mesh, type BufferGeometry as Geo } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { agujerosLocales } from '../../vehiculo/agujeros';
import { medidasForma, parametrosEfectivos } from '../../catalogo/parametricas/forma';
import { bordeHueco, signoHueco } from '../hueco-faltante';
import { type DefinicionPieza, definicionConMedidas, dientesDeAcople, MODULO_ENGRANAJE_M, moduloDeAcopleM, radioAcopleM } from '../../contratos/catalogo';
import type { PiezaColocada } from '../../contratos/vehiculo';
import { bordesDePieza } from '../bordes';
import { DibujoCinta } from '../cinta';
import { colliderEscalado, cuaternionDe, esculpidaDe } from '../../vehiculo/geometria';
import { papelDeTipo, type PapelMotor } from '../../contratos/motor-chico';
import { COLOR_DE_TRANSMISION } from '../transmision';
import type { Marcas } from './comun';
import { geometriaPieza, escalaDeDibujo } from './formas';
import { type DondeSeDibuja, materialDeBorde, materialDePieza, type MaterialDePieza } from './materiales';
import { colorDePaleta, colorDePiezaEnEstudio, colorElegido } from '../estudio/colores';
import { contornoGrueso } from '../estudio/contorno';
import { TINTE_ELEGIDA } from '../estudio/materiales';
import { EscenaCalidad } from './calidad';

/** F17: de qué color va cada pieza del motor chico (`MotorChico.md`, «Las seis piezas»). */
const COLOR_DE_PAPEL: Record<PapelMotor, string> = { bloque: 'motor', ciguenal: 'rueda', biela: 'mecanismo', piston: 'estructura', culata: 'riel', volante: 'rueda' };

/** El borde del aro de un agujero, en radios del agujero: 58 mm para uno de 40 (`Encajar.md`). */
const ARO_AGUJERO = 1.45;

export abstract class EscenaPiezas extends EscenaCalidad {
  protected colorDe(def: DefinicionPieza | undefined): Color {
    if (!def) return this.colores.otro!;
    const papel = papelDeTipo(def.id);
    if (papel) return this.colores[COLOR_DE_PAPEL[papel]]!;
    if (def.piezaTransmision) return this.colores[COLOR_DE_TRANSMISION[def.piezaTransmision.papel]]!;
    if (def.categoria === 'mecanismo') return this.colores.mecanismo!;
    if (def.categoria === 'camara') return this.colores.camara!;
    return this.colores[def.categoria] ?? this.colores.otro!;
  }

  /** De qué color va esta pieza: el que se le eligió; si no, en el taller de estudio el de su material y en lo demás el de siempre. */
  protected colorDePieza(def: DefinicionPieza | undefined, p: PiezaColocada, donde: DondeSeDibuja): Color {
    const id = donde === 'taller' ? colorDePiezaEnEstudio(def, p) : colorElegido(p);
    return id ? new Color().copy(colorDePaleta(id)) : this.colorDe(def).clone();
  }

  protected contorno(m: Mesh, donde: DondeSeDibuja, bordes: BufferGeometry = new EdgesGeometry(m.geometry, 30)): LineSegments {
    const l = new LineSegments(bordes, materialDeBorde(donde, this.colores.contorno!));
    l.position.copy(m.position);
    l.quaternion.copy(m.quaternion);
    l.scale.copy(m.scale);
    return l;
  }

  protected contornoSoldado(segmentos: number[], donde: DondeSeDibuja): LineSegments {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(segmentos, 3));
    return new LineSegments(geo, materialDeBorde(donde, this.colores.contorno!));
  }

  protected mallaPieza(p: PiezaColocada, deFabrica: DefinicionPieza | undefined, marcas: Marcas, donde: DondeSeDibuja): Mesh {
    // F17 (D-149): una pieza de medidas ajustables se dibuja con las suyas; las demás, con su definición de siempre.
    const def = deFabrica && definicionConMedidas(deFabrica, p);
    let color = this.colorDePieza(def, p, donde);
    const estudio = donde === 'taller';
    const faltante = !def || (marcas.faltantes?.includes(p.uid) ?? false);
    // Una pieza que ya no existe es un hueco «?» del mismo tamaño (EM4): relleno `warn-tint`, borde `warn` discontinuo.
    if (faltante) color = this.colores.huecoRelleno!.clone();
    if (marcas.sinEnergia?.includes(p.uid)) color.lerp(new Color('#7a7a7a'), 0.45);
    if (marcas.resaltada === p.uid) color.lerp(new Color('#ffffff'), 0.35);
    if (marcas.origenCable === p.uid) color.lerp(this.colores.cable!, 0.6);
    // Mientras se le prueba un color, lo elegido va sin tinte y con un contorno grueso: así se ve el de verdad.
    const elegida = marcas.seleccion?.includes(p.uid) ?? false;
    const conTinte = elegida && !(estudio && this.eligiendoColor !== null);
    if (conTinte) color.lerp(this.colores.seleccion!, estudio ? TINTE_ELEGIDA : 0.65);
    if (marcas.aQuitar === p.uid) color = this.colores.invalido!.clone();
    if (marcas.ancla === p.uid) color.lerp(this.colores.seleccion!, 0.35);
    const mat = materialDePieza({ donde, parte: 'cuerpo', color, pieza: p, def, marcada: faltante || marcas.aQuitar === p.uid ? 'mate' : conTinte ? 'elegida' : null });
    const m = new Mesh(geometriaPieza(def, p), mat);
    m.position.set(...p.posicion);
    m.quaternion.copy(cuaternionDe(p.rotacion));
    // F10 (D-92): una pieza `espejada` se dibuja reflejada en su X local. three.js ve el determinante negativo y da vuelta el frente de las caras,
    // así las normales siguen hacia afuera y el contorno (que copia la escala) también queda reflejado.
    m.scale.copy(escalaDeDibujo(p));
    m.userData.uid = p.uid;
    m.userData.colorBase = color.clone();
    // Una pieza cámara se dibuja como una cámara pequeña: el cuerpo (su caja) y un objetivo cilíndrico en la cara delantera (+Z), hacia donde mira (D-42).
    if (def?.camara) m.add(this.lenteDeCamara(def, p, donde));
    // BL-MEC: una pieza de armar con agujeros muestra sus agujeros (un solo dibujo para todos, para no sumar llamadas en el teléfono).
    if (def?.agujeros) {
      const a = this.agujerosDibujo(def, p, color, donde);
      if (a) m.add(a);
    }
    // BL-MEC parte 2: dientes de engranaje y cremallera, y una marca en la polea, para ver el giro (una sola malla por pieza, del color de la pieza).
    if (def?.acople) {
      const d = this.dientesDibujo(def, p, mat, donde);
      if (d) m.add(d);
    }
    if (marcas.ancla === p.uid) m.add(this.aroDeAncla(m.geometry));
    if (elegida && !conTinte) m.add(contornoGrueso(bordesDePieza(def, p, m.geometry), this.colores.acento!));
    // F12: una Cinta lleva su lona y sus chevrones sobre la caja (la caja es el bastidor: color, selección y contorno de pieza).
    if (def?.cinta && !faltante && !esculpidaDe(def, p) && !p.malla) {
      const c = colliderEscalado(def, p);
      if (c.tipo === 'caja') {
        // La velocidad de la pieza acotada al rango de su definición (como `velocidadDeCinta` de la física); no numérica, parada.
        const [min, max] = def.cinta.velocidadMs;
        const propia = p.cinta?.velocidadMs ?? def.cinta.porDefectoMs;
        const d = new DibujoCinta(c.medidas, Number.isFinite(propia) ? Math.min(max, Math.max(min, propia)) : 0, { sinBastidor: true });
        d.ponerQuieta(this.cintasQuietas);
        d.grupo.userData.cinta = p.uid;
        m.add(d.grupo);
        this.cintas.set(p.uid, d);
      }
    }
    if (faltante) {
      m.userData.hueco = true;
      m.add(bordeHueco(m.geometry, this.colores.huecoBorde!));
      m.geometry.computeBoundingBox();
      const alto = m.geometry.boundingBox ? m.geometry.boundingBox.max.y - m.geometry.boundingBox.min.y : 0.5;
      const signo = signoHueco(this.colores.huecoBorde!, alto);
      if (signo) m.add(signo);
    }
    return m;
  }

  /** Dientes (engranaje: alrededor del borde; cremallera: en su cara +Y) o una marca radial (polea), juntos en una sola malla. */
  protected dientesDibujo(def: DefinicionPieza, p: PiezaColocada, mat: MaterialDePieza, donde: DondeSeDibuja): Mesh | null {
    const a = def.acople!;
    const partes: BufferGeometry[] = [];
    // F17 (D-153): los dientes de un engranaje de otro módulo son a su escala.
    const modulo = moduloDeAcopleM(a);
    const alto = modulo * 1.6;
    if (a.clase === 'engranaje') {
      const r = radioAcopleM(a, p)!;
      const n = dientesDeAcople(a, p) || 8;
      const ancho = ((2 * Math.PI * r) / n) * 0.5;
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2;
        const g = new BoxGeometry(alto, ancho, 0.09 * (modulo / MODULO_ENGRANAJE_M));
        g.translate(r + alto / 2 - modulo * 0.4, 0, 0);
        g.rotateZ(ang);
        partes.push(g);
      }
    } else if (a.clase === 'cremallera') {
      const medidas = medidasForma(def, parametrosEfectivos(def, p.parametros));
      const paso = Math.PI * MODULO_ENGRANAJE_M;
      const n = Math.floor(medidas[0] / paso);
      for (let i = 0; i < n; i++) {
        const g = new BoxGeometry(paso * 0.5, alto, medidas[2] * 0.9);
        g.translate((i - (n - 1) / 2) * paso, medidas[1] / 2 + alto / 2 - MODULO_ENGRANAJE_M * 0.4, 0);
        partes.push(g);
      }
    } else if (a.clase === 'leva') {
      // El disco corrido de su eje (+X local) y una marca oscura en su borde más lejano: así se ve cuándo empuja.
      const e = a.excentricidadM ?? 0;
      const disco = new CylinderGeometry(a.radioM ?? 0.15, a.radioM ?? 0.15, 0.09, 32).rotateX(Math.PI / 2);
      disco.translate(e, 0, 0);
      partes.push(disco);
    } else {
      const r = radioAcopleM(a)!;
      const g = new BoxGeometry(r * 0.9, 0.03, 0.104);
      g.translate(r * 0.5, 0, 0);
      partes.push(g);
    }
    if (partes.length === 0) return null;
    const unida = mergeGeometries(partes);
    for (const g of partes) g.dispose();
    if (!unida) return null;
    const malla = new Mesh(unida, a.clase === 'polea' ? materialDePieza({ donde, parte: 'raya', color: this.colores.lente!, pieza: p, def }) : mat);
    malla.userData.esDiente = true;
    return malla;
  }

  /** Los agujeros de una pieza de armar con agujeros (BL-MEC): cilindros oscuros que la atraviesan, juntos en una sola malla. null si no tiene. */
  protected agujerosDibujo(def: DefinicionPieza, p: PiezaColocada, color: Color, donde: DondeSeDibuja): Mesh | null {
    const a = def.agujeros;
    const centros = agujerosLocales(def, p);
    if (!a || centros.length === 0) return null;
    const medidas = medidasForma(def, parametrosEfectivos(def, p.parametros));
    const espesor = medidas[a.eje === 'x' ? 0 : a.eje === 'y' ? 1 : 2];
    const pintar = (g: BufferGeometry, c: Color) => {
      const n = g.getAttribute('position').count;
      g.setAttribute('color', new Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
      return g;
    };
    const partes = centros.flatMap((c) => {
      // F16 (`Encajar.md`): el agujero lleva un aro del color de su pieza que sale un poco de la cara; así se distingue de un botón por la forma.
      const aro = pintar(new CylinderGeometry(a.radioM * ARO_AGUJERO, a.radioM * ARO_AGUJERO, espesor + 0.012, 20), color);
      const hueco = pintar(new CylinderGeometry(a.radioM, a.radioM, espesor + 0.014, 16), this.colores.lente!);
      return [aro, hueco].map((g) => {
        if (a.eje === 'x') g.rotateZ(Math.PI / 2);
        if (a.eje === 'z') g.rotateX(Math.PI / 2);
        return g.translate(...c);
      });
    });
    const unida = mergeGeometries(partes);
    for (const g of partes) g.dispose();
    if (!unida) return null;
    const malla = new Mesh(unida, materialDePieza({ donde, parte: 'agujeros', pieza: p, def }));
    malla.userData.esAgujero = true;
    return malla;
  }

  /** El objetivo de una pieza cámara: un cilindro corto sobre la cara +Z de su caja, con un aro más claro alrededor. */
  protected lenteDeCamara(def: DefinicionPieza, pieza: PiezaColocada, donde: DondeSeDibuja): Group {
    const c = def.collider;
    const [ancho, alto, largo] = c.tipo === 'caja' ? c.medidas : [0.2, 0.2, 0.3];
    const radio = Math.min(ancho, alto) * 0.34;
    const g = new Group();
    const tubo = new Mesh(new CylinderGeometry(radio, radio, 0.06, 20).rotateX(Math.PI / 2), materialDePieza({ donde, parte: 'lente', color: this.colores.lente!, pieza, def }));
    tubo.position.z = largo / 2 + 0.03;
    const cristal = new Mesh(new CylinderGeometry(radio * 0.62, radio * 0.62, 0.012, 20).rotateX(Math.PI / 2), materialDePieza({ donde, parte: 'cristal', color: this.colores.bateria!, pieza, def }));
    cristal.position.z = largo / 2 + 0.066;
    g.add(tubo, cristal);
    g.userData.lente = true;
    return g;
  }

  /** El aro de la pieza anclada al banco: las aristas de su forma en el color de acento, un poco más grandes, para que se vea desde cualquier lado. */
  protected aroDeAncla(geo: Geo): LineSegments {
    const aro = new LineSegments(new EdgesGeometry(geo, 30), new LineBasicMaterial({ color: this.colores.seleccion!, depthTest: false }));
    aro.scale.setScalar(1.08);
    aro.renderOrder = 9;
    aro.userData.aro = true;
    return aro;
  }
}
