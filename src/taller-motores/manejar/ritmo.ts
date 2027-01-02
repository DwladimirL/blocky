// Taller de motores (F21) · «Manejar»: cuánto dibujar para que no se trabe (dynamic resolution scaling). Mira lo que tarda cada cuadro: si se atrasa, primero dibuja el mundo con menos puntos, que casi
// no se nota y no cuesta cambiarlo; solo si ni así alcanza baja un nivel de calidad. Y se recupera: cuando va sobrado prueba con un poco más, y si falla espera más antes de volver a probar. Puro.

/** Lo que debe tardar un cuadro, en segundos: a 60 por segundo son 16,7 ms; pasado `tarde` ya se pierden. */
const META = { tarde: 0.0195, bien: 0.0178 } as const;
/** La parte de los puntos de cada lado: entera, lo menos, y cuánto cambia de una vez al bajar y al subir. */
export const PARTE = { entera: 1, minima: 0.7, baja: 0.08, sube: 0.05 } as const;
/** Cada cuánto decide, en segundos; cuánto va bien antes de probar con más; lo más que llega a esperar; y cuántas veces intenta subir un nivel. */
const CADA_S = 0.4;
const PRUEBA_S = { primera: 3, mas: 40 } as const;
const NIVEL_S = { primera: 25, veces: 2 } as const;
/** Un cuadro así de largo no es la tarjeta: es la pestaña que se durmió o algo que se cargó. */
const SALTO_S = 0.12;
/** Con el ahorro de batería la pantalla va a 30 por segundo clavados, cueste lo que cueste el dibujo: bajar la calidad no la mueve. Se sabe porque el cuadro medido al entrar era barato. */
const AHORRO = { s: 1 / 30, margenS: 0.0009, baratoMs: 13 } as const;

export type Cambio = 'baja-nivel' | 'sube-nivel' | null;

export class Ritmo {
  /** Con qué parte de los puntos de cada lado se dibuja el mundo. */
  parte: number = PARTE.entera;
  private suma = 0;
  private cuantos = 0;
  private lentos = 0;
  private bien = 0;
  private espera: number = PRUEBA_S.primera;
  /** Lo último que se hizo fue subir: si ahora falla, fue por eso. */
  private probando = false;
  private esperaNivel: number = NIVEL_S.primera;
  private intentos = 0;
  private calla = 2;
  private saltos = 0;
  private barato = false;

  /** De nuevo, con la resolución entera; `s`: lo que no cuenta mientras se acomoda; `cuestaMs`: lo que tardó de verdad un cuadro, si se midió. */
  empieza(s = 2, cuestaMs?: number): void {
    if (cuestaMs !== undefined) this.barato = cuestaMs < AHORRO.baratoMs;
    this.parte = PARTE.entera;
    this.calla = s;
    this.suma = this.cuantos = this.lentos = this.bien = 0;
    this.espera = PRUEBA_S.primera;
    this.probando = false;
  }

  /** `abajo` y `arriba`: si queda un nivel de calidad hacia ese lado. `quieto`: el carro no va andando; solo ahí sube de nivel, porque cambiarlo cuesta un tirón y a media recta se nota. */
  avanzar(dt: number, abajo: boolean, arriba: boolean, quieto = true): Cambio {
    if (dt <= 0) return null;
    // Uno suelto no cuenta; varios seguidos ya son una máquina que no puede.
    this.saltos = dt > SALTO_S ? this.saltos + 1 : 0;
    if (this.saltos && this.saltos < 4) return null;
    if (this.calla > 0) return (this.calla -= dt), null;
    this.suma += dt;
    this.cuantos++;
    if (this.suma < CADA_S) return null;
    const media = this.suma / this.cuantos;
    this.suma = this.cuantos = 0;
    if (this.barato && Math.abs(media - AHORRO.s) < AHORRO.margenS) return null;
    if (media > META.tarde) return this.atrasado(media, abajo);
    this.lentos = 0;
    if (media > META.bien) return null;
    this.bien += CADA_S;
    if (this.parte < PARTE.entera) {
      if (this.bien >= this.espera) {
        this.parte = Math.min(PARTE.entera, this.parte + PARTE.sube);
        this.probando = true;
        this.bien = 0;
      }
    } else if (arriba && quieto && this.intentos < NIVEL_S.veces && this.bien >= this.esperaNivel) {
      this.intentos++;
      this.esperaNivel *= 3;
      this.empieza();
      return 'sube-nivel';
    }
    return null;
  }

  private atrasado(media: number, abajo: boolean): Cambio {
    // Recién subió y ya no alcanza: se regresa y la próxima vez tarda el doble en atreverse.
    if (this.probando) this.espera = Math.min(PRUEBA_S.mas, this.espera * 2);
    this.probando = false;
    this.bien = 0;
    if (this.parte > PARTE.minima) {
      // Muy atrasado baja de dos en dos.
      this.parte = Math.max(PARTE.minima, this.parte - PARTE.baja * (media > 0.024 ? 2 : 1));
      return null;
    }
    // Un par de tirones no cambian la calidad: debe ir mal de seguido.
    if (++this.lentos < 4 || !abajo) return null;
    this.empieza(3);
    return 'baja-nivel';
  }
}
