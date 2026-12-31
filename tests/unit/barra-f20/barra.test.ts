// BL-T20-BARRA (`Seleccion.md` v9 y v10, `VerYCorte.md`, `Inspector.md`): qué botones salen en cada caso de selección y en qué orden, qué baja a «Más» si no cabe, dónde va la barra con las dos
// columnas abiertas y qué calla la placa cuando el panel ya lo dice.
import { describe, expect, it } from 'vitest';
import { listasF20 } from '../../../src/arranque/barra';
import { accionesF20Para, MOTIVO_SIN_OTRA_PIEZA, type AccionSeleccion } from '../../../src/contratos/seleccion';
import { A_MAS_SI_NO_CABE, conVerYRelacionar, htmlBarraContextual, htmlMenuMas, iconoAccion, loQueCabe, lugarBarra, queCallaLaPlaca, repararPrimero, type EntradaLugarBarra } from '../../../src/ui/barra-contextual';
import { reservaDe } from '../../../src/ui/zona-libre';
import { fila } from '../taller-f9/ayuda';

const TODO = { parte: false, conjunto: false, enMesa: false, hayVer: true, hayRelacionar: true };
const accion = (id: string, lugar: 'barra' | 'mas' = 'barra', mas: Partial<AccionSeleccion> = {}) => ({ id, etiqueta: id, herramienta: null, disponible: true, lugar, ...mas }) as unknown as AccionSeleccion;
const enBarra = (a: readonly AccionSeleccion[]) => a.filter((x) => x.lugar === 'barra').map((x) => x.id as string);
const botones = (html: string) => [...html.matchAll(/data-accion="([^"]+)"/g)].map((m) => m[1]);

describe('«Ver» y «Relacionar»: en qué selección salen', () => {
  it('una pieza y lo unido llevan las dos; varias, solo Ver', () => {
    expect(listasF20('pieza', TODO)).toEqual(['ver', 'relacionar']);
    expect(listasF20('grupo', TODO)).toEqual(['ver', 'relacionar']);
    expect(listasF20('varias', TODO)).toEqual(['ver']);
  });
  it('un conjunto se relaciona entero; en la mesa solo se ve', () => {
    expect(listasF20('varias', { ...TODO, conjunto: true })).toEqual(['ver', 'relacionar']);
    expect(listasF20('pieza', { ...TODO, enMesa: true })).toEqual(['ver']);
  });
  it('con nada, un punto o una cara no sale ninguna, ni la de un nodo que no está', () => {
    expect(listasF20('nada', TODO)).toEqual([]);
    expect(listasF20('punto', TODO)).toEqual([]);
    expect(listasF20('pieza', { ...TODO, parte: true })).toEqual([]);
    expect(listasF20('pieza', { ...TODO, hayRelacionar: false })).toEqual(['ver']);
    expect(listasF20('pieza', { ...TODO, hayVer: false })).toEqual(['relacionar']);
  });
  it('en el taller, un bloque: Ver y Relacionar delante de lo que cambia la pieza', () => {
    const f = fila();
    f.sel.elegir({ tipo: 'pieza', pieza: f.b2 });
    const antes = f.sel.acciones();
    const con = conVerYRelacionar(antes, accionesF20Para(f.sel.piezas, f.sel['grafo'], { f20: { listas: listasF20('pieza', TODO) } }));
    expect(enBarra(con)).toEqual(['ver', 'relacionar', ...enBarra(antes)]);
  });
  it('orden: Reparar, Solo esta y Separar siguen primero', () => {
    const f20 = accionesF20Para(['a'], { piezas: [{ uid: 'a' }, { uid: 'b' }] } as never, { f20: { listas: ['ver', 'relacionar'] } });
    const r = repararPrimero(conVerYRelacionar(['soloEsta', 'separar', 'dibujar', 'reparar', 'quitar', 'mas'].map((id) => accion(id)), f20));
    expect(enBarra(r)[0]).toBe('reparar');
    expect(enBarra(conVerYRelacionar(['mesa', 'separar', 'copiar', 'mas'].map((id) => accion(id)), f20))).toEqual(['mesa', 'separar', 'ver', 'relacionar', 'copiar', 'mas']);
  });
  it('con todo elegido, Relacionar sale apagado y dice por qué', () => {
    const f20 = accionesF20Para(['a'], { piezas: [{ uid: 'a' }] } as never, { f20: { listas: ['ver', 'relacionar'] } });
    const html = htmlBarraContextual(conVerYRelacionar([], f20));
    expect(botones(html)).toEqual(['ver', 'relacionar']);
    expect(html).toMatch(new RegExp(`data-accion="relacionar"[^>]*aria-disabled="true"[^>]*${MOTIVO_SIN_OTRA_PIEZA}`));
    expect(html).toMatch(/data-accion="ver"[^>]*aria-expanded="false"[^>]*\(7\)/);
  });
  it('las tres nuevas tienen dibujo propio; ninguna sale con «•»', () => {
    for (const id of ['ver', 'relacionar', 'repetir']) expect(iconoAccion(id)).toMatch(/^<svg/);
    expect(htmlMenuMas([accion('repetir', 'mas')])).not.toContain('•');
  });
});

