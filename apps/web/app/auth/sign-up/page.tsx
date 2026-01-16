import { redirect } from 'next/navigation';

import pathsConfig from '~/config/paths.config';
import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();

  return {
    title: i18n.t('auth:signUp'),
  };
};

function SignUpPage() {
  redirect(pathsConfig.auth.register ?? '/auth/register');
}

export default withI18n(SignUpPage);
