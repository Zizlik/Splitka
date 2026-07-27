import { describe, it, expect, vi, afterEach } from 'vitest';
import { ocrReceipt, OcrError } from '../ocr.mjs';

const IMAGE = 'data:image/jpeg;base64,AAAA';

function mockFetch(handler) {
  globalThis.fetch = vi.fn(handler);
}

afterEach(() => {
  vi.restoreAllMocks();
});

function okJson(body) {
  return { ok: true, status: 200, json: async () => body };
}

describe('ocrReceipt – tvar požadavku', () => {
  it('volá /v1/ocr s image_url a strict json schématem', async () => {
    let captured = null;
    mockFetch(async (url, init) => {
      captured = { url, body: JSON.parse(init.body), headers: init.headers };
      return okJson({
        pages: [{ markdown: '# Billa' }],
        document_annotation: JSON.stringify({
          merchant: 'Billa',
          date: '2026-07-20',
          currency: 'EUR',
          total: 45.5,
          category_guess: 'nakup',
          items: [{ name: 'Pivo', quantity: 2, total_price: 5.8 }],
        }),
      });
    });

    const { receipt, rawText } = await ocrReceipt(IMAGE, 'test-key');

    expect(captured.url).toBe('https://api.mistral.ai/v1/ocr');
    expect(captured.headers.Authorization).toBe('Bearer test-key');
    expect(captured.body.model).toBe('mistral-ocr-latest');
    expect(captured.body.document).toEqual({ type: 'image_url', image_url: IMAGE });
    const js = captured.body.document_annotation_format.json_schema;
    expect(js.strict).toBe(true);
    // strict režim: každý objekt (i vnořený) musí mít additionalProperties:false a required
    expect(js.schema.additionalProperties).toBe(false);
    expect(js.schema.required).toContain('items');
    expect(js.schema.properties.items.items.additionalProperties).toBe(false);
    expect(js.schema.properties.items.items.required).toEqual(['name', 'quantity', 'total_price']);

    expect(rawText).toBe('# Billa');
    expect(receipt).toEqual({
      merchant: 'Billa',
      date: '2026-07-20',
      currency: 'EUR',
      total: 45.5,
      category_guess: 'nakup',
      items: [{ name: 'Pivo', quantity: 2, total_price: 5.8 }],
    });
  });

  it('zvládne document_annotation jako objekt (ne string)', async () => {
    mockFetch(async () =>
      okJson({
        pages: [{ markdown: 'x' }],
        document_annotation: {
          merchant: 'Tesco',
          date: '',
          currency: 'Kč',
          total: 120,
          category_guess: 'nesmysl',
          items: [],
        },
      }),
    );
    const { receipt } = await ocrReceipt(IMAGE, 'k');
    expect(receipt.currency).toBe('CZK');
    expect(receipt.category_guess).toBe('jine'); // neznámá kategorie -> jine
    expect(receipt.date).toBe('');
  });

  it('nečitelnou měnu nevydává za koruny (klient pak varuje)', async () => {
    const run = async (currency) => {
      mockFetch(async () =>
        okJson({
          pages: [{ markdown: 'x' }],
          document_annotation: JSON.stringify({
            merchant: 'X',
            date: '',
            currency,
            total: 10,
            category_guess: 'jine',
            items: [],
          }),
        }),
      );
      return (await ocrReceipt(IMAGE, 'k')).receipt.currency;
    };
    expect(await run('')).toBe(''); // nepřečteno -> prázdno, ne CZK
    expect(await run('???')).toBe('');
    expect(await run('Ft')).toBe('HUF');
    expect(await run('zł')).toBe('PLN');
    expect(await run('$')).toBe('USD');
    expect(await run('Kč')).toBe('CZK');
  });
});

