// Arranque · F17 (nodo `guia-motor`, D-152): engancha la guía del motor. El diagnóstico dice qué falta (`src/vehiculo/guia-motor.ts`), la vista lo pone en palabras
// (`src/editor/motor-chico/vista-guia.ts`) y aquí cada botón hace lo suyo: en un solo paso de Deshacer, si cambia el vehículo. También engancha el encaje que cierra el lazo de
// biela y pistón, y dice al taller dónde va la pieza que se toma.
import type { Uid } from '../contratos/comunes';
import { NOMBRE_DE_PAPEL, papelDeTipo, TIPO_DE_PAPEL, type DiagnosticoMotor } from '../contratos/motor-chico';
import { piezasDe } from '../contratos/seleccion';
import { vehiculoParcial, type GrafoVehiculo } from '../contratos/vehiculo';
import { fijarCerrarLazo } from '../editor/conectores/candidatas';
import { unidoA } from '../editor/mesa/conjuntos';
import { hacerAccion, unirVolante, TIPO_TANQUE } from '../editor/motor-chico/acciones';
import { cerrarLazoDeMotor } from '../editor/motor-chico/cerrar-lazo';
import { lugarDePapel } from '../editor/motor-chico/lugar';
import { GUIA_SIN_BLOQUE, GUIA_VACIA, vistaDeGuia, type BotonGuia, type VistaGuia } from '../editor/motor-chico/vista-guia';
import { masaDePiezasKg } from '../ensambles/guardar';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { PantallaGuia } from '../ui/guia-motor';
import { completarMotor, diagnosticarConCompletar } from '../vehiculo/completar-motor';
import { verGirarConjunto } from './banco';
import type { Contexto } from './contexto';

/** Lo que la guía comparte con los demás archivos de enganche (`ctx.guiaMotor`): lo lee también la prueba, para decir por qué no arranca. */
export interface GuiaMotorEnJuego {
  /** El motor del que habla ahora; null si el vehículo no tiene ninguno. */
  readonly diagnostico: DiagnosticoMotor | null;
  /** Lo que muestra; null si no está a la vista. */
  readonly vista: VistaGuia | null;
}

/** Cuánto queda a la vista «Puse la biela y el pistón», en ms. */
const AVISO_COMPLETADO_MS = 6000;

interface Estado {
  grafo: GrafoVehiculo;
  /** null con la mesa vacía o sin bloque. */
  diagnostico: DiagnosticoMotor | null;
  vista: VistaGuia;
  masaKg: number | null;
}

