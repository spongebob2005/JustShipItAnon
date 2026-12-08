"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { endAllSessions, generatePassword, requireUser } from "@/lib/auth";
import { get, run } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import type { FormState } from "@/lib/types";

const NewClient = z.object({
  name: z.string().trim().min(2, "Enter the client's name.").max(120),
  email: z.string().trim().email("Enter a valid email.").max(200),
  company: z.string().trim().max(160).optional(),
});

export async function createClient(_: FormState, formData: FormData): Promise<FormState> {
  await requireUser("admin");
  const parsed = NewClient.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, email, company } = parsed.data;
  if (await get("SELECT id FROM users WHERE email = ?", email)) return { error: `An account for ${email} already exists.` };

  const password = generatePassword();
  await run(
    "INSERT INTO users (email, name, company, password_hash, role, created_at, must_change_password) VALUES (?, ?, ?, ?, 'client', ?, 1)",
    email, name, company || null, await hashPassword(password), Date.now(),
  );
  revalidatePath("/admin/clients");
  return { ok: true, message: `Client account created for ${email}.`, secret: password };
}

export async function resetClientPassword(_: FormState, formData: FormData): Promise<FormState> {
  await requireUser("admin");
  const id = Number(formData.get("id"));
  const client = await get<{ email: string }>("SELECT email FROM users WHERE id = ? AND role = 'client'", id);
  if (!client) return { error: "Client not found." };
  const password = generatePassword();
  await run("UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?", await hashPassword(password), id);
  await endAllSessions(id);
  return { ok: true, message: `New password for ${client.email}.`, secret: password };
}
