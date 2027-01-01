"use server";

import { cfEnv } from "@/lib/cf";
import { currentUserId } from "@/lib/auth/session";
import * as prompts from "@/lib/data/prompts.js";

async function who() {
  const [env, userId] = await Promise.all([cfEnv(), currentUserId()]);
  return { env, userId };
}

export async function listPrompts(): Promise<string[]> {
  const { env, userId } = await who();
  return prompts.listPrompts(env, userId);
}

export async function addPrompt(text: string): Promise<{ ok?: boolean; error?: string }> {
  const { env, userId } = await who();
  return prompts.addPrompt(env, userId, text);
}

export async function removePrompt(text: string): Promise<{ ok?: boolean; error?: string }> {
  const { env, userId } = await who();
  return prompts.removePrompt(env, userId, text);
}
