import type {
  ClassificationResult,
  NewsCategory,
  NewsSourceType,
} from '../../shared/types/current-affairs';

/**
 * Deterministic category rules. No network, no AI, no syllabus claim.
 *
 * Each category has English and Nepali (Devanagari) keyword groups. A match
 * in the title counts more than a match in the description. The winning
 * category must reach a minimum score, otherwise the article stays
 * Uncategorized. A source type (technology, science, official) is only a
 * small hint, never enough on its own.
 */

interface Rule {
  category: NewsCategory;
  /** Lower-case phrases. Matched on word-ish boundaries. */
  terms: readonly string[];
}

const RULES: readonly Rule[] = [
  {
    category: 'nepal_governance',
    terms: [
      'nepal', 'kathmandu', 'pokhara', 'parliament', 'प्रतिनिधि सभा', 'राष्ट्रिय सभा',
      'संविधान', 'प्रधानमन्त्री', 'मन्त्रिपरिषद्', 'मन्त्रालय', 'सर्वोच्च अदालत',
      'निर्वाचन आयोग', 'लोक सेवा आयोग', 'प्रदेश सरकार', 'स्थानीय तह',
      'federal parliament', 'prime minister of nepal', 'supreme court of nepal',
      'election commission', 'public service commission', 'constitution of nepal',
    ],
  },
  {
    category: 'economy_development',
    terms: [
      'economy', 'gdp', 'inflation', 'budget', 'fiscal', 'revenue', 'trade deficit',
      'nepal rastra bank', 'nrb', 'interest rate', 'monetary policy', 'अर्थतन्त्र',
      'बजेट', 'मुद्रास्फीति', 'राजस्व', 'वाणिज्य', 'विकास बजेट', 'नेपाल राष्ट्र बैंक',
      'remittance', 'foreign exchange', 'stock market', 'nepse', 'investment board',
    ],
  },
  {
    category: 'international_affairs',
    terms: [
      'united nations', 'security council', 'nato', 'european union', 'foreign minister',
      'bilateral', 'treaty', 'diplomatic', 'संयुक्त राष्ट्र', 'अन्तर्राष्ट्रिय सम्बन्ध',
      'परराष्ट्र', 'सन्धि', 'कूटनीतिक', 'world leaders', 'summit', 'geopolitic',
      'israel', 'gaza', 'ukraine war', 'russia ukraine',
    ],
  },
  {
    category: 'science_technology',
    terms: [
      'artificial intelligence', 'machine learning', 'semiconductor', 'software',
      'smartphone', 'internet', 'cyber', 'data breach', 'spacecraft', 'rocket',
      'nasa', 'quantum', 'कृत्रिम बुद्धिमत्ता', 'अन्तरिक्ष', 'प्रविधि', 'वैज्ञानिक',
      'researchers develop', 'new study finds', 'climate model', 'vaccine trial',
      'genome', 'telescope', 'robot', 'chipmaker', 'openai', 'large language model',
    ],
  },
  {
    category: 'environment_disasters',
    terms: [
      'earthquake', 'flood', 'landslide', 'drought', 'wildfire', 'hurricane', 'typhoon',
      'flooded', 'avalanche', 'भूकम्प', 'बाढी', 'पहिरो', 'सुक्खा', 'डढेलो', 'प्रकोप',
      'वातावरण', 'जलवायु परिवर्तन', 'हिमस्खलन', 'climate change', 'global warming',
      'deforestation', 'air pollution', 'monsoon flood', 'disaster',
    ],
  },
  {
    category: 'education_health_society',
    terms: [
      'school', 'schools', 'university', 'examination', 'examinations', 'curriculum', 'teacher', 'student',
      'hospital', 'vaccine', 'disease outbreak', 'public health', 'mental health',
      'विद्यालय', 'विश्वविद्यालय', 'परीक्षा', 'शिक्षक', 'विद्यार्थी', 'अस्पताल',
      'खोप', 'स्वास्थ्य', 'महामारी', 'जनस्वास्थ्य', 'मानसिक स्वास्थ्य', 'साक्षरता',
      'literacy', 'malnutrition', 'maternal health', 'polio', 'measles',
    ],
  },
  {
    category: 'important_events',
    terms: [
      'election results', 'referendum', 'olympics', 'world cup', 'championship final',
      'resigns', 'impeached', 'landslide victory', 'निर्वाचन परिणाम', 'सार्वमत',
      'ओलम्पिक', 'विश्वकप', 'राजीनामा', 'महाभियोग', 'historic agreement signed',
      'peace deal', 'ceasefire signed',
    ],
  },
];

/** Minimum weighted score before a category is trusted. One title word is not enough. */
export const MIN_CATEGORY_SCORE = 3;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function countMatches(haystack: string, terms: readonly string[]): number {
  const lower = ` ${haystack.toLowerCase()} `;
  let hits = 0;
  for (const term of terms) {
    const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(term.toLowerCase())}([^\\p{L}\\p{N}]|$)`, 'u');
    if (pattern.test(lower)) hits += 1;
  }
  return hits;
}

const SOURCE_HINTS: Partial<Record<NewsSourceType, NewsCategory>> = {
  technology: 'science_technology',
  science: 'science_technology',
  official: 'nepal_governance',
};

export interface ClassifyInput {
  title: string;
  description?: string | null;
  sourceType?: NewsSourceType | null;
  region?: string | null;
}

export function classifyArticle(input: ClassifyInput): ClassificationResult {
  const scores: Partial<Record<NewsCategory, number>> = {};
  for (const rule of RULES) {
    const weighted = countMatches(input.title, rule.terms) * 2 + countMatches(input.description ?? '', rule.terms);
    if (weighted > 0) scores[rule.category] = weighted;
  }

  const hint = input.sourceType ? SOURCE_HINTS[input.sourceType] : undefined;
  if (hint) scores[hint] = (scores[hint] ?? 0) + 1;

  const ranked = (Object.entries(scores) as Array<[NewsCategory, number]>).sort(
    (a, b) => b[1] - a[1],
  );
  const [topCategory, topScore] = ranked[0] ?? [null, 0];
  const secondScore = ranked[1]?.[1] ?? 0;

  if (!topCategory || topScore < MIN_CATEGORY_SCORE) {
    return { category: 'uncategorized', confidence: 0, scores };
  }
  // A tie at the top is not a decision.
  if (secondScore === topScore) {
    return { category: 'uncategorized', confidence: 0, scores };
  }

  const confidence = Math.min(1, Math.round(((topScore - secondScore + 1) / (topScore + 2)) * 1000) / 1000);
  return { category: topCategory, confidence, scores };
}

/** Simple language guess from the script. Devanagari means Nepali text. */
export function guessLanguage(text: string): 'ne' | 'en' {
  const devanagari = (text.match(/[\u0900-\u097F]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  return devanagari > 0 && devanagari >= latin * 0.2 ? 'ne' : 'en';
}
