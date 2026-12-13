import { describe, expect, it } from 'vitest';
import { classifyArticle, guessLanguage } from '@modules/current-affairs/classify';

describe('classifyArticle', () => {
  it('classifies Nepal governance stories', () => {
    const result = classifyArticle({
      title: 'Nepal parliament debates constitution amendment bill in Kathmandu',
      description: 'Lawmakers in the federal parliament discussed the bill today.',
    });
    expect(result.category).toBe('nepal_governance');
    expect(result.confidence).toBeGreaterThan(0);
  });

  it('classifies economy stories', () => {
    const result = classifyArticle({
      title: 'Nepal Rastra Bank holds policy rate as inflation eases',
      description: 'The central bank kept the interest rate unchanged.',
    });
    expect(result.category).toBe('economy_development');
  });

  it('classifies international stories', () => {
    const result = classifyArticle({
      title: 'United Nations Security Council calls for ceasefire talks',
      description: 'Diplomats at the UN urged a negotiated settlement.',
    });
    expect(result.category).toBe('international_affairs');
  });

  it('classifies science and technology stories', () => {
    const result = classifyArticle({
      title: 'NASA spacecraft uses new artificial intelligence software',
      description: 'Engineers said the machine learning system improves navigation.',
    });
    expect(result.category).toBe('science_technology');
  });

  it('classifies environment and disaster stories', () => {
    const result = classifyArticle({
      title: 'Monsoon flood and landslide warnings issued across Nepal',
      description: 'Officials warned of flooding and a landslide risk after heavy rain.',
    });
    expect(result.category).toBe('environment_disasters');
  });

  it('classifies education and health stories', () => {
    const result = classifyArticle({
      title: 'SEE examination dates announced for schools',
      description: 'The board said students must register for the examination.',
    });
    expect(result.category).toBe('education_health_society');
  });

  it('classifies important events', () => {
    const result = classifyArticle({
      title: 'Nepal wins world cup championship final in historic match',
      description: 'The team lifted the trophy after a landslide victory.',
    });
    expect(result.category).toBe('important_events');
  });

  it('leaves weak stories Uncategorized', () => {
    const result = classifyArticle({
      title: 'Local festival draws a large crowd',
      description: 'People gathered in the square for the annual fair.',
    });
    expect(result.category).toBe('uncategorized');
    expect(result.confidence).toBe(0);
  });

  it('does not force a category from one weak word', () => {
    const result = classifyArticle({
      title: 'A short note about a school picnic',
      description: 'Short.',
    });
    expect(result.category).toBe('uncategorized');
  });

  it('handles Nepali text', () => {
    const result = classifyArticle({
      title: 'प्रतिनिधि सभा',
      description: 'प्रधानमन्त्री र मन्त्रिपरिषद् बैठक',
    });
    expect(result.category).toBe('nepal_governance');
  });

  it('does not let one keyword in the description override a clear title', () => {
    const result = classifyArticle({
      title: 'Earthquake flood landslide disaster relief begins',
      description: 'The hospital school health team joined the relief work.',
    });
    expect(result.category).toBe('environment_disasters');
  });

  it('uses source type only as a small hint', () => {
    const hinted = classifyArticle({
      title: 'Researchers develop a new telescope instrument',
      description: 'The team published the study this week.',
      sourceType: 'technology',
    });
    expect(['science_technology', 'uncategorized']).toContain(hinted.category);
    const sourceless = classifyArticle({
      title: 'Researchers develop a new telescope instrument',
      description: 'The team published the study this week.',
    });
    expect(hinted.scores.science_technology ?? 0).toBeGreaterThanOrEqual(
      sourceless.scores.science_technology ?? 0,
    );
  });

  it('returns Uncategorized on an exact tie', () => {
    const result = classifyArticle({
      title: 'budget flood',
      description: 'budget flood',
    });
    // One description hit each is below the minimum, so this stays honest.
    expect(result.category).toBe('uncategorized');
  });
});

describe('guessLanguage', () => {
  it('detects Devanagari as Nepali', () => {
    expect(guessLanguage('नेपालमा आज ठूलो कार्यक्रम भयो')).toBe('ne');
  });

  it('detects Latin text as English', () => {
    expect(guessLanguage('A short English headline today')).toBe('en');
  });
});
