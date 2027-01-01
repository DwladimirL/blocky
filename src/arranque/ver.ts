// Arranque · F20, D-189 y D-190 (nodo `vista-piezas`): cómo se ve cada pieza y el corte. Llena `ctx.ver`, da de alta la sección «Ver» del panel y los botones de la hoja «Vistas», y atiende sus
// teclas (7, 8, Mayús + 7, Mayús + 8, Mayús + I) y el Esc. Todo es de la sesión: el vehículo no se entera.
import { Vector3 } from 'three';
import type { EntradaVista } from '../contratos/inspector';
import type { FuenteEntrada } from '../contratos/entrada';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { vehiculoParcial } from '../contratos/vehiculo';
import { modoComun, MODOS_VISTA, modoDePieza, NOMBRE_MODO_VISTA, ocultasDe, type PlanoCorte, type VerEnJuego, type VistaPiezas } from '../contratos/vista-piezas';
import { arbolDe, nodoDe } from '../editor/arbol';
import { nombreCortoDe } from '../editor/conectores/nombres';
import { EstadoVer, VistaDelTaller } from '../render/ver';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { BarraCorte, pintarVer, PlacaFaltan } from '../ui/ver';
import { cajaVehiculo } from '../vehiculo/geometria';
import type { Contexto } from './contexto';

