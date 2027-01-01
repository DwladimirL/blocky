// F24 (`MotorPropio.md`) · los números del motor: «7200», y desde cinco cifras con su punto de miles.
import { formatear } from '../cifras';

export const entero = (n: number): string => (Math.abs(n) < 9999.5 ? String(Math.round(n)) : formatear(n, 0));
