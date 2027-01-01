/** tsx hunt53/src.ts <kind:seed> : the plan the fuzz ran. */
import { plan } from "./gen.js"; import { repair } from "./repair.js";
const [k, i] = process.argv[2]!.split(":"); console.log(repair(plan(k!, +i!)).src);