export function registrarVer(ctx: Contexto): void {
  const { raiz, escena, entrada, modelo, def, taller } = ctx;
  const enTaller = () => !ctx.prueba && !ctx.modoViaAbierto();
  const grafo = () => modelo.vista as GrafoVehiculo;
  const piezas = () => modelo.vista.piezas;
  const elegidas = () => taller.sel.miradas;

  const estado = new EstadoVer();
  estado.alDia(piezas().map((p) => p.uid));
  const dibujo = new VistaDelTaller(escena, estado, elegidas, getComputedStyle(raiz).getPropertyValue('--bl-pieza-otro').trim() || '#9aa5b1');

  // — Lo que se le pide desde fuera: el ojo del árbol, la sección y la barra —
  /** Con la mesa abierta, lo que hay es lo de la mesa: lo demás ni se ve ni se cuenta. */
  const aMano = (p: { conjunto?: string }) => taller.mesaAbierta === null || p.conjunto === taller.mesaAbierta;
  const encuadrar = (g: GrafoVehiculo) => g.piezas.length && escena.enfocar(cajaVehiculo(g, def), true);
  const visibles = () => vehiculoParcial(grafo(), (p) => aMano(p) && modoDePieza(estado.vista, p.uid) !== 'oculta');
  taller.sel.estaOculta = (uid) => modoDePieza(estado.vista, uid) === 'oculta';
  /** Al volver de «Solo esto», la cámara también vuelve a ver todo. */
  const soltando = (soltar: () => void) => {
    const habia = !!estado.aislado;
    soltar();
    if (habia) encuadrar(visibles());
  };
  const ver: VerEnJuego = {
    get vista() {
      return estado.vista;
    },
    fijarModo: (uids, modo) => estado.fijarModo(uids, modo),
    soloEsto: (uids) => {
      estado.soloEsto(uids);
      encuadrar(visibles());
    },
    mostrarTodo: () => soltando(() => estado.mostrarTodo()),
    fijarCorte: (corte) => estado.fijarCorte(corte),
    alCambiar: (f) => estado.alCambiar(f),
  };
  ctx.ver = ver;

  // — El corte —
  /** De dónde a dónde va lo que se ve. Antes de cortar todavía no hay mallas medidas: se mide el vehículo. */
  const caja = () => {
    if (estado.vista.corte && !dibujo.caja.isEmpty()) return dibujo.caja;
    const g = visibles();
    return cajaVehiculo(g.piezas.length ? g : grafo(), def);
  };
  /** Por el centro, y a la vista queda la mitad de allá: la de acá es la que estorba. */
  const cortarEn = (eje: PlanoCorte['eje']): Pick<PlanoCorte, 'eje' | 'sitioM' | 'lado'> => {
    const sitioM = caja().getCenter(new Vector3())[eje];
    return { eje, sitioM, lado: escena.camaraActual.position[eje] > sitioM ? -1 : 1 };
  };
  const cambiarCorte = (c: Partial<PlanoCorte>) => estado.vista.corte && estado.fijarCorte({ ...estado.vista.corte, ...c });
  const voltear = () => estado.vista.corte && cambiarCorte({ lado: estado.vista.corte.lado === 1 ? -1 : 1 });
  /** Quien va con el teclado sigue con las flechas. */
  let conTeclado = false;
  document.addEventListener('keydown', () => (conTeclado = true), true);
  document.addEventListener('pointerdown', () => (conTeclado = false), true);
  const cortar = () => {
    if (estado.vista.corte) return estado.fijarCorte(null);
    if (!piezas().length) return;
    estado.fijarCorte({ ...cortarEn('x'), tapa: true, elegidoEntero: false });
    if (conTeclado) setTimeout(() => barra.enfocar());
  };
  const barra = new BarraCorte(raiz, {
    cambiar: cambiarCorte,
    eje: (eje) => cambiarCorte(cortarEn(eje)),
    quitar: () => estado.fijarCorte(null),
    escape: () => entrada.pulsarUnaVez('subirNivel', 'teclado'),
  });
  const ponerBarra = () => {
    const { corte } = estado.vista;
    const c = corte && caja();
    barra.poner(corte, c && { min: c.min[corte!.eje], max: c.max[corte!.eje] }, elegidas().length > 0);
  };
  dibujo.alMedir = ponerBarra;

  // — Lo que falta por ver —
  const placa = new PlacaFaltan(raiz, () => ver.mostrarTodo());
  const nombreDe = (uids: readonly Uid[]): string => {
    if (uids.length === 1) return nombreCortoDe(grafo(), def, uids[0]!);
    const nodo = nodoDe(arbolDe(grafo(), def), uids);
    return nodo?.uids.length === uids.length ? nodo.nombre : `${uids.length} piezas`;
  };
  const ponerPlaca = () => {
    const faltan = ocultasDe(estado.vista, piezas().filter(aMano)).length;
    placa.poner(faltan, faltan && estado.aislado ? nombreDe([...estado.aislado]) : null);
  };

  // — Al día —
  let antes: VistaPiezas = estado.vista;
  estado.alCambiar((v) => {
    dibujo.aplicar();
    ponerBarra();
    // Deslizar el corte llama aquí en cada paso: lo demás solo se rehace si cambió.
    if (!v.corte !== !antes.corte || v.todo !== antes.todo || v.bordes !== antes.bordes) ctx.entradasVista.avisar();
    if (v.todo !== antes.todo || !mismos(v.modos, antes.modos)) {
      ponerPlaca();
      ctx.secciones.avisar();
    }
    antes = v;
  });
  modelo.alCambiar(() => {
    estado.alDia(piezas().map((p) => p.uid));
    if (estado.vista.modos.size) ponerPlaca();
  });
  // Los números de pieza se repiten de un vehículo a otro: al abrir uno, lo oculto del de antes no puede pasar a este.
  const reemplazar = modelo.reemplazar.bind(modelo);
  modelo.reemplazar = (g) => {
    estado.reiniciar();
    reemplazar(g);
  };
  // Entrar y salir de la mesa suelta lo elegido: la placa pasa a contar lo de donde se está.
  let mesa = taller.mesaAbierta;
  taller.sel.escuchar(() => {
    if (mesa !== taller.mesaAbierta) ((mesa = taller.mesaAbierta), ponerPlaca());
    ponerBarra();
    if (estado.vista.corte?.elegidoEntero) escena.refrescarVista();
  });
  // Elegir con la caja no trae lo que no se ve.
  const elegirPorCaja = taller.sel.elegirPorCaja.bind(taller.sel);
  taller.sel.elegirPorCaja = (c, sumar) => {
    const { rectangulo } = c.marco === 'pantalla' ? c : { rectangulo: undefined };
    if (estado.deSiempre || c.marco !== 'pantalla' || !rectangulo) return elegirPorCaja(c, sumar);
    return elegirPorCaja({ ...c, rectangulo: (p) => (dibujo.seVe(p.uid) ? rectangulo(p) : null) }, sumar);
  };

  // — La sección «Ver» y los botones de «Vistas» —
  ctx.secciones.registrar({
    id: 'ver',
    titulo: 'Ver',
    abierta: false,
    estado: (q) => {
      if (!q.elegidas.length) return { tipo: 'no-va' };
      const modo = modoComun(estado.vista, q.elegidas);
      return { tipo: 'lista', resumen: modo ? NOMBRE_MODO_VISTA[modo] : 'Mezcla' };
    },
    pintar: (cuerpo, q) => pintarVer(cuerpo, ver, q.elegidas, q.grafo.piezas),
  });
  const deTodo = (id: string, orden: number, titulo: string, icono: string, todo: VistaPiezas['todo'], bordes = true): EntradaVista => ({
    id,
    grupo: 'como-se-ve',
    orden,
    titulo,
    icono,
    encendida: () => estado.vista.todo === todo && estado.vista.bordes === bordes,
    impedida: () => null,
    tocar: () => estado.fijarTodo(todo, bordes),
  });
  const entradas: EntradaVista[] = [
    deTodo('con-bordes', 1, 'Con bordes', '▣', 'normal'),
    deTodo('sin-bordes', 2, 'Sin bordes', '■', 'normal', false),
    deTodo('transparente', 3, 'Transparente', '◪', 'transparente'),
    deTodo('solo-lineas', 4, 'Solo líneas', '□', 'lineas'),
    { id: 'cortar', grupo: 'mirar-por-dentro', orden: 1, titulo: 'Cortar', icono: '◧', encendida: () => !!estado.vista.corte, impedida: () => (piezas().length ? null : 'Sin piezas que cortar'), tocar: cortar },
  ];
  for (const e of entradas) ctx.entradasVista.registrar(e);
  ctx.camaraUI.ponerEntradas(ctx.entradasVista);

  // — Teclas —
  entrada.fijarConsultaF20('ver', (boton) => {
    if (!enTaller()) return false;
    if (boton === 'verCortar') return piezas().length > 0;
    if (boton === 'verVoltearCorte') return !!estado.vista.corte;
    if (boton === 'verMostrarTodo') return estado.vista.modos.size > 0;
    return elegidas().length > 0;
  });
  const oir = (boton: Parameters<typeof entrada.oirBoton>[0], f: (fuente: FuenteEntrada) => void) => entrada.oirBoton(boton, (fuente) => enTaller() && f(fuente));
  oir('verModo', () => {
    const modo = modoComun(estado.vista, elegidas());
    ver.fijarModo(elegidas(), MODOS_VISTA[modo ? (MODOS_VISTA.indexOf(modo) + 1) % MODOS_VISTA.length : 0]!);
  });
  oir('verSoloEsto', () => ver.soloEsto(elegidas()));
  oir('verMostrarTodo', () => ver.mostrarTodo());
  oir('verCortar', cortar);
  oir('verVoltearCorte', voltear);
  mostrarEnAyuda('ver');

  // Esc suelta de a uno: primero lo del editor, después el corte y al final lo aislado.
  const deAntes = ctx.procesarSeleccionAmplia;
  ctx.procesarSeleccionAmplia = (acciones) => {
    const a = deAntes(acciones);
    if (!a.pulsados.subirNivel || (!estado.vista.corte && !estado.aislado)) return a;
    if (!taller.subirNivel()) {
      if (estado.vista.corte) estado.fijarCorte(null);
      else soltando(() => estado.soltarAislado());
    }
    return { ...a, pulsados: { ...a.pulsados, subirNivel: false } };
  };

  const cuadro = () => {
    requestAnimationFrame(cuadro);
    if (!enTaller()) return;
    dibujo.cuadro(!!estado.aislado);
    barra.cuadro();
  };
  requestAnimationFrame(cuadro);
}

const mismos = (a: VistaPiezas['modos'], b: VistaPiezas['modos']): boolean => a === b || (a.size === b.size && [...a].every(([u, m]) => b.get(u) === m));
