"use client";

import { NextIntlClientProvider } from "next-intl";

function messageFallback({ namespace, key }: { namespace?: string; key: string }) {
  const label = key
    .split(".")
    .at(-1)
    ?.replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[-_]/g, " ")
    .replace(/^./, (letter) => letter.toUpperCase());
  return label || namespace || key;
}

type Props = {
  locale: string;
  messages: React.ComponentProps<typeof NextIntlClientProvider>["messages"];
  children: React.ReactNode;
};

export default function IntlProvider({ locale, messages, children }: Props) {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={messages}
      getMessageFallback={messageFallback}
    >
      {children}
    </NextIntlClientProvider>
  );
}
