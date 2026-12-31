// `src/render/escena/` · el terreno, el cielo, el agua, el clima y las cintas.
import { BoxGeometry, Color, GridHelper, Group, Mesh, MeshToonMaterial } from 'three';
import type { Uid } from '../../contratos/comunes';
import type { EscenarioMundo } from '../../contratos/mundo';
import { DibujoCinta } from '../cinta';
import { cuaternionDe } from '../../vehiculo/geometria';
import { AguaDibujo } from '../agua';
import { ParticulasClima } from '../clima';
import { EfectosAgua, type DatosEfectosAgua } from '../estela';
import type { SesionClima } from '../../contratos/clima';
import { token } from './comun';
import { EscenaPiezas } from './piezas';

export abstract class EscenaMundo extends EscenaPiezas {
  construirMundo(esc: EscenarioMundo): void {
    this.mundo.clear();
    for (const q of this.quitarEscuchasAgua) q();
    for (const a of this.aguasDibujo) a.dispose();
    this.quitarEscuchasAgua = [];
    this.aguasDibujo = [];
    this.obstaculosMundo = new Group();
    this.obstaculosMundo.visible = this.modo === 'manejo';
    this.mundo.add(this.obstaculosMundo);
    for (const e of esc.geometria) {
      // F13 (pedido de BL-T13-CLIMA): un `agua` se dibuja con `AguaDibujo` (superficie con ola y borde), no como una caja. Solo los terrenos Lago y Mar la traen.
      if (e.tipo === 'agua' && e.agua) {
        const a = new AguaDibujo(e, this.sesionClima.oleaje);
        this.quitarEscuchasAgua.push(a.escucharVista());
        this.aguasDibujo.push(a);
        this.mundo.add(a.grupo);
        continue;
      }
      const color = e.tipo === 'suelo' ? this.colores.suelo! : this.colores.rampa!;
      const m = new Mesh(new BoxGeometry(...e.medidas), new MeshToonMaterial({ color }));
      m.position.set(...e.posicion);
      m.quaternion.copy(cuaternionDe(e.rotacion));
      if (e.tipo === 'suelo') this.mundo.add(m);
      else if (esc.banco) this.obstaculosMundo.add(m, this.contorno(m, 'prueba'));
      else this.mundo.add(m, this.contorno(m, 'prueba'));
    }
    // Marcas cada 10 m para que se note la velocidad.
    const lineas = new GridHelper(400, 40, this.colores.sueloLinea!, this.colores.sueloLinea!);
    lineas.position.y = 0.001;
    this.mundo.add(lineas);
    this.prepararPronto();
  }

  /**
   * BL-T13-ARREGLOS (BL-F13-VIVO 7, `Agua.md` W4/W6, `Helice.md` HE5): la estela de cada hélice que empuja bajo el agua y las burbujas del vehículo que se hunde,
   * con su cantidad por la calidad gráfica (`densidadEfectos`; ninguna en el escalón más bajo). Lo llama la prueba en cada cuadro (`SesionPrueba.dibujar`).
   */
  actualizarEfectosAgua(dtS: number, datos: DatosEfectosAgua): void {
    if (this.modo !== 'manejo') return;
    if (!this.efectosAgua) {
      if (datos.hundido === null && !datos.helices.some((h) => h.sumergida > 0)) return;
      this.efectosAgua = new EfectosAgua(new Color(token('--agua-espuma', '#eaf5fb')));
      this.efectosAgua.fijarDensidad(this.calidad.escalon.densidadEfectos);
      this.scene.add(this.efectosAgua.grupo);
    }
    this.efectosAgua.actualizar(dtS, datos);
  }

  /** F13: cuántos puntos de estela y burbujas se ven (para las e2e). */
  get cantidadEfectosAgua(): { estela: number; burbujas: number } {
    return this.efectosAgua?.cantidad ?? { estela: 0, burbujas: 0 };
  }

  /** El color del cielo a la altitud de ahora. Llega con suavidad (`cielo.ts`); `inmediato` lo pone de golpe (arranque). */
  fijarCielo(color: string, inmediato = false): void {
    this.cielo.fijar(color, inmediato);
  }

  /** F12 (prueba): los chevrones de las Cintas del vehículo corren `dtS` segundos con su lona (quietas sin `?f12`). */
  avanzarCintas(dtS: number): void {
    // F15: en la repetición las mueve `fijarTiempoRepeticion`.
    if (this.repeticion) return;
    for (const c of this.cintas.values()) c.avanzar(dtS);
  }

  /** Las Cintas del vehículo dibujadas (para las pruebas y la placa de la prueba). */
  get dibujosCinta(): ReadonlyMap<Uid, DibujoCinta> {
    return this.cintas;
  }

  /**
   * F13 (D-120): el clima y el oleaje de la sesión en la escena: la lluvia o la nieve (`ParticulasClima`, con la calidad adaptativa) y la ola del agua dibujada.
   */
  fijarClimaEscena(s: SesionClima): void {
    this.sesionClima = s;
    for (const a of this.aguasDibujo) a.fijarOleaje(s.oleaje);
    if (!this.particulas && s.clima.tipo !== 'seco') {
      this.particulas = new ParticulasClima({ pixelRatio: this.renderer.getPixelRatio() });
      this.particulas.fijarEscalon(this.calidad.escalon);
      this.quitarEscuchaParticulas = this.particulas.escucharCalidad();
      this.scene.add(this.particulas.grupo);
    }
    this.particulas?.fijarClima(s.clima);
  }

  /** F13: el tiempo de la prueba para la ola dibujada (el de la física). */
  fijarTiempoPrueba(tiempoS: number): void {
    this.tiempoPrueba = tiempoS;
  }

  /** F13: cuántas gotas y copos se dibujan ahora (para las pruebas y la medida de FPS). */
  get cantidadParticulas(): { gotas: number; copos: number } {
    return this.particulas?.cantidad ?? { gotas: 0, copos: 0 };
  }

  /** F13: el agua dibujada del escenario (para las pruebas). */
  get aguas(): readonly AguaDibujo[] {
    return this.aguasDibujo;
  }
}
