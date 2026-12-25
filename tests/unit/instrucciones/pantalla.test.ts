// BL-T18-INSTRUCCIONES: lo que la pantalla escribe. Los nombres vienen de quien arma, o de un enlace de otra persona: nunca llegan como HTML.
import { describe, expect, it } from 'vitest';
import { proponerEtapas, vecinasDe } from '../../../src/kits';
import { textoKitCompartido } from '../../../src/ui/compartir';
import { htmlEtapas, htmlPie, type VistaInstr } from '../../../src/ui/instrucciones';
import { htmlTarjetaPlano } from '../../../src/ui/interfaz';
import { carro, def, grande } from './ayudas';

const MALO = '<img src=x onerror=alert(1)>"\'';
const vista = (v: Partial<VistaInstr> = {}): VistaInstr => ({
  nombre: MALO,
  piezas: 3,
  etapas: [{ nombre: MALO, piezas: 2, mesa: false }, { nombre: 'Etapa 2', piezas: 1, mesa: true }],
  abierta: 0,
  filas: [{ uid: MALO, nombre: MALO, icono: '▣' }, { uid: 'b', nombre: 'Rueda 1', icono: '◎' }],
  elegida: null,
  propuestas: true,
  nombrando: null,
  aviso: null,
  ...v,
});

describe('la lista y el pie', () => {
  it('un nombre con HTML sale escapado en la lista, en el campo, en la placa y en los avisos', () => {
    const no = { anterior: MALO, siguiente: null, partir: null, juntar: null };
    const html = [
      ...htmlEtapas(vista()),
      ...htmlEtapas(vista({ nombrando: 0 })),
      htmlPie(vista({ elegida: { uid: MALO, nombre: MALO, no }, aviso: { tipo: 'aire', titulo: MALO, texto: MALO } }), false),
    ].join('');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
    expect(html).not.toContain(')>"');
  });
  it('una sola etapa abierta, con sus piezas, y las de la mesa lo dicen', () => {
    const [una, dos] = htmlEtapas(vista());
    expect(una!.match(/data-instr-pieza/g)).toHaveLength(2);
    expect(una).toContain('aria-expanded="true"');
    expect(dos).not.toContain('data-instr-pieza');
    expect(dos).toContain('1 pieza · en la mesa');
  });
  it('sin nada elegido dice qué se ve; con una pieza, sus cuatro botones y por qué no se puede el que está apagado', () => {
    expect(htmlPie(vista(), false)).toContain('Ves la etapa 1 como la verá quien arme tu kit');
    const pie = htmlPie(vista({ elegida: { uid: 'b', nombre: 'Rueda 1', no: { anterior: 'Ya está en la primera etapa.', siguiente: null, partir: null, juntar: null } } }), true);
    expect(pie.match(/data-instr-boton/g)).toHaveLength(4);
    expect(pie.match(/aria-disabled="true"/g)).toHaveLength(1);
    expect(pie).toContain('title="Ya está en la primera etapa."');
    expect(pie).toContain('data-instr-teclas');
  });
});

describe('Planos y compartir', () => {
  it('«Convertir en kit» sale solo si el plano tiene piezas', () => {
    const plano = { id: 'p', nombre: 'Carro', actualizado: '2026-12-25T00:00:00Z', piezas: 12, miniatura: null };
    expect(htmlTarjetaPlano(plano as Parameters<typeof htmlTarjetaPlano>[0])).toContain('data-accion="convertirEnKit"');
    expect(htmlTarjetaPlano({ ...plano, piezas: 0 } as Parameters<typeof htmlTarjetaPlano>[0])).not.toContain('convertirEnKit');
  });
  it('el enlace dice sus etapas solo si es un kit', () => {
    expect(textoKitCompartido('Carro', 3)).toContain('«Carro» con sus 3 etapas');
    expect(textoKitCompartido('Carro', 1)).toContain('con su etapa');
    expect(textoKitCompartido('Carro', 0)).toBe('');
  });
});

describe('el orden dentro de una etapa', () => {
  it('las iguales van juntas', () => {
    const g = carro();
    const tipos = proponerEtapas(g, def).map((e) => e.piezas.map((u) => g.piezas.find((p) => p.uid === u)!.tipo));
    for (const t of tipos) expect(t.filter((x, i) => x !== t[i - 1])).toHaveLength(new Set(t).size);
  });
  it('y ninguna llega antes que aquello a lo que se une', () => {
    const g = grande();
    const vecinas = vecinasDe(g);
    const puestas = new Set<string>();
    for (const u of proponerEtapas(g, def).flatMap((e) => e.piezas)) {
      if (puestas.size && vecinas.get(u)!.size) expect([...vecinas.get(u)!].some((v) => puestas.has(v))).toBe(true);
      puestas.add(u);
    }
  });
});