export function registrarGuiaMotor(ctx: Contexto): void {
  const { raiz, escena, entrada, modelo, def, taller, ui } = ctx;
  fijarCerrarLazo(cerrarLazoDeMotor);
  /** Los litros de cada tanque, si no están llenos. En el juego toda prueba empieza con el tanque lleno. */
  let litros: Readonly<Record<Uid, number>> | undefined;
  /** La última pieza de un motor que se tocó: con nada elegido, la guía sigue hablando de ese. */
  let tocada: Uid | undefined;

  const calcular = (): Estado | null => {
    const g = modelo.vista as GrafoVehiculo;
    const conjunto = taller.mesaAbierta;
    const esMotor = (uid: Uid | undefined) => uid !== undefined && papelDeTipo(g.piezas.find((p) => p.uid === uid)?.tipo ?? '') !== null;
    const elegidas = piezasDe(taller.sel.seleccion);
    const elegida = elegidas.find(esMotor);
    const opciones = { ...(litros ? { litros } : {}), ...(elegidas.length === 1 ? { elegida: elegidas[0]! } : {}) };
    if (elegida) tocada = elegida;
    if (conjunto === null) {
      // En el vehículo, solo con algo de un motor sin terminar elegido.
      if (!elegida) return null;
      const d = diagnosticarConCompletar(g, def, { cerca: elegida, ...(litros ? { litros } : {}) });
      return d?.faltas.length ? { grafo: g, diagnostico: d, vista: vistaDeGuia(g, def, d, { donde: 'vehiculo', hayVehiculo: true, ...opciones }), masaKg: null } : null;
    }
    const suyas = g.piezas.filter((p) => p.conjunto === conjunto);
    if (!suyas.length) return { grafo: g, diagnostico: null, vista: GUIA_VACIA, masaKg: null };
    const bloque = suyas.find((p) => papelDeTipo(p.tipo) === 'bloque');
    if (!bloque) return suyas.some((p) => papelDeTipo(p.tipo) !== null) ? { grafo: g, diagnostico: null, vista: GUIA_SIN_BLOQUE, masaKg: masaDePiezasKg(suyas, def) } : null;
    const montada = unidoA(g, conjunto).length > 0;
    const gd = montada ? g : vehiculoParcial(g, (p) => p.conjunto === conjunto);
    const cerca = [elegida, tocada].find((uid) => esMotor(uid) && suyas.some((p) => p.uid === uid)) ?? bloque.uid;
    const d = diagnosticarConCompletar(gd, def, { cerca, ...(litros ? { litros } : {}) });
    return d && { grafo: g, diagnostico: d, vista: vistaDeGuia(gd, def, d, { donde: montada ? 'montada' : 'mesa', hayVehiculo: suyas.length < g.piezas.length, ...opciones }), masaKg: masaDePiezasKg(suyas, def) };
  };

  let visto: unknown[] = [];
  let guardado: Estado | null = null;
  /** Lo que dice la guía con lo que hay ahora; se vuelve a calcular solo si cambió algo de lo que lee. */
  const estado = (): Estado | null => {
    // F18 (D-162): con un kit abierto habla él; la guía vuelve al cerrarlo.
    if (ctx.prueba || ctx.modoViaAbierto() || ctx.kit?.abierto) return null;
    const ahora = [modelo.vista, taller.sel.seleccion, taller.mesaAbierta, litros];
    if (!visto.length || ahora.some((x, i) => x !== visto[i])) {
      visto = ahora;
      guardado = calcular();
    }
    return guardado;
  };

  const elegir = (uid: Uid) => taller.sel.elegir({ tipo: 'pieza', pieza: uid });
  const noSePuede = (motivo: string) => ui.aviso(`${motivo[0]!.toUpperCase()}${motivo.slice(1)}.`, 'mal');

  const arreglar = (e: Estado): void => {
    if (!e.diagnostico) {
      const antes = taller.vistaMesa()?.piezas.length;
      taller.tomarPieza(TIPO_DE_PAPEL.bloque);
      // Con la mesa vacía no queda elegido; al lado de otras piezas, sí: se ve cuál cayó.
      return antes ? undefined : taller.sel.elegir({ tipo: 'nada' });
    }
    const falta = e.diagnostico.faltas[0];
    const a = falta?.accion;
    if (!falta || !a) return;
    if (a.tipo === 'tomar') return taller.tomarPieza(TIPO_DE_PAPEL[a.papel]);
    if (a.tipo === 'elegir') return elegir(a.pieza);
    if (a.tipo === 'llenar') {
      litros = undefined;
      return refrescar();
    }
    const r = hacerAccion(e.grafo, def, falta);
    if (!r.ok) return noSePuede(r.motivo);
    modelo.aplicarConNombre(r.grafo, r.nombre);
    if (a.tipo !== 'poner-tanque') return elegir(r.pieza);
    // El tanque es varias veces más grande que el motor: queda a la vista por debajo, sin elegirlo, y se encuadra el motor.
    taller.sel.elegir({ tipo: 'nada' });
    taller.verTodo();
  };

  const completar = (e: Estado): void => {
    const falta = e.diagnostico?.faltas[0];
    if (!falta) return;
    const r = completarMotor(e.grafo, def, falta);
    if (!r.ok) return noSePuede(r.motivo);
    if (taller.piezaDeMano) taller.tomarPieza(null);
    modelo.aplicarConNombre(r.grafo, r.nombre);
    const puestas = falta.completar?.puede ? falta.completar.piezas.map((p) => NOMBRE_DE_PAPEL[p]).join(' y ') : 'lo que faltaba';
    ctx.mesa?.avisar({ tipo: 'completado', titulo: `Puse ${puestas}`, texto: 'Con medidas que dan la vuelta entera.', boton: 'Deshacer', alTocar: () => entrada.pulsarUnaVez('deshacer', 'toque'), duraMs: AVISO_COMPLETADO_MS });
  };

  const hacer = (b: BotonGuia): void => {
    const e = estado();
    if (!e) return;
    const d = e.diagnostico;
    const conjunto = taller.mesaAbierta;
    switch (b) {
      case 'arreglar':
        return arreglar(e);
      case 'completar':
        return completar(e);
      case 'tomar': {
        const a = d?.faltas[0]?.accion;
        return a?.tipo === 'tomar' ? taller.tomarPieza(TIPO_DE_PAPEL[a.papel]) : undefined;
      }
      case 'estorbo':
        return e.vista.sobre ? elegir(e.vista.sobre) : undefined;
      case 'quitar':
        return e.vista.sobre ? modelo.quitar(e.vista.sobre) : undefined;
      case 'volver':
        return void taller.cerrarMesa();
      case 'mesa': {
        const suyo = e.grafo.piezas.find((p) => p.uid === d?.bloque)?.conjunto;
        const r = suyo ? taller.abrirMesa(suyo) : null;
        return r && !r.ok ? ui.aviso(r.motivo, 'mal') : undefined;
      }
      case 'tomar-tanque':
        return taller.tomarPieza(TIPO_TANQUE);
      case 'girar': {
        const r = conjunto ? verGirarConjunto(ctx, conjunto) : null;
        return r && !r.ok ? ui.aviso(r.motivo, 'mal') : undefined;
      }
      case 'montar':
        if (taller.cerrarMesa()?.tipo === 'suelto') taller.tomarConjunto(conjunto!);
        return;
      case 'volante':
        return taller.tomarPieza(TIPO_DE_PAPEL.volante);
      case 'unir-volante': {
        const r = d && unirVolante(e.grafo, def, d.bloque);
        if (!r) return;
        if (!r.ok) return noSePuede(r.motivo);
        modelo.aplicarConNombre(r.grafo, r.nombre);
        return elegir(r.pieza);
      }
      case 'otro-motor':
        return e.vista.motor ? elegir(e.vista.motor.bloqueDelOtro) : undefined;
    }
  };

  const pantalla = new PantallaGuia(raiz, hacer);
  const refrescar = (): void => {
    const e = estado();
    const tipo = taller.piezaDeMano?.tipo;
    const papel = tipo === undefined ? null : papelDeTipo(tipo);
    const vista = e && (tipo === undefined || taller.guiada ? e.vista : { ...e.vista, marcas: [] });
    pantalla.mostrar(e && { vista: vista!, masaKg: e.masaKg, enMano: taller.guiada && papel ? { nombre: NOMBRE_DE_PAPEL[papel], entra: taller.cabeEnMano } : null }, taller.mesaAbierta !== null);
    if (ctx.prueba) return;
    if (ctx.kit?.abierto) return;
    // En la mesa no salen las marcas del diagnóstico: la única pieza en rojo es la que dice la guía.
    if (taller.mesaAbierta !== null) escena.marcarPiezas({ marcadas: e?.vista.enRojo && tipo === undefined ? [{ uid: e.vista.enRojo, nivel: 'rojo', uso: 1, motivo: e.vista.titulo }] : [], causantes: [] });
  };
  // En el mismo cuadro en que cambia el vehículo: «Listo: gira» no puede quedar a la vista con una pieza de menos.
  modelo.alCambiar(refrescar);

  let antes: unknown[] = [];
  const cuadro = () => {
    requestAnimationFrame(cuadro);
    const ahora = [modelo.vista, taller.sel.seleccion, taller.mesaAbierta, taller.piezaDeMano?.tipo, taller.guiada, taller.cabeEnMano, ctx.prueba, ctx.kit?.abierto];
    if (ahora.some((x, i) => x !== antes[i])) refrescar();
    antes = ahora;
    if (pantalla.visible) pantalla.seguir((p) => escena.aPantalla(p));
  };
  requestAnimationFrame(cuadro);

  // La pieza que se toma sale ya en su lugar, si la mesa abierta la espera en alguno.
  taller.fijarBuscarLugar((tipo) => {
    // Con un kit abierto lo dice él, también cuando no la espera en ningún lado.
    if (ctx.kit?.abierto) return ctx.kit.buscarLugar(tipo);
    const papel = papelDeTipo(tipo);
    const conjunto = taller.mesaAbierta;
    if (papel === null || conjunto === null) return null;
    const g = modelo.vista as GrafoVehiculo;
    const l = lugarDePapel(g, def, papel, estado()?.diagnostico?.bloque);
    return l && g.piezas.find((p) => p.uid === l.bloque)?.conjunto === conjunto ? { sitio: l.sitio, medidas: l.medidas } : null;
  });

  entrada.fijarConsultaGuia(() => !taller.guiada && !!estado()?.vista.principal);
  entrada.oirBoton('guiaIr', () => {
    const p = estado()?.vista.principal;
    if (p) hacer(p.id);
  });
  entrada.oirBoton('guiaCompletar', () => {
    const e = estado();
    if (e?.vista.completa) completar(e);
    else if (e?.vista.noCompleta) ui.aviso(`No la puedo completar. ${e.vista.noCompleta}`, 'mal');
  });
  mostrarEnAyuda('guia');

  // Para las e2e (`tests/e2e/guia-f17.cjs`): el tanque a medio llenar, que en el juego no pasa, y lo que cuesta volver a calcular y dibujar la guía.
  if (typeof window !== 'undefined') {
    (window as unknown as { __blockyGuia?: object }).__blockyGuia = {
      litros: (l: Record<Uid, number>) => ((litros = l), refrescar()),
      abrir: (conjunto: string) => taller.abrirMesa(conjunto).ok,
      medir: () => {
        const t0 = performance.now();
        visto = [];
        refrescar();
        return performance.now() - t0;
      },
    };
  }

  let deAntes: { grafo: GrafoVehiculo; cerca: string | undefined; diagnostico: DiagnosticoMotor | null } | null = null;
  ctx.guiaMotor = {
    get diagnostico() {
      const e = estado();
      if (e) return e.diagnostico;
      const grafo = modelo.vista as GrafoVehiculo;
      const cerca = piezasDe(taller.sel.seleccion)[0];
      if (!deAntes || deAntes.grafo !== grafo || deAntes.cerca !== cerca) deAntes = { grafo, cerca, diagnostico: diagnosticarConCompletar(grafo, def, cerca === undefined ? {} : { cerca }) };
      return deAntes.diagnostico;
    },
    get vista() {
      return estado()?.vista ?? null;
    },
  };
}
