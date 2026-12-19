// Nodo `interfaz-informacion` (F5, BL-MJ-17): «Plantillas» del editor de lógica. Lista el control de crucero, el ABS y la aleta automática con una línea de qué hacen
// y qué piezas piden; al elegir una, muestra sus valores ajustables (con unidad y lo que cambia cada uno), el texto que va a agregar, y «Usar»; sin las piezas, dice cuáles faltan.
// Solo arma HTML y guarda lo elegido: las acciones (`data-a="pl-…"`) las atiende `EditorLogica`, que es quien cambia la lógica por `ModeloVehiculo`.
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import type { BuscarDef } from '../../contratos/logica';
import type { AjustePlantilla, IdPlantilla, PlantillaLogica, ValoresPlantilla } from '../../logica/plantillas';
import { acotarAjuste, avisoFaltan, PLANTILLAS_LOGICA, piezasDePlantilla, plantillaLogica, textoDePlantilla, valoresPorDefecto } from '../../logica/plantillas';
import { textoValor } from '../../editor/logica/frases';
import { escapar } from '../cifras';

const decimales = (a: AjustePlantilla): number => (a.paso < 0.1 ? 2 : a.paso < 1 ? 1 : 0);
const cifraAjuste = (a: AjustePlantilla, v: number): string => (a.id === 'tecla' ? `tecla ${v}` : textoValor(v, a.unidad, decimales(a)));

export class PanelPlantillas {
  /** La plantilla abierta, o null con la lista. */
  elegida: IdPlantilla | null = null;
  private readonly valores = new Map<IdPlantilla, ValoresPlantilla>();

  valoresDe(id: IdPlantilla): ValoresPlantilla {
    if (!this.valores.has(id)) this.valores.set(id, valoresPorDefecto(plantillaLogica(id)));
    return this.valores.get(id)!;
  }

  /** Cambia un valor de la plantilla abierta (acotado a su rango y a su paso). */
  fijar(campo: string, valor: number): void {
    if (!this.elegida) return;
    const a = plantillaLogica(this.elegida).ajustes.find((x) => x.id === campo);
    if (a) this.valoresDe(this.elegida)[campo] = acotarAjuste(a, valor);
  }

  /** Un paso de − o + sobre un valor. */
  pasar(campo: string, signo: number): void {
    if (!this.elegida) return;
    const a = plantillaLogica(this.elegida).ajustes.find((x) => x.id === campo);
    if (a) this.fijar(campo, (this.valoresDe(this.elegida)[campo] ?? a.porDefecto) + signo * a.paso);
  }

  /** El texto de la cifra mientras se arrastra la barra, sin guardar. */
  cifraDe(campo: string, valor: number): string {
    const a = this.elegida ? plantillaLogica(this.elegida).ajustes.find((x) => x.id === campo) : undefined;
    return a ? cifraAjuste(a, valor) : String(valor);
  }

  html(grafo: GrafoVehiculo, def: BuscarDef): string {
    const intro =
      '<p class="bl-motor__nota bl-motor__nota--suave">Reglas listas para usar con las piezas de tu vehículo. Ajusta sus valores antes de usarlas; después las ves y cambias en Botones o en Texto.</p>';
    if (!this.elegida) {
      return `<div class="bl-ejemplos" data-prueba="logica-plantillas"><h3>Plantillas</h3>${intro}
        ${PLANTILLAS_LOGICA.map((p) => {
          const r = piezasDePlantilla(p, grafo, def);
          const falta = r.ok ? '' : ` · <strong data-prueba="plantilla-falta">te falta ${escapar(r.faltan.join(' y '))}</strong>`;
          return `<div class="bl-ejemplo" data-plantilla="${p.id}"><div><strong>${escapar(p.titulo)}</strong><small>${escapar(p.resumen)}</small><small>Pide: ${escapar(p.piezas.map((x) => x.nombre).join(' y '))}${falta}</small></div><button type="button" class="bl-boton" data-a="pl-elegir" data-v="${p.id}" aria-label="Elegir: ${escapar(p.titulo)}">Elegir</button></div>`;
        }).join('')}</div>`;
    }
    const p = plantillaLogica(this.elegida);
    const falta = avisoFaltan(p, grafo, def);
    const cab = `<div class="bl-ejemplos" data-prueba="logica-plantilla" data-plantilla="${p.id}"><h3>${escapar(p.titulo)}</h3><p>${escapar(p.resumen)}</p>`;
    const volver = '<button type="button" class="bl-boton" data-a="pl-lista">◀ Plantillas</button>';
    if (falta) return `${cab}<p class="bl-actuador__error" role="alert" data-prueba="plantilla-faltan">${escapar(falta)}</p><div class="bl-logica__modo-botones">${volver}</div></div>`;
    const v = this.valoresDe(p.id);
    const t = textoDePlantilla(p, grafo, def, v);
    const vista = t.ok
      ? `<pre class="bl-plantilla__texto" data-prueba="plantilla-texto" aria-label="Las reglas que se agregan, en texto">${escapar(t.texto)}</pre>`
      : `<p class="bl-actuador__error" role="alert">${escapar('errores' in t ? t.errores.join(' · ') : '')}</p>`;
    return `${cab}${p.ajustes.map((a) => this.barra(p, a, v[a.id] ?? a.porDefecto)).join('')}${vista}
      <div class="bl-logica__modo-botones">
        <button type="button" class="bl-boton bl-boton--primario" data-a="pl-usar" data-prueba="plantilla-usar" ${t.ok ? '' : 'disabled'}>Usar</button>
        <button type="button" class="bl-boton" data-a="pl-usar" data-v="texto" ${t.ok ? '' : 'disabled'}>Usar y ver en texto</button>
        ${volver}
      </div></div>`;
  }

  /** Una barra con − y + y la cifra con su unidad, como las del editor (`EditorLogica.md` § Modo Botones), con lo que cambia el valor debajo. */
  private barra(p: PlantillaLogica, a: AjustePlantilla, valor: number): string {
    const texto = cifraAjuste(a, valor);
    return `<div class="bl-barra-valor" data-campo="${a.id}">
      <div class="bl-barra-valor__linea"><span class="bl-barra-valor__nombre">${escapar(a.nombre)}</span><output class="bl-barra-valor__cifra" data-campo="cifra">${escapar(texto)}</output></div>
      <button type="button" class="bl-boton bl-forma__paso" data-a="pl-paso" data-c="${a.id}" data-v="-1" aria-label="Menos: ${escapar(a.nombre)}"${valor <= a.min + 1e-9 ? ' disabled' : ''}>−</button>
      <input type="range" class="bl-forma__deslizador" data-a="pl-rango" data-c="${a.id}" min="${a.min}" max="${a.max}" step="${a.paso}" value="${valor}" aria-label="${escapar(a.nombre)} (${a.unidad || 'número de tecla'}) de ${escapar(p.titulo)}" aria-valuetext="${escapar(texto)}" />
      <button type="button" class="bl-boton bl-forma__paso" data-a="pl-paso" data-c="${a.id}" data-v="1" aria-label="Más: ${escapar(a.nombre)}"${valor >= a.max - 1e-9 ? ' disabled' : ''}>+</button>
      <small class="bl-barra-valor__nota">${escapar(a.efecto)}</small>
    </div>`;
  }
}
