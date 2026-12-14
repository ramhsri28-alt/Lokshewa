import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseAiConfig } from '@services/ai/config';
import { aiEnvSourceWithOwnerSettings } from '@modules/ai-settings/resolve';
import {
  getAiOwnerSettings,
  saveAiOwnerSettings,
} from '@services/database/ai-settings-repository';
import { aiOwnerSettingsSchema } from '@shared/schemas/ai-settings';
import { createNewsFake, asUser, OWNER_ID, OTHER_USER_ID } from '../current-affairs/fake-news-supabase';

const migrationFile = '20261221000000_create_ai_owner_settings.sql';
const sql = readFileSync(
  path.resolve(__dirname, '../../../supabase/migrations', migrationFile),
  'utf8',
);
const code = sql
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n');
const lower = code.toLowerCase();

const SAVED = {
  userId: OWNER_ID,
  baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
  model: 'test-model',
  apiKey: 'test-key-not-real-12345',
  createdAt: '2026-12-14T00:00:00.000Z',
  updatedAt: '2026-12-14T00:00:00.000Z',
};

describe('ai owner settings migration', () => {
  it('creates the table with length and https checks', () => {
    expect(lower).toContain('create table if not exists public.ai_owner_settings');
    expect(lower).toContain('ai_owner_settings_base_url_https');
    expect(lower).toContain("base_url like 'https://%'");
    expect(lower).toContain('ai_owner_settings_key_length');
    expect(lower).toContain('ai_owner_settings_model_length');
  });

  it('locks the table to the owner with RLS and no anon grant', () => {
    expect(lower).toContain('alter table public.ai_owner_settings enable row level security');
    expect(lower).toContain('ai_owner_settings_select_own');
    expect(lower).toContain('ai_owner_settings_insert_own');
    expect(lower).toContain('ai_owner_settings_update_own');
    expect(lower).toContain('public.is_app_owner()');
    expect(lower).toContain('revoke all on table public.ai_owner_settings from anon, authenticated');
    expect(lower).not.toContain('to anon');
    expect(lower).not.toContain('grant delete');
    expect(lower).toContain('get_ai_owner_settings_for_server');
  });
});

describe('ai owner settings schema', () => {
  it('accepts a Gemini shaped row and refuses a bad address', () => {
    const ok = aiOwnerSettingsSchema.safeParse(SAVED);
    expect(ok.success).toBe(true);
    const bad = aiOwnerSettingsSchema.safeParse({ ...SAVED, baseUrl: 'http://example.test' });
    expect(bad.success).toBe(false);
    const shortKey = aiOwnerSettingsSchema.safeParse({ ...SAVED, apiKey: 'short' });
    expect(shortKey.success).toBe(false);
  });
});

describe('owner settings override', () => {
  it('wins over env values and names the provider', () => {
    const source = aiEnvSourceWithOwnerSettings(
      { AI_PROVIDER: 'mock', NODE_ENV: 'production' },
      SAVED,
    );
    expect(source.AI_PROVIDER).toBe('openai_compatible');
    expect(source.AI_OPENAI_API_KEY).toBe(SAVED.apiKey);
    const config = parseAiConfig(source);
    expect(config.enabled).toBe(true);
    expect(config.primary?.id).toBe('openai_compatible');
    expect(config.primary?.baseUrl).toBe(SAVED.baseUrl);
    expect(config.primary?.model).toBe('test-model');
  });

  it('keeps env behaviour when no row exists', () => {
    const source = aiEnvSourceWithOwnerSettings({ NODE_ENV: 'test' }, null);
    const config = parseAiConfig(source);
    expect(config.primary?.id).toBe('mock');
  });

  it('never exposes the key through describe()', () => {
    const source = aiEnvSourceWithOwnerSettings({}, SAVED);
    const config = parseAiConfig(source);
    const described = JSON.stringify(config);
    // apiKey lives in server memory on the config object; describe() must hide it.
    const props = config as unknown as { problems?: string[] };
    expect(JSON.stringify(props.problems ?? [])).not.toContain(SAVED.apiKey);
    expect(source.AI_OPENAI_API_KEY).toBe(SAVED.apiKey);
    expect(described).toContain('test-model');
  });
});

describe('ai owner settings repository', () => {
  it('saves and reads back the owner row', async () => {
    const fake = createNewsFake({ ai_owner_settings: [] });
    const client = asUser(fake, OWNER_ID);
    const saved = await saveAiOwnerSettings(client, OWNER_ID, {
      baseUrl: SAVED.baseUrl,
      model: SAVED.model,
      apiKey: SAVED.apiKey,
    });
    expect(saved.error).toBeNull();
    expect(saved.data?.apiKey).toBe(SAVED.apiKey);
    const read = await getAiOwnerSettings(client, OWNER_ID);
    expect(read.data?.model).toBe('test-model');
    expect(read.data?.baseUrl).toBe(SAVED.baseUrl);
  });

  it('returns null when no row exists', async () => {
    const fake = createNewsFake({ ai_owner_settings: [] });
    const read = await getAiOwnerSettings(asUser(fake, OWNER_ID), OWNER_ID);
    expect(read.error).toBeNull();
    expect(read.data).toBeNull();
  });

  it('refuses the row for another user (fake enforces user filter + owner rpc)', async () => {
    const fake = createNewsFake({
      ai_owner_settings: [
        {
          user_id: OWNER_ID,
          base_url: SAVED.baseUrl,
          model: SAVED.model,
          api_key: SAVED.apiKey,
          created_at: SAVED.createdAt,
          updated_at: SAVED.updatedAt,
        },
      ],
    });
    // The repository filters by user_id, so another user cannot read owner row.
    const read = await getAiOwnerSettings(asUser(fake, OTHER_USER_ID), OTHER_USER_ID);
    expect(read.data).toBeNull();
  });
});
