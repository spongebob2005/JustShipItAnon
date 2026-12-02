"use server";

import { hash } from "bcryptjs";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { generatePassword, requireUser } from "@/lib/auth";
import { get, run } from "@/lib/db";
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
  if (get("SELECT id FROM users WHERE email = ?", email)) return { error: `An account for ${email} already exists.` };

  const password = generatePassword();
  run(
    "INSERT INTO users (email, name, company, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'client', ?)",
    email, name, company || null, await hash(password, 10), Date.now(),
  );
  revalidatePath("/admin/clients");
  return { ok: true, message: `Client account created for ${email}.`, secret: password };
}

export async function resetClientPassword(_: FormState, formData: FormData): Promise<FormState> {
  await requireUser("admin");
  const id = Number(formData.get("id"));
  const client = get<{ email: string }>("SELECT email FROM users WHERE id = ? AND role = 'client'", id);
  if (!client) return { error: "Client not found." };
  const password = generatePassword();
  run("UPDATE users SET password_hash = ? WHERE id = ?", await hash(password, 10), id);
  run("DELETE FROM sessions WHERE user_id = ?", id);
  return { ok: true, message: `New password for ${client.email}.`, secret: password };
}
