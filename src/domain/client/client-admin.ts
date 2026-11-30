import { Prisma } from "@prisma/client/index";
import { z } from "zod";
import { clientNameSchema, optionalEmailSchema, phoneSchema } from "@/domain/client/client.schemas";
import { normalizePhone } from "@/domain/client/phone";
import { ConflictError } from "@/lib/errors";

export const clientFormSchema = z.object({
  firstName: clientNameSchema,
  lastName: z.string().trim().max(80).optional(),
  phone: phoneSchema,
  email: optionalEmailSchema,
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal("")),
  internalComment: z.string().trim().max(2000).optional()
});

export type ClientFormInput = z.infer<typeof clientFormSchema>;

/** Поля клиента из формы CRM в виде, готовом для записи в БД. */
export function clientFormToData(input: ClientFormInput) {
  return {
    firstName: input.firstName,
    lastName: input.lastName || null,
    phone: input.phone,
    normalizedPhone: normalizePhone(input.phone),
    email: input.email || null,
    birthDate: input.birthDate ? new Date(`${input.birthDate}T00:00:00.000Z`) : null,
    internalComment: input.internalComment || null
  };
}

/** Телефон уникален: дубль превращаем в понятную ошибку вместо 500. */
export function rethrowDuplicatePhone(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new ConflictError("Клиент с таким телефоном уже есть в базе");
  }
  throw error;
}
