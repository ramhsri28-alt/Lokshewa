/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DashboardHome } from '@/components/dashboard/dashboard-home';
import type { DashboardStats } from '@modules/progress-analytics/dashboard-stats';

const empty: DashboardStats = {
  accuracyPercent: null,
  correctCount: 0,
  wrongCount: 0,
  answeredCount: 0,
  mcqsSolved: 0,
  mockSetCount: 0,
  examAttemptCount: 0,
  inProgressCount: 0,
  lastPractice: null,
  streakDays: 0,
  activeDaysThisWeek: 0,
  documentCount: 0,
  noteCount: 0,
  latestArticle: null,
};

describe('DashboardHome with no work yet', () => {
  it('shows 0% accuracy, 0 mock sets and 0-day streak', () => {
    render(
      <DashboardHome displayName={null} email="a@example.com" timezone="UTC" stats={empty} timeZone="UTC" />,
    );
    expect(screen.getByText('0% Accuracy')).toBeInTheDocument();
    expect(screen.getByText('0 Mock Sets')).toBeInTheDocument();
    expect(screen.getByText('0 Days Active')).toBeInTheDocument();
    expect(screen.queryByText(/76\.4/)).toBeNull();
    expect(screen.queryByText(/14 Mock/)).toBeNull();
    expect(screen.queryByText(/6 Days Active/)).toBeNull();
  });

  it('points the first actions at real pages', () => {
    render(
      <DashboardHome displayName={null} email="a@example.com" timezone="UTC" stats={empty} timeZone="UTC" />,
    );
    const upload = screen.getByRole('link', { name: /Upload a document/i });
    expect(upload).toHaveAttribute('href', '/documents');
    const news = screen.getAllByRole('link', { name: /Explore News/i })[0];
    expect(news).toHaveAttribute('href', '/current-affairs');
  });
});