describe('ocrReceipt – normalizace', () => {
  it('opraví chybějící/nesmyslné hodnoty položek', async () => {
    mockFetch(async () =>
      okJson({
        pages: [{ markdown: 'x' }],
        document_annotation: JSON.stringify({
          merchant: '  Lidl  ',
          date: '20.7.2026',
          currency: '€',
          total: '45,5',
          category_guess: 'jidlo',
          items: [
            { name: 'Rohlik', quantity: 0, total_price: 5 },
            { name: '', quantity: 1, total_price: 10 },
            { name: 'Mleko', quantity: null, total_price: null },
          ],
        }),
      }),
    );
    const { receipt } = await ocrReceipt(IMAGE, 'k');
    expect(receipt.merchant).toBe('Lidl');
    expect(receipt.date).toBe('2026-07-20'); // české datum se převede
    expect(receipt.currency).toBe('EUR');
    expect(receipt.total).toBe(45.5); // částka jako řetězec s čárkou
    expect(receipt.items).toEqual([
      { name: 'Rohlik', quantity: 1, total_price: 5 }, // quantity 0 -> 1
      { name: 'Mleko', quantity: 1, total_price: 0 }, // prázdná jména vypadnou
    ]);
  });

  it('parsuje různé zápisy částek', async () => {
    mockFetch(async () =>
      okJson({
        pages: [{ markdown: 'x' }],
        document_annotation: JSON.stringify({
          merchant: 'OMV',
          date: '2026-07-20',
          currency: 'CZK',
          total: '1 234,50 Kč',
          category_guess: 'doprava',
          items: [
            { name: 'Diesel', quantity: '1', total_price: '1.234,50' },
            { name: 'Kava', quantity: 1, total_price: '58,-' },
            { name: 'Voda', quantity: 1, total_price: '19.90' },
            { name: 'Zaloha', quantity: 1, total_price: -50 },
          ],
        }),
      }),
    );
    const { receipt } = await ocrReceipt(IMAGE, 'k');
    expect(receipt.total).toBe(1234.5);
    expect(receipt.items.map((i) => i.total_price)).toEqual([1234.5, 58, 19.9, 0]);
  });

  it('při prázdné anotaci sáhne po chat fallbacku', async () => {
    const calls = [];
    mockFetch(async (url) => {
      calls.push(url);
      if (url.includes('/ocr')) {
        return okJson({ pages: [{ markdown: 'BILLA\nPivo 58,00\nCelkem 58,00' }], document_annotation: null });
      }
      return okJson({
        choices: [
          {
            message: {
              content: JSON.stringify({
                merchant: 'Billa',
                date: '2026-07-20',
                currency: 'CZK',
                total: 58,
                category_guess: 'nakup',
                items: [{ name: 'Pivo', quantity: 1, total_price: 58 }],
              }),
            },
          },
        ],
      });
    });
    const { receipt } = await ocrReceipt(IMAGE, 'k');
    expect(calls[1]).toBe('https://api.mistral.ai/v1/chat/completions');
    expect(receipt.total).toBe(58);
  });
});

describe('ocrReceipt – chyby', () => {
  it('401 -> srozumitelná hláška o klíči', async () => {
    mockFetch(async () => ({ ok: false, status: 401, text: async () => 'unauthorized' }));
    await expect(ocrReceipt(IMAGE, 'bad')).rejects.toMatchObject({ code: 'invalid_key' });
  });

  it('429 -> rate limit', async () => {
    mockFetch(async () => ({ ok: false, status: 429, text: async () => 'slow down' }));
    await expect(ocrReceipt(IMAGE, 'k')).rejects.toMatchObject({ code: 'rate_limit' });
  });

  it('výpadek sítě -> OcrError, ne pád serveru', async () => {
    mockFetch(async () => {
      throw new Error('ECONNRESET');
    });
    const err = await ocrReceipt(IMAGE, 'k').catch((e) => e);
    expect(err).toBeInstanceOf(OcrError);
    expect(err.code).toBe('network');
  });

  it('rozbitý JSON z chat fallbacku nespadne', async () => {
    mockFetch(async (url) =>
      url.includes('/ocr')
        ? okJson({ pages: [{ markdown: 'text' }], document_annotation: 'nevalidní json {' })
        : okJson({ choices: [{ message: { content: 'taky ne json' } }] }),
    );
    const { receipt } = await ocrReceipt(IMAGE, 'k');
    expect(receipt).toBeNull();
  });
});
