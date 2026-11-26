import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/server/db";
import { ApiError, parse } from "@/server/http";
import { hashPassword, verifyPassword } from "./password";
import { createSession, type OwnerSession } from "./session";

const RESERVED_SLUGS = new Set(["api", "dashboard", "entrar", "cadastro", "l", "admin"]);

export const phoneSchema = (message: string) =>
  z
    .string({ error: message })
    .transform((value) => value.replace(/[\s()-]/g, ""))
    .pipe(z.string().regex(/^\d{10,11}$/, message));

const signupSchema = z.object({
  carWashName: z
    .string({ error: "Informe o nome do lava-jato." })
    .trim()
    .min(2, "Informe o nome do lava-jato.")
    .max(80, "Nome muito longo."),
  slug: z
    .string({ error: "Informe o endereço." })
    .trim()
    .min(3, "O endereço precisa ter de 3 a 40 caracteres.")
    .max(40, "O endereço precisa ter de 3 a 40 caracteres.")
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use só letras minúsculas, números e hífen."),
  email: z
    .string({ error: "Informe um e-mail válido." })
    .trim()
    .toLowerCase()
    .pipe(z.email("Informe um e-mail válido.")),
  password: z
    .string({ error: "A senha precisa ter 8 ou mais caracteres." })
    .min(8, "A senha precisa ter 8 ou mais caracteres.")
    .max(200, "Senha muito longa."),
  ownerWhatsapp: phoneSchema("Informe o WhatsApp com DDD (10 ou 11 dígitos)."),
});

const loginSchema = z.object({
  email: z.string({ error: "Informe o e-mail." }).trim().toLowerCase().min(1, "Informe o e-mail."),
  password: z.string({ error: "Informe a senha." }).min(1, "Informe a senha."),
});

const slugTaken = () => new ApiError(409, "SLUG_TAKEN", "Esse endereço já está em uso.", { slug: "Esse endereço já está em uso." });
const emailTaken = () => new ApiError(409, "EMAIL_TAKEN", "Esse e-mail já está cadastrado.", { email: "Esse e-mail já está cadastrado." });

/** Creates Owner + CarWash in one transaction and returns the new session cookie. */
export async function signup(rawBody: unknown): Promise<{ session: OwnerSession; cookie: string }> {
  const input = parse(signupSchema, rawBody);
  if (RESERVED_SLUGS.has(input.slug)) throw slugTaken();

  const passwordHash = await hashPassword(input.password);
  try {
    const carWash = await db.carWash.create({
      data: {
        slug: input.slug,
        name: input.carWashName,
        ownerWhatsapp: input.ownerWhatsapp,
        owner: { create: { email: input.email, passwordHash } },
      },
      include: { owner: true },
    });
    const owner = carWash.owner!;
    const cookie = await createSession(owner.id);
    return { session: { owner: { id: owner.id, email: owner.email }, carWash }, cookie };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const target = String(error.meta?.target ?? "");
      throw target.includes("email") ? emailTaken() : slugTaken();
    }
    throw error;
  }
}

// Verified when the e-mail does not exist so response time does not reveal valid e-mails.
let dummyHash: Promise<string> | undefined;

export async function login(rawBody: unknown): Promise<{ session: OwnerSession; cookie: string }> {
  const input = parse(loginSchema, rawBody);
  const owner = await db.owner.findUnique({
    where: { email: input.email },
    include: { carWash: true },
  });
  dummyHash ??= hashPassword("dummy-password-for-timing");
  const valid = await verifyPassword(input.password, owner?.passwordHash ?? (await dummyHash));
  if (!owner || !valid) {
    throw new ApiError(401, "UNAUTHENTICATED", "E-mail ou senha incorretos.");
  }
  const cookie = await createSession(owner.id);
  return {
    session: { owner: { id: owner.id, email: owner.email }, carWash: owner.carWash },
    cookie,
  };
}
