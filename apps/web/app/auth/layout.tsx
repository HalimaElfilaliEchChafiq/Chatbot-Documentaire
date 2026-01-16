'use client';

import { usePathname } from 'next/navigation';
import { AppLogo } from '~/components/app-logo';

function AuthLayout({ children }: React.PropsWithChildren) {
  const pathname = usePathname();
  const isRegisterPage = pathname === '/auth/register';

  if (isRegisterPage) {
    // Layout LARGE pour la page register
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background lg:bg-muted/30 gap-y-10 lg:gap-y-8 animate-in fade-in slide-in-from-top-16 zoom-in-95 duration-1000 p-4">
        <AppLogo />
        <div className="w-full max-w-[98vw]">
          {children}
        </div>
      </div>
    );
  }

  // Layout STANDARD pour les autres pages auth
  return (
    <div className="flex h-screen flex-col items-center justify-center bg-background lg:bg-muted/30 gap-y-10 lg:gap-y-8 animate-in fade-in slide-in-from-top-16 zoom-in-95 duration-1000">
      <AppLogo />
      <div className="bg-background flex w-full max-w-[23rem] flex-col gap-y-6 rounded-lg px-6 md:w-8/12 md:px-8 md:py-6 lg:w-5/12 lg:px-8 xl:w-4/12 xl:gap-y-8 xl:py-8">
        {children}
      </div>
    </div>
  );
}

export default AuthLayout;
