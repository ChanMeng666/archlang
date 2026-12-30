/** The same module runs on the page and, by its URL, in each worker. */
import { jambText, measureOpening } from "archlang/opening-measure";
import { installOpenings } from "./opening-reader.js";

export const OPENING_URL = import.meta.url;
installOpenings(OPENING_URL, { measureOpening, jambText });
