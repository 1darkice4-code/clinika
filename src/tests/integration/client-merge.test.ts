import { afterAll, describe, expect, it } from "vitest";
import { mergeClients } from "@/domain/client/merge.service";
import { prisma } from "@/lib/prisma";

// Объединение дублей: всё переходит к основной карточке, телефон дубля освобождается.
describe.skipIf(!process.env.DATABASE_URL)("client merge", () => {
  const phones = ["+79997700001", "+79997700002", "+79997700003"];
  const tagNames = ["Тест слияния: общий", "Тест слияния: дубль"];
  const clientIds: string[] = [];

  afterAll(async () => {
    await prisma.task.deleteMany({ where: { clientId: { in: clientIds } } });
    await prisma.payment.deleteMany({ where: { clientId: { in: clientIds } } });
    await prisma.giftCertificate.deleteMany({ where: { buyerClientId: { in: clientIds } } });
    await prisma.appointment.deleteMany({ where: { clientId: { in: clientIds } } });
    await prisma.lead.deleteMany({ where: { clientId: { in: clientIds } } });
    await prisma.client.deleteMany({ where: { id: { in: clientIds } } });
    await prisma.tag.deleteMany({ where: { name: { in: tagNames } } });
  });

  it("moves visits, money, notes, tags and referrals to the primary card", async () => {
    const staff = await prisma.user.findFirstOrThrow({ where: { status: "ACTIVE" } });
    const service = await prisma.service.findFirstOrThrow({
      where: { slug: "cosmetologist-consultation" }
    });
    const [primary, duplicate, friend] = await Promise.all(
      phones.map((phone, index) =>
        prisma.client.create({
          data: {
            firstName: ["Анна", "Аня", "Подруга"][index]!,
            lastName: index === 0 ? "Слияние" : null,
            email: index === 1 ? "anya@example.com" : null,
            internalComment: index === 1 ? "Просила звонить после 18" : null,
            phone,
            normalizedPhone: phone
          }
        })
      )
    );
    clientIds.push(primary!.id, duplicate!.id, friend!.id);
    const suffix = Date.now().toString(36).slice(-6).toUpperCase();
    await prisma.client.update({
      where: { id: friend!.id },
      data: { referredByClientId: duplicate!.id }
    });
    const [shared, own] = await Promise.all(
      tagNames.map((name) => prisma.tag.create({ data: { name, color: "#888888" } }))
    );
    await prisma.clientTag.createMany({
      data: [
        { clientId: primary!.id, tagId: shared!.id },
        { clientId: duplicate!.id, tagId: shared!.id },
        { clientId: duplicate!.id, tagId: own!.id }
      ]
    });
    await prisma.clientNote.create({
      data: { clientId: duplicate!.id, authorUserId: staff.id, body: "Заметка дубля" }
    });
    await prisma.task.create({
      data: { clientId: duplicate!.id, createdByUserId: staff.id, title: "Перезвонить" }
    });
    await prisma.lead.create({ data: { publicNumber: `L-M${suffix}`, clientId: duplicate!.id } });
    const visit = await prisma.appointment.create({
      data: {
        publicNumber: `A-M${suffix}`,
        clientId: duplicate!.id,
        serviceId: service.id,
        startsAtUtc: new Date("2031-07-10T02:00:00Z"),
        endsAtUtc: new Date("2031-07-10T02:30:00Z"),
        clinicTimezone: "Asia/Chita",
        priceAtBooking: 2000,
        status: "CONFIRMED",
        creationMethod: "ADMIN"
      }
    });
    await prisma.payment.create({
      data: {
        clientId: duplicate!.id,
        appointmentId: visit.id,
        method: "CASH",
        amount: 2000,
        createdByUserId: staff.id
      }
    });
    await prisma.clientMessenger.create({
      data: {
        clientId: duplicate!.id,
        platform: "telegram",
        chatIdEncrypted: "test",
        chatIdHash: `merge-test-${suffix}`
      }
    });
    await prisma.giftCertificate.create({
      data: {
        number: `S-T${suffix.slice(-5)}`,
        amount: 3000,
        buyerClientId: duplicate!.id,
        expiresAt: new Date(Date.now() + 30 * 86_400_000)
      }
    });

    const { moved } = await mergeClients(primary!.id, duplicate!.id, staff.id);
    expect(moved).toEqual({ appointments: 1, leads: 1, payments: 1, packages: 0 });

    const merged = await prisma.client.findUniqueOrThrow({
      where: { id: primary!.id },
      include: {
        tags: true,
        notes: true,
        tasks: true,
        leads: true,
        appointments: true,
        payments: true,
        messengers: true,
        giftCertificates: true,
        referrals: true
      }
    });
    expect(merged.tags.map((tag) => tag.tagId).sort()).toEqual([shared!.id, own!.id].sort());
    expect(merged.notes).toHaveLength(1);
    expect(merged.tasks).toHaveLength(1);
    expect(merged.leads).toHaveLength(1);
    expect(merged.appointments.map((item) => item.id)).toEqual([visit.id]);
    expect(merged.payments).toHaveLength(1);
    expect(merged.messengers).toHaveLength(1);
    expect(merged.giftCertificates).toHaveLength(1);
    expect(merged.referrals.map((client) => client.id)).toEqual([friend!.id]);
    // Пустые поля заполнились из дубля, свои остались.
    expect(merged.lastName).toBe("Слияние");
    expect(merged.email).toBe("anya@example.com");
    expect(merged.internalComment).toContain(phones[1]);
    expect(merged.internalComment).toContain("Просила звонить после 18");

    const gone = await prisma.client.findUniqueOrThrow({
      where: { id: duplicate!.id },
      include: { tags: true }
    });
    expect(gone.deletedAt).not.toBeNull();
    expect(gone.normalizedPhone).toBe(`merged:${duplicate!.id}`);
    expect(gone.tags).toHaveLength(0);

    await expect(mergeClients(primary!.id, duplicate!.id, staff.id)).rejects.toThrow(
      /Дубль не найден/
    );
    await expect(mergeClients(primary!.id, primary!.id, staff.id)).rejects.toThrow(/саму с собой/);

    // Телефон дубля свободен: по нему можно завести карточку заново.
    const again = await prisma.client.create({
      data: { firstName: "Аня", phone: phones[1]!, normalizedPhone: phones[1]! }
    });
    clientIds.push(again.id);
  });
});
