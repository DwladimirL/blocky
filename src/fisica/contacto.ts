// Contacto entre materiales (F12, D-96, D-107, nodo `contacto-materiales`): la fricción y el rebote con que choca cada collider, y las reglas de Rapier para
// combinar dos superficies. Módulo aparte: no importa `simulacion.ts` (D-108). El enganche lo hace el cierre de F12 al armar los colliders, solo con `?f12`.
import { CoefficientCombineRule } from '@dimforge/rapier3d-compat';
import type { ContactoEntre, DefinicionPieza, IdMaterial, ReglaCombinacion } from '../contratos/catalogo';
import { acotarCoeficiente, contactoDeMaterial, contactoEntre as contactoEntreSuperficies, REBOTE_SIN_CIFRA, REGLA_FRICCION, REGLA_REBOTE } from '../contratos/catalogo';
import type { ElementoMundo } from '../contratos/mundo';
import { FRICCION_MAX_ELEMENTO } from '../contratos/mundo';
import { material } from '../catalogo/materiales';

/** El agarre de una pieza que no declara el stat `agarre`: el mismo 0,6 que usa hoy `simulacion.ts` al armar los colliders del vehículo. */
export const AGARRE_SIN_STAT = 0.6;

/** Cómo choca un collider: sus dos coeficientes, qué falta en el material (para que el panel diga «—» con su motivo) y las reglas con que Rapier los combina. */
export interface ContactoCollider {
  /** Coeficiente de fricción, sin unidad: 0 a 1 en piezas, 0 a `FRICCION_MAX_ELEMENTO` en elementos del mundo. */
  friccion: number;
  /** Coeficiente de rebote (restitución), sin unidad, 0 a 1. */
  rebote: number;
  /** true donde el valor no salió del material sino del de hoy (fricción = agarre, rebote 0). */
  sinCifra: { friccion: boolean; rebote: boolean };
  /** De dónde salió la cifra, para el panel: el material, el agarre de la rueda o el elemento del mundo. */
  origen: 'material' | 'rueda' | 'elemento';
  reglaFriccion: ReglaCombinacion;
  reglaRebote: ReglaCombinacion;
}

/** Lo que `aplicarContacto` necesita de un collider: lo cumplen `ColliderDesc` (antes de crearlo) y `Collider` (ya creado) de Rapier. */
export interface ColliderConContacto {
  setFriction(f: number): unknown;
  setRestitution(r: number): unknown;
  setFrictionCombineRule(regla: CoefficientCombineRule): unknown;
  setRestitutionCombineRule(regla: CoefficientCombineRule): unknown;
}

/** La regla del contrato traducida a la de Rapier: promedio → `Average`, máximo → `Max`. */
export function reglaRapier(regla: ReglaCombinacion): CoefficientCombineRule {
  return regla === 'promedio' ? CoefficientCombineRule.Average : CoefficientCombineRule.Max;
}

/** El agarre que declara la pieza (stat `agarre`), o `AGARRE_SIN_STAT`. */
export function agarreDePieza(def: Pick<DefinicionPieza, 'stats'>): number {
  const v = def.stats.find((s) => s.clave === 'agarre')?.valor;
  return typeof v === 'number' && Number.isFinite(v) ? v : AGARRE_SIN_STAT;
}

/**
 * Cómo choca una pieza del vehículo (D-107): su material elegido o el suyo por defecto da fricción y rebote; sin material o sin cifra, la fricción de hoy (su agarre)
 * y rebote 0, con `sinCifra`. Las ruedas (`rueda`, `rueda-tren`) siguen con su agarre y rebote 0, tengan o no material: su contacto lo lleva el neumático. Pura.
 */
export function contactoDePieza(def: Pick<DefinicionPieza, 'categoria' | 'stats' | 'material'>, idMaterial: IdMaterial | undefined = def.material): ContactoCollider {
  const agarre = agarreDePieza(def);
  const reglas = { reglaFriccion: REGLA_FRICCION, reglaRebote: REGLA_REBOTE } as const;
  if (def.categoria === 'rueda' || def.categoria === 'rueda-tren') {
    return { friccion: agarre, rebote: REBOTE_SIN_CIFRA, sinCifra: { friccion: false, rebote: false }, origen: 'rueda', ...reglas };
  }
  const c = contactoDeMaterial(idMaterial ? material(idMaterial) : undefined, agarre);
  return { ...c, origen: 'material', ...reglas };
}

/**
 * Cómo choca un elemento del mundo: su `friccion` (acotada a 0–`FRICCION_MAX_ELEMENTO`) y su `rebote` (0–1; ausente, 0 como hoy). Un elemento siempre trae su
 * fricción; sin `rebote`, `sinCifra.rebote` es true. Pura.
 */
export function contactoDeElemento(e: Pick<ElementoMundo, 'friccion' | 'rebote'>): ContactoCollider {
  const f = typeof e.friccion === 'number' && Number.isFinite(e.friccion) ? Math.min(FRICCION_MAX_ELEMENTO, Math.max(0, e.friccion)) : null;
  const r = acotarCoeficiente(e.rebote);
  return {
    friccion: f ?? 0,
    rebote: r ?? REBOTE_SIN_CIFRA,
    sinCifra: { friccion: f === null, rebote: r === null },
    origen: 'elemento',
    reglaFriccion: REGLA_FRICCION,
    reglaRebote: REGLA_REBOTE,
  };
}

/**
 * Lo que resulta cuando dos superficies se tocan, con las reglas del contrato: fricción promedio, rebote el mayor. Pura; es la cifra que muestra el panel.
 * Usa `contactoEntre` de `catalogo.ts` (la misma cuenta de antes) y además dice qué cifra falta y su motivo; `nombreA`/`nombreB` nombran cada superficie en él.
 */
export function contactoEntre(a: ContactoCollider, b: ContactoCollider, nombreA?: string, nombreB?: string): ContactoEntre {
  return contactoEntreSuperficies({ ...a, nombre: nombreA }, { ...b, nombre: nombreB });
}

/**
 * Pone en un collider de Rapier (o su descripción) la fricción, el rebote y las dos reglas de combinación. Devuelve el mismo collider para encadenar.
 * Rapier, cuando dos colliders traen reglas distintas, usa la de mayor valor (Average 0 < Min 1 < Multiply 2 < Max 3): un collider de hoy, sin regla de rebote
 * (Average), que toca uno de F12 (Max) rebota con Max; la fricción queda en Average en los dos.
 */
export function aplicarContacto<T extends ColliderConContacto>(collider: T, c: ContactoCollider): T {
  collider.setFriction(c.friccion);
  collider.setRestitution(c.rebote);
  collider.setFrictionCombineRule(reglaRapier(c.reglaFriccion));
  collider.setRestitutionCombineRule(reglaRapier(c.reglaRebote));
  return collider;
}
