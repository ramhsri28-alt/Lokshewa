/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ArticleCard } from '@/components/current-affairs/article-card';
import type { NewsArticle } from '@shared/types/current-affairs';

const article: NewsArticle = {
  id: 'a-1',
  sourceId: 's-1',
  sourceName: 'BBC News नेपाली',
  title: 'नेपालमा ठूलो कार्यक्रम आज सम्पन्न भयो',
  url: 'https://example.com/original-story',
  description: 'कार्यक्रममा हजारौं मानिस सहभागी भएका थिए।',
  language: 'ne',
  category: 'nepal_governance',
  categoryConfidence: 0.8,
  publishedAt: '2026-12-13T08:00:00.000Z',
  collectedAt: '2026-12-13T09:00:00.000Z',
  clusterId: null,
  clusterTitle: null,
  aiSummary: null,
  aiKeyFacts: null,
  aiProvider: null,
  aiModel: null,
  aiGeneratedAt: null,
};

describe('ArticleCard', () => {
  it('shows the publisher headline, source name, date and original link', () => {
    render(<ArticleCard article={article} />);
    expect(screen.getByText(article.title)).toBeInTheDocument();
    expect(screen.getAllByText(/BBC News/).length).toBeGreaterThan(0);
    expect(screen.getByText(article.description!)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Read the original/ });
    expect(link).toHaveAttribute('href', article.url);
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('shows an honest line when the publisher gave no description', () => {
    render(<ArticleCard article={{ ...article, description: null }} />);
    expect(screen.getByText(/gave no short description/)).toBeInTheDocument();
  });

  it('keeps an AI summary in its own labelled box', () => {
    render(
      <ArticleCard
        article={{
          ...article,
          aiSummary: 'This is a study summary text.',
          aiKeyFacts: ['First key fact'],
          aiProvider: 'test-provider',
        }}
      />,
    );
    expect(screen.getByText(/AI summary/)).toBeInTheDocument();
    expect(screen.getByText('This is a study summary text.')).toBeInTheDocument();
    expect(screen.getByText('First key fact')).toBeInTheDocument();
    // The original headline is still the publisher headline.
    expect(screen.getByText(article.title)).toBeInTheDocument();
  });

  it('does not invent a date when the source gave none', () => {
    render(<ArticleCard article={{ ...article, publishedAt: null }} />);
    expect(screen.getByText(/Date not given/)).toBeInTheDocument();
  });
});