describe('lo que no cabe baja a «Más»', () => {
  const ids = ['reparar', 'soloEsta', 'separar', 'ver', 'relacionar', 'dibujar', 'modelar', 'conectar', 'copiar', 'duplicar', 'quitar', 'elegirMas', 'mas'];
  const lista = ids.map((id) => accion(id));
  const anchos = new Map(ids.map((id) => [id, 58]));
  const con = (n: number) => enBarra(loQueCabe(lista, anchos, n * 60));
  it('si cabe todo, no cambia nada', () => expect(con(13)).toEqual(ids));
  it('en orden: Copiar, Elegir más, Duplicar, Dibujar, Relacionar', () => {
    let quedan = ids;
    for (const [i, id] of ['copiar', 'elegirMas', 'duplicar', 'dibujar', 'relacionar'].entries()) {
      quedan = quedan.filter((x) => x !== id);
      expect(con(12 - i)).toEqual(quedan);
    }
  });
  it('Reparar, Separar, Solo esta, Ver, Quitar y Más no se esconden aunque no quepan', () => {
    expect(con(0)).toEqual(['reparar', 'soloEsta', 'separar', 'ver', 'quitar', 'mas']);
    for (const id of ['reparar', 'separar', 'ver', 'mas']) expect(A_MAS_SI_NO_CABE).not.toContain(id);
  });
  it('«Elegir más» encendido se queda: es como se apaga', () => {
    const r = loQueCabe([accion('elegirMas', 'barra', { activa: true }), accion('mas')], anchos, 0);
    expect(enBarra(r)).toEqual(['elegirMas', 'mas']);
  });
});

describe('dónde va la barra con las columnas abiertas', () => {
  const caja = (izquierda: number, arriba: number, derecha: number, abajo: number) => ({ izquierda, arriba, derecha, abajo });
  const panel = caja(724, 64, 1012, 700);
  const e = (mas: Partial<EntradaLugarBarra>): EntradaLugarBarra => ({ clase: 'M', ancla: { x: 600, y: 300, radioPx: 128 }, ancho: 660, alto: 100, ventana: { ancho: 1024, alto: 1366 }, reserva: { arriba: 52, abajo: 84, izquierda: 0, derecha: 0 }, panel, ...mas });
  const pisa = (l: ReturnType<typeof lugarBarra>, ancho: number) => l.modo === 'flota' && l.x + ancho > panel.izquierda && l.x < panel.derecha && l.y < panel.abajo && l.y + 100 > panel.arriba;
  it('el árbol del iPad vertical cuenta como lo de la izquierda; cerrado, no', () => {
    const base = { clase: 'M', modo: 'taller', ancho: 1024, alto: 1366, barra: caja(0, 0, 1024, 52), paleta: null, hojas: null, stats: null, lateral: null } as const;
    expect(reservaDe({ ...base, arbol: caja(12, 64, 300, 1354) }).izquierda).toBe(300);
    expect(reservaDe({ ...base, arbol: null }).izquierda).toBe(0);
  });
  it('no pisa el panel del iPad vertical: a su lado si cabe, y si no, debajo', () => {
    const alLado = lugarBarra(e({}));
    expect(alLado).toMatchObject({ lado: 'debajo', y: 436, x: 56 });
    expect(pisa(alLado, 660)).toBe(false);
    const debajo = lugarBarra(e({ ancho: 900 }));
    expect(debajo).toMatchObject({ lado: 'debajo', y: 708 });
    expect(pisa(debajo, 900)).toBe(false);
  });
  it('sin panel, como siempre', () => expect(lugarBarra(e({ panel: null }))).toMatchObject({ lado: 'debajo', x: 270, y: 436 }));
});

describe('la placa no repite la cabecera del panel', () => {
  const una = { tipo: 'pieza', pieza: 'a' } as const;
  it('con el panel cerrado lo dice todo', () => expect(queCallaLaPlaca('no-se-ve', { seleccion: una, detalle: '20 kg' })).toBe(''));
  it('con él abierto, solo queda lo que el panel no dice', () => {
    expect(queCallaLaPlaca('abierto', { seleccion: una, detalle: '1.020,5 kg' })).toBe('todo');
    expect(queCallaLaPlaca('abierto', { seleccion: una, detalle: '20 kg · al jalar sale sola' })).toBe('quien');
    expect(queCallaLaPlaca('plegado', { seleccion: una, detalle: '20 kg' })).toBe('quien');
  });
  it('un punto o una cara conservan su nombre: el panel nombra la pieza', () => {
    expect(queCallaLaPlaca('abierto', { seleccion: { tipo: 'punto', pieza: 'a', punto: 'v0' }, detalle: '20 kg' })).toBe('soltar');
    expect(queCallaLaPlaca('abierto', { seleccion: una, detalle: '20 kg', parte: true })).toBe('soltar');
  });
});
