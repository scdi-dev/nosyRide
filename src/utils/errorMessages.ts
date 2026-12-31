/**
 * Traduction et normalisation centralisées des erreurs techniques / anglaises
 * (Supabase Auth, PostgREST, PostgreSQL, Storage, réseau, JavaScript)
 * en messages clairs, polis et professionnels en français.
 */

export type ErrorContext =
  | 'auth-signin'
  | 'auth-signup'
  | 'auth-reset'
  | 'auth-update-password'
  | 'upload'
  | 'network'
  | 'general';

const TECHNICAL_ENGLISH_PATTERN =
  /\b(invalid|failed|faild|error|typeerror|syntaxerror|referenceerror|rangeerror|cannot|could not|unable to|not found|not allowed|forbidden|unauthorized|denied|expired|missing|undefined|null|syntax|column|relation|constraint|duplicate|foreign key|violates|row-level|security|schema|pgrst|postgres|postgrest|supabase|sql|json|jwt|token|otp|bucket|mime|payload|socket|timeout|network|fetch|bad gateway|internal server|service unavailable|http \d{3})\b/i;

const DEFAULT_FALLBACK: Record<ErrorContext, string> = {
  'auth-signin':
    'Impossible de vous connecter pour le moment. Veuillez vérifier vos identifiants et réessayer.',
  'auth-signup':
    'La création de votre compte n’a pas abouti. Veuillez vérifier vos informations et réessayer.',
  'auth-reset':
    'Impossible d’envoyer le lien de réinitialisation pour le moment. Veuillez réessayer ultérieurement.',
  'auth-update-password':
    'Impossible de mettre à jour votre mot de passe pour le moment. Veuillez réessayer.',
  upload:
    'Le téléversement du fichier a échoué. Veuillez réessayer avec une image valide.',
  network:
    'Connexion au serveur impossible. Veuillez vérifier votre accès internet et réessayer.',
  general:
    'Une erreur est survenue. Veuillez réessayer dans quelques instants.',
};

function extractRawMessage(err: unknown): string {
  if (!err) return '';
  if (typeof err === 'string') return err.trim();
  if (err instanceof Error) return (err.message || '').trim();
  if (typeof err === 'object' && 'message' in err) {
    return String((err as {message?: unknown}).message ?? '').trim();
  }
  return '';
}

function extractErrorCode(err: unknown): string {
  if (!err || typeof err !== 'object') return '';
  if ('code' in err && (err as {code?: unknown}).code) {
    return String((err as {code?: unknown}).code).toLowerCase();
  }
  return '';
}

