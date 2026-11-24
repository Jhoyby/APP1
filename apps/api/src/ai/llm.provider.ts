import { Injectable, Logger } from '@nestjs/common';

export type AiProviderName = 'local' | 'openai' | 'anthropic' | 'gemini' | 'ollama';

const DEFAULT_MODELS: Record<Exclude<AiProviderName, 'local'>, string> = {
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-haiku-latest',
  gemini: 'gemini-1.5-flash',
  ollama: 'llama3.1',
};

const DEFAULT_BASES: Record<Exclude<AiProviderName, 'local'>, string> = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  ollama: 'http://localhost:11434/v1',
};

const MAX_PROMPT_CHARS = 12_000;

/**
 * Passerelle LLM optionnelle. Si aucun fournisseur n'est configuré (ou en cas
 * d'échec réseau), l'appelant retombe silencieusement sur le moteur local.
 * Les données transmises sont agrégées et anonymisées (aucun téléphone).
 */
@Injectable()
export class LlmProvider {
  private readonly logger = new Logger(LlmProvider.name);
  private readonly provider: AiProviderName;
  private readonly model: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  private consecutiveFailures = 0;
  private disabledUntil = 0;

  constructor() {
    const configured = (process.env.AI_PROVIDER || 'local').trim().toLowerCase();
    this.provider = (['local', 'openai', 'anthropic', 'gemini', 'ollama'].includes(configured) ? configured : 'local') as AiProviderName;
    this.model = (process.env.AI_MODEL || (this.provider === 'local' ? '' : DEFAULT_MODELS[this.provider])).trim();
    this.apiKey = (process.env.AI_API_KEY || '').trim();
    this.baseUrl = (process.env.AI_BASE_URL || (this.provider === 'local' ? '' : DEFAULT_BASES[this.provider])).replace(/\/+$/, '');
    this.timeoutMs = Math.max(1_000, Number(process.env.AI_TIMEOUT_MS || 15_000));
  }

  get enabled(): boolean {
    if (this.provider === 'local') return false;
    if (this.provider !== 'ollama' && !this.apiKey) return false;
    return Date.now() >= this.disabledUntil;
  }

  get name(): string {
    return this.provider === 'local' ? 'Moteur analytique local' : `LLM ${this.provider}`;
  }

  get details(): { mode: 'local' | 'llm'; name: string; model: string | null } {
    return {
      mode: this.enabled ? 'llm' : 'local',
      name: this.enabled ? this.name : 'Moteur analytique local',
      model: this.enabled ? this.model : null,
    };
  }

  /** Envoie un prompt au fournisseur configuré. Retourne null en cas d'échec. */
  async complete(system: string, user: string): Promise<string | null> {
    if (!this.enabled) return null;
    const safeSystem = system.slice(0, MAX_PROMPT_CHARS);
    const safeUser = user.slice(0, MAX_PROMPT_CHARS);
    try {
      const text = await this.request(safeSystem, safeUser);
      if (text && text.trim()) {
        this.consecutiveFailures = 0;
        return text.trim();
      }
      throw new Error('Réponse vide');
    } catch (error) {
      this.consecutiveFailures += 1;
      if (this.consecutiveFailures >= 3) {
        this.disabledUntil = Date.now() + 5 * 60_000;
        this.logger.warn(`Fournisseur IA désactivé temporairement après ${this.consecutiveFailures} échecs : ${(error as Error).message}`);
      } else {
        this.logger.warn(`Appel IA impossible, repli sur le moteur local : ${(error as Error).message}`);
      }
      return null;
    }
  }

  private async request(system: string, user: string): Promise<string> {
    const signal = AbortSignal.timeout(this.timeoutMs);

    if (this.provider === 'anthropic') {
      const response = await fetch(`${this.baseUrl}/messages`, {
        method: 'POST',
        signal,
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: 700,
          temperature: 0.2,
          system,
          messages: [{ role: 'user', content: user }],
        }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as { content?: Array<{ text?: string }> };
      return (data.content || []).map((part) => part.text || '').join('\n');
    }

    if (this.provider === 'gemini') {
      const response = await fetch(`${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`, {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 700 },
        }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      return (data.candidates?.[0]?.content?.parts || []).map((part) => part.text || '').join('\n');
    }

    // OpenAI et Ollama exposent tous deux l'API compatible /chat/completions.
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;
    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      signal,
      headers,
      body: JSON.stringify({
        model: this.model,
        temperature: 0.2,
        max_tokens: 700,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content || '';
  }
}
