/** Domain types for the signed-in user. No framework imports. */

export type Language = 'ne' | 'en';

export interface SignedInUser {
  id: string;
  email: string | null;
}

export interface Profile {
  id: string;
  displayName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserPreferences {
  userId: string;
  preferredLanguage: Language;
  timezone: string;
  examDate: string | null;
  studyHoursPerDay: number | null;
  dailyQuestionTarget: number | null;
  onboardingCompletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
