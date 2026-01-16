'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@kit/ui/card';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { CheckCircle2, XCircle, Eye, EyeOff, Loader2, LogOut } from 'lucide-react';
import { useUser } from '@kit/supabase/hooks/use-user';
import { useSignOut } from '@kit/supabase/hooks/use-sign-out';

type RegistrationStep = 'credentials' | 'position' | 'pending';

interface Position {
  id: string;
  name: string;
  code: string;
  level: number;
  parent_code: string | null;
}

export default function RegisterPage() {
  const router = useRouter();
  const user = useUser();
  const signOut = useSignOut();
  const [step, setStep] = useState<RegistrationStep>('credentials');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Étape 1 : Credentials
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Étape 2 : Position
  const [positions, setPositions] = useState<Position[]>([]);
  const [selectedPosition, setSelectedPosition] = useState<string | null>(null);
  const [isCreatingNewPosition, setIsCreatingNewPosition] = useState(false);
  const [newPositionName, setNewPositionName] = useState('');
  const [parentPositionCode, setParentPositionCode] = useState<string>('[1]');
  
  // Navigation hiérarchique
  const [navigationPath, setNavigationPath] = useState<Position[]>([]);
  const [currentLevel, setCurrentLevel] = useState(2); // Commence au niveau 2 (départements)

  // Étape 3 : Pending
  const [registrationId, setRegistrationId] = useState<string | null>(null);
  const [validators, setValidators] = useState<string[]>([]);

  // Validation du nom propre
  const validateFullName = (name: string): boolean => {
    const nameRegex = /^[A-ZÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞ][a-zàáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿ]+(\s[A-ZÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞ][a-zàáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿ]+)+$/;
    return nameRegex.test(name.trim());
  };

  // Validation de l'email
  const validateEmail = (email: string): boolean => {
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    return emailRegex.test(email);
  };

  // Validation du mot de passe robuste
  const validatePassword = (pwd: string): { valid: boolean; errors: string[] } => {
    const errors: string[] = [];
    
    if (pwd.length < 8) {
      errors.push('Au moins 8 caractères');
    }
    if (!/[A-Z]/.test(pwd)) {
      errors.push('Au moins une majuscule');
    }
    if (!/[a-z]/.test(pwd)) {
      errors.push('Au moins une minuscule');
    }
    if (!/[0-9]/.test(pwd)) {
      errors.push('Au moins un chiffre');
    }
    if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(pwd)) {
      errors.push('Au moins un symbole (!@#$%...)');
    }

    return { valid: errors.length === 0, errors };
  };

  // Soumettre l'étape 1
  const handleStep1Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    // Validations
    if (!validateFullName(fullName)) {
      setError('Le nom complet doit contenir au moins un prénom et un nom (format : Prénom Nom)');
      return;
    }

    if (!validateEmail(email)) {
      setError('Format d\'email invalide');
      return;
    }

    const passwordValidation = validatePassword(password);
    if (!passwordValidation.valid) {
      setError('Mot de passe faible : ' + passwordValidation.errors.join(', '));
      return;
    }

    if (password !== confirmPassword) {
      setError('Les mots de passe ne correspondent pas');
      return;
    }

    // Charger les positions disponibles
    setLoading(true);
    try {
      const response = await fetch('/api/positions');
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Erreur lors du chargement des positions');
      }

      setPositions(data.positions || []);
      setStep('position');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Soumettre l'étape 2
  const handleStep2Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!isCreatingNewPosition && !selectedPosition) {
      setError('Veuillez sélectionner un poste ou créer un nouveau département');
      return;
    }

    if (isCreatingNewPosition && !newPositionName.trim()) {
      setError('Veuillez entrer le nom du nouveau département');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          email,
          password,
          positionCode: isCreatingNewPosition ? parentPositionCode : selectedPosition,
          isNewPosition: isCreatingNewPosition,
          newPositionName: isCreatingNewPosition ? newPositionName : undefined,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Erreur lors de l\'inscription');
      }

      setRegistrationId(data.registrationId);
      setValidators(data.validators || []);
      setStep('pending');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Rendu de l'étape 1 : Credentials
  const renderStep1 = () => (
    <Card className="w-full max-w-md mx-auto shadow-lg border-0">
      <CardHeader>
        <CardTitle>Inscription - Informations personnelles</CardTitle>
        <CardDescription>
          Créez votre compte pour accéder au chatbot documentaire
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleStep1Submit} className="space-y-4">
          {/* Nom complet */}
          <div>
            <Label htmlFor="fullName">Nom complet</Label>
            <Input
              id="fullName"
              type="text"
              placeholder="Prénom Nom"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className={fullName && !validateFullName(fullName) ? 'border-red-500' : ''}
              required
            />
            {fullName && !validateFullName(fullName) && (
              <p className="text-xs text-red-500 mt-1">Format invalide (ex: Jean Dupont)</p>
            )}
          </div>

          {/* Email */}
          <div>
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              placeholder="exemple@domaine.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={email && !validateEmail(email) ? 'border-red-500' : ''}
              required
            />
            {email && !validateEmail(email) && (
              <p className="text-xs text-red-500 mt-1">Format d'email invalide</p>
            )}
          </div>

          {/* Mot de passe */}
          <div>
            <Label htmlFor="password">Mot de passe</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {password && (
              <div className="mt-2 space-y-1">
                {validatePassword(password).errors.map((err, idx) => (
                  <p key={idx} className="text-xs text-red-500 flex items-center gap-1">
                    <XCircle size={12} /> {err}
                  </p>
                ))}
                {validatePassword(password).valid && (
                  <p className="text-xs text-green-600 flex items-center gap-1">
                    <CheckCircle2 size={12} /> Mot de passe robuste
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Confirmation mot de passe */}
          <div>
            <Label htmlFor="confirmPassword">Confirmer le mot de passe</Label>
            <div className="relative">
              <Input
                id="confirmPassword"
                type={showConfirmPassword ? 'text' : 'password'}
                placeholder="••••••••"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={confirmPassword && password !== confirmPassword ? 'border-red-500' : ''}
                required
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
              >
                {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {confirmPassword && password !== confirmPassword && (
              <p className="text-xs text-red-500 mt-1 flex items-center gap-1">
                <XCircle size={12} /> Les mots de passe ne correspondent pas
              </p>
            )}
            {confirmPassword && password === confirmPassword && (
              <p className="text-xs text-green-600 mt-1 flex items-center gap-1">
                <CheckCircle2 size={12} /> Mots de passe identiques
              </p>
            )}
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <Button
            type="submit"
            className="w-full"
            disabled={loading || !validateFullName(fullName) || !validateEmail(email) || !validatePassword(password).valid || password !== confirmPassword}
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Chargement...
              </>
            ) : (
              'Étape suivante'
            )}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="justify-center">
        <p className="text-sm text-gray-600">
          Déjà inscrit ?{' '}
          <a href="/auth/sign-in" className="text-blue-600 hover:underline">
            Se connecter
          </a>
        </p>
      </CardFooter>
    </Card>
  );

  // Rendu de l'étape 2 : Position hiérarchique avec navigation progressive
  const renderStep2 = () => {
    // Obtenir le parent actuel (dernier élément du path, ou racine)
    const currentParent = navigationPath.length > 0 
      ? navigationPath[navigationPath.length - 1] 
      : null;

    const maxLevel = positions.reduce((max, pos) => Math.max(max, pos.level), 2);
    const hasChildren = (code: string) => positions.some((pos) => pos.parent_code === code);
    
    // Filtrer les positions enfants du parent actuel
    const childPositions = positions.filter(pos => {
      if (!currentParent) {
        // Si pas de parent, afficher les départements de niveau 2
        return pos.level === 2;
      }
      // Sinon, afficher les enfants directs
      return pos.parent_code === currentParent.code && pos.level === currentParent.level + 1;
    }).sort((a, b) => a.name.localeCompare(b.name));

    // Fonction pour naviguer vers un enfant
    const navigateToChild = (position: Position) => {
      if (!hasChildren(position.code)) {
        // Feuille, on peut sélectionner
        setSelectedPosition(position.code);
        setIsCreatingNewPosition(false);
      } else {
        // Sinon, on descend dans l'arbre
        setNavigationPath([...navigationPath, position]);
        setCurrentLevel(position.level + 1);
        setSelectedPosition(null);
        setIsCreatingNewPosition(false);
      }
    };

    // Fonction pour remonter d'un niveau
    const navigateBack = () => {
      if (navigationPath.length > 0) {
        const newPath = [...navigationPath];
        newPath.pop();
        setNavigationPath(newPath);
        const lastItem = newPath.length > 0 ? newPath[newPath.length - 1] : undefined;
        setCurrentLevel(lastItem ? lastItem.level + 1 : 2);
        setSelectedPosition(null);
        setIsCreatingNewPosition(false);
      }
    };

    return (
      <Card className="w-full shadow-lg border-0">
        <CardHeader className="bg-gradient-to-r from-blue-50 to-indigo-50 border-b">
          <CardTitle className="text-2xl">Sélectionnez votre poste dans l'organisation</CardTitle>
          <CardDescription className="text-base">
            Naviguez dans la hiérarchie pour sélectionner votre poste (dernier niveau)
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6">
          {/* Breadcrumb / Fil d'Ariane */}
          {navigationPath.length > 0 && (
            <div className="mb-6 p-4 bg-gray-50 rounded-lg flex items-center gap-2 text-sm flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setNavigationPath([]);
                  setCurrentLevel(2);
                  setSelectedPosition(null);
                }}
                className="text-blue-600 hover:text-blue-800 font-medium hover:underline"
              >
                🏢 Direction Générale
              </button>
              {navigationPath.map((pos, idx) => (
                <div key={pos.code} className="flex items-center gap-2">
                  <span className="text-gray-400 text-lg">→</span>
                  <button
                    type="button"
                    onClick={() => {
                      setNavigationPath(navigationPath.slice(0, idx + 1));
                      setCurrentLevel(pos.level + 1);
                      setSelectedPosition(null);
                    }}
                    className={idx === navigationPath.length - 1 ? 'font-semibold text-gray-900' : 'text-blue-600 hover:text-blue-800 hover:underline'}
                  >
                    {pos.name}
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Bouton retour en haut à gauche */}
          {navigationPath.length > 0 && (
            <div className="mb-6">
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={navigateBack}
                className="gap-2 hover:bg-gray-100"
              >
                ← Retour au niveau précédent
              </Button>
            </div>
          )}

          <form onSubmit={handleStep2Submit} className="space-y-6">
            {/* Positions disponibles au niveau actuel */}
            {childPositions.length > 0 && (
              <div>
                <h3 className="text-xl font-bold mb-4 text-gray-900">
                  {currentLevel === 2 && '📂 Départements principaux'}
                  {currentLevel > 2 && currentLevel < maxLevel && '📁 Sous-départements'}
                  {currentLevel >= maxLevel && '👤 Postes disponibles - Sélectionnez votre poste'}
                </h3>
                <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-3 max-h-[650px] overflow-y-auto p-2">
                  {childPositions.map((pos) => {
                    const positionHasChildren = hasChildren(pos.code);
                    return (
                      <button
                        key={pos.id}
                        type="button"
                        onClick={() => navigateToChild(pos)}
                        className={`p-4 text-left border-2 rounded-lg transition-all shadow-sm hover:shadow-md ${
                          selectedPosition === pos.code
                            ? 'border-blue-500 bg-blue-50 shadow-lg'
                            : 'border-gray-200 hover:border-blue-400 hover:bg-blue-50/30'
                        }`}
                      >
                        <div className="flex flex-col">
                          <div className="font-semibold text-sm text-gray-900 line-clamp-2">{pos.name}</div>
                          <div className="text-xs text-gray-500 mt-1">Niv. {pos.level}</div>
                          {positionHasChildren && (
                            <span className="text-blue-500 text-xl mt-2 self-end">→</span>
                          )}
                          {!positionHasChildren && selectedPosition === pos.code && (
                            <CheckCircle2 className="text-blue-600 mt-2 self-end" size={20} />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Message si aucune position au niveau actuel */}
            {childPositions.length === 0 && (
              <Alert className="bg-yellow-50 border-yellow-200">
                <AlertDescription className="text-base">
                  Aucun poste disponible à ce niveau. Vous pouvez créer un nouveau département ci-dessous.
                </AlertDescription>
              </Alert>
            )}

            {/* Divider */}
            {(currentLevel < maxLevel || childPositions.length === 0) && (
              <div className="relative my-8">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-gray-300" />
                </div>
                <div className="relative flex justify-center text-sm uppercase">
                  <span className="bg-white px-4 text-gray-500 font-medium">Ou</span>
                </div>
              </div>
            )}

            {/* Créer nouveau département (seulement si on a un parent) */}
            {currentParent && (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setIsCreatingNewPosition(!isCreatingNewPosition);
                    setSelectedPosition(null);
                    setParentPositionCode(currentParent.code);
                  }}
                  className={`w-full p-6 text-left border-2 border-dashed rounded-xl transition-all ${
                    isCreatingNewPosition
                      ? 'border-blue-500 bg-blue-50 shadow-md'
                      : 'border-gray-300 hover:border-blue-400 hover:bg-blue-50/30'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="text-3xl">➕</div>
                    <div>
                      <div className="font-semibold text-lg">Créer un nouveau département</div>
                      <div className="text-sm text-gray-600 mt-1">
                        Sous : <span className="font-medium">{currentParent.name}</span>
                      </div>
                    </div>
                  </div>
                </button>

                {isCreatingNewPosition && (
                  <div className="mt-4 space-y-4 p-6 bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl border border-blue-200">
                    <div>
                      <Label htmlFor="newPositionName" className="text-base font-semibold">Nom du nouveau département</Label>
                      <Input
                        id="newPositionName"
                        type="text"
                        placeholder="Ex: Équipe Marketing Digital"
                        value={newPositionName}
                        onChange={(e) => setNewPositionName(e.target.value)}
                        required={isCreatingNewPosition}
                        className="mt-2 text-base p-3"
                      />
                      <p className="text-sm text-gray-600 mt-2">
                        📍 Parent : <span className="font-medium">{currentParent.name}</span>
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {error && (
              <Alert variant="destructive" className="bg-red-50 border-red-200">
                <AlertDescription className="text-base">{error}</AlertDescription>
              </Alert>
            )}

            <div className="flex gap-4 pt-4">
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => setStep('credentials')}
                disabled={loading}
                className="px-8"
              >
                ← Étape précédente
              </Button>
              <Button
                type="submit"
                size="lg"
                className="flex-1 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700"
                disabled={loading || (!selectedPosition && !isCreatingNewPosition) || (isCreatingNewPosition && !newPositionName.trim())}
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                    Envoi de la demande...
                  </>
                ) : (
                  'Soumettre l\'inscription ✓'
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    );
  };

  // Rendu de l'étape 3 : En attente de validation
  const renderStep3 = () => (
    <Card className="w-full max-w-md mx-auto shadow-lg border-0">
      <CardHeader>
        <CardTitle className="text-center">✅ Inscription en attente</CardTitle>
        <CardDescription className="text-center">
          Votre demande a été envoyée avec succès
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Alert>
          <AlertDescription>
            Votre inscription doit être validée par vos futurs supérieurs hiérarchiques avant d'accéder au chatbot documentaire.
          </AlertDescription>
        </Alert>

        <div>
          <h4 className="font-semibold mb-2">Validateurs :</h4>
          <ol className="space-y-2">
            {validators.map((validator, idx) => (
              <li key={idx} className="flex items-center gap-2 text-sm">
                <div className="w-6 h-6 rounded-full bg-gray-200 flex items-center justify-center text-xs">
                  {idx + 1}
                </div>
                <span className="text-gray-600">{validator}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="bg-blue-50 p-4 rounded-lg">
          <p className="text-sm text-blue-900">
            📧 Vous recevrez un email dès que votre inscription sera approuvée par tous les validateurs.
          </p>
        </div>

        <Button
          onClick={() => router.push('/auth/sign-in')}
          variant="outline"
          className="w-full"
        >
          Retour à la connexion
        </Button>
      </CardContent>
    </Card>
  );

  return (
    <div className="w-full">
      {user.data && (
        <Card className="w-full mb-6 border-0 shadow-lg">
          <CardHeader>
            <CardTitle>Déjà connecté</CardTitle>
            <CardDescription>
              Vous êtes déjà connecté en tant que {user.data.email}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Alert>
              <AlertDescription>
                Pour créer un nouveau compte, veuillez d'abord vous déconnecter.
              </AlertDescription>
            </Alert>
            <div className="flex gap-4">
              <Button 
                onClick={() => router.push('/home')}
                className="flex-1"
              >
                Retour à l'accueil
              </Button>
              <Button 
                onClick={() => signOut.mutateAsync()}
                variant="outline"
                className="flex-1"
              >
                <LogOut className="w-4 h-4 mr-2" />
                Se déconnecter
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
      
      {!user.data && (
        <>
          {step === 'credentials' && renderStep1()}
          {step === 'position' && renderStep2()}
          {step === 'pending' && renderStep3()}
        </>
      )}
    </div>
  );
}
