// Va en su archivo: `dibujo.test.ts` lo pone en lugar de `WebGLRenderer` antes de que se cargue three.js.
/** Lo que `Escena` le pide a `WebGLRenderer`: no dibuja. */
export class RendererFalso {
  shadowMap = { enabled: false, type: 0 };
  outputColorSpace = '';
  info = { render: {}, memory: {} };
  private pr = 1;
  constructor(readonly domElement: unknown) {}
  getPixelRatio = () => this.pr;
  setPixelRatio = (x: number) => void (this.pr = x);
  setSize = () => {};
  setClearColor = () => {};
  render = () => {};
  dispose = () => {};
}
