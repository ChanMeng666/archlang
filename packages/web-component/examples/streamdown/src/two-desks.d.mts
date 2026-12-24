import type { Agreement } from "./agreement";
import type { Brief, EditRequest, Reply } from "./continue-from";

export const PLAN_A: string;
export const PLAN_B: string;
export const PLAN_A_TURNED: string;
export const PLAN_SHORT: string;
export const PLAN_DROPPED: string;
export const BRIEF: Brief;
export const AGREEMENT: Agreement;
export const REPLY_A: Reply;
export const REPLY_B: Reply;
export const REPLY_TURNED: Reply;
export const INSTRUCTION: string;
export const INSTRUCTION_WIDER: string;
export function scriptedAnswer(request: EditRequest): Reply;
