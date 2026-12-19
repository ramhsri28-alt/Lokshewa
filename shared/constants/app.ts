/**
 * Fixed values shared by every layer.
 * No dependencies. Never import another layer from here.
 */

export const APP_NAME = 'Loksewa Desk';

/** Route paths. The UI and the proxy both read these. */
export const ROUTES = {
  home: '/',
  login: '/login',
  signup: '/signup',
  resetPassword: '/reset-password',
  setNewPassword: '/reset-password/new',
  authCallback: '/auth/callback',
  dashboard: '/dashboard',
  settings: '/settings',
  examination: '/examination',
  documents: '/documents',
  notes: '/notes',
  questions: '/questions',
  practice: '/practice',
  omr: '/omr',
  ai: '/ai',
  currentAffairs: '/current-affairs',
  dashboardSources: '/dashboard/sources',
  search: '/search',
} as const;

/** Pages that need a verified session. */
export const PROTECTED_ROUTES: readonly string[] = [
  ROUTES.dashboard,
  ROUTES.settings,
  ROUTES.examination,
  ROUTES.documents,
  ROUTES.notes,
  ROUTES.questions,
  ROUTES.practice,
  ROUTES.omr,
  ROUTES.ai,
  ROUTES.currentAffairs,
  ROUTES.dashboardSources,
  ROUTES.search,
];

/** Pages that a signed-in user does not need. */
export const GUEST_ONLY_ROUTES: readonly string[] = [ROUTES.login, ROUTES.signup];

export const REGISTRATION_MODES = ['closed', 'invite', 'open'] as const;
export type RegistrationMode = (typeof REGISTRATION_MODES)[number];

export const LANGUAGES = [
  { value: 'ne', label: 'Nepali' },
  { value: 'en', label: 'English' },
] as const;

export const DEFAULT_LANGUAGE = 'ne';
export const DEFAULT_TIMEZONE = 'Asia/Kathmandu';

export const LIMITS = {
  displayNameMax: 80,
  /** Supabase (bcrypt) accepts at most 72 bytes. */
  passwordMin: 8,
  passwordMax: 72,
  inviteCodeMin: 8,
} as const;
