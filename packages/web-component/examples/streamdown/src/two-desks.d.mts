import type { Brief, EditRequest, Reply } from "./continue-from";

export const PLAN_A: string;
export const PLAN_B: string;
export const PLAN_A_TURNED: string;
export const BRIEF: Brief;
export const REPLY_A: Reply;
export const REPLY_B: Reply;
export const REPLY_TURNED: Reply;
export const INSTRUCTION: string;
export function scriptedAnswer(request: EditRequest): Reply;
