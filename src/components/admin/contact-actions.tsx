import { MessageCircle, Phone, Send } from "lucide-react";
import { smsLink, telLink, whatsappLink } from "@/domain/client/contact-links";

/** Ссылки «позвонить / написать» с готовым текстом — без интеграций, открываются на телефоне администратора. */
export function ContactActions({ phone, text }: { phone: string; text?: string }) {
  const links = [
    { href: telLink(phone), label: "Позвонить", icon: Phone },
    { href: whatsappLink(phone, text), label: "WhatsApp", icon: MessageCircle },
    { href: smsLink(phone, text), label: "SMS", icon: Send }
  ].filter((link): link is { href: string; label: string; icon: typeof Phone } =>
    Boolean(link.href)
  );

  return (
    <div className="flex flex-wrap gap-2">
      {links.map((link) => (
        <a
          key={link.label}
          href={link.href}
          target={link.href.startsWith("http") ? "_blank" : undefined}
          rel="noreferrer"
          className="inline-flex h-9 items-center gap-1.5 rounded-md border bg-card px-3 text-sm font-medium hover:bg-muted"
        >
          <link.icon className="h-4 w-4" />
          {link.label}
        </a>
      ))}
    </div>
  );
}
