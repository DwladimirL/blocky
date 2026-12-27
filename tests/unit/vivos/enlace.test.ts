// F19 · BL-T19-VIVOS: un enlace con texto sucio dentro de un giro o de un ajuste de transmisión abre el vehículo sin él y lo dice; en lo demás, tan estricto como siempre.
import { describe, expect, it } from 'vitest';
import { avisosDescartadosAlAbrir } from '../../../src/arranque/planos';
import { CARRO_CONVERTIDOR_EJEMPLO } from '../../../src/contratos/ejemplos';
import { leerEnlace, sinTransmisionSucia, VERSION_ENLACE } from '../../../src/planos/enlace';
import { serializarGrafo } from '../../../src/vehiculo/serializacion';

const TIPOS = new Set(CARRO_CONVERTIDOR_EJEMPLO.piezas.map((p) => p.tipo));
const existe = (t: string) => TIPOS.has(t);

/** El texto de un enlace con ese vehículo, tal como lo escribiría cualquiera: sin pasar por `crearEnlace`. */
async function enlaceDe(texto: string): Promise<string> {
  const bytes = new Uint8Array(await new Response(new Blob([texto]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  return `${VERSION_ENLACE}.${btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}
/** Cambia un trozo del JSON del vehículo: así entra un `__proto__` como clave propia. */
async function abrir(cambio: (texto: string) => string) {
  const limpio = JSON.stringify(serializarGrafo(CARRO_CONVERTIDOR_EJEMPLO));
  const sucio = cambio(limpio);
  expect(sucio).not.toBe(limpio);
  return leerEnlace(await enlaceDe(sucio), existe);
}
const G1 = CARRO_CONVERTIDOR_EJEMPLO.giros![0]!;
const TEXTO_G1 = JSON.stringify(G1);

describe('lo sucio de la transmisión en un enlace', () => {
  it.each([
    ['un <b> en la brida', TEXTO_G1.replace(`"${G1.a.brida}"`, '"<b>x</b>"')],
    ['un __proto__', TEXTO_G1.replace('{', '{"__proto__":{"x":1},')],
    ['un texto suelto', '"<img src=x onerror=alert(1)>"'],
  ])('un giro con %s se quita solo', async (_que, giro) => {
    const r = await abrir((t) => t.replace(TEXTO_G1, giro));
    if (!r.ok) throw new Error(r.motivo);
    expect(r.lectura.grafo.giros).toEqual(CARRO_CONVERTIDOR_EJEMPLO.giros!.slice(1));
    expect(r.lectura.grafo.piezas).toEqual(CARRO_CONVERTIDOR_EJEMPLO.piezas);
    expect(r.lectura.grafo.uniones).toEqual(CARRO_CONVERTIDOR_EJEMPLO.uniones);
    expect(r.lectura.descartesF19).toEqual([{ que: 'giro', motivo: 'trae texto o datos que no valen' }]);
    expect(avisosDescartadosAlAbrir(r.lectura).join()).toContain('Un giro de la transmisión no se pudo leer (trae texto o datos que no valen).');
    expect(({} as { x?: number }).x).toBeUndefined();
  });
  it('con todos los giros sucios, o si la lista es un texto, abre sin giros', async () => {
    const lista = JSON.stringify(CARRO_CONVERTIDOR_EJEMPLO.giros);
    for (const nueva of ['["<b>","<b>"]', '"<b>"']) {
      const r = await abrir((t) => t.replace(lista, nueva));
      if (!r.ok) throw new Error(r.motivo);
      expect(r.lectura.grafo).not.toHaveProperty('giros');
      expect(r.lectura.descartesF19!.every((d) => d.que === 'giro')).toBe(true);
    }
  });
  it.each(['{"tipo":"<b>"}', '{"__proto__":{"x":1}}', '"<b>"'])('un ajuste %s se quita con su motivo y la pieza se queda', async (ajuste) => {
    const uid = 'd1';
    const r = await abrir((t) => t.replace(`{"uid":"${uid}",`, `{"uid":"${uid}","transmision":${ajuste},`).replace(/("transmision":[^]*?),"transmision":\{[^}]*\}/, '$1'));
    if (!r.ok) throw new Error(r.motivo);
    expect(r.lectura.grafo.piezas.map((p) => p.uid)).toEqual(CARRO_CONVERTIDOR_EJEMPLO.piezas.map((p) => p.uid));
    expect(r.lectura.grafo.piezas.find((p) => p.uid === uid)).not.toHaveProperty('transmision');
    expect(r.lectura.descartesF19).toContainEqual({ que: 'transmision', uid, motivo: 'trae texto o datos que no valen' });
  });
  it('lo sucio en otra parte cierra el enlace, como siempre', async () => {
    for (const cambio of [
      (t: string) => t.replace('"uid":"b1"', '"uid":"<b>"'),
      (t: string) => t.replace('"grafo":{', '"grafo":{"irrompible":"<b>",'),
      (t: string) => t.replace('"grafo":{', '"grafo":{"__proto__":{"x":1},'),
    ])
      expect(await abrir(cambio)).toMatchObject({ ok: false });
  });
  it('sin nada sucio devuelve lo mismo, y no cambia la entrada', () => {
    const limpio = serializarGrafo(CARRO_CONVERTIDOR_EJEMPLO);
    expect(sinTransmisionSucia(limpio).vehiculo).toBe(limpio);
    for (const raro of [null, 7, {}, { grafo: null }, { grafo: { piezas: 3 } }]) expect(sinTransmisionSucia(raro)).toEqual({ vehiculo: raro, descartes: [] });
    const sucio = { grafo: { giros: ['<b>'], piezas: [null, { uid: '<', transmision: '<' }] } };
    const copia = structuredClone(sucio);
    expect(sinTransmisionSucia(sucio).descartes).toHaveLength(2);
    expect(sucio).toEqual(copia);
  });
});
