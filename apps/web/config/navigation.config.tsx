import { Home, User, Users, FileText, Share2 } from 'lucide-react';
import { z } from 'zod';

import { NavigationConfigSchema } from '@kit/ui/navigation-schema';

import pathsConfig from '~/config/paths.config';

const iconClasses = 'w-4';

const routes = [
  {
    label: 'common:routes.application',
    children: [
      {
        label: 'common:routes.home',
        path: pathsConfig.app.home,
        Icon: <Home className={iconClasses} />,
        end: true,
      },
      {
        label: 'Mes Documents',
        path: '/home/documents',
        Icon: <FileText className={iconClasses} />,
      },
      {
        label: 'Documents Partagés',
        path: '/home/shared-documents',
        Icon: <Share2 className={iconClasses} />,
      },
      {
        label: 'Gestion Équipe',
        path: '/home/team',
        Icon: <Users className={iconClasses} />,
      },
      {
        label: 'Mon Profil',
        path: '/home/profile',
        Icon: <User className={iconClasses} />,
      },
    ],
  },
  {
    label: 'common:routes.settings',
    children: [
      {
        label: 'common:routes.profile',
        path: pathsConfig.app.profileSettings,
        Icon: <User className={iconClasses} />,
      },
    ],
  },
] satisfies z.infer<typeof NavigationConfigSchema>['routes'];

export const navigationConfig = NavigationConfigSchema.parse({
  routes,
  style: process.env.NEXT_PUBLIC_NAVIGATION_STYLE,
  sidebarCollapsed: process.env.NEXT_PUBLIC_HOME_SIDEBAR_COLLAPSED,
});