export function formatUserError(
  err: unknown,
  fallback?: string,
  context: ErrorContext = 'general',
): string {
  const defaultMsg = fallback || DEFAULT_FALLBACK[context];
  const raw = extractRawMessage(err);
  const code = extractErrorCode(err);

  if (!raw && !code) return defaultMsg;

  const lower = `${code} ${raw}`.toLowerCase();

  // --- Authentification ---
  if (
    lower.includes('invalid login credentials') ||
    lower.includes('invalid_credentials') ||
    lower.includes('invalid credentials') ||
    lower.includes('wrong password')
  ) {
    return 'L’adresse e-mail ou le mot de passe que vous avez saisi est incorrect.';
  }

  if (lower.includes('email not confirmed') || lower.includes('email_not_confirmed')) {
    return 'Votre adresse e-mail n’a pas encore été confirmée. Veuillez consulter votre boîte de réception avant de vous connecter.';
  }

  if (
    lower.includes('user already registered') ||
    lower.includes('already been registered') ||
    lower.includes('email_exists') ||
    lower.includes('user_already_exists')
  ) {
    return 'Un compte existe déjà avec cette adresse e-mail. Connectez-vous ou utilisez « Mot de passe oublié ? ».';
  }

  if (lower.includes('user not found') || lower.includes('user_not_found')) {
    return 'Aucun compte n’est associé à cette adresse e-mail.';
  }

  if (
    lower.includes('password should be at least') ||
    lower.includes('password is too short') ||
    lower.includes('weak_password') ||
    lower.includes('weak password')
  ) {
    return 'Votre mot de passe doit contenir au moins 6 caractères.';
  }

  if (
    lower.includes('new password should be different') ||
    lower.includes('same_password')
  ) {
    return 'Veuillez choisir un mot de passe différent de votre mot de passe actuel.';
  }

  if (
    lower.includes('unable to validate email') ||
    lower.includes('invalid email') ||
    lower.includes('email address is invalid') ||
    lower.includes('email_address_invalid')
  ) {
    return 'Veuillez saisir une adresse e-mail valide.';
  }

  if (
    lower.includes('email rate limit') ||
    lower.includes('over_email_send_rate_limit') ||
    lower.includes('too many requests') ||
    lower.includes('over_request_rate_limit') ||
    lower.includes('rate limit')
  ) {
    return 'Trop de tentatives effectuées. Veuillez patienter quelques instants avant de réessayer.';
  }

  if (
    lower.includes('error sending recovery email') ||
    lower.includes('error sending confirmation email') ||
    lower.includes('error sending magic link')
  ) {
    return 'L’envoi de l’e-mail est temporairement indisponible. Veuillez réessayer plus tard ou contacter l’administration.';
  }

  if (
    lower.includes('otp_expired') ||
    lower.includes('otp expired') ||
    lower.includes('token has expired') ||
    lower.includes('email link is invalid') ||
    lower.includes('link has expired')
  ) {
    return 'Ce lien a expiré ou n’est plus valide. Veuillez renouveler votre demande.';
  }

  if (
    lower.includes('jwt expired') ||
    lower.includes('session_not_found') ||
    lower.includes('auth session missing') ||
    lower.includes('invalid refresh token') ||
    lower.includes('refresh_token_not_found')
  ) {
    return 'Votre session a expiré. Veuillez vous reconnecter.';
  }

  if (
    lower.includes('signups not allowed') ||
    lower.includes('signup_disabled')
  ) {
    return 'La création de nouveaux comptes est temporairement désactivée.';
  }

  if (lower.includes('user_banned') || lower.includes('user is banned')) {
    return 'Ce compte a été suspendu. Veuillez contacter l’administration nosyRide.';
  }

  // --- Réseau & connectivité ---
  if (
    lower.includes('failed to fetch') ||
    lower.includes('failed to load') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed') ||
    lower.includes('internet_disconnected') ||
    lower.includes('err_name_not_resolved') ||
    lower.includes('err_connection') ||
    (lower.includes('typeerror') && lower.includes('fetch'))
  ) {
    return 'Connexion au serveur impossible. Veuillez vérifier votre accès internet puis réessayer.';
  }

  if (
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('aborterror')
  ) {
    return 'La réponse du serveur a pris trop de temps. Veuillez réessayer.';
  }

  if (lower.includes('invalid path specified in request url')) {
    return 'Le service est momentanément inaccessible. Veuillez réessayer dans quelques instants.';
  }

  // --- Base de données / Contraintes / Droits ---
  if (
    code === '23505' ||
    lower.includes('duplicate key') ||
    lower.includes('unique constraint')
  ) {
    if (lower.includes('plate_number')) {
      return 'Cette plaque d’immatriculation est déjà enregistrée.';
    }
    if (lower.includes('vehicle_categories') || lower.includes('code')) {
      return 'Ce code de type de véhicule est déjà utilisé.';
    }
    if (lower.includes('field_key')) {
      return 'Cet identifiant de champ existe déjà dans ce formulaire.';
    }
    return 'Cette information est déjà enregistrée.';
  }

  if (code === '23503' || lower.includes('foreign key constraint')) {
    return 'Cette opération est impossible car cet élément est utilisé par des données existantes.';
  }

  if (code === '23514' || lower.includes('check constraint')) {
    return 'Certaines informations saisies ne sont pas valides. Veuillez vérifier votre saisie.';
  }

  if (code === '23502' || lower.includes('not-null constraint')) {
    return 'Veuillez renseigner tous les champs obligatoires.';
  }

  if (code === '22p02' || lower.includes('invalid input syntax')) {
    return 'Le format d’une information saisie est incorrect.';
  }

  if (
    code === '42501' ||
    lower.includes('permission denied') ||
    lower.includes('row-level security') ||
    lower.includes('insufficient_privilege') ||
    lower.includes('not authorized')
  ) {
    return 'Vous n’avez pas l’autorisation d’effectuer cette action.';
  }

  if (
    code === 'pgrst202' ||
    code === 'pgrst205' ||
    code === '42883' ||
    code === '42p01' ||
    lower.includes('could not find the function') ||
    lower.includes('schema cache') ||
    lower.includes('does not exist')
  ) {
    return 'Ce service est en cours de mise à jour. Veuillez réessayer dans quelques instants.';
  }

  // --- Stockage fichiers ---
  if (
    lower.includes('exceeded the maximum allowed size') ||
    lower.includes('payload too large')
  ) {
    return 'Le fichier sélectionné est trop volumineux (2 Mo maximum).';
  }

  if (lower.includes('mime type') || lower.includes('invalid file type')) {
    return 'Ce format de fichier n’est pas pris en charge (JPG, PNG ou WebP uniquement).';
  }

  if (lower.includes('bucket not found')) {
    return 'Le service d’enregistrement des photos est temporairement indisponible.';
  }

  // --- Erreurs serveur / HTTP / JS brutes ---
  if (
    lower.includes('internal server error') ||
    lower.includes('bad gateway') ||
    lower.includes('service unavailable') ||
    lower.includes('erreur rpc') ||
    lower.includes('typeerror') ||
    lower.includes('referenceerror') ||
    lower.includes('syntaxerror') ||
    lower.includes('rangeerror') ||
    lower.includes('failed to ') ||
    lower.includes('cannot read properties') ||
    lower.includes('is not defined') ||
    lower.includes('is not a function') ||
    lower.includes('unexpected token')
  ) {
    return defaultMsg;
  }

  // Si le message est déjà un texte français métier (ex: raise exception '...'), le garder
  if (raw && !TECHNICAL_ENGLISH_PATTERN.test(raw)) {
    return raw;
  }

  return defaultMsg;
}
