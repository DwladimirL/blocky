// Un AudioContext de mentira para probar sin Web Audio en Node: anota los nodos que se crean y los valores de sus parámetros.
export class ParamFalso {
  value = 0;
  objetivo: number | null = null;
  setTargetAtTime(v: number) { this.objetivo = v; this.value = v; return this; }
  setValueAtTime(v: number) { this.value = v; return this; }
  exponentialRampToValueAtTime(v: number) { this.objetivo = v; return this; }
  linearRampToValueAtTime(v: number) { this.objetivo = v; return this; }
}
class NodoFalso {
  conectados: unknown[] = [];
  connect<T>(n: T): T { this.conectados.push(n); return n; }
  disconnect() { this.conectados = []; }
}
export class GainFalso extends NodoFalso { gain = new ParamFalso(); }
export class OscFalso extends NodoFalso {
  type = 'sine'; frequency = new ParamFalso(); iniciado = false; parado = false; onended: (() => void) | null = null;
  start() { this.iniciado = true; } stop() { this.parado = true; }
}
export class FiltroFalso extends NodoFalso { type = 'lowpass'; frequency = new ParamFalso(); Q = new ParamFalso(); }
export class FuenteFalsa extends NodoFalso {
  buffer: unknown = null; loop = false; iniciado = false; parado = false;
  start() { this.iniciado = true; } stop() { this.parado = true; }
}
export class ContextoFalso {
  sampleRate = 8000; currentTime = 0; state: 'running' | 'suspended' = 'suspended';
  destination = new NodoFalso();
  nodos: unknown[] = [];
  reanudado = 0; suspendido = 0;
  private anotar<T>(n: T): T { this.nodos.push(n); return n; }
  createGain() { return this.anotar(new GainFalso()); }
  createOscillator() { return this.anotar(new OscFalso()); }
  createBiquadFilter() { return this.anotar(new FiltroFalso()); }
  createBufferSource() { return this.anotar(new FuenteFalsa()); }
  createBuffer(_c: number, n: number) { const d = new Float32Array(n); return { getChannelData: () => d }; }
  resume() { this.reanudado++; this.state = 'running'; return Promise.resolve(); }
  suspend() { this.suspendido++; this.state = 'suspended'; return Promise.resolve(); }
  osciladores() { return this.nodos.filter((n): n is OscFalso => n instanceof OscFalso); }
}
