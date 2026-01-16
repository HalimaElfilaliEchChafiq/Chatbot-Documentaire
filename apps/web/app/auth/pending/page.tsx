import Link from 'next/link';

import { Button } from '@kit/ui/button';
import { Heading } from '@kit/ui/heading';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();

  return {
    title: 'Validation en attente',
  };
};

function PendingValidationPage() {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-4">
      <div className="max-w-md w-full space-y-6 text-center">
        {/* Icône */}
        <div className="flex justify-center">
          <div className="rounded-full bg-yellow-100 p-6">
            <svg
              className="w-16 h-16 text-yellow-600"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
        </div>

        {/* Titre */}
        <Heading level={3} className="tracking-tight">
          Compte en attente de validation
        </Heading>

        {/* Message */}
        <div className="space-y-4 text-muted-foreground">
          <p>
            Votre compte a été créé avec succès, mais il doit être validé par
            votre manager avant que vous puissiez accéder au tableau de bord.
          </p>
          <p>
            Vous recevrez une notification par email une fois votre compte
            validé.
          </p>
        </div>

        {/* Bouton de déconnexion */}
        <div className="pt-6">
          <form action="/auth/sign-out" method="POST">
            <Button type="submit" variant="outline" className="w-full">
              Se déconnecter
            </Button>
          </form>
        </div>

        {/* Aide */}
        <div className="pt-4 text-sm text-muted-foreground">
          <p>
            Besoin d'aide ? Contactez votre manager ou{' '}
            <a href="mailto:support@company.com" className="text-primary hover:underline">
              le support technique
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}

export default withI18n(PendingValidationPage);
