import { cookies } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { resolveSupportedLocale } from '@/lib/platform/phase7';

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const cookieLocale = cookieStore.get('locale')?.value;
  const locale = resolveSupportedLocale(cookieLocale || process.env.NEXT_PUBLIC_APP_LOCALE || 'en');

  let messages;
  try {
    messages = (await import(`../../messages/${locale}.json`)).default;
  } catch {
    // Fallback to English if the dictionary for the requested locale doesn't exist yet
    messages = (await import(`../../messages/en.json`)).default;
  }

  return {
    locale,
    messages,
  };
});
