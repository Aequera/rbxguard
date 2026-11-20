import type { CheckMeta } from "../types.js";
import { remotesCheck } from "./remotes.js";
import { invokeClientCheck } from "./invokeClient.js";
import { backdoorsCheck } from "./backdoors.js";
import { clientWritesCheck } from "./clientWrites.js";

export const ALL_CHECKS: CheckMeta[] = [
  remotesCheck,
  invokeClientCheck,
  backdoorsCheck,
  clientWritesCheck,
];
